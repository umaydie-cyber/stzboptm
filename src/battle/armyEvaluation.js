import { ARMY_OPTIONS, armyTypesForHero } from './armys';
import { __HEROS__ } from './heros';

export { ARMY_OPTIONS } from './armys';

export function armyEvaluationVariants(army, current, heroId, level) {
    const hero = __HEROS__.find(hero => hero.id === heroId) ?? { id: heroId, army };
    return armyTypesForHero(hero, level).filter(({ id }) => id !== 'basic')
        .flatMap(({ id, army }) => {
            const { traits } = ARMY_OPTIONS[army];
            return traits.flatMap(({ id: first }, index) => traits.slice(index + 1)
                .map(({ id: second }) => ({ army, id, traits: [first, second] })));
        })
        .filter(({ army: targetArmy, id, traits }) => targetArmy !== army || id !== current.id ||
            current.traits.length !== traits.length ||
            !traits.every(trait => current.traits.includes(trait)));
}
