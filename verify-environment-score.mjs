import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { matchupScore, weightedEnvironmentScore: score } =
        await vite.ssrLoadModule('/src/battle/environmentScore.js');
    const { simulatorScores } = await vite.ssrLoadModule('/src/simulatorScores.js');
    const { prepareBuildEvaluation, prepareEnvironmentComparison } =
        await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
    const { blue, red } = JSON.parse(readFileSync(new URL('./src/defaultTeams.json', import.meta.url)));
    // Each matchup contributes its per-battle means. Sample sizes must not
    // silently change encounter frequencies (1:3 here).
    const first = matchupScore({ ownDead: 20, ownWounded: 60, enemyDead: 40, enemyWounded: 20 }, 2);
    const second = matchupScore({ ownDead: 500, ownWounded: 50, enemyDead: 250, enemyWounded: 250 }, 5);
    const rows = [
        { ...first, weight: 1, outcomeRates: { win: 1, draw: 0, loss: 0 } },
        { ...second, weight: 3, outcomeRates: { win: 0, draw: 0.2, loss: 0.8 } }
    ];
    const ratios = { efficiency: 330 / 310, loss: 170 / 310, merit: 330 / 370 };
    const expected = { ...ratios, outcomeRates: { win: .25, draw: 3 * .2 / 4, loss: 3 * .8 / 4 } };
    assert.deepEqual(score(rows), expected);
    assert.deepEqual(score(rows.map(r => ({ ...r, weight: r.weight * 2 }))), expected);
    assert.deepEqual(score([]), { efficiency: null, loss: null, merit: null });
    assert.throws(() => score([{ weight: 1, efficiency: 2, loss: 1, merit: 1 }]), /伤亡/);

    const zero = { weight: 1, ...matchupScore({ ownDead: 0, ownWounded: 0, enemyDead: 0, enemyWounded: 0 }, 1) };
    const free = { ...zero, ...matchupScore({ ownDead: 0, ownWounded: 0, enemyDead: 20, enemyWounded: 10 }, 1) };
    assert.deepEqual(score([zero]), score([]));
    assert.deepEqual(score([free]), { efficiency: Infinity, loss: Infinity, merit: Infinity });
    assert.deepEqual(score([free, zero, { ...first, weight: 1 }]), { efficiency: 6, loss: 4, merit: 1.5 });
    const extreme = [{ weight: 1, ownDead: 100, enemyDead: 10000, enemyWounded: 0 },
        { weight: 1, ownDead: 10000, enemyDead: 5000, enemyWounded: 0 }];
    assert.equal(score(extreme).loss, 15000 / 10100);

    const opponents = rows.map(({ weight }, i) => ({ weight, id: String(i), name: String(i), build: red }));
    for (const camp of ['blue', 'red']) {
        const plan = prepareBuildEvaluation({ build: blue, opponents, battlesPerOpponent: 2, ownCamp: camp });
        plan.record(1, second);
        plan.record(0, first);
        assert.deepEqual(plan.report().overall, ratios);
        assert.equal(plan.report().rows[0].efficiency, 3);
    }
    const comparison = prepareEnvironmentComparison([blue, red], opponents, 'blue');
    for (const i of [3, 0, 2, 1]) comparison.record(i, rows[i % 2]);
    assert.deepEqual(comparison.report(), [expected, expected]);
    for (const evaluation of ['skill', 'hero', 'army', 'treasure']) {
        const plan = prepareBuildEvaluation({ build: blue, opponents, battlesPerOpponent: 2, evaluation });
        // Averaging ratios would favor the baseline (1.5 vs 1.2).
        // Pooling casualties favors the replacement (1.2 vs 330/310).
        const replacement = matchupScore({ ownDead: 100, ownWounded: 10, enemyDead: 80, enemyWounded: 40 }, 1);
        for (let i = 0; i < plan.jobCount; i++) plan.record(i, i === 2 || i === 3 ? replacement : rows[i % 2]);
        assert.deepEqual(plan.report().baselineMetrics, expected);
        assert.deepEqual(plan.report().results.flatMap(slot => slot.replacements.map(r => r.score)), [1.2]);
    }

    const compact = rows.map(r => ({ weight: r.weight, own: r.ownDead, enemy: r.enemyDead,
        merit: r.enemyWounded + r.enemyDead }));
    assert.deepEqual(simulatorScores(compact).overall, { ...ratios, merit: null });
    const full = rows.map((r, i) => {
        const record = { metrics: { ownActualLoss: r.ownDead, enemyActualLoss: r.enemyDead,
            ownWounded: r.ownWounded, enemyWounded: r.enemyWounded, merit: compact[i].merit } };
        return { weight: r.weight, combined: record, byCamp: { blue: record, red: record } };
    });
    for (const camp of ['combined', 'blue', 'red']) assert.deepEqual(simulatorScores(full, camp).overall, ratios);
    assert.equal(simulatorScores([full[0], compact[1]]).overall.merit, null);
    console.log('普通环境伤亡汇总、攻守、零损、构筑对比、替换评测及夜间存档验证通过');
} finally {
    await vite.close();
}
