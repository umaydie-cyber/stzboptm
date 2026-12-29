import { regularHeroes } from '../battle/heros';
import { __SKILLS__ } from '../battle/skills';
import { ARMY_OPTIONS, effectiveArmy } from '../battle/armys';
import { getEquippedSkillLevel } from '../battle/equippedSkillLevels';
import { HERO_ATTRIBUTES } from '../heroPool';

export const heroes = new Map(regularHeroes.map(h => [h.id, h]));
export const skills = new Map(__SKILLS__.map(s => [s.id, s]));
export const attributes = Object.keys(HERO_ATTRIBUTES);
export const positions = ['大营', '中军', '前锋'];
export const campKeys = ['swift', 'iron', 'strategy', 'martial'];
export const isObject = x => x !== null && typeof x === 'object' &&
    (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null || x instanceof TeamConfig);
export const integer = (x, min, max = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(x) && x >= min && x <= max;

// The array index is the position. Never persist a second editable copy of derived fields.
export class TeamConfig {
    constructor(build, context = {}) {
        if (!isObject(context) || Object.keys(context).some(k => !['season','inventory'].includes(k)))
            throw TypeError('TeamConfig context must contain only season and inventory');
        const {season = {}, inventory = {}} = context;
        this.schemaVersion = 1;
        this.mode = 'regular';
        this.build = structuredClone(build);
        this.season = structuredClone(season);
        this.inventory = structuredClone(inventory);
    }

    static draft(context) {
        return new TeamConfig({
            morale: 100, generalPlatformLevel: 0, zongheng: false,
            fourCampLevels: Object.fromEntries(campKeys.map(k => [k, 0])),
            heros: [null, null, null]
        }, context);
    }
}

export function asConfig(input) {
    return isObject(input) && Object.hasOwn(input, 'heros')
        ? {schemaVersion: 1, mode: 'regular', build: input, season: {}, inventory: {}}
        : input;
}

export function describe(build) {
    const units = build.heros.map((h, i) => {
        const hero = heroes.get(h.id);
        return {
            position: positions[i], id: h.id, camp: hero.camp, cost10: hero.cost,
            army: effectiveArmy(hero, h), arms: h.arms,
            mainSkill: {id: hero.skill, level: null, source: 'engine'},
            learned: h.equipskill.map(id => id ? {id, level: getEquippedSkillLevel(h, id)} : null)
        };
    });
    return {
        units, totalCost10: units.reduce((sum,u) => sum + u.cost10, 0),
        totalArms: units.reduce((sum,u) => sum + u.arms, 0)
    };
}

// Sort object keys only. Normalize defaults known to have identical engine semantics.
function ordered(value) {
    if (Array.isArray(value)) return value.map(ordered);
    if (!isObject(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, ordered(value[k])]));
}

export function normalized(config) {
    const {build, season, inventory} = structuredClone(config);
    build.zongheng ??= false;
    for (const h of build.heros) {
        delete h.animation;
        h.equipskill = h.equipskill.map(id => id ?? 0);
        for (const {typeKey,traitsKey} of Object.values(ARMY_OPTIONS)) {
            h[typeKey] ??= 'basic';
            h[traitsKey] ??= [];
        }
        if (h.treasure == null) delete h.treasure;
        if (h.skillLevels) {
            for (const id of Object.keys(h.skillLevels)) {
                if (h.skillLevels[id] === getEquippedSkillLevel({}, id)) delete h.skillLevels[id];
            }
            if (!Object.keys(h.skillLevels).length) delete h.skillLevels;
        }
    }
    // These are sets in the policy, unlike formation and skill arrays.
    for (const key of ['allowedCamps','bannedHeroes','bannedSkills','bannedTreasures']) {
        if (season[key]) season[key].sort();
    }
    return ordered({schemaVersion:1, mode:'regular', build, season, inventory});
}
