import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __HEROS__, regularHeroes } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = regularHeroes.find(item => item.name === '严颜' && item.star === 5);
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [1, 3, 5, 30, 2]);
    assert.deepEqual(hero.attrs, { atk: 83, def: 97, int: 68, spd: 84, des: 5 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.71, def: 2.14, int: 0.89, spd: 1.47, des: 0.39 });
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.study], ['断首何怒', 'S', 4, 1, false]);
    assert.equal(__HEROS__.filter(item => item.id === hero.id).length, 1);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    const yanyan = unit(hero.id, 'blue');
    const ally = unit(1052, 'blue');
    const enemy = unit(1016, 'red');
    manager.BlueTeam = { hero: [yanyan, ally] };
    manager.RedTeam = { hero: [enemy] };
    console.log = () => {};
    yanyan.callPassiveSkill();
    const hit = (source, target, type, num) => {
        const start = manager.Record.Records.length;
        target.beHurt(source, { type, rate: 100 }, null, num);
        return manager.Record.Records.slice(start).flatMap(record => record.damageModifiers?.entries || [])
            .filter(entry => entry.name === skill.name)
            .map(entry => entry.value);
    };

    manager.Round = 1;
    Math.random = () => 0.99999;
    assert.deepEqual(hit(enemy, yanyan, 1), []);
    assert.equal(enemy.Storage.duanshouNextAttack, undefined);
    yanyan.callHook('行动时');
    for (const [index, expected] of [80, 64, 48, 32, 16].entries()) {
        assert.deepEqual(hit(enemy, yanyan, index % 2 ? 2 : 1), [-expected]);
    }
    assert.deepEqual(hit(enemy, yanyan, 1), []);
    manager.Round = 2;
    yanyan.callHook('行动时');
    assert.deepEqual(hit(enemy, yanyan, 4), [-80]);
    assert.equal(yanyan.Storage.duanshouReduction, 80);
    yanyan.Storage.evadeNextDamage = true;
    hit(enemy, yanyan, 1);
    assert.equal(yanyan.Storage.duanshouReduction, 80);

    Math.random = () => 0;
    for (const [index, [def, expected]] of [[80, 42], [150, 59.5], [200, 72], [250, 84.5], [300, 97]].entries()) {
        yanyan.Attrs.def = def;
        assert(hit(enemy, yanyan, 4).includes(-80));
        assert.equal(enemy.Storage.duanshouNextAttack.value, expected);
        assert.deepEqual(hit(enemy, ally, 4), []);
        assert.equal(enemy.Storage.duanshouNextAttack.value, expected);
        assert.deepEqual(hit(enemy, ally, index % 2 ? 2 : 1, 400), [-expected]);
        assert.equal(enemy.Storage.duanshouNextAttack, undefined);
        assert.deepEqual(hit(enemy, ally, 1), []);
    }
    originalLog('严颜属性、断首何怒双段减伤、五次衰减及防御成长验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
