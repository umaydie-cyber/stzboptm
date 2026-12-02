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
    const hero = __HEROS__.find(item => item.name === '司马昭');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [6, 3, 5, 30, 2]);
    assert.deepEqual(hero.attrs, { atk: 82, def: 83, int: 91, spd: 92, des: 5 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.23, def: 1.68, int: 1.99, spd: 1.54, des: 0.45 });
    assert.deepEqual([skill.name, skill.type, skill.limit, skill.rate, skill.study], ['怀德畏威', 2, 5, 40, false]);

    function setup() {
        const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const unit = (id, camp) => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const caster = unit(hero.id, 'blue');
        const low = unit(1052, 'blue');
        const high = unit(1054, 'blue');
        low.Attrs.int = 200;
        high.Attrs.int = 300;
        const enemies = [1050, 1051, 1053].map(id => unit(id, 'red'));
        manager.BlueTeam = { hero: [caster, low, high] };
        manager.RedTeam = { hero: enemies };
        const hits = [];
        for (const target of enemies) {
            target.beHurt = (source, info, origin) => {
                assert.equal(origin.id, skill.id);
                hits.push({ source, target, ...info });
            };
        }
        return { caster, low, high, enemies, hits };
    }

    const roll = (...picks) => {
        let draws = 0;
        Math.random = () => draws++ < 99 ? 0.99999 : (picks.shift() ?? 0);
    };
    console.log = () => {};
    for (const [int, rate] of [[80, 160], [150, 282.5], [200, 370], [222, 408.5], [250, 457.5], [300, 545]]) {
        const { caster, low, enemies, hits } = setup();
        caster.Attrs.int = int;
        roll(0.39, 0, 0, 0);
        caster.callActiveSkill();
        const [untouched, second, shared] = enemies;
        assert.deepEqual(hits, [
            { source: low, target: shared, type: 1, rate: 160 },
            { source: caster, target: shared, type: 2, rate },
            { source: caster, target: second, type: 2, rate }
        ]);
        assert.equal(shared.State.confusion.rounds, 1);
        assert.equal(shared.State.confusion.from.hero, caster);
        assert.equal(second.State.confusion.rounds, 0);
        assert.equal(untouched.State.confusion.rounds, 0);
    }
    {
        const { caster, enemies, hits } = setup();
        roll(0.40);
        caster.callActiveSkill();
        assert.equal(hits.length, 0);
        roll(0.39, 0, 0.5, 0.99);
        caster.callActiveSkill();
        assert.equal(hits.length, 3);
        assert(enemies.every(enemy => enemy.State.confusion.rounds === 0));
    }
    {
        const { caster, low, high, enemies, hits } = setup();
        low.Arms = high.Arms = 0;
        roll(0.39);
        caster.callActiveSkill();
        assert.deepEqual(hits.map(hit => hit.type), [2, 2]);
        assert(enemies.every(enemy => enemy.State.confusion.rounds === 0));
    }
    originalLog('司马昭与怀德畏威的属性、伤害来源、谋略成长、发动率及混乱条件验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
