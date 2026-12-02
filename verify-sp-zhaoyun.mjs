import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { clacAttackDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = __HEROS__.find(item => item.name === 'SP赵云');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [1, 2, 5, 35, 3]);
    assert.deepEqual(hero.attrs, { atk: 101, def: 92, int: 78, spd: 65, des: 13 });
    assert.deepEqual(hero.attrs_grow, { atk: 2.27, def: 2.23, int: 1.12, spd: 1.14, des: 1.38 });
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.rate, skill.ready, skill.study],
        ['银龙孤胆', 'A', 2, 5, 40, true, false]);
    assert.equal(__HEROS__.filter(item => item.id === hero.id).length, 1);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    const caster = unit(hero.id, 'blue');
    const rear = unit(1016, 'red');
    const middle = unit(1045, 'red');
    const front = unit(1022, 'red');
    manager.BlueTeam = { hero: [caster, unit(1030, 'blue'), unit(1009, 'blue')] };
    manager.RedTeam = { hero: [rear, middle, front] };
    const hits = [];
    const originalHurt = rear.beHurt.bind(rear);
    for (const target of manager.RedTeam.hero) {
        target.beHurt = (source, info, tactic) => {
            assert.equal(source, caster);
            assert.equal(tactic.id, skill.id);
            hits.push([target, info.type, info.rate, info.isBasicAttack]);
            if (target === middle) target.Arms = 0;
        };
    }
    console.log = () => {};
    let roll = 0;
    Math.random = () => ++roll === 100 ? 0.4 : 0.99999;
    caster.callActiveSkill();
    assert.equal(caster.IN_READY_SKILL.length, 0);
    roll = 0;
    Math.random = () => ++roll === 100 ? 0.39 : 0.99999;
    caster.callActiveSkill();
    assert.equal(caster.IN_READY_SKILL[0].round, 1);
    assert.equal(hits.length, 0);

    manager.Round = 2;
    const picks = [0, 0.5, 0.99, 0, 0.99, 0, 0.99];
    Math.random = () => picks.shift();
    caster.callActiveSkill();
    assert.deepEqual(hits, [
        [front, 1, 80], [middle, 1, 87], [rear, 1, 94], [front, 1, 101],
        [rear, 1, 108], [front, 1, 115], [rear, 1, 122]
    ].map(hit => [...hit, undefined]));
    assert.equal(picks.length, 0);
    assert(caster.canAddReadySkill(caster.Skills[skill.id]));

    front.Arms = 0;
    rear.beHurt = originalHurt;
    caster.addState('attackDamageAdd', 30, 2, __SKILLS__.find(item => item.name === '大赏三军'), caster);
    Math.random = () => 0.5;
    const rates = [80, 87, 94, 101, 108, 115, 122];
    const rawDamage = rates.map(rate => clacAttackDamage(caster, rear, { type: 1, rate }, skill));
    const before = rear.Arms;
    const start = manager.Record.Records.length;
    assert.equal(skill.callskill(caster, 0, true), true);
    assert.equal(before - rear.Arms, rawDamage.reduce((total, amount) => total + amount, 0));
    const breakdown = manager.Record.Records.slice(start).filter(record => record.damageModifiers);
    assert.equal(breakdown.length, 7);
    assert(breakdown.every(record => record.damageModifiers.total === breakdown[0].damageModifiers.total &&
        !record.damageModifiers.entries.some(entry => entry.name === skill.name)));
    originalLog('SP赵云属性、银龙孤胆准备、七次独立选敌及伤害率递增验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
