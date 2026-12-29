import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const random = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { treasureSpecs, treasureEvaluationVariants } = await vite.ssrLoadModule('/src/battle/treasures.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const spec = treasureSpecs.zhangri;
    assert.ok(existsSync('public/assets/treasure/zhangri.png'));
    assert.deepEqual([spec.name, spec.firstName, spec.secondName, spec.fixedName], ['障日', '坚忍', '不移', '阵舞']);
    assert.deepEqual(spec.forgeOptions.map(f => f.name), ['稳固', '机敏', '不屈', '济世', '威势', '艮止', '惑言']);
    const variants = treasureEvaluationVariants().filter(t => t.id === 'zhangri');
    for (const forge of spec.forgeOptions) {
        assert.deepEqual(variants.filter(t => t.forge === forge.id).map(t => [t.jianren, t.buyi]), [[11, 1], [6, 6]]);
    }

    const records = [];
    const manager = {
        Round: 1, Over: false, Stats: { blue: {}, red: {} }, SortSpdHeros: [], addStat() {},
        BlueTeam: { hero: [] }, RedTeam: { hero: [] },
        Record: { Records: records, pushRecord() { records.push({}); }, pushActionRecord() { records.push({}); } }
    };
    const make = (id, forge, camp = 'blue') => new BattleHero({
        id, level: 50, up: 0, arms: 10000, extraAttrsAlloc: {}, equipskill: [],
        treasure: variants.find(t => t.forge === forge && t.jianren === 6)
    }, camp, manager, 100);
    const ally = make(1021);
    const enemy = () => make(1016, null, 'red');
    const owner = make(1032, 'jimin');
    const main = owner.Skills[owner.Skill];
    const other = make(1031, 'jimin');
    const otherMain = other.Skills[other.Skill];
    const target = enemy();
    const hit = (victim, attacker, type, skill = null) => {
        const start = records.length;
        victim.beHurt(attacker, { type, rate: 50 }, skill);
        return records.slice(start).find(r => r.damageModifiers).damageModifiers.entries;
    };
    const value = (entries, name) => entries.find(e => e.name === '障日·' + name)?.value;
    const defense = (type, skill, victim = owner) => {
        const info = { type, rate: 100 };
        getDamageAddition(target, victim, info, skill);
        return info.damageModifiers.entries.filter(e => e.name.startsWith('障日')).map(e => e.value);
    };
    const base = make(1031);
    base.Treasure = { id: 'zhangri', jianren: 1, buyi: 1 };
    assert.deepEqual(defense(1, main, base), [-1, -2]);
    base.Treasure = variants.find(t => t.jianren === 11 && t.forge === 'jimin');
    assert.deepEqual(defense(1, main, base), [-11, -2]);
    assert.deepEqual(defense(1, main), [-6, -12]);
    assert.deepEqual(defense(2, main), [-6]);
    assert.deepEqual(defense(1, null), [-12]);
    assert.deepEqual(defense(3, otherMain), [-6, -12]);
    assert.deepEqual(defense(4, { type: 1 }), []);

    // 张春华施加犹豫后，其他武将的直接、持续和已预存的指挥伤害均在命中时判断。
    const snapshot = { type: 4, commandSnapshot: true, troopBaseDamage: 0,
        strategyDamageBeforeModifiers: 100, damageModifiers: { total: 0, entries: [] } };
    const tick = () => target.beHurt(ally, snapshot, { type: 1 }, 100);
    assert.equal(tick(), 100);
    owner.getTarget = () => [target];
    assert.ok(main.callskill(owner, 100));
    assert.equal(tick(), 124);
    for (const type of [1, 2, 3, 4]) {
        const entries = hit(target, ally, type);
        assert.equal(value(entries, '阵舞'), 24);
        assert.equal(entries.find(e => e.name === '障日·阵舞').hero, '张春华');
    }
    target.applyControl('rage', 1, main.id, owner);
    assert.equal(tick(), 124);
    target.clearStateRounds();
    manager.Round++;
    target.clearStateRounds();
    assert.equal(target.State.rage.rounds, 0);
    assert.equal(tick(), 124);
    manager.Round++;
    assert.equal(tick(), 124);
    target.clearStateRounds();
    assert.equal(tick(), 100);
    assert.ok(target.applyControl('activeLimit', 1, main, owner));
    assert.equal(target.beHurt(ally, { type: 3, troopBaseDamage: 0 }, main, 100), 124);
    target.clearActiveDebuffs(main);
    assert.equal(tick(), 100);

    // 免疫、冲突、男性主战法、女性非主战法、未装备时均不触发。
    manager.Round = 1;
    target.Storage.strategyCampInsight = true;
    assert.equal(target.applyControl('rage', 1, main, owner), null);
    assert.equal(tick(), 100);
    target.Storage.strategyCampInsight = false;
    assert.ok(target.applyControl('rage', 1, otherMain, other));
    const blocked = make(1032, 'huoyan');
    assert.equal(target.applyControl('rage', 2, main, blocked), null);
    assert.equal(blocked.Storage.qianjunHuoyanCount || 0, 0);
    assert.ok(target.applyControl('confusion', 1, otherMain, owner));
    assert.ok(target.applyControl('activeLimit', 1, main, make(1032)));
    assert.equal(tick(), 100);

    // 锦车持节只有暴走分支提供阵舞，回合末解除即停止增伤。
    const feng = make(1023, 'jishi');
    const foe = enemy();
    manager.BlueTeam.hero = [feng, ally];
    manager.RedTeam.hero = [foe];
    feng.Skills[feng.Skill].callskill(feng);
    feng.Attrs.int = 280;
    Math.random = () => 0;
    feng.callHook('回合开始时');
    assert.equal(value(hit(foe, ally, 1), '阵舞'), undefined);
    feng.callHook('回合结束时');
    foe.callHook('回合结束时');
    manager.Round++;
    Math.random = () => 0.999;
    feng.callHook('回合开始时');
    assert.ok(foe.isRage());
    assert.equal(value(hit(foe, ally, 2), '阵舞'), 24);
    ally.HurtArms = 500;
    ally.Arms -= 500;
    feng.callHook('回合结束时');
    foe.callHook('回合结束时');
    assert.equal(value(hit(foe, ally, 2), '阵舞'), undefined);
    assert.equal(value(hit(ally, foe, 1), '济世'), -15);
    assert.equal(value(hit(ally, foe, 1), '济世'), undefined);

    assert.equal(owner.getTreasureMainRateBonus(main), 9);
    assert.equal(owner.getTreasureMainRateBonus(otherMain), 0);
    const plain = make(1032);
    assert.equal(make(1032, 'wengu').Attrs.def, Math.round(plain.Attrs.def * 120) / 100);
    const genzhi = make(1032, 'genzhi');
    assert.equal(genzhi.Attrs.int, plain.Attrs.int + 30);
    genzhi.getTarget = () => assert.fail('艮止不应发动普通攻击');
    genzhi.callAttack();
    const resistant = make(1032, 'buqu');
    assert.equal(value(hit(resistant, foe, 1), '不屈'), undefined);
    assert.equal(value(hit(resistant, foe, 1), '不屈'), -9);
    assert.equal(value(hit(make(1002, 'weishi'), plain, 2), '威势'), -20);
    const extended = make(1032, 'huoyan');
    assert.equal(foe.applyControl('activeLimit', 1, main, extended).rounds, 2);
    assert.equal(value(hit(foe, ally, 1), '阵舞'), 24);
    console.log('PASS 障日 · 坚忍/不移、阵舞触发与解除、七种锻造和14种评测组合');
} finally {
    Math.random = random;
    await vite.close();
}
