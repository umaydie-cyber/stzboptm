import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const { random } = Math;
const { log } = console;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = __HEROS__.find(item => item.name === 'XP大乔');
    assert.deepEqual([hero.camp, hero.star, hero.army, hero.cost, hero.limit], [3, 5, 2, 25, 3]);
    assert.deepEqual(hero.attrs, { atk: 44, def: 68, int: 69, spd: 46, des: 17 });
    assert.deepEqual(hero.attrs_grow, { atk: 0.59, def: 1.86, int: 2, spd: 0.68, des: 1.64 });
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([skill.name, skill.level, skill.type, skill.rate, skill.limit, skill.target, skill.study],
        ['巧音唤蝶', 'S', 2, 35, 5, 2, false]);

    const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const createUnit = (id, camp) => new BattleHero({ id, level: 1, up: 0, arms: 10000,
        equipskill: [0, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } }, camp, manager, 100);
    const daqiao = createUnit(hero.id, 'blue');
    const allies = [createUnit(1003, 'blue'), createUnit(1020, 'blue')];
    const enemies = [createUnit(1003, 'red'), createUnit(1020, 'red')];
    manager.BlueTeam = { hero: [daqiao, ...allies] };
    manager.RedTeam = { hero: enemies };
    daqiao.Attrs.int = 200;
    for (const ally of allies) {
        ally.Arms = 4000;
        ally.HurtArms = 6000;
    }
    const damageRates = [];
    for (const enemy of enemies) {
        const original = enemy.beHurt.bind(enemy);
        enemy.beHurt = (attacker, info, ...args) => {
            damageRates.push([info.type, info.rate]);
            return original(attacker, info, ...args);
        };
    }
    console.log = () => {};
    Math.random = () => 0.99999;
    assert.equal(skill.callskill(daqiao, skill.rate), false);
    let rolls = 0;
    Math.random = () => ++rolls === 100 ? 0.34 : 0.99999;
    daqiao.callActiveSkill();
    assert.deepEqual(damageRates, [[2, 410], [2, 410]]);
    assert(allies.every(ally => ally.Arms === 4710));
    assert(enemies.every(enemy => enemy.State.continuousDamage['燃烧'].rate === 185));
    allies.forEach(ally => ally.callHook('回合开始时'));
    enemies.forEach(enemy => enemy.triggerContinuousDamage());
    assert(allies.every(ally => ally.Arms === 4710));
    assert.equal(damageRates.length, 2);

    allies[1].Arms = enemies[1].Arms = 5000;
    enemies[0].Arms = 5001;
    daqiao.Attrs.int = 80;
    manager.Round = 2;
    enemies.forEach(enemy => enemy.triggerContinuousDamage());
    allies.forEach(ally => ally.callHook('回合开始时'));
    assert.deepEqual(damageRates, [[2, 410], [2, 410], [4, 185]]);
    assert.deepEqual(allies.map(ally => ally.Arms), [5065, 5000]);
    manager.Round = 3;
    enemies.forEach(enemy => enemy.triggerContinuousDamage());
    allies.forEach(ally => ally.callHook('回合开始时'));
    assert.equal(damageRates.length, 3);
    assert.deepEqual(allies.map(ally => ally.Arms), [5065, 5000]);
    log('XP大乔属性、实战发动、四段成长与严格50%兵力门槛验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
