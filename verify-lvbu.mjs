import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const hero = __HEROS__.find(item => item.id === 1033);
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [5, 5, 35, 1, 4]);
    assert.deepEqual([skill.name, skill.type, skill.limit, skill.rate], ['辕门射戟', 2, 5, 35]);

    const logs = [];
    const manager = { Round: 1, Over: false, Record: { pushRecord: (_, msg) => logs.push(msg), pushActionRecord() {} } };
    const hits = [];
    const target = new BattleHero({ id: 1040, level: 40, equipskill: [], extraAttrsAlloc: {} }, 'red', manager, 100);
    target.beHurt = (_self, info, source) => hits.push({ info, source });
    const self = { Arms: 10000, Manger: manager, getTarget() { return [target]; } };
    for (let round = 1; round <= 8; round++) {
        manager.Round = round;
        const prior = target.State.attackDamageSub.active;
        const before = hits.length;
        assert.equal(skill.callskill(self, 100), true);
        assert([2, 3].includes(hits.length - before));
        for (const hit of hits.slice(before)) {
            assert.equal(hit.info.ignoreTroopCounter, true);
            assert.equal(hit.info.rate, 140);
            assert.equal(hit.source, skill);
        }
        assert.equal(target.State.attackDamageSub.active.value, 9999);
        if (round % 2 === 0) assert.equal(target.State.attackDamageSub.active, prior);
        target.clearStateRounds();
        assert.equal(target.getState('attackDamageSub', 2), round % 2 ? 9999 : 0);
    }
    assert.equal(logs.filter(msg => /效果冲突.*辕门射戟/.test(msg)).length, 4);
    const config = { id: hero.id, level: 40, up: 5, arms: 10000,
        equipskill: [0, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } };
    const attacker = new BattleHero(config, 'blue', manager, 100);
    const defender = new BattleHero(config, 'red', manager, 100);
    manager.Round = 1;
    defender.addState('attackDamageSub', 9999, -1, skill, attacker);
    const damageInfo = { type: 1, rate: 100 };
    getDamageAddition(defender, attacker, damageInfo, null);
    assert(damageInfo.damageModifiers.entries.some(entry => entry.name === skill.name && entry.value === -9999));
    console.log('Verified Lu Bu data, independent attacks, counter immunity, and four one-round reductions');
} finally {
    await vite.close();
}
