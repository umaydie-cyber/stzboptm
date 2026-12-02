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
    const hero = __HEROS__.find(item => item.name === '司马师');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [6, 3, 5, 30, 2]);
    assert.deepEqual(hero.attrs, { atk: 78, def: 90, int: 94, spd: 85, des: 5 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.17, def: 1.66, int: 2.22, spd: 1.42, des: 0.45 });
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.study], ['运筹决胜', 'S', 1, 5, false]);
    assert.equal(__HEROS__.filter(item => item.id === hero.id).length, 1);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const active = __SKILLS__.find(item => item.name === '道行险阻');
    const unit = (id, camp, choice = {}) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, ...choice
    }, camp, manager, 100);
    const caster = unit(hero.id, 'blue', { equipskill: [active.id, 0] });
    const elephant = unit(1050, 'red', { cavalryType: 'elephant' });
    const confused = unit(1022, 'red');
    const front = unit(1030, 'red');
    const ally = unit(1053, 'blue');
    manager.BlueTeam = { hero: [caster, ally] };
    manager.RedTeam = { hero: [confused, front, elephant] };
    const hits = [];
    for (const target of [confused, front, elephant, ally]) {
        target.beHurt = (source, info, tactic) => {
            assert.equal(source, caster);
            assert.equal(tactic.id, skill.id);
            assert.equal(info.type, 2);
            hits.push([target.Name, info.rate]);
        };
    }
    console.log = () => {};
    caster.callCommandSkill();
    manager.Round = 1;
    confused.State.confusion = { rounds: 1, from: { skill: active, hero: caster } };
    elephant.State.confusion = { rounds: 1, from: { skill: active, hero: caster } };
    ally.State.confusion = { rounds: 1, from: { skill: active, hero: caster } };
    confused.IN_READY_SKILL = [{ round: 1 }];

    const roll = value => [...Array(99).fill(0.99999), value];
    const randomize = values => { Math.random = () => values.shift() ?? 0.99999; };
    Math.random = () => { throw new Error('追击战法不应触发判定'); };
    caster.callHook('尝试发动战法前', { type: 3 });
    caster.Attrs.int = 200;
    randomize([...roll(0.29), 0, ...roll(0.49)]);
    caster.callActiveSkill();
    assert.deepEqual(hits, [[confused.Name, 410.2], [front.Name, 410.2]]);
    assert.equal(front.State.rage.rounds, 1);
    assert.equal(elephant.State.rage.rounds, 0);
    assert.equal(confused.IN_READY_SKILL.length, 1);
    assert.equal(front.Storage.daoxing, undefined, '主动战法随机失败时，运筹决胜仍可触发');

    front.State.rage.rounds = 0;
    hits.length = 0;
    randomize([...roll(0.29), 0, ...roll(0.5)]);
    caster.callHook('尝试发动战法前', active);
    assert.equal(front.State.rage.rounds, 1);
    assert.deepEqual(hits, []);
    front.State.rage.rounds = 0;
    for (const [int, expected] of [[80, 220], [150, 330.95], [200, 410.2], [215, 433.975], [250, 489.45], [300, 568.7]]) {
        caster.Attrs.int = int;
        hits.length = 0;
        randomize([...roll(0.30), ...roll(0.49)]);
        caster.callHook('尝试发动战法前', active);
        assert.equal(front.State.rage.rounds, 0);
        assert.equal(hits.length, 1);
        assert.equal(hits[0][0], confused.Name);
        assert(Math.abs(hits[0][1] - expected) < 1e-9);
    }
    caster.Morale = 150;
    randomize([...roll(0.35), 0, ...roll(0.50)]);
    caster.callHook('尝试发动战法前', active);
    assert.equal(front.State.rage.rounds, 1);
    originalLog('司马师属性、主动尝试的独立判定、免疫、士气和谋略倍率验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
