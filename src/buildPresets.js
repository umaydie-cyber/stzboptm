import { treasureSpecs, TREASURE_BASE_POINTS, TREASURE_MAX_POINTS, TREASURE_SECOND_UNLOCK_POINTS } from './battle/treasures';
import { __HEROS__, regularHeroes } from './battle/heros';
import { __SKILLS__, hasAwakeningConflict, BIRUI_ZHIQI_ID, hasZhenjiCuifengConflict, isZhenjiCuifengSkill } from './battle/skills';
import { effectiveArmy } from './battle/armys';
import { infantryTypesForHero } from './battle/infantryTypes';
import { INFANTRY_TRAIT_IDS } from './battle/infantryTraits';
import { cavalryTypesForHero } from './battle/cavalryTypes';
import { CAVALRY_TRAIT_IDS } from './battle/cavalryTraits';
import { BOW_TYPE_IDS } from './battle/bowTypes';
import { BOW_TRAIT_IDS } from './battle/bowTraits';
import { createHeroConfig, HERO_ATTRIBUTES, isHeroTrait, resolveLandGuardSkills } from './heroPool';
import { isEquippedSkillLevel, keepEquippedSkillLevels } from './battle/equippedSkillLevels';

export const PRESET_STORAGE_KEY = 'stzboptm.myBuilds.v1';
export const EARLY_GAME_PRESET_STORAGE_KEY = 'stzboptm.earlyGameBuilds.v1';
export const ENVIRONMENT_STORAGE_KEY = 'stzboptm.environmentTeams.v1';
export const EARLY_GAME_ENVIRONMENT_STORAGE_KEY = 'stzboptm.earlyGameEnvironmentTeams.v1';
export const LEVEL_FOUR_ENVIRONMENT_STORAGE_KEY = 'stzboptm.levelFourEnvironmentTeams.v1';
export const LEVEL_SIX_ENVIRONMENT_STORAGE_KEY = 'stzboptm.levelSixEnvironmentTeams.v1';
export const LEVEL_SEVEN_CITY_ENVIRONMENT_STORAGE_KEY = 'stzboptm.levelSevenCityEnvironmentTeams.v1';
export const LEVEL_EIGHT_ENVIRONMENT_STORAGE_KEY = 'stzboptm.levelEightEnvironmentTeams.v1';
export const LEVEL_SEVEN_ENVIRONMENT_STORAGE_KEY = 'stzboptm.levelSevenEnvironmentTeams.v1';
const heroIds = new Set(__HEROS__.map(hero => hero.id));
const regularHeroIds = new Set(regularHeroes.map(hero => hero.id));
const landGuards = new Map(__HEROS__.filter(hero => hero.landGuard).map(hero => [hero.id, hero.landGuard]));
const skillIds = new Set(__SKILLS__.map(skill => skill.id));
const camps = ['swift', 'iron', 'strategy', 'martial'];
const level = value => Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 10;
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const attributes = Object.keys(HERO_ATTRIBUTES);

function validHeroStats(hero) {
    return plain(hero) && heroIds.has(Number(hero.id)) &&
        (hero.heroTrait === undefined || isHeroTrait(hero.heroTrait)) &&
        Number.isInteger(Number(hero.level)) && Number(hero.level) >= 1 && Number(hero.level) <= 50 &&
        Number.isInteger(Number(hero.up)) && Number(hero.up) >= 0 && Number(hero.up) <= 5 &&
        Number.isInteger(Number(hero.arms)) && Number(hero.arms) >= 1 && plain(hero.extraAttrsAlloc) &&
        attributes.every(key => Number.isFinite(Number(hero.extraAttrsAlloc[key])) && Number(hero.extraAttrsAlloc[key]) >= 0);
}

