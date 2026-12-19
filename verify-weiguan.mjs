import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
const originalRandom = Math.random;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { clacInteDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = __HEROS__.find(item => item.name === '卫瓘');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [6, 2, 5, 30, 2]);
    assert.deepEqual(hero.attrs, { atk: 88, def: 84, int: 85, spd: 52, des: 15 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.62, def: 1.55, int: 1.57, spd: 0.78, des: 1.35 });
    assert.deepEqual([skill.name, skill.type, skill.level, skill.limit, skill.study], ['持节镇西', 1, 'A', 5, false]);
    assert.equal(__HEROS__.filter(item => item.id === hero.id).length, 1);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const createHero = (id, camp) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    Math.random = () => 0.5;
    console.log = () => {};
    for (const [intelligence, expected] of [[80, 22], [146, 32], [200, 40], [250, 48], [300, 55]]) {
        const caster = createHero(hero.id, 'blue');
        const ally = createHero(1030, 'blue');
        const other = createHero(1045, 'blue');
        const enemy = createHero(1016, 'red');
        manager.BlueTeam = { hero: [ally, caster, other] };
        manager.RedTeam = { hero: [enemy] };
        Object.assign(caster.Attrs, { atk: 80, def: 300, int: intelligence });
        const original = { ...ally.Attrs };
        const originalEnemy = { ...enemy.Attrs };
        const effect = () => ally.Storage.chijieZhenxi.stacks;
        manager.Round = 0;
        caster.callCommandSkill();
        assert.equal(caster.Storage.chijieZhenxi, undefined);
        assert.equal(enemy.Storage.chijieZhenxi, undefined);
        assert(other.Storage.chijieZhenxi);

        // 指挥阶段预计算的伤害先获得谋略，正式回合再独立叠层。
        const info = { type: 2, rate: 120 };
        const damage = clacInteDamage(ally, enemy, info, skill);
        assert.equal(effect().int, 1);
        assert.equal(ally.Attrs.int, Number((original.int + expected).toFixed(2)));
        manager.Round = 1;
        ally.callHook('速度排序前');
        assert.equal(effect().int, 0);
        enemy.beHurtByNum(ally, info, skill, damage);
        assert.equal(effect().int, 1);
        const hit = (source, target, type) => {
            target.Arms = 10000;
            target.beHurt(source, { type, rate: 100 });
            return 10000 - target.Arms;
        };
        for (let i = 0; i < 5; i++) {
            assert(hit(ally, enemy, 1) > 0);
            assert(hit(ally, enemy, 2) > 0);
            assert(hit(enemy, ally, 1) > 0);
        }
        assert.deepEqual(effect(), { atk: 4, int: 4, def: 4 });
        assert.deepEqual([ally.Attrs.atk, ally.Attrs.int, ally.Attrs.def],
            [original.atk + 88, original.int + expected * 4, original.def + 220].map(value => Number(value.toFixed(2))));
        assert.deepEqual(other.Storage.chijieZhenxi.stacks, { atk: 0, int: 0, def: 0 });
        assert.deepEqual(enemy.Attrs, originalEnemy);

        ally.Attrs.def += 5;
        manager.Round = 2;
        ally.callHook('速度排序前');
        assert.deepEqual(ally.Attrs, { ...original, def: original.def + 5 });
        ally.Storage.jiuxiHuanglongEvades = 1;
        assert.equal(hit(enemy, ally, 1), 0);
        assert.equal(effect().def, 0);
        const protectedDamage = hit(enemy, ally, 1);
        assert.equal(effect().def, 1);
        ally.callHook('速度排序前');
        delete ally.Storage.chijieZhenxi;
        assert(protectedDamage < hit(enemy, ally, 1));
    }
    for (const weiFirst of [true, false]) {
        manager.Round = 0;
        const wei = createHero(hero.id, 'blue');
        const yueying = createHero(1058, 'blue');
        const enemy = createHero(1003, 'red');
        manager.BlueTeam = { hero: [yueying, wei] };
        manager.RedTeam = { hero: [enemy] };
        const initial = yueying.Attrs.int;
        for (const unit of weiFirst ? [wei, yueying] : [yueying, wei]) unit.callCommandSkill();
        const stacks = yueying.Storage.chijieZhenxi.stacks;
        assert.equal(stacks.int, weiFirst ? 3 : 0, '仅先发动的持节镇西参与匠心不竭预计算');
        for (manager.Round = 1; manager.Round <= 8; manager.Round++) {
            yueying.callHook('速度排序前');
            enemy.Arms = 10000;
            enemy.triggerContinuousDamage();
            assert(enemy.Arms < 10000);
            assert.equal(stacks.int, 0, '匠心不竭正式回合结算不叠谋略');
            assert.equal(yueying.Attrs.int, initial);
            enemy.beHurt(yueying, { type: 2, rate: 100 });
            assert.equal(stacks.int, 1, '黄月英其他策略攻击仍能叠谋略');
        }
    }
    originalLog('卫瓘属性、加成来源、匠心不竭指挥快照、三类叠层和回合清理验证通过');
} finally {
    console.log = originalLog;
    Math.random = originalRandom;
    await vite.close();
}
