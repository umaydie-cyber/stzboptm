import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '道行险阻');
    const cleanse = __SKILLS__.find(item => item.name === '敛众定气');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.target, skill.rate, skill.study],
        ['A', 2, 4, 1, 40, true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const hero = (id, camp, equipped = 0) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [equipped, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    const caster = hero(1030, 'blue', skill.id);
    const target = hero(1009, 'red');
    const front = hero(1040, 'red');
    const back = hero(1016, 'red');
    manager.BlueTeam = { hero: [caster, hero(1022, 'blue'), hero(1020, 'blue')] };
    manager.RedTeam = { hero: [back, target, front] };
    Object.assign(caster.Attrs, { atk: 150, int: 200 });
    Object.assign(target.Attrs, { def: 200, int: 220 });
    console.log = () => {};

    let roll = 0;
    Math.random = () => ++roll === 100 ? 0.40 : 0.99999;
    caster.callActiveSkill();
    assert.deepEqual([target.Attrs.def, target.Attrs.int], [200, 220]);
    const armCast = () => {
        roll = 0;
        Math.random = () => ++roll === 100 ? 0.39 : (roll <= 100 ? 0.99999 : 0.99);
        caster.callActiveSkill();
    };
    armCast();
    assert.deepEqual([target.Attrs.def, target.Attrs.int, target.Arms], [129, 134, 10000]);
    assert.equal(back.Storage.daoxing, undefined);
    assert.equal(front.Storage.daoxing, undefined);
    armCast();
    assert.deepEqual([target.Attrs.def, target.Attrs.int], [129, 134]);

    const hits = [];
    const beHurt = target.beHurt.bind(target);
    target.beHurt = (source, info, from) => {
        hits.push([info.type, info.rate, info.isBasicAttack, target.Attrs.def, target.Attrs.int]);
        beHurt(source, info, from);
    };
    manager.Round = 2;
    caster.Attrs.int = 80;
    target.callHook('行动前');
    assert.deepEqual(hits, [[2, 339, undefined, 129, 134], [1, 150, undefined, 129, 134]]);
    assert(target.Arms < 10000);
    assert.deepEqual([target.Attrs.def, target.Attrs.int], [129, 134]);
    target.Attrs.def += 5;
    manager.Round = 3;
    target.callHook('行动前');
    assert.deepEqual([target.Attrs.def, target.Attrs.int], [205, 220]);
    assert.equal(hits.length, 2);

    armCast();
    assert.deepEqual([target.Attrs.def, target.Attrs.int], [134, 170]);
    const command = __SKILLS__.find(item => item.name === '白衣渡江');
    let commandRan = false;
    target.addHook('行动前', command.name, () => { commandRan = true; }, command, back, 'debuff');
    assert.equal(target.clearActiveDebuffs(cleanse), 1);
    assert.deepEqual([target.Attrs.def, target.Attrs.int], [205, 220]);
    target.callHook('行动前');
    assert.equal(hits.length, 2);
    assert(commandRan);
    assert.equal(target.Storage.daoxing, undefined);
    originalLog('道行险阻发动率、双属性削弱、延迟双伤害和主动净化验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