export function validateBuild(build, { repairZhenjiConflict = false } = {}) {
    if (!plain(build) || !Array.isArray(build.heros) || build.heros.length !== 3 ||
        !Number.isFinite(Number(build.morale)) || Number(build.morale) < 0 || Number(build.morale) > 200 ||
        !level(build.generalPlatformLevel) || !plain(build.fourCampLevels) ||
        camps.some(key => !level(build.fourCampLevels[key]))) throw new Error('构筑的士气、点将台或四大营数据无效');
    if (build.zongheng !== undefined && typeof build.zongheng !== 'boolean') throw new Error('构筑的纵横设置无效');
    for (const hero of build.heros) {
        if (!validHeroStats(hero) ||
            !Array.isArray(hero.equipskill) || hero.equipskill.length !== 2 ||
            hero.equipskill.some(id => id != null && id !== 0 && !skillIds.has(Number(id)))) {
            throw new Error('构筑中的武将或战法数据无效');
        }
        if (hero.treasure != null && (!plain(hero.treasure) || typeof hero.treasure.id !== 'string')) {
            throw new Error('构筑中的宝物数据无效');
        }
        if (hero.skillLevels !== undefined && (!plain(hero.skillLevels) ||
            !Object.values(hero.skillLevels).every(isEquippedSkillLevel))) {
            throw new Error('战法等级须为 1 至 10 的整数');
        }
        validateHeroTroops(hero);
    }
    if (!repairZhenjiConflict && hasAwakeningConflict(build))
        throw new Error('同一武将最多携带一个可觉醒战法（含普通版）');
    if (!repairZhenjiConflict && hasZhenjiCuifengConflict(build))
        throw new Error('同一队伍只能携带一个震极摧锋战法');
    const copy = JSON.parse(JSON.stringify(build));
    if (copy.heros.every(hero => landGuards.has(Number(hero.id)))) {
        copy.generalPlatformLevel = 0;
        copy.fourCampLevels = Object.fromEntries(camps.map(key => [key, 0]));
        copy.zongheng = false;
    }
    let hasSeriesSkill = false;
    for (const hero of copy.heros) {
        const guard = landGuards.get(Number(hero.id));
        if (guard) {
            delete hero.skillLevels;
            hero.equipskill = [...resolveLandGuardSkills(guard, hero.equipskill)];
            Object.assign(hero, guard.troops);
            continue;
        }
        hero.equipskill = hero.equipskill.map(id => {
            if (!isZhenjiCuifengSkill(id)) return id;
            if (hasSeriesSkill) return 0;
            hasSeriesSkill = true;
            return id;
        });
        // 旧配置的携带槽里，1105 指的是当时可学习的避锐治气。
        hero.equipskill = hero.equipskill.map(id => Number(id) === 1105 ? BIRUI_ZHIQI_ID : id);
        if (hero.skillLevels) {
            hero.skillLevels = keepEquippedSkillLevels(hero);
            if (!Object.keys(hero.skillLevels).length) delete hero.skillLevels;
        }
    }
    return copy;
}

// 旧存档仍可打开并修改。用于测评或导出前，再按定义顺序核对宝物词条。
export function validateEvaluationBuild(build) {
    const copy = validateBuild(build);
    for (const { treasure } of copy.heros) {
        if (!treasure) continue;
        if (!Object.hasOwn(treasureSpecs, treasure.id)) throw new Error('构筑中有未识别的宝物');
        const spec = treasureSpecs[treasure.id];
        const first = Number(treasure[spec.first]);
        const second = Number(treasure[spec.second]);
        const max = TREASURE_MAX_POINTS + TREASURE_BASE_POINTS;
        if (![first, second].every(n => Number.isInteger(n) && n >= TREASURE_BASE_POINTS) ||
            first + second > max || (second > TREASURE_BASE_POINTS && first < TREASURE_SECOND_UNLOCK_POINTS) ||
            (first + second === max && first !== TREASURE_MAX_POINTS && first !== TREASURE_SECOND_UNLOCK_POINTS)) {
            throw new Error(`请调整「${spec.name}」的加点。第一词条达到 6 点才能升级第二词条，满点仅支持 11/1 或 6/6。`);
        }
    }
    return copy;
}

function validateHeroTroops(hero) {
    const army = effectiveArmy(__HEROS__.find(item => item.id === Number(hero.id)), hero);
    if (hero.infantryType != null && (!infantryTypesForHero(hero.id).some(type => type.id === hero.infantryType) ||
        (army !== 2 && hero.infantryType !== 'basic'))) {
        throw new Error('构筑中的步兵兵种数据无效');
    }
    if (hero.infantryTraits != null && (!Array.isArray(hero.infantryTraits) || hero.infantryTraits.length > 2 ||
        new Set(hero.infantryTraits).size !== hero.infantryTraits.length ||
        hero.infantryTraits.some(id => !INFANTRY_TRAIT_IDS.has(id)) ||
        (hero.infantryTraits.length > 0 && (army !== 2 ||
            !hero.infantryType || hero.infantryType === 'basic')))) {
        throw new Error('构筑中的步兵特性数据无效');
    }
    if (hero.cavalryType != null && (!cavalryTypesForHero(hero.id, hero.level).some(type => type.id === hero.cavalryType) ||
        (army !== 3 && hero.cavalryType !== 'basic'))) {
        throw new Error('构筑中的骑兵兵种数据无效');
    }
    if (hero.cavalryTraits != null && (!Array.isArray(hero.cavalryTraits) || hero.cavalryTraits.length > 2 ||
        new Set(hero.cavalryTraits).size !== hero.cavalryTraits.length ||
        hero.cavalryTraits.some(id => !CAVALRY_TRAIT_IDS.has(id)) ||
        (hero.cavalryTraits.length > 0 && (army !== 3 ||
            !hero.cavalryType || hero.cavalryType === 'basic')))) {
        throw new Error('构筑中的骑兵特性数据无效');
    }
    if (hero.bowType != null && (!BOW_TYPE_IDS.has(hero.bowType) ||
        (army !== 1 && hero.bowType !== 'basic'))) {
        throw new Error('构筑中的弓兵兵种数据无效');
    }
    if (hero.bowTraits != null && (!Array.isArray(hero.bowTraits) || hero.bowTraits.length > 2 ||
        new Set(hero.bowTraits).size !== hero.bowTraits.length ||
        hero.bowTraits.some(id => !BOW_TRAIT_IDS.has(id)) ||
        (hero.bowTraits.length > 0 && (army !== 1 ||
            !hero.bowType || hero.bowType === 'basic')))) {
        throw new Error('构筑中的弓兵特性数据无效');
    }
}

