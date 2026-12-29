import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { blue, red } = JSON.parse(readFileSync(new URL('./src/defaultTeams.json', import.meta.url)));
    const { prepareBuildEvaluation } = await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
    const { validateEvaluationBuild, parseBuildPresets, serializeBuildPresets } = await vite.ssrLoadModule('/src/buildPresets.js');
    const { summarizeReplacements } = await vite.ssrLoadModule('/src/research/recommendations.js');
    const { treasureEvaluationVariants } = await vite.ssrLoadModule('/src/battle/treasures.js');
    const build = validateEvaluationBuild(blue);
    for (const unit of build.heros) delete unit.treasure;
    const source = structuredClone(build);
    const request = {
        build, opponents: [{ name: '对手', id: 'red', weight: 1, build: validateEvaluationBuild(red) }],
        ownCamp: 'red', battlesPerOpponent: 10, includeEmptyTreasures: true, preserveSkills: true
    };
    const baseline = prepareBuildEvaluation(request);
    const score = enemyDead => ({
        ownWounded: 30, ownDead: 100, enemyWounded: 40, enemyDead,
        outcomeRates: { win: .5, draw: .3, loss: .2 }
    });
    baseline.record(0, score(60));
    const referenceMetrics = baseline.report().overall;
    assert.equal(referenceMetrics.efficiency, 1);
    for (const evaluation of ['skill', 'hero', 'army', 'treasure']) {
        const plan = prepareBuildEvaluation({ ...request, evaluation, referenceMetrics });
        if (evaluation === 'treasure') assert.equal(plan.jobCount, 3 * treasureEvaluationVariants().length);
        assert.equal(plan.job(0).config.blue, request.opponents[0].build);
        for (let i = plan.jobCount - 1; i >= 0; i--) {
            const team = plan.job(i).config.red;
            validateEvaluationBuild(team);
            if (evaluation !== 'skill') {
                team.heros.forEach((hero, index) => assert.deepEqual(hero.equipskill, source.heros[index].equipskill));
            }
            plan.record(i, score(i === 1 ? 160 : i === 0 ? 90 : 50));
        }
        const result = summarizeReplacements(plan.report(), plan.getBuild);
        assert.equal(result.report.baselineMetrics, referenceMetrics);
        assert.equal(result.report.candidateCount, plan.jobCount);
        assert.deepEqual(result.suggestions.map(item => item.score), [2, 1.3]);
        assert.equal(result.best.build, plan.job(1).config.red);
        const exported = serializeBuildPresets([{ name: '定稿', build: validateEvaluationBuild(result.best.build) }]);
        assert.deepEqual(parseBuildPresets(exported)[0].build, result.best.build);
        assert.deepEqual(build, source);
    }
    console.log('研发校验通过，覆盖攻守、共用原队评分、候选排序、空宝物位、另存与导出');
} finally {
    await vite.close();
}
