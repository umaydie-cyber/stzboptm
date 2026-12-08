export const HERO_POOL_STORAGE_KEY = 'stzboptm.heroPool.v1';
export const HERO_ATTRIBUTES = { atk: '攻击', def: '防御', int: '谋略', spd: '速度' };
export const DEFAULT_HERO_ARMS = 10000;
export const DEFAULT_HERO_LEVEL = 40;
export const EARLY_GAME_HERO_LEVEL = 10;

export const earlyGameHeroArms = (level, camp) => level * (camp === 'red' ? 10 : 100);

export function heroAttributePoints(level) {
    return Math.floor(level / 10) * 10 + 50;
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
