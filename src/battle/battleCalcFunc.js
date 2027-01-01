import { random, debug } from './runtime';
import { appendCommandReductions, reductionApplies } from './damageReduction';
/**
 * 战斗相关计算方法
 */

import { keepTwoDecimal, roundEightNine } from "../uilts";
import { XILIANG_CAVALRY } from './cavalryTypes';
import { treasureSpecs } from './treasures';

export const LARGE_DAMAGE_REDUCTION = 9999;

export function moraleRateModifier(morale) {
    return Math.round((morale - 100) / (100 + 0.5 * morale) * 1000) / 1000;
}

function hasXiliangArmor(hero) {
    if (hero.CavalryType !== XILIANG_CAVALRY.id) return false;
    const round = hero.Manger.Round;
    const last = XILIANG_CAVALRY.armorRounds;
    // 第4回合轮到马超前仍受马铠保护，行动前清理时 LastActionRound 已更新。
    return round >= 1 && (round <= last || (round === last + 1 && hero.LastActionRound === last));
}

function applyChijieSnapshotStack(attacker, damageInfo, attribute) {
    if (!attacker.Storage?.chijieZhenxi || damageInfo.skipChijieStack) return;
    attacker.applyChijieStack(attribute);
    damageInfo.chijieSnapshotRound = attacker.Manger.Round;
}

// 计算物理伤害
export const clacAttackDamage = (attacker, target, damageInfo, skill) => {
    applyChijieSnapshotStack(attacker, damageInfo, 'atk');
    let damageAddition = getDamageAddition(attacker, target, damageInfo, skill);


    let DamageRate = damageInfo.rate;
    // 兵力基础伤害
    // 重骑反击的两项兵力计算共用本次承伤前的兵力，不回写武将状态。
    const arms = damageInfo.counterArms ?? attacker.Arms;
    let armsDamage = (arms * 373) / (7700 + arms);
    damageInfo.troopBaseDamage = armsDamage;
    //攻击基础伤害
    let basicDamage = attacker.Attrs.atk * getRandNum() * (DamageRate / 100) * damageAddition;
    //主要伤害
    let targetDef = target.Attrs.def;
    if (attacker.CavalryType === XILIANG_CAVALRY.id) targetDef *= 1 - XILIANG_CAVALRY.ignoreDefense / 100;
    if (attacker.Treasure?.id === 'jinjiu') {
        targetDef *= 1 - Math.min(100, attacker.Treasure.podi) / 100;
    } else if (attacker.Treasure?.id === 'shanjun') {
        const ignore = attacker.Treasure.podi * 1.5 + (attacker.Treasure.forge === 'podi' ? attacker.Treasure.forgeValue : 0);
        targetDef *= 1 - Math.min(100, ignore) / 100;
    } else if (['zhengang', 'jingni', 'qulu'].includes(attacker.Treasure?.id)) {
        const fixed = attacker.Treasure.id === 'qulu' ? 10 : attacker.Treasure.podi * (attacker.Treasure.id === 'jingni' ? 1.5 : 1);
        const forge = attacker.Treasure.forge === 'podi' ? attacker.Treasure.forgeValue : 0;
        targetDef *= 1 - Math.min(100, fixed + forge) / 100;
    } else if (attacker.Treasure?.forge === 'podi') targetDef *= 1 - attacker.Treasure.forgeValue / 100;
    if (attacker.Treasure?.id === 'xushibishou') targetDef *= 1 - attacker.Treasure.podi * 1.5 / 100;
    if (attacker.Treasure?.id === 'fenran' && attacker.Treasure.forge === 'cangfeng' &&
        attacker.Storage.fenranCangfengCurrentAttack && damageInfo.isBasicAttack) {
        targetDef *= 1 - attacker.Treasure.forgeValue / 100;
    }
    if (skill && skill.id == 1011) {
        targetDef = 0;
    }
    if (attacker.Storage.jishiIgnoreDefenseRound === attacker.Manger.Round) {
        targetDef *= 1 - (attacker.Storage.jishiIgnoreDefensePercent ?? 60) / 100;
    }
    if (attacker.Storage.zhenjiDidongIgnoreDefenseRound === attacker.Manger.Round) targetDef *= 0.75;
    const qizheng = attacker.Storage.qizhengIgnoreDefense;
    if (qizheng?.round === attacker.Manger.Round) targetDef *= 1 - qizheng.percent / 100;
    let atkdefdiff = calcAtkDefDiff(attacker.Attrs.atk, targetDef);
    let mainDamage = (((300 * arms) / (3500 + arms)) * (DamageRate / 100) * damageAddition) * atkdefdiff;
    if (damageInfo.commandSnapshot) damageInfo.attackDamageBeforeModifiers = (basicDamage + mainDamage) / damageAddition;
    debug?.(attacker.Name, "兵力基础伤害:", armsDamage, "兵力:", arms, "基础伤害:", basicDamage, "主要伤害:", mainDamage, "总伤害:", Math.round(armsDamage + basicDamage + mainDamage));
    // if (skill && skill.id == 1011) {
    //     console.log(atkdefdiff, "陈到攻防", attacker.Attrs.atk, mainDamage);
    // }
    return Math.round(armsDamage + basicDamage + mainDamage);
}

function getStrategyTargetIntelligence(attacker, target, skill) {
    const treasureIgnore = attacker.Treasure?.id === 'youpiao' ? 10 + (attacker.Treasure.forge === 'yingwu' ? attacker.Treasure.forgeValue : 0)
        : ['chengying', 'jingyangwanren'].includes(attacker.Treasure?.id) && attacker.Treasure.forge === 'yingwu' ? attacker.Treasure.forgeValue : 0;
    const repeat = attacker.Storage.weiyuRepeat;
    const weiyuIgnore = repeat && repeat.skill === attacker.getDamageSourceSkill(skill) ? repeat.ignoreIntelRate : 0;
    return target.Attrs.int * (1 - (treasureIgnore + weiyuIgnore) / 100);
}

// 计算策略伤害
export const clacInteDamage = (attacker, target, damageInfo, skill) => {
    applyChijieSnapshotStack(attacker, damageInfo, 'int');
    let damageAddition = getDamageAddition(attacker, target, damageInfo, skill);

    let DamageRate = damageInfo.rate * getLianweiWave(attacker);
    let inteEffect = calcInteEffect(getStrategyTargetIntelligence(attacker, target, skill));

    //兵力基础伤害
    let armsDamage = (attacker.Arms * 178) / (6459 + attacker.Arms);
    damageInfo.troopBaseDamage = armsDamage;
    //策略基础伤害
    let basicDamage = attacker.Attrs.int * 0.5 * damageAddition * inteEffect;
    //主要伤害
    let mainDamage = (((300 * attacker.Arms) / (3500 + attacker.Arms)) * (DamageRate / 100) * damageAddition) * inteEffect;
    if (damageInfo.commandSnapshot) damageInfo.strategyDamageBeforeModifiers = (basicDamage + mainDamage) / damageAddition;

    debug?.(attacker.Name, "兵力基础伤害:", armsDamage, "兵力:", attacker.Arms, "策略基础伤害:", basicDamage, "主要伤害:", mainDamage, "总伤害:", Math.round(armsDamage + basicDamage + mainDamage));

    return Math.round(armsDamage + basicDamage + mainDamage);
}

