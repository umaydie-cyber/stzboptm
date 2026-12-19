import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const skill = __SKILLS__.find(s => s.name === '一夫当关');
    assert.deepEqual([skill.type, skill.level, skill.rate, skill.limit], [1, 'A', '--', 3]);
    const manager = { Round: 1, Record: { pushRecord() {}, pushActionRecord() {} } };
    const unit = (id, camp, pos) => {
        const hero = new BattleHero({ id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } }, camp, manager, 100);
        hero.Posname = pos;
        return hero;
    };
    const guard = unit(1040, 'blue', '前锋');
    const ally = unit(1009, 'blue', '大营');
    const attacker = unit(1040, 'red', '大营');
    manager.BlueTeam = { hero: [ally, guard] };
    manager.RedTeam = { hero: [attacker] };
    skill.callskill(guard);
    assert.equal(attacker.resolveBasicAttackGuard(ally), guard);
    for (const [def, expected] of [[100, 57], [150, 76], [200, 95], [250, 114], [400, 171]]) {
        guard.Attrs.def = def;
        const info = { type: 1 };
        getDamageAddition(attacker, guard, info, null);
        assert(info.damageModifiers.entries.some(entry => entry.name === '一夫当关' && entry.value === -expected));
    }
    manager.Round = 3;
    assert.equal(attacker.resolveBasicAttackGuard(ally), ally);
    assert(!guard.addState('beAttackDamageSub', 90, 2, skill, guard));
    guard.clearStateRounds();
    const info = { type: 1 };
    getDamageAddition(attacker, guard, info, null);
    assert(!info.damageModifiers.entries.some(entry => entry.name === '一夫当关'));
    console.log('Verified Yi Fu Dang Guan guard, defense scaling, and two round expiry');
} finally {
    await vite.close();
}
