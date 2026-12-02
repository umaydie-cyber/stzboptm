import { BOW_TYPES } from './bowTypes';
import { BOW_TRAITS } from './bowTraits';
import { INFANTRY_TYPES, infantryTypesForHero } from './infantryTypes';
import { INFANTRY_TRAITS } from './infantryTraits';
import { CAVALRY_TYPES } from './cavalryTypes';
import { CAVALRY_TRAITS } from './cavalryTraits';

/**
 * 兵种配置
 * 
 * Name: 兵种名称
 * Basic: 基础兵种
 */

export const __ARMS__ = [
    {
        id: 1,
        name: "弓兵",
        basic: 101,
    },
    {
        id: 2,
        name: "步兵",
        basic: 103,
    },
    {
        id: 3,
        name: "骑兵",
        basic: 102,
    },
    
]

export const ARMY_OPTIONS = {
    1: { typeKey: 'bowType', traitsKey: 'bowTraits', types: BOW_TYPES, traits: BOW_TRAITS },
    2: { typeKey: 'infantryType', traitsKey: 'infantryTraits', types: INFANTRY_TYPES, traits: INFANTRY_TRAITS },
    3: { typeKey: 'cavalryType', traitsKey: 'cavalryTraits', types: CAVALRY_TYPES, traits: CAVALRY_TRAITS }
};

export function effectiveArmy(hero, config) {
    return hero?.bowConversion && config.bowType === hero.bowConversion ? 1 : hero?.army;
}

export function armyTypesForHero(hero) {
    const options = ARMY_OPTIONS[hero?.army];
    if (!options) return [];
    const types = hero.army === 2 ? infantryTypesForHero(hero.id) : options.types;
    const choices = types.map(type => ({ ...type, army: hero.army }));
    if (hero.bowConversion) {
        choices.push({ ...BOW_TYPES.find(type => type.id === hero.bowConversion), army: 1 });
    }
    return choices;
}

export function withArmyChoice(config, { army, id, traits }) {
    const { typeKey, traitsKey } = ARMY_OPTIONS[army];
    return {
        ...config,
        infantryType: 'basic', infantryTraits: [],
        cavalryType: 'basic', cavalryTraits: [],
        bowType: 'basic', bowTraits: [],
        [typeKey]: id,
        [traitsKey]: id === 'basic' ? [] : (traits ?? config[traitsKey] ?? [])
    };
}
