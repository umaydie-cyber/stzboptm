export const MAX_EQUIPPED_SKILL_LEVEL = 10;
const configurableSkillIds = new Set([
    1002, 1012, 1014, 1031, 1045, 1079, 1080, 1083, 1116, 1117, 1142, 1149, 1205, 1207,
    1267, 1268, 1279, 1289, 1304, 1333, 1335, 1339, 1342, 1343
]);

export const supportsEquippedSkillLevel = id => configurableSkillIds.has(Number(id));
export const isEquippedSkillLevel = level =>
    Number.isInteger(level) && level >= 1 && level <= MAX_EQUIPPED_SKILL_LEVEL;

export function getEquippedSkillLevel(hero, id) {
    const level = hero.skillLevels?.[id];
    return supportsEquippedSkillLevel(id) && isEquippedSkillLevel(level) ? level : MAX_EQUIPPED_SKILL_LEVEL;
}

export function keepEquippedSkillLevels(hero, equipskill = hero.equipskill) {
    return Object.fromEntries(Object.entries(hero.skillLevels ?? {})
        .filter(([id]) => supportsEquippedSkillLevel(id) && equipskill.some(skill => String(skill) === id)));
}
