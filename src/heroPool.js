import { keepTwoDecimal } from './uilts.js';

export const HERO_POOL_STORAGE_KEY = 'stzboptm.heroPool.v1';
export const HERO_ATTRIBUTES = { atk: '攻击', def: '防御', int: '谋略', spd: '速度' };
// 普通武将特性独立于兵种特性。旧构筑不指定时不加成。
export const HERO_TRAITS = {
    jingjinInt: { name: '精进·谋', attr: 'int', percent: 5 },
    jingjinSpd: { name: '精进·速', attr: 'spd', percent: 5 },
    angyangAtk: { name: '昂扬·攻', attackDamage: 5 }
};
export const isHeroTrait = id => typeof id === 'string' && Object.hasOwn(HERO_TRAITS, id);
export const DEFAULT_HERO_ARMS = 10000;
export const DEFAULT_HERO_LEVEL = 40;
export const EARLY_GAME_HERO_LEVEL = 10;

export const earlyGameHeroArms = (level, camp) => level * (camp === 'red' ? 10 : 100);

export function heroAttributePoints(level) {
    return Math.floor(level / 10) * 10 + 50;
}

// 武将面板与战斗初始化使用同一套成长、守军加成和加点。兵种、宝物等另行结算。
export function heroAttributesAtLevel(hero, level, allocation) {
    const bonus = hero.landGuard?.attributeBonus ?? 0;
    const attrs = { atk: 0, def: 0, int: 0, spd: 0, des: 0 };
    for (const key in attrs) {
        const base = keepTwoDecimal((hero.attrs[key] ?? 0) + (level - 1) * (hero.attrs_grow[key] ?? 0) + bonus);
        attrs[key] = keepTwoDecimal(base + (Number(allocation?.[key]) || 0));
    }
    return attrs;
}

export function createHeroConfig(id, arms = DEFAULT_HERO_ARMS) {
    return {
        id,
        level: DEFAULT_HERO_LEVEL,
        up: 5,
        arms,
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 },
        infantryType: 'basic',
        infantryTraits: [],
        cavalryType: 'basic',
        cavalryTraits: [],
        bowType: 'basic',
        bowTraits: []
    };
}

export function normalizeGuardLevel(guard, level) {
    return Math.max(1, Math.min(50, Math.floor(Number(level)) || guard.heroLevel));
}

export function resolveLandGuardSkills(guard, configuredSkills) {
    const alternate = guard.alternateEquipskill;
    if (alternate && configuredSkills?.length === alternate.length &&
        alternate.every((id, index) => id === Number(configuredSkills[index]))) return alternate;
    return guard.equipskill;
}

export function createLandGuardConfig(hero, equippedSkills) {
    const guard = hero.landGuard;
    return {
        ...createHeroConfig(hero.id, guard.arms),
        ...guard.troops,
        level: guard.heroLevel,
        up: 0,
        equipskill: [...resolveLandGuardSkills(guard, equippedSkills)],
        treasure: null
    };
}