// 计算燃烧/恐慌/妖术伤害
export const clacInte2Damage = (attacker, target, damageInfo, skill) => {
    applyChijieSnapshotStack(attacker, damageInfo, 'int');
    let damageAddition = getDamageAddition(attacker, target, damageInfo, skill);

    let DamageRate = damageInfo.rate * getLianweiWave(attacker);
    let inteEffect = calcInteEffect(getStrategyTargetIntelligence(attacker, target, skill));

    //兵力基础伤害
    let armsDamage = (attacker.Arms * 178) / (6459 + attacker.Arms);
    armsDamage = armsDamage * (1 / 3);
    damageInfo.troopBaseDamage = armsDamage;
    //策略基础伤害
    const basicDamage = attacker.Attrs.int * 0.25 * damageAddition * inteEffect;
    //主要伤害
    const mainDamage = (300 * attacker.Arms / (3500 + attacker.Arms)) * (DamageRate / 100) * damageAddition * inteEffect;
    if (damageInfo.commandSnapshot) damageInfo.strategyDamageBeforeModifiers = (basicDamage + mainDamage) / damageAddition;

    const damage = Math.round(armsDamage + basicDamage + mainDamage);
    debug?.(attacker.Name, "兵力基础伤害:", armsDamage, "兵力:", attacker.Arms, "策略基础伤害:", basicDamage, "主要伤害:", mainDamage, "总伤害:", damage);

    return damage;
}

// 计算受属性影响的战法的倍率
/*
    base 基础值
    grow 每1点属性值对应增加的倍率
    value 属性值
*/
export const clacSkillAdditionRate = (base, grow, value, round = Math.round) => {
    if (value < 80) {
        return round(base * 0.4 + ((base * 0.6) * (value / 80)));
    } else {
        return round(base + (grow * (value - 80)));
    }
}

// 获得伤害随机数
const getRandNum = () => {
    const rand = [0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.36, 0.37, 0.38, 0.39];
    return rand[Math.floor(random() * rand.length)];
}

// 同一战报前五回合的实测区间。准备阶段沿用首回合范围，另行抽取。
const LIANWEI_RANGES = [[80, 177], [91, 168], [103, 160], [114, 153], [126, 145]];

export function getLianweiRange({ max, finalMax }, round) {
    const [start, observedMax] = LIANWEI_RANGES[0];
    if (round <= 1) return [start, max];
    if (round >= 6) return [finalMax, finalMax];
    // 其他初始宽度按比例估算，区间始终包含第六回合的固定值估计。
    const scale = (max - start) / (observedMax - start);
    const [observedLow, observedHigh] = LIANWEI_RANGES[round - 1];
    const low = Math.round(start + (observedLow - start) * scale);
    const high = Math.round(max - (observedMax - observedHigh) * scale);
    return [Math.min(low, finalMax), Math.max(high, finalMax)];
}

// 每个正式回合结束时减去初始值的六分之一，伤害结算保留小数。
export function getLianweiBonus({ bonus }, round) {
    const remaining = Math.min(6, Math.max(0, 7 - round));
    return bonus * remaining / 6;
}

// 缓存放在受益武将身上。一次行动的多个目标、连击和额外追击共用本回合的抽取。
export const getLianweiWave = (attacker) => {
    const effect = attacker.Storage.lianweiQiongji;
    if (!effect) return 1;
    const round = attacker.Manger.Round;
    if (effect.waveRound !== round) {
        const [minimum, maximum] = getLianweiRange(effect, round);
        effect.wave = minimum === maximum ? minimum : getRandomInt(minimum, maximum);
        effect.waveRound = round;
    }
    if (attacker.Manger.CollectRecords !== false) {
        const [minimum, maximum] = getLianweiRange(effect, round);
        const detail = minimum === maximum ? `固定为${effect.wave}%（不再波动）`
            : `波动至${effect.wave}%（范围${minimum}%～${maximum}%）`;
        attacker.Manger.Record.pushRecord(attacker, `的【敛微穷极】策略伤害率${detail}`, 1);
    }
    return effect.wave / 100;
}

// 与选敌保持一致，阵亡者不再占据间隔。保留原 Index 用于战报与伤害统计。
function battleDistance(attacker, target) {
    const lo = Math.min(attacker.Index, target.Index);
    const hi = Math.max(attacker.Index, target.Index);
    let distance = hi - lo;
    for (const hero of attacker.Manger.BattleHeros ?? []) {
        if (hero.Index > lo && hero.Index < hi && hero.Arms <= 0) distance--;
    }
    return distance;
}

