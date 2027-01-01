export const MAX_EQUIPPED_SKILL_LEVEL = 10;

// 实例化时才套用等级刻度和距离，避免不同武将共用的战法模板互相影响。
export function skillForBattle(skill, battleLevel, rangeBonus = 0) {
    if (!skill || (!rangeBonus && !battleLevel)) return skill;
    const rate = battleLevel && skill.rateAtLevel ? skill.rateAtLevel(battleLevel) : skill.rate;
    return { ...skill, rate, limit: skill.limit + rangeBonus, ...(battleLevel && { battleLevel }) };
}

const configurableSkillIds = new Set([
    1002, 1005, 1012, 1014, 1023, 1031, 1032, 1034, 1044, 1045, 1067, 1079, 1080, 1083, 1085, 1089, 1109, 1116, 1117,
    1119, 1142, 1149, 1156, 1167, 1175, 1184, 1196, 1203, 1205, 1207, 1260, 1267, 1268, 1273, 1275, 1279,
    1289, 1292, 1304, 1313, 1333, 1335, 1339, 1342, 1343, 1349, 1355, 1358, 1361, 1366, 1368, 1370, 1371, 1372, 1376,
    1379, 1380, 1381, 1384
]);

export const supportsEquippedSkillLevel = id => configurableSkillIds.has(Number(id));
export const isEquippedSkillLevel = level =>
    Number.isInteger(level) && level >= 1 && level <= MAX_EQUIPPED_SKILL_LEVEL;

export function getEquippedSkillLevel(hero, id) {
    const level = hero.skillLevels?.[id];
    return supportsEquippedSkillLevel(id) && isEquippedSkillLevel(level) ? level : MAX_EQUIPPED_SKILL_LEVEL;
}

export function formatSkillLevel(skill, level) {
    const detail = skill.levelLabel?.(level);
    return detail ? `Lv.${level} · ${detail}` : `Lv.${level}`;
}

export function keepEquippedSkillLevels(hero, equipskill = hero.equipskill) {
    return Object.fromEntries(Object.entries(hero.skillLevels ?? {})
        .filter(([id]) => supportsEquippedSkillLevel(id) && equipskill.some(skill => String(skill) === id)));
}
