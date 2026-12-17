import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { validateBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const { WHITE_CLOAK_INFANTRY, ZHONGYUAN_INFANTRY } = await vite.ssrLoadModule('/src/battle/infantryTypes.js');
    const { armyEvaluationVariants } = await vite.ssrLoadModule('/src/battle/armyEvaluation.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { sameRosterAndSpeed } = await vite.ssrLoadModule('/src/battle/environmentScore.js');
    const manager = { Round: 1 };
    const unit = (arm, infantryType = 'basic') => ({
        Name: '测试武将', BisicArm: arm, InfantryType: infantryType,
        Storage: {}, State: {}, Manger: manager, getDamageStateValue: () => 0
    });
    const entries = (attacker, target, skill = null) => {
        const info = { type: 1 };
        getDamageAddition(attacker, target, info, skill);
        return info.damageModifiers.entries;
    };
    const has = (list, name, value) => list.some(e => e.name === name && e.value === value);
    assert(has(entries(unit(3), unit(2, 'pike')), '长枪兵克制', -30));
    assert(has(entries(unit(2, 'pike'), unit(1)), '长枪兵克制', -30));
    assert(!entries(unit(2, 'pike'), unit(2)).some(e => e.name === '兵种相克'));
    assert(has(entries(unit(2, 'pike'), unit(3)), '长枪兵', 8));
    assert(has(entries(unit(2, 'tribal'), unit(3)), '蛮兵', 18));
    assert(has(entries(unit(3), unit(2, 'guard')), '禁卫', -6));
    assert(has(entries(unit(3), unit(2, 'guard'), { type: 3 }), '禁卫·追击防护', -20));
    const heavy = unit(2, 'heavy');
    assert(has(entries(unit(3), heavy, { type: 2 }), '重步兵', -12));
    heavy.Storage.heavyInfantryActions = 2;
    assert(has(entries(unit(3), heavy, { type: 2 }), '重步兵', -28));

    const foot = __HEROS__.find(h => h.army === 2);
    const bow = __HEROS__.find(h => h.army === 1);
    const hero = id => ({ id, level: 40, up: 5, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    const build = { morale: 100, generalPlatformLevel: 10,
        fourCampLevels: { swift: 10, iron: 10, strategy: 10, martial: 10 },
        heros: [hero(foot.id), hero(bow.id), hero(foot.id)] };
    build.heros[0].infantryType = 'heavy';
    assert.equal(validateBuild(build).heros[0].infantryType, 'heavy');
    build.heros[1].infantryType = 'pike';
    assert.throws(() => validateBuild(build), /步兵兵种/);
    const config = hero(foot.id);
    config.infantryType = 'heavy';
    const battle = { Over: false, Record: { pushRecord() {} } };
    const basic = new BattleHero({ ...config, infantryType: 'basic' }, 'blue', battle, 100);
    const converted = new BattleHero(config, 'blue', battle, 100);
    assert.equal(converted.Attrs.spd, basic.Attrs.spd);
    assert.equal(converted.OriginAttrs.spd, basic.OriginAttrs.spd);
    battle.Round = 0;
    converted.callHook('速度排序前');
    assert.equal(converted.Attrs.spd, basic.Attrs.spd);
    battle.Round = 1;
    converted.callHook('速度排序前');
    assert(Math.abs(converted.Attrs.spd - (basic.Attrs.spd - 15)) < 0.001);
    converted.callHook('速度排序前');
    assert(Math.abs(converted.Attrs.spd - (basic.Attrs.spd - 15)) < 0.001);
    assert.equal(converted.OriginAttrs.spd, basic.OriginAttrs.spd);
    converted.callHook('行动前');
    assert.equal(converted.Storage.heavyInfantryActions, 1);
    const traitConfig = { ...config, infantryType: 'pike', infantryTraits: ['sharp', 'defense'], equipskill: [1045, 1044] };
    const sharp = new BattleHero(traitConfig, 'red', battle, 100);
    const plain = new BattleHero({ ...traitConfig, infantryTraits: [] }, 'red', battle, 100);
    const nonActive = sharp.SkillsOrder.filter(id => sharp.Skills[id]?.type !== 2).length;
    assert(Math.abs(sharp.Attrs.atk - (plain.Attrs.atk + nonActive * 22)) < 0.001);
    const defender = unit(2, 'basic');
    defender.InfantryTraits = ['defense', 'brave'];
    defender.BattleCamp = 'red';
    assert(has(entries(unit(1), defender, { type: 2 }), '步兵·守备', -16));
    const strategyInfo = { type: 2 };
    getDamageAddition(unit(1), defender, strategyInfo, { type: 2 });
    assert(has(strategyInfo.damageModifiers.entries, '步兵·勇毅', -15));
    defender.BattleCamp = 'blue';
    assert(has(entries(unit(1), defender), '步兵·守备', -6));
    const traitAttacker = unit(2, 'pike');
    traitAttacker.InfantryTraits = ['formation', 'strategy'];
    assert(has(entries(traitAttacker, unit(3), { type: 2 }), '步兵·列阵', 10));
    manager.Round = 3;
    const firstStrategy = { type: 2 };
    getDamageAddition(traitAttacker, unit(3), firstStrategy, { type: 2 });
    assert(has(firstStrategy.damageModifiers.entries, '步兵·文韬', 15));
    traitAttacker.Storage.wentaoUsedRound = 3;
    const secondStrategy = { type: 2 };
    getDamageAddition(traitAttacker, unit(3), secondStrategy, { type: 2 });
    assert(!secondStrategy.damageModifiers.entries.some(entry => entry.name === '步兵·文韬'));
    build.heros[1].infantryType = 'basic';
    build.heros[2].infantryType = 'heavy';
    build.heros[2].infantryTraits = ['defense', 'strategy'];
    assert.deepEqual(validateBuild(build).heros[2].infantryTraits, ['defense', 'strategy']);
    build.heros[2].infantryTraits.push('sharp');
    assert.throws(() => validateBuild(build), /步兵特性/);

    const whiteCloak = WHITE_CLOAK_INFANTRY.id;
    const simayiConfig = { ...hero(1022), infantryType: whiteCloak, infantryTraits: ['defense', 'brave'] };
    const whiteCloakBuild = { ...build, heros: [simayiConfig, hero(bow.id), hero(foot.id)] };
    assert.deepEqual(validateBuild(whiteCloakBuild), whiteCloakBuild);
    assert.throws(() => validateBuild({ ...whiteCloakBuild, heros: [
        { ...simayiConfig, id: foot.id }, ...whiteCloakBuild.heros.slice(1)
    ] }), /步兵兵种/);
    const infantryAlternatives = id => armyEvaluationVariants(2, { id: 'basic', traits: [] }, id);
    assert(infantryAlternatives(1022).some(option => option.id === whiteCloak));
    assert(!infantryAlternatives(foot.id).some(option => option.id === whiteCloak));
    const regularBuild = { ...whiteCloakBuild, heros: [
        { ...simayiConfig, infantryType: 'basic', infantryTraits: [] }, ...whiteCloakBuild.heros.slice(1)
    ] };
    assert(!sameRosterAndSpeed(whiteCloakBuild, regularBuild));

    const fight = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
    fight.Record = new Record(fight);
    const simayi = new BattleHero({ ...simayiConfig, infantryTraits: [] }, 'blue', fight, 100);
    const faster = new BattleHero(hero(foot.id), 'red', fight, 100);
    faster.Attrs.spd = simayi.Attrs.spd + 100;
    fight.BlueTeam = { hero: [simayi] };
    fight.RedTeam = { hero: [faster] };
    for (const [round, expected] of [[0, faster], [1, simayi], [2, simayi], [3, faster]]) {
        fight.Round = round;
        BattleManger.prototype.sortBattleHerosBySpd.call(fight);
        assert.equal(fight.SortSpdHeros[0], expected);
    }

    const snapshotHit = round => {
        fight.Round = round;
        const arms = simayi.Arms;
        simayi.beHurtByNum(faster, { type: 4, troopBaseDamage: 100, damageModifiers: { total: 0, entries: [] } }, null, 1100);
        return arms - simayi.Arms;
    };
    simayi.Storage.evadeNextDamage = true;
    assert.equal(snapshotHit(1), 0);
    assert.equal(snapshotHit(1), 200);
    assert(has(fight.Record.Records.at(-1).damageModifiers.entries, '白衣死士·蛰伏', -9999));
    assert.equal(snapshotHit(2), 950);
    assert(has(fight.Record.Records.at(-1).damageModifiers.entries, '白衣死士·奇袭', -15));
    assert.equal(snapshotHit(3), 1100);
    const unhurt = new BattleHero({ ...simayiConfig, infantryTraits: [] }, 'blue', fight, 100);
    fight.BlueTeam.hero = [unhurt];
    unhurt.beHurt(faster, { type: 2, rate: 100 });
    assert(has(fight.Record.Records.at(-1).damageModifiers.entries, '白衣死士·蛰伏', -9999));
    assert(!has(fight.Record.Records.at(-1).damageModifiers.entries, '白衣死士·奇袭', -15));

    const zhongyuan = ZHONGYUAN_INFANTRY.id;
    const zhongyuanConfig = { ...hero(foot.id), infantryType: zhongyuan, infantryTraits: ['defense', 'brave'] };
    assert.deepEqual(validateBuild({ ...build, heros: [zhongyuanConfig, hero(bow.id), hero(foot.id)] }).heros[0], zhongyuanConfig);
    assert(infantryAlternatives(foot.id).some(option => option.id === zhongyuan));
    assert(!armyEvaluationVariants(1, { id: 'basic', traits: [] }, bow.id).some(option => option.id === zhongyuan));

    const redZhongyuan = new BattleHero({ ...zhongyuanConfig, infantryTraits: [] }, 'red', fight, 100);
    const blueZhongyuan = new BattleHero({ ...zhongyuanConfig, infantryTraits: [] }, 'blue', fight, 100);
    fight.RedTeam.hero = [redZhongyuan];
    fight.BlueTeam.hero = [blueZhongyuan];
    const zhongyuanHit = (source, target, round, extra = {}) => {
        fight.Round = round;
        const arms = target.Arms;
        target.beHurtByNum(source, { type: 4, troopBaseDamage: 100, damageModifiers: { total: 0, entries: [] },
            ...extra }, null, 1100);
        return arms - target.Arms;
    };
    const random = Math.random;
    try {
        Math.random = () => 0.01;
        assert.equal(zhongyuanHit(blueZhongyuan, redZhongyuan, 0), 950);
        assert.equal(zhongyuanHit(blueZhongyuan, redZhongyuan, 1), 0);
        assert.equal(zhongyuanHit(redZhongyuan, blueZhongyuan, 3), 0);
        assert.equal(zhongyuanHit(blueZhongyuan, redZhongyuan, 3, { ignoreEvasion: true }), 950);
        assert.equal(zhongyuanHit(blueZhongyuan, redZhongyuan, 4), 950);
        assert.equal(zhongyuanHit(redZhongyuan, blueZhongyuan, 4), 1100);
        Math.random = () => 0.95;
        assert.equal(zhongyuanHit(blueZhongyuan, redZhongyuan, 2), 950);
        assert.equal(zhongyuanHit(blueZhongyuan, redZhongyuan, 2, {
            commandSnapshot: true, ignoreEvasion: true, strategyDamageBeforeModifiers: 1000
        }), 950);
        assert(has(fight.Record.Records.at(-1).damageModifiers.entries, '重垣军·固守', -15));
        redZhongyuan.beHurt(blueZhongyuan, { type: 1, rate: 100, isBasicAttack: true });
        assert(has(fight.Record.Records.at(-1).damageModifiers.entries, '重垣军·固守', -15));
    } finally {
        Math.random = random;
    }
    console.log('Verified infantry traits, counter relationships, report entries, and build validation');
} finally {
    await vite.close();
}