// 计算伤害增减
export const getDamageAddition = (attacker, target, damageInfo, skill) => {
    const type = damageInfo.type;
    const bonuses = damageInfo.attackGroup?.spent ?? attacker.Storage;
    let value = 100;
    const entries = [];
    const stateLabels = {
        attackDamageAdd: '造成攻击伤害提高', attackDamageSub: '造成攻击伤害降低',
        inteDamageAdd: '造成策略攻击伤害提高', inteDamageSub: '造成策略攻击伤害降低',
        beAttackDamageAdd: '受到攻击伤害提高', beAttackDamageSub: '受到攻击伤害降低',
        beInteDamageAdd: '受到策略攻击伤害提高', beInteDamageSub: '受到策略攻击伤害降低',
        activeDamageAdd: '造成主动战法伤害提高', activeDamageSub: '造成主动战法伤害降低',
        beActiveDamageAdd: '受到主动战法伤害提高', beActiveDamageSub: '受到主动战法伤害降低'
    };
    const add = (hero, name, sign) => {
        if (damageInfo.passiveReductionOnly) {
            // 只锁定已经生效的指挥项，概率减伤预备还没有生效。
            const state = hero.getState(name, 1, true);
            if (state && !state.from.hitReductionChance && state.type !== 2 &&
                !(state.from.damageBonusAgainstOtherCampsOnly && attacker.Camp === target.Camp)) {
                special(state.from.name, sign * state.value, state.hero);
            }
            return;
        }
        const passive = damageInfo.commandSnapshot ? hero.getState(name, 4) : 0;
        value += sign * (hero.getDamageStateValue(name) - passive);
        for (const state of Object.values(hero.State?.[name] || {})) {
            if (!state || !Number.isFinite(state.value) || (damageInfo.commandSnapshot && state.from?.type === 4)) continue;
            // 概率和按次降伤由 beHurt 在命中时结算，不能再作为常驻减伤计入。
            if (state.from?.hitReductionChance || state.type === 2 ||
                (state.from?.damageBonusAgainstOtherCampsOnly && attacker.Camp === target.Camp)) {
                value -= sign * state.value;
                continue;
            }
            entries.push({ name: state.from?.name || stateLabels[name] || name,
                hero: state.hero?.Name || hero.Name, value: sign * state.value });
        }
    };
    const special = (name, amount, hero = attacker) => {
        value += amount;
        entries.push({ name, hero: hero.Name, value: amount });
    };
    if (damageInfo.shoujingBonus) special('守静却敌', damageInfo.shoujingBonus);
    const dingjunshan = attacker.Storage.dingjunshanFirstSkill;
    if (dingjunshan?.pending && [2, 3].includes(skill?.type)) {
        dingjunshan.selectedSkill ||= skill;
        if (dingjunshan.selectedSkill === skill) special('定军山', -9999, dingjunshan.source);
    }
    const simayan = target.Storage.simayanReduction;
    if (damageInfo.passiveReductionOnly) {
        // 谋议宏图先发动时锁定初始减伤，不按以后各回合的衰减值重新计算。
        if (reductionApplies(simayan, type)) special('谋议宏图', -simayan.value, simayan.source);
        const reductions = [];
        appendCommandReductions(target, type, reductions, true);
        for (const effect of reductions) special(effect.name, effect.value, effect.hero);
    } else if (reductionApplies(simayan, type) && target.Manger.Round >= 1 && target.Manger.Round <= 8)
        special('谋议宏图', -simayan.value * (9 - target.Manger.Round) / 8, simayan.source);
    if (target.Storage.chengyuDamageTaken?.round === target.Manger.Round)
        special('审时定计', target.Storage.chengyuDamageTaken.value, target.Storage.chengyuDamageTaken.source);
    if (target.Storage.huoshaoLianyingBonus && (type === 4 ||
        (type === 2 && (damageInfo.kind === '火攻' || /火攻|火辎|火势风威/.test(skill?.name || '')))))
        special('火烧连营', target.Storage.huoshaoLianyingBonus, target);
    if (!damageInfo.commandSnapshot && [1, 2, 3, 4].includes(type)) {
        if (attacker.Storage.jiufaZhongyuanBonus) special('九伐中原', attacker.Storage.jiufaZhongyuanBonus);
        for (const effect of attacker.Storage.rusuTongchou || [])
            special('同仇敌忾', effect.stacks * effect.perStack, effect.source);
        for (const effect of target.Storage.rusuTongchou || [])
            special('同仇敌忾', -effect.stacks * effect.perStack, effect.source);
    }
    if (reductionApplies(target.Storage.maliangReduction, type))
        special('雅虑适时', -target.Storage.maliangReduction.value, target.Storage.maliangReduction.source);
    // 基础兵种相克：骑克步、步克弓、弓克骑。被克制方造成的所有伤害降低30%。
    const counteredBy = { 1: 2, 2: 3, 3: 1 };
    const pikeInvolved = attacker.InfantryType === 'pike' || target.InfantryType === 'pike';
    const countered = pikeInvolved
        ? (attacker.InfantryType === 'pike' && target.BisicArm === 1) ||
            (attacker.BisicArm === 3 && target.InfantryType === 'pike')
        : counteredBy[attacker.BisicArm] === target.BisicArm;
    const ignoresCounter = damageInfo.ignoreTroopCounter || ((type === 1 || type === 3) && hasXiliangArmor(attacker));
    if (!ignoresCounter && countered) {
        special(pikeInvolved ? '长枪兵克制' : '兵种相克', -30, attacker);
    }
    if (attacker.InfantryType === 'pike') special('长枪兵', 8, attacker);
    if (attacker.InfantryType === 'tribal') special('蛮兵', 18, attacker);
    if (attacker.CavalryType === 'light' && (bonuses.lightCavalryHits || 0) < 4) special('轻骑兵', 18, attacker);
    if (attacker.BowType === 'crossbow') special('弩兵', 8, attacker);
    if (target.BowTraits?.includes('detour')) special('弓兵·迂回', -8, target);
    if (target.InfantryTraits?.includes('defense')) special('步兵·守备', target.BattleCamp === 'red' ? -16 : -6, target);
    if (target.CavalryTraits?.includes('surprise') && target.Manger.Round === 1) special('骑兵·出奇', -60, target);
    if (damageInfo.isBasicAttack || skill?.type === 3) {
        if (hasXiliangArmor(target)) special('西凉铁骑·马铠', -XILIANG_CAVALRY.armorReduction, target);
        if (target.CavalryTraits?.includes('guarded')) special('骑兵·难测', -25, target);
    }
    if (attacker.CavalryTraits?.includes('break')) {
        const enemies = attacker.BattleCamp === 'blue' ? attacker.Manger.RedTeam?.hero : attacker.Manger.BlueTeam?.hero;
        const maximum = Math.max(0, ...(enemies || []).filter(hero => hero.Arms > 0).map(hero => hero.Arms));
        if (target.Arms > 0 && target.Arms === maximum) special('骑兵·挫锐', 18, attacker);
    }
    if (attacker.CavalryTraits?.includes('rear') && target.BattleCamp !== attacker.BattleCamp &&
        ['中军', '大营'].includes(target.Posname)) special('骑兵·扰后', 10, attacker);
    if (skill?.type === 2 && attacker.InfantryTraits?.includes('formation')) special('步兵·列阵', 10, attacker);
    if (attacker.InfantryTraits?.includes('strategy') && [2, 4].includes(type) &&
        attacker.Manger.Round >= 3 && bonuses.wentaoUsedRound !== attacker.Manger.Round)
        special('步兵·文韬', 15, attacker);
    if (target.InfantryTraits?.includes('brave') && [1, 2].includes(attacker.BisicArm) && [2, 4].includes(type))
        special('步兵·勇毅', -15, target);
    if (attacker.BowTraits?.includes('volley') && attacker.Manger.Round >= 1 && attacker.Manger.Round <= 3)
        special('弓兵·齐射', 15, attacker);
    if (attacker.BowTraits?.includes('direct') && attacker.Manger.Round >= 1)
        special('弓兵·直射', 10 - 2 * Math.max(0, battleDistance(attacker, target) - 1), attacker);
    if (target.InfantryType === 'guard') special('禁卫', -6, target);
    // 烈火在挂火时已计入野性，后续引爆和按行动扣兵不再重复减伤。
    if (target.CommandImmune && skill?.id === 1071 && type === 4) special('象兵·野性', -10, target);
    for (const { name, value, hero } of damageInfo.hitModifiers || []) special(name, value, hero ?? target);
    if (target.CavalryType === 'iron') {
        const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit']
            .filter(name => target.State[name]?.rounds > 0).length;
        if (controls) special('铁骑兵', -25 * controls, target);
    }
    if (skill?.type === 2 && target.InfantryType === 'heavy') {
        special('重步兵', -(12 + (target.Storage.heavyInfantryActions || 0) * 8), target);
    }
    if (skill?.type === 3 && target.InfantryType === 'guard') special('禁卫·追击防护', -20, target);
    if (type == 1 || type == 3) {
        const jingbian = bonuses.jingbianAttackBonus;
        if (jingbian?.remaining > 0) special(jingbian.skill.name, jingbian.value, jingbian.source);
        const quanjunBonus = bonuses.quanjunAttackBonus;
        if (type === 1 && quanjunBonus) special(quanjunBonus.skill.name, quanjunBonus.value, quanjunBonus.source);
        if (attacker.Storage.chengjianStacks) special('乘间击隙', attacker.Storage.chengjianStacks * 15, attacker);
        if (!target.CommandImmune && target.Storage.yifudangguan?.damageReductionScale &&
            target.Posname === '前锋' && target.Manger.Round >= 1) {
            const { skill: guardSkill, damageReductionScale } = target.Storage.yifudangguan;
            special('一夫当关', -guardSkill.reduction(target.Attrs.def, damageReductionScale), target);
        }
        if (attacker.HeroTrait?.attackDamage && attacker.Manger.Round >= 1) {
            special(attacker.HeroTrait.name, attacker.HeroTrait.attackDamage, attacker);
        }
        if (attacker.Storage.jishiDamageRound === attacker.Manger.Round) special('击势', attacker.Storage.jishiDamagePercent ?? 50, attacker);
        add(attacker, "attackDamageAdd", 1);
        add(attacker, "attackDamageSub", -1);
        add(target, "beAttackDamageAdd", 1);
        add(target, "beAttackDamageSub", -1);
    } else if (type == 2 || type == 4) {
        add(attacker, "inteDamageAdd", 1);
        const lianwei = attacker.Storage.lianweiQiongji;
        if (lianwei?.bonus && attacker.Manger.Round < 7) {
            special('敛微穷极', getLianweiBonus(lianwei, attacker.Manger.Round), lianwei.source);
        }
        add(attacker, "inteDamageSub", -1);
        add(target, "beInteDamageAdd", 1);
        add(target, "beInteDamageSub", -1);
        if (type == 2 && !damageInfo.passiveReductionOnly) {
            if (target.State.nextInteDamageSub?.value) special(target.State.nextInteDamageSub.from?.name || '下一次策略减伤', -target.State.nextInteDamageSub.value, target);
            if (damageInfo.wenfaSource) special('文伐', 20, damageInfo.wenfaSource);
            const taoyuan = target.Storage.taoyuanStrategyReduction;
            if (!damageInfo.ignoreTaoyuan && taoyuan && target.Manger.Round >= 1 && target.Manger.Round <= 3 && taoyuan.remaining > 0) special('桃源问津', -9999, target);
        }
    }
    const huoshou = attacker.Storage.huoshouChongfeng;
    if (huoshou && type === 1 && (damageInfo.isBasicAttack || damageInfo.isSplitAttack || damageInfo.isCounterattack)) {
        special('火兽冲锋', huoshou.basicBonus);
        if (huoshou.nextBonus && damageInfo.isBasicAttack && !damageInfo.isSplitAttack && !damageInfo.isCounterattack) {
            special('火兽冲锋·下次普攻', huoshou.nextBonus);
        }
    }
    if (damageInfo.isBasicAttack && !damageInfo.isSplitAttack && attacker.Storage.madaiAttackStacks) {
        const layers = attacker.Storage.madaiAttackStacks;
        special('奉令护蜀', layers * 35 + Math.floor(Math.max(0, attacker.Attrs.atk - 80) / 5) * layers, attacker);
    }
    if (target.Storage.madaiDefenseStacks) {
        const layers = target.Storage.madaiDefenseStacks;
        special('奉令护蜀', -(layers * 20 + Math.floor(Math.max(0, target.Attrs.def - 80) / 8) * layers), target);
    }
    if (damageInfo.panzhenReduction) special('磐阵善守', -damageInfo.panzhenReduction, target);
    if (damageInfo.jixianReduction) special('计险远近·前锋减伤', -damageInfo.jixianReduction, target);
    if (target.Storage.jixianVulnerability?.round === target.Manger.Round) {
        special('计险远近·受伤提高', target.Storage.jixianVulnerability.stacks * 15, target);
    }

    if (skill && skill.type == 2){
        if (damageInfo.shengbingBonus && [1, 2, 4].includes(type)) special('胜兵求战', damageInfo.shengbingBonus);
        if ([1, 2].includes(type) && bonuses.lingwukongxuanStacks) special('令无空悬', bonuses.lingwukongxuanStacks * 30, attacker);
        if (attacker.getTianfengBonus?.(skill)) special('尽言直谏', 30, attacker);
        add(attacker, "activeDamageAdd", 1);
        add(attacker, "activeDamageSub", -1);
        add(target, "beActiveDamageAdd", 1);
        add(target, "beActiveDamageSub", -1);
    }
    const protection = target.getYibingBizhanProtection?.();
    if (protection && (damageInfo.isBasicAttack || skill?.type === 2)) {
        special(protection.name, -LARGE_DAMAGE_REDUCTION, target);
    }
    if (skill?.type === 2 || skill?.type === 3) {
        add(attacker, 'activePursuitDamageAdd', 1);
        const effect = attacker.Storage.luliTongxin;
        if (effect?.value && effect.round === attacker.Manger.Round && attacker.Manger.ActingHero === attacker) {
            special(effect.skill.name, effect.value, effect.source);
        }
    }
    const weiwuZhize = attacker.Storage.weiwuZhize;
    if (attacker.Manger.Round < weiwuZhize?.endRound && (damageInfo.isBasicAttack || skill?.type === 3)) {
        special(weiwuZhize.skill.name, weiwuZhize.bonus, weiwuZhize.source);
    }
    if (skill?.type === 3) add(attacker, 'pursuitDamageSub', -1);
    if (skill?.type === 3 && attacker.Storage.shiwuPursuitBonus) special('势无虚动', attacker.Storage.shiwuPursuitBonus);
    if (skill?.type === 3 && attacker.Storage.zhenjiChaweiPursuitRound === attacker.Manger.Round)
        special('察微×5', 17, attacker);
    if (attacker.Treasure?.id === 'tongsu') {
        if (skill && skill.id === attacker.Skill && [2, 3].includes(skill.type)) special('彤素·亢厉', attacker.Treasure.kangli);
        if (type === 1 || type === 3) {
            special('彤素·奇袭', battleDistance(attacker, target) * 3);
        }
        if (skill?.type === 2 && attacker.Treasure.forge === 'zhice') special('彤素·至策', attacker.Treasure.forgeValue);
    }
    if (skill?.type === 2 && target.Treasure?.id === 'tongsu' && target.Treasure.forge === 'jianren') special('彤素·坚忍', -target.Treasure.forgeValue, target);
    if (skill?.type === 2 && target.Treasure?.id === 'louying') {
        special('镂影·坚忍', -target.Treasure.jianren, target);
        if (target.Treasure.forge === 'jianren') special('镂影·锻造坚忍', -target.Treasure.forgeValue, target);
    }
    if (skill?.type === 2 && target.Treasure?.id === 'xiuni') special('貅猊·坚忍', -target.Treasure.jianren, target);
    if (target.Treasure?.id === 'zhangri') {
        if (skill?.type === 2) special('障日·坚忍', -target.Treasure.jianren, target);
        if (type === 1 || type === 3) special('障日·不移', -2 * target.Treasure.buyi, target);
    }
    if (target.Treasure?.id === 'dalu') {
        if (type === 1 && damageInfo.isBasicAttack) special('大橹·强韧', -target.Treasure.qiangren, target);
        if (skill?.type === 2) special('大橹·坚忍', -target.Treasure.jianren, target);
    }
    if (target.Treasure?.id === 'taie') {
        if (damageInfo.taieFirstReduction) special('泰阿·强固', -damageInfo.taieFirstReduction, target);
        if (skill?.type === 2 && target.Treasure.forge === 'jianren') special('泰阿·坚忍', -target.Treasure.forgeValue, target);
        if (skill?.type === 1 && target.Treasure.forge === 'chenwen') special('泰阿·沉稳', -target.Treasure.forgeValue, target);
        if (type === 1 && damageInfo.isBasicAttack && target.Treasure.forge === 'qiangren') special('泰阿·强韧', -target.Treasure.forgeValue, target);
    }
    if (target.Treasure?.id === 'dajiang') {
        if (type === 1 && damageInfo.isBasicAttack) special('大将·强韧', -target.Treasure.qiangren * 2, target);
        if (type === 1 && damageInfo.isBasicAttack && target.Treasure.forge === 'qiangren') special('大将·锻造强韧', -target.Treasure.forgeValue, target);
        if (skill?.type === 2 && target.Treasure.forge === 'jianren') special('大将·坚忍', -target.Treasure.forgeValue, target);
        if (skill?.type === 1 && target.Treasure.forge === 'chenwen') special('大将·沉稳', -target.Treasure.forgeValue, target);
    }
    if (target.Treasure?.id === 'renfeng') {
        if ([2, 4].includes(type)) special('仁风·先知', -target.Treasure.xianzhi, target);
        if (skill?.type === 2 && target.Treasure.forge === 'jianren') special('仁风·坚忍', -target.Treasure.forgeValue, target);
    }
    if (target.Treasure?.id === 'bolang') {
        if (['confusion', 'rage', 'activeLimit', 'attackLimit'].some(name => target.State[name]?.rounds > 0))
            special('博浪·安贞', -target.Treasure.anzhen, target);
        if (skill?.type === 2) {
            special('博浪·坚忍', -target.Treasure.jianren * 2, target);
            if (target.Treasure.forge === 'jianren') special('博浪·锻造坚忍', -target.Treasure.forgeValue, target);
        }
    }
    if (target.Treasure?.id === 'bieming') {
        special('别鸣·不移', -target.Treasure.buyi, target);
        if (skill?.type === 2 && target.Treasure.forge === 'jianren')
            special('别鸣·坚忍', -target.Treasure.forgeValue, target);
    }
    if (target.Treasure?.id === 'tianwen') {
        if (type === 1) special('天问·不移', -target.Treasure.buyi, target);
        if (target.Treasure.forge === 'jiebei' && target.Manger.Round >= 1 && target.Manger.Round <= 2) {
            special('天问·戒备', -target.Treasure.forgeValue, target);
        }
        if (skill?.type === 2 && target.Treasure.forge === 'jianren') special('天问·坚忍', -target.Treasure.forgeValue, target);
    }
    if (['xinghan', 'canghai', 'qianjun', 'dalu'].includes(target.Treasure?.id)) {
        const name = { canghai: '沧海', qianjun: '千钧', dalu: '大橹' }[target.Treasure.id] || '星汉';
        if (target.Treasure.id === 'xinghan') special('星汉·不移', -target.Treasure.buyi, target);
        if (skill?.type === 2 && target.Treasure.id === 'canghai') special('沧海·坚忍', -target.Treasure.jianren, target);
        if (skill?.type === 2 && target.Treasure.forge === 'jianren') special(target.Treasure.id === 'canghai' ? '沧海·锻造坚忍' : '星汉·坚忍', -target.Treasure.forgeValue, target);
        if (target.Treasure.forge === 'jiebei' && target.Manger.Round >= 1 && target.Manger.Round <= 2) {
            special(`${name}·戒备`, -target.Treasure.forgeValue, target);
        }
    }
    if (target.Treasure?.id === 'qianjun' && ['confusion', 'rage', 'activeLimit', 'attackLimit']
        .some(name => target.State[name]?.rounds > 0)) special('千钧·安贞', -target.Treasure.anzhen, target);
    for (const reduction of damageInfo.treasureJishiReductions || []) special(reduction.name, -reduction.value, target);
    if (damageInfo.xinghanBuquReduction) special(`${treasureSpecs[target.Treasure?.id]?.name || '星汉'}·不屈`, -damageInfo.xinghanBuquReduction, target);
    if (damageInfo.xinghanWeishiReduction) special(`${treasureSpecs[target.Treasure?.id]?.name || '星汉'}·威势`, -damageInfo.xinghanWeishiReduction, target);
    if (attacker.Treasure?.id === 'yuanrong') {
        // 分兵的 damageInfo.isBasicAttack 为 true，因此也享受陷阵的普通攻击增伤。
        if (type === 1 && damageInfo.isBasicAttack) special('元戎·陷阵', attacker.Treasure.xianzhen);
        if (skill?.type === 3) {
            special('元戎·无畏', attacker.Treasure.wuwei * 2);
            if (attacker.Treasure.forge === 'xurui' && attacker.Storage.yuanrongXuruiStacks) {
                special('元戎·蓄锐', attacker.Storage.yuanrongXuruiStacks * attacker.Treasure.forgeValue);
            }
        }
        if ([2, 4].includes(type) && attacker.Treasure.forge === 'xuanfeng' && attacker.Storage.yuanrongXuanfengReady) {
            special('元戎·选锋', attacker.Treasure.forgeValue);
            damageInfo.yuanrongXuanfengApplied = true;
        }
    }
    if (['shenfeng', 'xiuni', 'longlin'].includes(attacker.Treasure?.id)) {
        const name = { shenfeng: '神锋', xiuni: '貅猊', longlin: '龙鳞' }[attacker.Treasure.id];
        if (attacker.Treasure.id === 'xiuni' && type === 1 && damageInfo.isBasicAttack && attacker.State.doubleAttack.rounds !== 0) {
            special('貅猊·迅猛', 20);
        }
        if (skill?.type === 3) {
            if (attacker.Treasure.id === 'shenfeng') special('神锋·无畏', attacker.Treasure.wuwei);
            if (attacker.Treasure.id === 'longlin' && skill.id === attacker.Skill) special('龙鳞·亢厉', attacker.Treasure.kangli * 2);
            if (attacker.Treasure.forge === 'xurui' && attacker.Storage.yuanrongXuruiStacks) {
                special(`${name}·蓄锐`, attacker.Storage.yuanrongXuruiStacks * attacker.Treasure.forgeValue);
            }
        }
        if ([2, 4].includes(type) && attacker.Treasure.forge === 'xuanfeng' && attacker.Storage.yuanrongXuanfengReady) {
            special(`${name}·选锋`, attacker.Treasure.forgeValue);
            damageInfo.yuanrongXuanfengApplied = true;
        }
    }
    if (attacker.Treasure?.id === 'shanjun' && skill?.type === 3) {
        if (attacker.Treasure.forge === 'wuwei') special('山君·无畏', attacker.Treasure.forgeValue);
        if (attacker.Treasure.forge === 'xurui' && attacker.Storage.yuanrongXuruiStacks) {
            special('山君·蓄锐', attacker.Storage.yuanrongXuruiStacks * attacker.Treasure.forgeValue);
        }
    }
    if (attacker.Treasure?.id === 'shaofu') {
        if (type === 1 && damageInfo.isBasicAttack) {
            if (attacker.Manger.Round >= 1 && attacker.Manger.Round <= 4) special('少府·陷阵', attacker.Treasure.xianzhen * 2);
            if (attacker.Treasure.forge === 'xianzhen') special('少府·锻造陷阵', attacker.Treasure.forgeValue);
        }
        if (skill?.type === 3 && attacker.Treasure.forge === 'wuwei') special('少府·无畏', attacker.Treasure.forgeValue);
    }
    if (attacker.Treasure?.id === 'qi') {
        if (type === 1) special('戚·勇猛', 8);
        if (type === 1 && damageInfo.isBasicAttack && attacker.Treasure.forge === 'xianzhen')
            special('戚·陷阵', attacker.Treasure.forgeValue);
        if (skill?.type === 3 && attacker.Treasure.forge === 'wuwei')
            special('戚·无畏', attacker.Treasure.forgeValue);
    }
    if (['kunwu', 'minghong'].includes(attacker.Treasure?.id)) {
        const name = attacker.Treasure.id === 'kunwu' ? '锟铻' : '铭鸿';
        if (skill?.id === attacker.Skill && skill.type === 2 && attacker.Treasure.id === 'kunwu')
            special('锟铻·亢厉', attacker.Treasure.kangli * 2);
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.id === 'minghong')
            special('铭鸿·亢厉', 10);
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.forge === 'kangli')
            special(`${name}·锻造亢厉`, attacker.Treasure.forgeValue);
    }
    if (attacker.Treasure?.id === 'jinjiu') {
        if (skill?.type === 2) special('金鸠·亢厉', attacker.Treasure.kangli);
        if ([1, 3].includes(type) && attacker.Storage.jinjiuYouyouStacks) {
            special('金鸠·鸠佑', attacker.Storage.jinjiuYouyouStacks * 6);
        }
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.forge === 'kangli') {
            special('金鸠·锻造亢厉', attacker.Treasure.forgeValue);
        }
        if (skill?.type === 2 && attacker.Treasure.forge === 'zhice') special('金鸠·至策', attacker.Treasure.forgeValue);
        if (attacker.Treasure.forge === 'jixu' && attacker.Manger.Round >= 1) {
            const continuous = Object.values(target.State.continuousDamage || {}).filter(effect => effect.expiresRound >= attacker.Manger.Round).length;
            const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit']
                .filter(name => target.State[name]?.rounds > 0).length;
            if (continuous + controls) special('金鸠·击虚', (continuous + controls) * attacker.Treasure.forgeValue);
        }
    }
    if (attacker.Treasure?.id === 'yanri') {
        if (skill?.id === attacker.Skill && skill.type === 2) special('掩日·亢厉', attacker.Treasure.kangli);
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.forge === 'kangli') special('掩日·锻造亢厉', attacker.Treasure.forgeValue);
        if (skill?.type === 2 && attacker.Treasure.forge === 'zhice') special('掩日·至策', attacker.Treasure.forgeValue);
        if (attacker.Treasure.forge === 'jixu' && attacker.Manger.Round >= 1) {
            const continuous = Object.values(target.State.continuousDamage || {}).filter(effect => effect.expiresRound >= attacker.Manger.Round).length;
            const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit'].filter(name => target.State[name]?.rounds > 0).length;
            if (continuous + controls) special('掩日·击虚', (continuous + controls) * attacker.Treasure.forgeValue);
        }
    }
    if (['tengshe', 'jushu'].includes(attacker.Treasure?.id)) {
        const name = attacker.Treasure.id === 'jushu' ? '钜黍' : '螣蛇';
        if (attacker.Treasure.id === 'jushu' && skill?.type === 3) special('钜黍·无畏', attacker.Treasure.wuwei);
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.forge === 'kangli') {
            special(`${name}·锻造亢厉`, attacker.Treasure.forgeValue);
        }
        if (skill?.type === 2 && attacker.Treasure.forge === 'zhice') special(`${name}·至策`, attacker.Treasure.forgeValue);
        if (attacker.Treasure.forge === 'jixu' && attacker.Manger.Round >= 1) {
            const continuous = Object.values(target.State.continuousDamage || {}).filter(effect => effect.expiresRound >= attacker.Manger.Round).length;
            const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit']
                .filter(name => target.State[name]?.rounds > 0).length;
            if (continuous + controls) special(`${name}·击虚`, (continuous + controls) * attacker.Treasure.forgeValue);
        }
    }
    if (attacker.Treasure?.id === 'canghai' && attacker.Storage.canghaiPolangRound === attacker.Manger.Round &&
        attacker.Storage.canghaiPolangStacks) {
        special('沧海·破浪', attacker.Storage.canghaiPolangStacks * 10);
    }
    if (target.Treasure?.id === 'fenran') special('奋髯·不移', -target.Treasure.buyi, target);
    if (target.Treasure?.id === 'jingni' && type === 1) special('惊鲵·不移', -target.Treasure.buyi, target);
    if (['zhengang', 'jingni', 'mingshangouyue'].includes(target.Treasure?.id) && skill?.type === 2 && target.Treasure.forge === 'jianren')
        special(`${{ zhengang: '真刚', jingni: '惊鲵', mingshangouyue: '冥山勾月' }[target.Treasure.id]}·坚忍`, -target.Treasure.forgeValue, target);
    if (['zhengang', 'jingni', 'mingshangouyue'].includes(attacker.Treasure?.id)) {
        const name = { zhengang: '真刚', jingni: '惊鲵', mingshangouyue: '冥山勾月' }[attacker.Treasure.id];
        if (attacker.Treasure.id === 'zhengang' && type === 1 && attacker.Manger.Round >= 1 && attacker.Manger.Round <= 2) special('真刚·盛气', 20);
        if (attacker.Treasure.id === 'mingshangouyue' && skill?.id === attacker.Skill && [2, 3].includes(skill.type)) special('冥山勾月·亢厉', attacker.Treasure.kangli);
        if (attacker.Treasure.forge === 'zhice' && skill?.type === 2) special(`${name}·至策`, attacker.Treasure.forgeValue);
    }
    if (['qulu', 'zhengjiaoqiang'].includes(attacker.Treasure?.id)) {
        const name = attacker.Treasure.id === 'qulu' ? '屈卢' : '狰角枪';
        if (skill?.type === 3) {
            special(`${name}·无畏`, attacker.Treasure.wuwei);
            if (attacker.Treasure.forge === 'wuwei') special(`${name}·锻造无畏`, attacker.Treasure.forgeValue);
        }
        if (type === 1 && damageInfo.isBasicAttack) {
            if (attacker.Treasure.id === 'zhengjiaoqiang') special('狰角枪·陷阵', 12);
            if (attacker.Treasure.forge === 'xianzhen') special(`${name}·锻造陷阵`, attacker.Treasure.forgeValue);
        }
    }
    if (attacker.Treasure?.id === 'fenran' && type === 1 && damageInfo.isBasicAttack &&
        attacker.Treasure.forge === 'xianzhen') special('奋髯·陷阵', attacker.Treasure.forgeValue);
    if (target.Treasure?.id === 'youpiao' && [2, 4].includes(type)) special('游飘·先知', -target.Treasure.xianzhi, target);
    if (attacker.Treasure?.id === 'chengying' && [2, 4].includes(type) && attacker.Manger.Round >= 1 &&
        (bonuses.chengyingStrategyHits || 0) < 2) special('承影·机先', 20);
    if (attacker.Treasure?.id === 'jingyangwanren') {
        if (skill?.type === 2) special('旌阳万仞·亢厉', attacker.Treasure.kangli);
        const fire = /燃烧|焚烧/.test(damageInfo.kind || '') || /火攻|火辎|火势风威/.test(skill?.name || '');
        const curse = /恐慌|妖术/.test(damageInfo.kind || '');
        if ([2, 4].includes(type) && (fire || curse)) special('旌阳万仞·睥睨', 10);
    }
    if (attacker.Treasure?.id === 'xuanyi') {
        if (type === 1 && skill?.type === 2) special('悬翳·亢厉', 10);
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.forge === 'kangli')
            special('悬翳·锻造亢厉', attacker.Treasure.forgeValue);
    }
    if (attacker.Treasure?.id === 'youpiao' && [2, 4].includes(type)) {
        if (skill?.type === 2) special('游飘·妙算', attacker.Treasure.miaosuan);
        const fire = /燃烧|焚烧/.test(damageInfo.kind || '') || /火攻|火辎|火势风威/.test(skill?.name || '');
        const curse = /恐慌|妖术/.test(damageInfo.kind || '');
        if (fire && attacker.Treasure.forge === 'quhuo') special('游飘·驱火', attacker.Treasure.forgeValue);
        if (curse && attacker.Treasure.forge === 'xuanhuo') special('游飘·炫惑', attacker.Treasure.forgeValue);
    }
    if (['chengying', 'jingyangwanren'].includes(attacker.Treasure?.id) && [2, 4].includes(type)) {
        const name = attacker.Treasure.id === 'chengying' ? '承影' : '旌阳万仞';
        const fire = /燃烧|焚烧/.test(damageInfo.kind || '') || /火攻|火辎|火势风威/.test(skill?.name || '');
        const curse = /恐慌|妖术/.test(damageInfo.kind || '');
        if (fire && attacker.Treasure.forge === 'quhuo') special(`${name}·驱火`, attacker.Treasure.forgeValue);
        if (curse && attacker.Treasure.forge === 'xuanhuo') special(`${name}·炫惑`, attacker.Treasure.forgeValue);
    }
    if (attacker.Treasure?.id === 'wuhao') {
        const ownMainSkill = skill?.id === attacker.Skill && [2, 3].includes(skill.type);
        if (ownMainSkill) {
            special('乌号·亢厉', attacker.Treasure.kangli * 2);
            if (attacker.Treasure.forge === 'kangli') special('乌号·锻造亢厉', attacker.Treasure.forgeValue);
        }
        const enemies = attacker.BattleCamp === 'blue' ? attacker.Manger.RedTeam.hero : attacker.Manger.BlueTeam.hero;
        const livingArms = enemies.filter(hero => hero.Arms > 0).map(hero => hero.Arms);
        if (livingArms.length && target.Arms === Math.min(...livingArms)) special('乌号·逐胜', 15);
        if (skill?.type === 2 && attacker.Treasure.forge === 'zhice') special('乌号·至策', attacker.Treasure.forgeValue);
        if (attacker.Treasure.forge === 'jixu' && attacker.Manger.Round >= 1) {
            const continuous = Object.values(target.State.continuousDamage || {}).filter(effect => effect.expiresRound >= attacker.Manger.Round).length;
            const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit']
                .filter(name => target.State[name]?.rounds > 0).length;
            if (continuous + controls) special('乌号·击虚', (continuous + controls) * attacker.Treasure.forgeValue);
        }
    }
    if (attacker.Treasure?.id === 'xushibishou' && attacker.Treasure.forge === 'kangli' &&
        skill?.id === attacker.Skill && [2, 3].includes(skill.type)) {
        special('徐氏匕首·亢厉', attacker.Treasure.forgeValue);
    }
    if (attacker.Treasure?.id === 'weizhisan_gong') {
        const fire = /燃烧|焚烧/.test(damageInfo.kind || '') || /火攻|火辎|火势风威/.test(skill?.name || '');
        if ([2, 4].includes(type) && fire) special('位至三公·炎势', attacker.Treasure.yanshi);
        if (skill?.id === attacker.Skill && [2, 3].includes(skill.type) && attacker.Treasure.forge === 'kangli') {
            special('位至三公·锻造亢厉', attacker.Treasure.forgeValue);
        }
        if (skill?.type === 2 && attacker.Treasure.forge === 'zhice') special('位至三公·至策', attacker.Treasure.forgeValue);
        if (attacker.Treasure.forge === 'jixu' && attacker.Manger.Round >= 1) {
            const continuous = Object.values(target.State.continuousDamage || {}).filter(effect => effect.expiresRound >= attacker.Manger.Round).length;
            const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit']
                .filter(name => target.State[name]?.rounds > 0).length;
            if (continuous + controls) special('位至三公·击虚', (continuous + controls) * attacker.Treasure.forgeValue);
        }
    }
    if (attacker.Treasure?.id === 'louying' && attacker.Treasure.forge === 'shanzhan' &&
        [1, 2, 4].includes(type) && attacker.Storage.louyingShanzhanStacks > 0) {
        special('镂影·善战', attacker.Storage.louyingShanzhanStacks * 2);
    }

    if (target.Storage.chuewujin && target.Manger.Round >= 1 && target.Manger.Round <= 3 && target.isAttackLimit()) special('除恶务尽', -30, target);
    const qiqin = attacker.Storage.qiqinAllDamageSub;
    if (!damageInfo.ignoreQiqin && qiqin?.round === attacker.Manger.Round) special('七擒七纵', -qiqin.value, qiqin.source);
    if (damageInfo.jianzuReduction) {
        const reduction = damageInfo.jianzuReduction === true ? 50 : damageInfo.jianzuReduction;
        special('健卒不殆', -reduction, target);
    }
    const heyi = attacker.Storage.heyiBasicAttackReduction;
    if (type === 1 && damageInfo.isBasicAttack && attacker.Storage.fangyuanSource) special('方圆', -20, attacker.Storage.fangyuanSource);
    if (type === 1 && damageInfo.isBasicAttack && heyi && heyi.round === attacker.Manger.Round) special('鹤翼', -20, heyi.source);
    if (type === 1 && damageInfo.isBasicAttack && !damageInfo.isSplitAttack && attacker.Storage.henge) special('衡轭', attacker.Storage.henge);
    for (const effect of attacker.Storage.biruiZhiqiReductions || []) {
        if (effect.stacks > 0) special('避锐治气', -effect.stacks * 10, effect.source);
    }
    if (damageInfo.danqiReduction) {
        special(damageInfo.danqiReduction.from.name, -damageInfo.danqiReduction.value, damageInfo.danqiReduction.hero);
    }

    if (value < 10) entries.push({ name: '增减伤下限', hero: '', value: 10 - value });
    if (value < 10) value = 10;
    damageInfo.damageModifiers = { total: Number((value - 100).toFixed(2)), entries };
    return value / 100;
}

