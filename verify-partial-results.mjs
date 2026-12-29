import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const original = { Worker: globalThis.Worker, setTimeout, clearTimeout };
try {
    const { prepareBuildEvaluation, prepareEnvironmentComparison } = await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
    const { runEvaluation } = await vite.ssrLoadModule('/src/battle/runEvaluation.js');
    const { blue, red } = JSON.parse(readFileSync(new URL('./src/defaultTeams.json', import.meta.url)));
    const opponents = [1, 3].map((weight, i) => ({ weight, build: red, id: String(i), name: '对手' + i }));
    const context = { build: blue, opponents, battlesPerOpponent: 10 };
    const row = (enemyDead, win = .5) => ({
        ownDead: 10, enemyDead, enemyWounded: 0, ownWounded: 10, outcomeRates: { win, draw: 0, loss: 1 - win }
    });
    const workers = [];
    const timeouts = new Set();
    globalThis.Worker = class {
        constructor() { workers.push(this); }
        postMessage(job) { this.job = job; }
        terminate() { this.terminated = true; }
        send(advanced, data) { this.onmessage({ data: { index: this.job.index, advanced, ...data } }); }
    };
    globalThis.setTimeout = (fn, ms, ...args) => {
        if (ms !== 30000) return original.setTimeout(fn, ms, ...args);
        timeouts.add(fn);
        return fn;
    };
    globalThis.clearTimeout = handle => {
        if (!timeouts.delete(handle)) original.clearTimeout(handle);
    };
    function start(plan) {
        assert.equal(timeouts.size, 0);
        assert(workers.every(worker => worker.terminated));
        workers.length = 0;
        const controller = new AbortController();
        const result = runEvaluation(plan, {
            workerCount: 2, signal: controller.signal, keepPartial: true, onProgress() {}
        });
        return { controller, result };
    }

    // 原队与一个方案已完整测评。另一方案只有一支对手跑完，另一支虽有成绩但没有跑满。
    const skill = prepareBuildEvaluation({ ...context, evaluation: 'skill' });
    const timeout = start(skill);
    const [a, b] = workers;
    assert(a.job.checkpoints);
    b.send(10, { row: row(10) });
    a.send(10, { row: row(10) });
    a.send(10, { row: row(20) });
    b.send(10, { row: row(20) });
    a.send(10, { row: row(100, 1) });
    b.send(1, { snapshot: row(500) });
    b.send(3, { snapshot: row(200, 0) });
    assert.equal(timeouts.size, 2);
    [...timeouts].at(-1)();
    const interrupted = await timeout.result;
    assert.match(interrupted.interruption.reason, /对手1.*30 秒/);
    assert.equal(interrupted.interruption.completed, 54);
    assert.equal(interrupted.baseline, 1);
    assert.equal(interrupted.candidateCount, 1);
    assert.deepEqual(interrupted.results.flatMap(slot => slot.replacements.map(r => r.score)), [2]);
    assert.equal(interrupted.samples[1].count, 14);
    assert.equal(interrupted.samples[1].metrics.efficiency, 17.5);
    assert.equal(interrupted.samples[1].metrics.outcomeRates.win, .25);
    a.send(10, { row: row(10) });
    assert.equal(interrupted.interruption.completed, 54);

    // 只上报过进度，也能取到真实成绩。不同对手按配置权重而非场数加权。
    const early = start(prepareBuildEvaluation(context));
    workers[0].send(2, { snapshot: row(20) });
    workers[1].send(6, { snapshot: row(60) });
    early.controller.abort();
    const environment = await early.result;
    assert.equal(environment.overall.efficiency, 5);
    assert.deepEqual(environment.rows.map(item => item.count), [2, 6]);

    const cached = start(prepareBuildEvaluation({ ...context, evaluation: 'army', referenceMetrics: environment.overall }));
    workers[0].send(2, { snapshot: row(10) });
    cached.controller.abort();
    const army = await cached.result;
    assert.equal(army.samples[0].index, 1);
    assert.equal(army.candidateCount, 0);
    assert.equal(army.baseline, 5);

    const compare = start(prepareEnvironmentComparison([blue, red], opponents, 'blue'));
    workers[1].send(500, { row: row(20) });
    workers[0].send(500, { row: row(10) });
    workers[1].send(1, { snapshot: row(40) });
    compare.controller.abort();
    assert.deepEqual((await compare.result).samples.map(s => [s.index, s.count, s.metrics.efficiency]), [[0, 1000, 1.75], [1, 1, 4]]);

    const empty = start(prepareBuildEvaluation(context));
    empty.controller.abort();
    assert.equal((await empty.result).interruption.completed, 0);
    const discard = start(prepareBuildEvaluation(context));
    workers[0].send(1, { snapshot: row(10) });
    discard.controller.abort('discard');
    await assert.rejects(discard.result, { name: 'AbortError' });

    const complete = start(prepareBuildEvaluation(context));
    workers[0].send(1, { snapshot: row(900) });
    workers[0].send(9, { row: row(20) });
    workers[1].send(10, { row: row(20) });
    const full = await complete.result;
    assert.equal(full.overall.efficiency, 2);
    assert.equal(full.interruption, undefined);
    assert.equal(timeouts.size, 0);
    assert(workers.every(worker => worker.terminated));
    console.log('中止结算通过，覆盖超时、取消、未完成批次、仅完整方案排名、对比、无数据、丢弃过期结果和正常结束');
} finally {
    Object.assign(globalThis, original);
    await vite.close();
}
