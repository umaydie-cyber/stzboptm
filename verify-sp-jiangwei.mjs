import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = __HEROS__.find(item => item.name === 'SP姜维');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [1, 1, 5, 25, 3]);
    assert.deepEqual(hero.attrs, { atk: 92, def: 89, int: 91, spd: 61, des: 9 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.61, def: 1.68, int: 1.21, spd: 0.82, des: 0.65 });
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.rate, skill.study], ['列营守险', 'A', 2, 4, 40, false]);
    assert.equal(__HEROS__.filter(item => item.id === hero.id).length, 1);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp, morale) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, morale);
    console.log = () => {};
    for (const [int, bonus] of [[80, 29.2], [150, 37.25], [195, 42.43], [200, 43], [250, 48.75], [300, 54.5]]) {
        const caster = unit(hero.id, 'blue', 99);
        const ally = unit(1030, 'blue', 100);
        const other = unit(1022, 'blue', 100);
        const enemy = unit(1009, 'red', 100);
        manager.BlueTeam = { hero: [caster, ally, other] };
        manager.RedTeam = { hero: [enemy] };
        manager.Round = 1;
        caster.Attrs.int = int;
        const orig = { ...ally.Attrs };
        const attributes = (value = 0) => Object.fromEntries(Object.entries(orig).map(([key, attribute]) =>
            [key, key === 'des' ? attribute : Number((attribute + value).toFixed(2))]));
        let roll = 0;
        Math.random = () => ++roll === 100 ? 0.4 : 0.99999;
        assert.equal(skill.callskill(caster, 40), false);
        assert.deepEqual(ally.Attrs, orig);
        Math.random = () => 0;
        assert.equal(skill.callskill(caster, 40), true);
        assert.equal(caster.Storage.lieyingAttributes.value, bonus);
        assert.deepEqual(ally.Attrs, attributes(bonus));
        assert.equal(caster.Storage.lieyingEvades, undefined);
        assert.equal(ally.Storage.lieyingEvades, 3);
        assert.equal(other.Storage.lieyingEvades, 3);

        manager.Round = 2;
        ally.callHook('速度排序前');
        assert.deepEqual(ally.Attrs, attributes(bonus));
        const hit = bypass => ally.beHurt(enemy, { type: 1, rate: 100, ignoreEvasion: bypass });
        hit(false);
        assert.equal(ally.Arms, 10000);
        assert.equal(ally.Storage.lieyingEvades, 2);
        hit(true);
        assert(ally.Arms < 10000);
        assert.equal(ally.Storage.lieyingEvades, 2);
        const arms = ally.Arms;
        roll = 0;
        Math.random = () => ++roll === 100 ? 0.5 : 0.99999;
        hit(false);
        assert(ally.Arms < arms);
        assert.equal(ally.Storage.lieyingEvades, 1);

        caster.Morale = 100;
        Math.random = () => 0;
        caster.Attrs.int = int + 40;
        assert.equal(skill.callskill(caster, 40), true);
        const stronger = Number((29.2 + 0.115 * (int + 40 - 80)).toFixed(3));
        assert(Math.abs(caster.Storage.lieyingAttributes.value - stronger) <= 0.005001);
        assert.equal(caster.Storage.lieyingEvades, 3);
        assert.equal(ally.Storage.lieyingEvades, 1);
        const beforeLast = ally.Arms;
        hit(false);
        assert.equal(ally.Arms, beforeLast);
        assert.equal(ally.Storage.lieyingEvades, 0);
        hit(false);
        assert(ally.Arms < beforeLast);
        manager.Round = 3;
        ally.callHook('速度排序前');
        assert(ally.Storage.lieyingAttributes);
        manager.Round = 4;
        ally.callHook('速度排序前');
        assert.deepEqual(ally.Attrs, orig);
        assert.equal(other.Storage.lieyingEvades, 3);
        other.clearActiveBuffs();
        assert.equal(other.Storage.lieyingAttributes, undefined);
        assert.equal(other.Storage.lieyingEvades, undefined);
    }
    originalLog('SP姜维属性、列营守险谋略成长、高昂门槛、规避次数与属性到期验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
