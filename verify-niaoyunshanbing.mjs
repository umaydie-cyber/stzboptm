import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(item => item.name === '鸟云山兵');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.target, skill.armies, skill.study],
        ['A', 1, 2, 2, [1, 2, 3], true]);

    for (const [level, reduction] of [[1, 40], [7, 66.7], [10, 80]]) {
        const manager = { Round: 0, Over: false, Record: { pushRecord() {}, pushActionRecord() {} } };
        const unit = (id, camp = 'blue') => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: id === 1040 ? [skill.id, 0] : [0, 0],
            skillLevels: { [skill.id]: level }, extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const source = unit(1040);
        const enemy = unit(1009, 'red');
        const team = [source, unit(1003), unit(1039)];
        manager.BlueTeam = { hero: team };
        manager.RedTeam = { hero: [enemy] };
        source.callCommandSkill();
        const targets = team.filter(hero => Object.values(hero.HOOKS.ON_ACTION).some(h => h.skill.id === skill.id));
        assert.equal(targets.length, 2);
        const states = hero => ['beAttackDamageSub', 'beInteDamageSub'].map(key => hero.getState(key, 1));
        const act = (hero, physical, strategy) => {
            hero.clearStateRounds();
            assert.deepEqual(states(hero), [0, 0]);
            // 每个整数概率判定先执行99次洗牌，再抽取一个百分位。
            let calls = 0;
            Math.random = () => ++calls % 100 === 0 ? ((calls === 100 ? physical : strategy) + 0.5) / 100 : 0.99999;
            hero.callHook('行动时');
            Math.random = originalRandom;
        };
        for (const [index, chance] of [40, 50, 60, 70, 80, 90, 100, 100].entries()) {
            manager.Round = index + 1;
            const [a, b] = targets;
            act(a, chance - 1, Math.min(99, chance));
            act(b, Math.min(99, chance), chance - 1);
            assert.deepEqual(states(a), [reduction, chance === 100 ? reduction : 0]);
            assert.deepEqual(states(b), [chance === 100 ? reduction : 0, reduction]);
            if (index === 0) {
                const multiplier = (target, type) => getDamageAddition(enemy, target, { type, rate: 100, ignoreTroopCounter: true }, null);
                assert.ok(Math.abs(multiplier(a, 1) - (1 - reduction / 100)) < 1e-6);
                assert.equal(multiplier(a, 2), 1);
                assert.equal(multiplier(b, 1), 1);
                assert.ok(Math.abs(multiplier(b, 2) - (1 - reduction / 100)) < 1e-6);
            }
        }
    }
    console.log('鸟云山兵等级、双目标、独立判定、逐回合概率、伤害结算和到期清除验证通过');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
