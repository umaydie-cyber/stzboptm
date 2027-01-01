import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { prepareSkillPairEvaluation, prepareBuildEvaluation, rankSkillPairs } = await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
    const { blue, red } = JSON.parse(readFileSync(new URL('./src/defaultTeams.json', import.meta.url)));
    const hero = blue.heros[0];
    hero.equipskill = [1079, 1080];
    hero.skillLevels = { 1079: 7, 1080: 8 };
    const context = {
        build: blue, heroIndex: 0, ownCamp: 'red', battlesPerOpponent: 3,
        opponents: [{ build: red, weight: 1 }, { build: red, weight: 3 }],
        skillIds: [1079, 1080, 1018, 1020, 1023, 1044, 1079, blue.heros[1].equipskill[0]]
    };
    const dianwei = { ...hero, id: 1044, equipskill: [1117, 1069] };
    for (const skillIds of [[1117, 1069, 1079], [1069, 1117, 1079]]) {
        const result = prepareSkillPairEvaluation({ ...context, build: { ...blue, heros: [dianwei] }, skillIds });
        assert.equal(result.pairCount, 2, '不推荐典韦双带百战无怯与健卒不殆');
        assert.equal(result.total, 18, '原队仍作为对照');
    }
    for (const equipskill of [[1117, 1079], [1079, 1069]]) {
        const build = { ...blue, heros: [{ ...dianwei, equipskill }] };
        const replacements = prepareBuildEvaluation({ ...context, build, evaluation: 'skill' });
        assert(replacements.jobCount > 2);
        for (let i = 0; i < replacements.jobCount; i++) {
            const ids = replacements.job(i).config.red.heros[0].equipskill;
            assert(!(ids.includes(1117) && ids.includes(1069)), '单槽替换也不推荐冲突减伤');
        }
    }
    const meng = { ...hero, id: 1331, equipskill: [1069, 1079] };
    const mengBuild = { ...blue, heros: [meng] };
    const mengPairs = prepareSkillPairEvaluation({
        ...context, build: mengBuild, skillIds: [1069, 1079, 1080]
    });
    assert.equal(mengPairs.pairCount, 1, '孟获双槽不推荐健卒不殆');
    assert.equal(mengPairs.total, 12, '仍可测评携带健卒的原队');
    for (const equipskill of [[1069, 1079], [1079, 1080]]) {
        const build = { ...blue, heros: [{ ...meng, equipskill }] };
        const slots = prepareBuildEvaluation({ ...context, build, evaluation: 'skill' });
        assert(slots.jobCount > context.opponents.length);
        for (let i = context.opponents.length; i < slots.jobCount; i++) {
            assert(!slots.job(i).config.red.heros[0].equipskill.includes(1069), '换一槽也不推荐冲突搭配');
        }
    }
    const teammate = { ...dianwei, equipskill: [1079, 1080] };
    const allyPairs = prepareSkillPairEvaluation({
        ...context, build: { ...blue, heros: [teammate, { ...meng, equipskill: [0, 0] }] },
        skillIds: [1069, 1079, 1080]
    });
    assert.equal(allyPairs.pairCount, 3, '不限制孟获的普通友军携带健卒');
    for (const preserveSkills of [false, true]) {
        const build = { ...blue, heros: [{ ...teammate, equipskill: [1069, 1079] }] };
        const heroes = prepareBuildEvaluation({ ...context, build, evaluation: 'hero', preserveSkills });
        assert(heroes.jobCount > context.opponents.length);
        for (let i = 0; i < heroes.jobCount; i++) {
            assert.notEqual(heroes.job(i).config.red.heros[0].id, 1331, '保留健卒换将时不推荐孟获');
        }
    }
    const preview = prepareSkillPairEvaluation(context);
    assert.equal(preview.pairCount, 15);
    assert.equal(preview.total, 90); // 原搭配已在集合中，只算一次。
    const plan = preview.createPlan();
    const seen = new Set();
    for (let index = plan.jobCount - 1; index >= 0; index--) {
        const { config } = plan.job(index);
        assert.equal(config.blue, red);
        assert.equal(config.red.heros[1], blue.heros[1]);
        const unit = config.red.heros[0];
        const [a,b] = unit.equipskill;
        assert.notEqual(a, b);
        seen.add([a,b].sort().join());
        if (a === 1079 && b === 1018) assert.deepEqual(unit.skillLevels, { 1079: 7 });
        const i = Math.floor(index / 2);
        const ownDead = index % 2 ? 2 : 1;
        plan.record(index, { ownDead, enemyDead: (20 - i) * ownDead,
            enemyWounded: (2 * i + (index % 2 ? 4 : 0)) * ownDead });
    }
    assert.equal(seen.size, 15);
    assert.deepEqual(hero.equipskill, [1079, 1080]);
    const { baseline, candidates } = plan.report();
    assert.equal(baseline.efficiency, 164 / 7);
    const top = rankSkillPairs(candidates, 'efficiency');
    assert.equal(top.length, 10);
    assert.equal(top[0].metrics.efficiency, 262 / 7);
    assert.equal(rankSkillPairs(candidates, 'loss')[0].metrics.loss, 20);
    assert.deepEqual(rankSkillPairs(candidates, 'merit'), []);
    const restricted = prepareSkillPairEvaluation({ ...context, skillIds: [1132, 1133, 1079] });
    assert.equal(restricted.pairCount, 2);
    assert.equal(restricted.total, 18);
    assert.throws(() => prepareSkillPairEvaluation({ ...context, skillIds: [1132, 1133] }), /没有可用组合/);
    console.log('战法组合、占用与互斥、等级保留、环境加权和前十排名验证通过');
} finally {
    await vite.close();
}
