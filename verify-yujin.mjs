import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { clacInte2Damage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const yujin = __HEROS__.find(hero => hero.name === '于禁' && hero.star === 5);
    assert.deepEqual([yujin.camp, yujin.army, yujin.cost, yujin.limit], [2, 2, 30, 2]);
    assert(__HEROS__.some(hero => hero.name === '于禁' && hero.star === 4));

    const manager = { Round: 0, Over: false, CollectRecords: false, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp, index) => {
        const hero = new BattleHero({ id, level: 40, up: 0, arms: 10000, equipskill: [],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } }, camp, manager, 100);
        hero.Index = index;
        return hero;
    };
    console.log = () => {};
    const defender = unit(yujin.id, 'blue', 1);
    const ally = unit(1044, 'blue', 2);
    const attacker = unit(1044, 'red', 3);
    const otherEnemy = unit(1044, 'red', 4);
    manager.BlueTeam = { hero: [defender, ally] };
    manager.RedTeam = { hero: [attacker, otherEnemy] };
    let modifiers;
    const observeDamage = target => target.addHook('实际受伤后', 'verify', (_damage, info) => {
        modifiers = info.damageModifiers.entries.filter(entry => entry.name === '当敌制决').map(entry => entry.value);
    }, defender.Skills[defender.Skill], target);
    observeDamage(defender);
    observeDamage(attacker);
    observeDamage(otherEnemy);
    const hit = (source, target, type) => target.beHurt(source, { type, rate: 20 });

    defender.Attrs.def = 100;
    defender.callCommandSkill();
    manager.Round = 1;
    defender.Storage.evadeNextDamage = true;
    hit(attacker, defender, 1);
    assert.equal(modifiers, undefined);
    hit(ally, attacker, 1);
    assert.deepEqual(modifiers, []);
    for (let i = 0; i < 10; i++) {
        hit(attacker, defender, 1);
        assert.deepEqual(modifiers, [-50]);
        hit(ally, attacker, 2);
        assert.deepEqual(modifiers, [8.5 * (i + 1)]);
    }
    manager.Round = 8;
    hit(ally, otherEnemy, 2);
    assert.deepEqual(modifiers, []);
    defender.Attrs.def = 500;
    const info = { type: 4, kind: '恐慌', rate: 100, commandSnapshot: true };
    const damage = clacInte2Damage(otherEnemy, defender, info, null);
    defender.beHurt(otherEnemy, info, null, damage);
    assert.deepEqual(modifiers, [-50]);
    hit(ally, otherEnemy, 1);
    assert.deepEqual(modifiers, [18.5]);
    hit(ally, attacker, 1);
    assert.deepEqual(modifiers, [85]);

    defender.Attrs.def = 80;
    const skill = defender.Skills[defender.Skill];
    defender.Skills[defender.Skill] = { ...skill, battleLevel: 1 };
    defender.callCommandSkill();
    hit(otherEnemy, defender, 2);
    assert.deepEqual(modifiers, [-50], "已有的指挥减伤不能被重复施加覆盖");
    hit(ally, otherEnemy, 1);
    assert.deepEqual(modifiers, [22.5]);

    const levelOne = unit(yujin.id, 'blue', 1);
    levelOne.Skills[levelOne.Skill] = { ...skill, battleLevel: 1 };
    observeDamage(levelOne);
    levelOne.callCommandSkill();
    hit(otherEnemy, levelOne, 2);
    assert.deepEqual(modifiers, [-25]);
    originalLog('五星于禁与当敌制决验证通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
