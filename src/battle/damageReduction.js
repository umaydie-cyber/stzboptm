// 全伤害减免按两种受到伤害的效果判定。施加时确定范围，旧效果到期不补回被拦截的部分。
const both = { beAttackDamageSub: true, beInteDamageSub: true, label: '受到的所有伤害降低' };
const attackOnly = { beAttackDamageSub: true, beInteDamageSub: false, label: '受到攻击伤害降低' };
const strategyOnly = { beAttackDamageSub: false, beInteDamageSub: true, label: '受到策略攻击伤害降低' };

export function reductionApplies(effect, type) {
    if (!effect) return false;
    const { reductionScope: scope = both } = effect;
    if (!scope) return false;
    if (type === 1 || type === 3) return scope.beAttackDamageSub;
    if (type === 2 || type === 4) return scope.beInteDamageSub;
    return false;
}

// 不在通用状态栏中的常驻指挥减伤。白衣、匠心在准备时读取一次，普通伤害在命中时读取。
export function appendCommandReductions(target, type, modifiers, preparing = false) {
    const s = target.Storage;
    const inBattle = target.Manger.Round >= 1 || preparing;
    if (reductionApplies(s.dangdiZhijueReduction, type)) modifiers.push(s.dangdiZhijueReduction);
    const protection = s.jiuchiRoulin;
    if (inBattle && protection?.protected && reductionApplies(protection, type)) {
        modifiers.push({ name: protection.skill.name, value: -protection.reduction, hero: protection.source });
    }
    const formation = s.xingbingLiezhen;
    if (formation?.reduction && reductionApplies(formation, type)) {
        modifiers.push({ name: formation.skill.name, value: -formation.reduction, hero: formation.source });
    }
    const front = s.xingbingZhiji;
    if (inBattle && front?.damageReduction && reductionApplies(front, type)) {
        modifiers.push({ name: front.name, value: -front.damageReduction, hero: front.hero });
    }
}

// 特殊减伤仍按原战法的时点衰减、消耗和移除。查找时只考虑实际生效的那一项。
export function damageReductionSource(hero, name, skillType) {
    const state = hero.State[name][hero.getSkillTypeName(skillType)];
    if (state) return { skill: state.from, source: state.hero };
    if (skillType === 2 && name === 'beInteDamageSub' && hero.State.nextInteDamageSub) {
        const next = hero.State.nextInteDamageSub;
        return { skill: next.from, source: next.hero };
    }
    const s = hero.Storage;
    if (skillType === 1 && name === 'beAttackDamageSub' && s.yifudangguan?.damageReductionScale) {
        return s.yifudangguan;
    }
    if (skillType !== 1 && skillType !== 4) return;
    const effects = skillType === 1 ? [
        s.dangdiZhijueReduction, hero.Manger.Round <= 8 && s.simayanReduction,
        s.jiuchiRoulin?.protected && s.jiuchiRoulin,
        s.xingbingLiezhen?.reduction && s.xingbingLiezhen,
        s.xingbingZhiji?.damageReduction && s.xingbingZhiji,
        s.maliangReduction
    ] : [
        s.manwangReduction, s.bubuWeiying, s.bingwuReduction,
        s.duanshouReduction > 0 && s.duanshouEffect
    ];
    return effects.find(effect => effect && (effect.round == null || effect.round === hero.Manger.Round) &&
        (effect.reductionScope === undefined || effect.reductionScope?.[name]));
}

export function availableReduction(hero, skill, source) {
    const attack = damageReductionSource(hero, 'beAttackDamageSub', skill.type);
    const strategy = damageReductionSource(hero, 'beInteDamageSub', skill.type);
    if (!attack && !strategy) return both;
    const incoming = { skill, hero: source };
    if (attack && strategy && attack.skill === strategy.skill && attack.source === strategy.source) {
        hero.recordEffectConflict('受到攻击伤害降低、受到策略攻击伤害降低', incoming, attack);
        return null;
    }
    if (attack) hero.recordEffectConflict(attackOnly.label, incoming, attack);
    if (strategy) hero.recordEffectConflict(strategyOnly.label, incoming, strategy);
    if (attack && strategy) return null;
    return attack ? strategyOnly : attackOnly;
}
