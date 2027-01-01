import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
try {
    const load = name => vite.ssrLoadModule('/src/battle/' + name + '.js');
    const { BattleHero } = await load('battleHero');
    const { Record } = await load('record');
    const { clacInteDamage } = await load('battleCalcFunc');
    const { withBattleRuntime } = await load('runtime');
    const { regularHeroes } = await load('heros');
    const { armyTypesForHero } = await load('armys');

    // 每组只给受测武将携带健卒。固定孟获防御，使自身减伤30%，特殊兵种友军减伤15%。
    function setup(allyId, troops = {}) {
        const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const unit = (id, camp, equipped, options = {}) => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: [equipped ? 1069 : 0, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, ...options
        }, camp, manager, 100);
        const meng = unit(1331, 'blue', !allyId);
        const target = allyId ? unit(allyId, 'blue', true, troops) : meng;
        const enemy = unit(1022, 'red', false);
        manager.BlueTeam = { hero: allyId ? [target, meng] : [meng] };
        manager.RedTeam = { hero: [enemy] };
        meng.Attrs.def = 80;
        if (allyId) target.callPassiveSkill();
        meng.callPassiveSkill();
        manager.Round = 1;
        return { manager, target, enemy };
    }

    function strike({ manager, target, enemy }, info, expected, { cached, triggered = true } = {}) {
        const start = manager.Record.Records.length;
        const before = target.Arms;
        withBattleRuntime(() => triggered ? 0 : 0.999, null, () => target.beHurtByNum(enemy, info, null, cached));
        const events = manager.Record.Records.slice(start);
        const hit = events.find(r => r.hero1 === target && r.damageModifiers);
        const reductions = hit.damageModifiers.entries.filter(e => ['蛮王御众', '健卒不殆'].includes(e.name));
        const protectedByMeng = expected !== -50;
        assert.deepEqual(reductions.map(e => [e.name, e.value]), [[protectedByMeng ? '蛮王御众' : '健卒不殆', expected]]);
        assert.equal(events.filter(r => r.hero1 === target && /冲突.*蛮王御众.*健卒不殆.*无效/.test(r.msg)).length,
            Number(triggered && protectedByMeng));
        assert.ok(before > target.Arms);
        return { events, loss: before - target.Arms };
    }

    withBattleRuntime(() => 0, null, () => {
        const own = setup();
        const before = own.enemy.Arms;
        const { events } = strike(own, { type: 1, rate: 100, isBasicAttack: true }, -30);
        assert.equal(events.filter(r => r.hero1 === own.target && /【健卒不殆】反击/.test(r.msg)).length, 1);
        assert.ok(own.enemy.Arms < before, '减伤冲突不影响健卒反击');
        const strategy = strike(own, { type: 2, rate: 100 }, -30);
        const missed = strike(own, { type: 2, rate: 100 }, -30, { triggered: false });
        assert.equal(strategy.loss, missed.loss, '健卒判定成功或失败，都只受蛮王御众减伤');
        own.manager.Round = 4;
        own.target.clearStateRounds();
        strike(own, { type: 4, rate: 100, kind: '燃烧' }, -30);

        for (const [id, troops] of [[1273, { infantryType: 'tribal' }], [1273, { infantryType: 'rattan' }],
            [1050, { cavalryType: 'elephant' }]]) {
            const hero = regularHeroes.find(h => h.id === id);
            assert.ok(armyTypesForHero(hero, 40).some(t => t.id === (troops.infantryType ?? troops.cavalryType)));
            const ally = setup(id, troops);
            const { target, manager } = ally;
            assert.equal(target.Storage.manwangReduction?.value, -15);
            strike(ally, { type: 1, rate: 100 }, -15);
            manager.Round = 2;
            target.clearStateRounds();
            strike(ally, { type: 2, rate: 100 }, -15);
            manager.Round = 3;
            target.clearStateRounds();
            strike(ally, { type: 3, rate: 100 }, -15);
            manager.Round = 4;
            strike(ally, { type: 4, rate: 100, kind: '燃烧' }, -15);
            target.clearStateRounds();
            strike(ally, { type: 2, rate: 100 }, -50);
        }

        const ordinary = setup(1009);
        assert.equal(ordinary.target.Storage.manwangReduction, undefined);
        strike(ordinary, { type: 2, rate: 100 }, -50);

        // 隔离已经部分生效的蛮王御众，只有同类伤害的减伤才冲突。
        for (const physical of [true, false]) {
            const partial = setup();
            partial.target.Storage.manwangReduction.reductionScope = {
                beAttackDamageSub: physical, beInteDamageSub: !physical
            };
            strike(partial, { type: 1, rate: 100 }, physical ? -30 : -50);
            strike(partial, { type: 2, rate: 100 }, physical ? -50 : -30);
        }

        // 指挥阶段预先计算的策略伤害在实际命中时只应扣除一份被动减伤。
        const cached = setup();
        cached.manager.Round = 0;
        const info = { type: 2, rate: 215, commandSnapshot: true, passiveReductionOnly: true };
        const damage = clacInteDamage(cached.enemy, cached.target, info, null);
        cached.manager.Round = 3;
        const { loss } = strike(cached, info, -30, { cached: damage });
        assert.equal(loss, Math.round(info.troopBaseDamage + info.strategyDamageBeforeModifiers * 0.7));
    });
    console.log('蛮王御众与健卒不殆减伤冲突、反击、友军时限与指挥伤害快照验证通过');
} finally {
    await vite.close();
}