export function parseBuildPresets(text, options) {
    const data = JSON.parse(text);
    if (!plain(data) || data.version !== 1 || !Array.isArray(data.presets)) throw new Error('不是有效的构筑 JSON 文件');
    return data.presets.map(item => {
        if (!plain(item) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 60) {
            throw new Error('构筑名称无效');
        }
        return { id: typeof item.id === 'string' ? item.id : '', name: item.name.trim(), build: validateBuild(item.build, options) };
    });
}

export const serializeBuildPresets = presets => JSON.stringify({ version: 1, presets }, null, 2);

export function validateEnvironmentWeight(value) {
    const weight = Number(value);
    if (!Number.isInteger(weight) || weight < 1 || weight > 100) throw new Error('环境队伍权重必须是 1–100 的整数');
    return weight;
}

export function parseEnvironmentTeams(text, options) {
    const data = JSON.parse(text);
    if (!plain(data) || data.version !== 1 || !Array.isArray(data.teams)) throw new Error('环境队伍数据无效');
    return data.teams.map(item => {
        if (!plain(item) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 60) {
            throw new Error('环境队伍名称无效');
        }
        return { id: typeof item.id === 'string' ? item.id : '', name: item.name.trim(), weight: validateEnvironmentWeight(item.weight), build: validateBuild(item.build, options) };
    });
}

export const serializeEnvironmentTeams = (teams, builtInCount) => JSON.stringify({ version: 1, teams, builtInCount });

export function parseHeroPool(text, { allowLegacy = false } = {}) {
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!plain(data)) throw new Error('武将池 JSON 格式无效');
    // 旧版浏览器存档直接以武将 ID 为键。
    let heroes = data.heroes;
    if (allowLegacy && !Object.hasOwn(data, 'version')) heroes = data;
    else if (data.version !== 1) throw new Error('武将池 JSON 版本无效');
    if (!plain(heroes)) throw new Error('武将池 JSON 格式无效');

    return Object.fromEntries(Object.entries(heroes).flatMap(([id, entry]) => {
        if (!plain(entry) || typeof entry.enabled !== 'boolean' || !validHeroStats(entry.config) ||
            String(Number(entry.config.id)) !== id) {
            throw new Error(`武将 ${id} 的配置无效`);
        }
        if (!regularHeroIds.has(Number(id))) return [];
        const { config } = entry;
        validateHeroTroops(config);
        const defaults = createHeroConfig(Number(id));
        const normalized = Object.fromEntries(Object.keys(defaults).map(key => [key, config[key] ?? defaults[key]]));
        if (config.heroTrait) normalized.heroTrait = config.heroTrait;
        for (const key of ['id', 'level', 'up', 'arms']) normalized[key] = Number(normalized[key]);
        normalized.extraAttrsAlloc = Object.fromEntries(attributes.map(key => [key, Number(config.extraAttrsAlloc[key])]));
        return [[id, { enabled: entry.enabled, config: normalized }]];
    }));
}

export const serializeHeroPool = pool => JSON.stringify({ version: 1, heroes: pool }, null, 2);

// 仅在重新导入星团环境时同步旧版默认加点，保留其他配置和自定义加点。
const decemberAllocations = {
    'env-20261217-configured-1026-1009-1027': {
        1026: [[0, 0, 80, 10], [0, 0, 77, 13]]
    },
    'env-20261217-configured-1018-1004-1019': {
        1018: [[50, 0, 0, 40]],
        1004: [[0, 0, 25, 65]]
    }
};

export function refreshSeasonPoints(saved, incoming) {
    const defaults = decemberAllocations[saved.id];
    if (!defaults || saved.id !== incoming?.id) return saved;
    const current = saved.build.heros;
    const next = incoming.build.heros;
    if (current.length !== next.length || current.some((hero, i) => hero.id !== next[i].id)) return saved;
    const heros = current.map((hero, i) => {
        const { atk, def, int, spd } = hero.extraAttrsAlloc;
        const matches = defaults[hero.id]?.some(points =>
            [atk, def, int, spd].every((value, index) => value === points[index]));
        return matches ? { ...hero, extraAttrsAlloc: { ...next[i].extraAttrsAlloc } } : hero;
    });
    if (heros.every((hero, i) => hero === current[i])) return saved;
    return { ...saved, build: { ...saved.build, heros } };
}
