import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const originalLog = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const config = id => ({ id, level: 40, up: 0, arms: 10000, equipskill: [],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    const source = new BattleHero(config(1058), 'blue', manager, 100);
    const enemies = Array.from({ length: 3 }, () => new BattleHero(config(1003), 'red', manager, 100));
    manager.BlueTeam = { hero: [source] };
    manager.RedTeam = { hero: enemies };
    const [early, late, passive] = enemies;
    const amplifier = __SKILLS__.find(skill => skill.name === '神兵天降');
    source.Attrs.int = 150;
    early.addState('beInteDamageAdd', 30, 3, amplifier, source);
    console.log = () => {};
    source.callCommandSkill();
    late.addState('beInteDamageAdd', 30, 3, amplifier, source);
    for (const enemy of enemies) {
        assert.deepEqual(enemy.Storage.scheduledCommandDamage.map(effect => effect.info.rate), [41, 49.75, 54.5]);
        assert.deepEqual(Object.keys(enemy.State.continuousDamage), [], '持续状态在起始回合才出现');
        enemy.Storage.evadeNextDamage = true;
    }
    source.Arms = 0;
    source.Attrs.int = 0;
    const losses = (enemy) => {
        const before = enemy.Arms;
        enemy.triggerContinuousDamage();
        return before - enemy.Arms;
    };
    const ticks = (enemy) => manager.Record.Records.filter(record =>
        record.hero1 === enemy && record.msg?.startsWith('受到【匠心不竭】') && record.damageModifiers);

    manager.Round = 1;
    const earlyLoss = losses(early);
    const baseLoss = losses(late);
    assert(earlyLoss > baseLoss && baseLoss > 0, '只有先于匠心不竭的指挥增伤进入快照，施法者阵亡后照常结算');
    assert.equal(losses(passive), baseLoss);
    assert.equal(late.Storage.evadeNextDamage, true, '伤害无视且不消耗规避');
    late.delState('beInteDamageAdd', amplifier);
    early.delState('beInteDamageAdd', amplifier);
    manager.Round = 2;
    late.addState('beInteDamageSub', 90, 1, { id: 9001, name: '回合内主动减伤', type: 2 }, late);
    late.Storage.xpLuxunBirui = [{ source: late, reduction: 90 }];
    source.Storage.qiqinAllDamageSub = { round: 2, value: 9999, source: late };
    passive.addState('beInteDamageSub', 40, 1, { id: 9002, name: '回合内被动减伤', type: 4 }, passive);
    assert.equal(losses(early), earlyLoss, '指挥增伤消失后仍保留快照');
    assert.equal(losses(late), baseLoss, '主动和指挥回合内效果不改变快照');
    assert.equal(late.Storage.xpLuxunBirui.length, 1, '没有消耗未生效的避锐');
    assert(losses(passive) < baseLoss, '回合内被动减伤生效');
    assert(ticks(passive).at(-1).damageModifiers.entries.some(entry => entry.name === '回合内被动减伤'));

    for (const [round, count] of [[3, 2], [4, 2], [5, 3], [8, 3]]) {
        manager.Round = round;
        const previousTicks = ticks(late).length;
        assert(losses(late) > baseLoss);
        assert.equal(ticks(late).length - previousTicks, count);
    }

    const battle = new BattleManger({ blue: { morale: 100, heros: [config(1058)] },
        red: { morale: 100, heros: [config(1003)] } });
    assert(battle.Stats.blue['1:1140'].damage > 0, '正式战斗通过主战法入口记录伤害');
    originalLog('黄月英三段伤害、指挥阶段锁定、被动例外及战报结算验证通过');

    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const named = name => __SKILLS__.find(skill => skill.name === name);
    // 两个战法走各自真实的施加和受伤入口，比较同一武将转兵前后的兵损。
    function resolve(id, { cloak = false, early = false, late = false, dynamic = false, jianzu = false,
        roll = 0, arms = 10000 } = {}) {
        const m = { Round: 0, Over: false, CollectRecords: true, Stats: { blue: {}, red: {} },
            addStat: BattleManger.prototype.addStat };
        m.Record = new Record(m);
        const caster = new BattleHero(config(id), 'blue', m, 100);
        caster.Index = 1;
        const target = new BattleHero({ ...config(1022), infantryType: cloak ? 'white-cloak' : 'basic',
            equipskill: jianzu ? [1069, 0] : [] }, 'red', m, 100);
        const sima = new BattleHero(config(1041), 'red', m, 100);
        sima.Attrs.int = 260;
        m.BlueTeam = { hero: [caster] };
        m.RedTeam = { hero: [target, sima] };
        target.callPassiveSkill();
        if (early) sima.callCommandSkill();
        caster.callCommandSkill();
        if (late) sima.callCommandSkill();
        target.Arms = arms;
        if (dynamic) {
            target.Storage.ironCampFirstDamageImmunity = true;
            target.Storage.jiuxiHuanglongEvades = 2;
            target.Storage.peachGardenStacks = 8;
            target.Storage.taoyuanStrategyReduction = { round: 3, remaining: 2 };
            target.Storage.panzhenProtection = { round: 3, strategyUsed: false };
            target.Storage.jixianFront = { round: 3, used: false };
            target.Storage.xpLuxunBirui = [{ source: target, reduction: 90 }];
            target.addState('beInteDamageSub', 70, 2, { name: '主动减伤', type: 2 }, target);
            caster.Storage.qiqinAllDamageSub = { round: 3, value: 9999, source: target };
            caster.addState('inteDamageSub', 90, 3, named('母仪浮梦'), target);
            caster.addState('inteDamageAdd', 80, 3, named('大赏三军'), caster);
        }
        const start = m.Record.Records.length;
        withBattleRuntime(() => roll, null, () => {
            for (m.Round = 1; m.Round <= 5; m.Round++) {
                target.triggerContinuousDamage();
                target.callHook('行动时');
            }
        });
        const hits = m.Record.Records.slice(start).filter(r => r.damageModifiers);
        assert.equal(hits.length, id === 1009 ? 1 : 9);
        const loss = arms - target.Arms;
        assert.equal(m.Stats.blue['1:' + caster.Skill].damage, loss);
        assert.equal(hits.reduce((sum, r) => sum + Number(r.msg.match(/损失了?\s*(\d+)/)[1]), 0), loss);
        if (dynamic) {
            assert.equal(target.Storage.ironCampFirstDamageImmunity, true);
            assert.equal(target.Storage.jiuxiHuanglongEvades, 2);
            assert.equal(target.Storage.taoyuanStrategyReduction.remaining, 2);
            assert.equal(target.Storage.panzhenProtection.strategyUsed, false);
            assert.equal(target.Storage.jixianFront.used, false);
            assert.equal(target.Storage.xpLuxunBirui.length, 1);
            assert.ok(!target.Storage.whiteCloakFirstHitTaken);
            target.beHurt(caster, { type: 1, rate: 100 });
            assert.equal(target.Storage.ironCampFirstDamageImmunity, false, '首次免疫可留给普通伤害');
        }
        if (cloak && !dynamic) {
            assert.ok(!target.Storage.whiteCloakFirstHitTaken);
            target.beHurt(caster, { type: 2, rate: 100 });
            assert.ok(target.Storage.whiteCloakFirstHitTaken, '首次减伤可留给后续的普通策略攻击');
        }
        return { loss, modifiers: hits.map(r => r.damageModifiers) };
    }
    for (const id of [1009, 1058]) {
        const base = resolve(id);
        assert.deepEqual(resolve(id, { cloak: true }), base);
        assert.deepEqual(resolve(id, { cloak: true, late: true, dynamic: true }), base);
        const reduced = resolve(id, { early: true });
        assert.ok(reduced.loss < base.loss);
        assert.ok(reduced.modifiers.every(m => m.entries.some(e => e.name === '谋议宏图' && e.value === -60)));
        assert.deepEqual(resolve(id, { early: true, cloak: true, dynamic: true }), reduced);
        const passive = resolve(id, { jianzu: true });
        assert.ok(passive.loss < base.loss && passive.loss > 0);
        assert.ok(passive.modifiers.every(m => m.entries.some(e => e.name === '健卒不殆' && e.value === -50)));
        assert.deepEqual(resolve(id, { jianzu: true, roll: 0.99 }), base);
    }
    assert.equal(resolve(1009, { arms: 27 }).loss, 27, '白衣战报和统计只记录剩余兵力');
    const lethal = withBattleRuntime(() => 0.95, null, () => new BattleManger({
        blue: { morale: 100, heros: [config(1009)] },
        red: { morale: 100, heros: [config(1015), { ...config(1032), arms: 27 }] }
    }, { strictErrors: true }));
    const fallen = lethal.RedTeam.hero[1];
    const records = lethal.Record.Records;
    const killed = records.findIndex(r => r.hero2 === fallen && r.predicate?.includes('白衣渡江') &&
        r.msg === '损失了27兵力(0)');
    assert.ok(killed >= 0, '白衣在第3回合行动时击杀张春华');
    assert.ok(!records.slice(killed + 1).some(r => r.hero1 === fallen && /强势|发动普通攻击/.test(r.msg)),
        '被白衣击杀后不能再发动主动战法或普攻');
    originalLog('白衣、匠心的指挥顺序、健卒、白衣死士、铁壁营、回合内减伤次数和实损验证通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