// 计算攻防差
const calcAtkDefDiff = (atk, def) => {
    let diff = atk - def;
    if (diff >= 0) {
        return keepTwoDecimal(3 - (500 / (250 + diff)))
    } else {
        return keepTwoDecimal(100 / (100 - diff))
    }
}

//计算谋略影响
const calcInteEffect = (inte) => {
    inte = Math.floor(inte)
    if (inte <= 50) {
        return 1;
    } else {
        return Math.ceil(100 - (75 - (9375 / (75 + inte)))) / 100;
    }
}

const recoveryBase = arms => Math.round(arms * 300 / (3500 + arms));

// 属性被削减后，恢复率可能低于零。保持原来的取整顺序，恢复不能反向扣兵。
const recoveryAmount = (arms, multiplier) => Math.max(0, Math.floor(recoveryBase(arms) * multiplier));

export const calcRecoverAtRate = (arms, rate) => recoveryAmount(arms, rate / 100);

// 计算恢复
export const calcRecover = (self, rate, growRate, type = 1, snapshotInt = self.OriginAttrs.int) => {
    if(type == 1){
        return recoveryAmount(self.OriginAttrs.arms, calcRecoverRate(snapshotInt, rate, growRate));
    }else{
        return recoveryAmount(self.Arms, calcRecoverRate(self.Attrs.int, rate, growRate));
    }
}

// 受防御影响的恢复，沿用普通恢复的兵力基数与取整顺序。
export const calcDefenseRecover = (self, rate, growRate, type = 2) => {
    const arms = type === 1 ? self.OriginAttrs.arms : self.Arms;
    const defense = type === 1 ? self.OriginAttrs.def : self.Attrs.def;
    const adjustedRate = keepTwoDecimal((rate + Math.floor((defense - 80) * growRate)) / 100);
    return recoveryAmount(arms, adjustedRate);
}

const calcRecoverRate = (int, rate, growRate) => {
    // let int = self.OriginAttrs.int;
    // 给定的恢复率为80谋略时的值 所以减去80
    int -= 80;

    let additionRate = Math.floor(int * growRate);

    return keepTwoDecimal((rate + additionRate) / 100);
}

// let xorshift = (function() {
//     let x = 123456789;
//     let y = 362436069;
//     let z = 521288629;
//     let w = 88675123;

//     return function() {
//         let t = (x ^ (x << 11));
//         x = y;
//         y = z;
//         z = w;
//         w = (w ^ (w >>> 19)) ^ (t ^ (t >>> 8));
//         return w;
//     };
// })();

// function getRandomBool(probability){
//     return (xorshift() / 0xFFFFFFFF) < probability;
// }

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        let j = Math.floor(random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

export function getRandomBool(probability) {
    if (Number.isFinite(probability) && !Number.isInteger(probability)) {
        return random() * 100 < probability;
    }
    // Preserve the shuffle and every random draw, without dynamically growing the array.
    const results = new Array(100);
    for (let i = 0; i < 100; i++) results[i] = i < probability;
    shuffleArray(results);
    return results[Math.floor(random() * 100)];
}

export function getRandomInt(min, max) {
    return Math.floor(random() * (max - min + 1)) + min;
}
