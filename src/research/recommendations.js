import { ARMY_OPTIONS } from '../battle/armyEvaluation';
import { __HEROS__ } from '../battle/heros';
import { __SKILLS__ } from '../battle/skills';
import { treasureSpecs } from '../battle/treasures';
import { HERO_ATTRIBUTES } from '../heroPool';

const positions = ['大营', '中军', '前锋'];
export const heroName = id => __HEROS__.find(hero => hero.id === Number(id))?.name || '未知武将';
export const skillName = id => __SKILLS__.find(skill => skill.id === Number(id))?.name || '未携带';

function heroPoints(points) {
    return Object.entries(HERO_ATTRIBUTES)
        .filter(([key]) => Number(points[key]) > 0)
        .map(([key, label]) => `${label} ${points[key]}`).join(' · ') || '未加点';
}

function treasureLabel(treasure) {
    if (!treasure) return '未装备';
    const spec = treasureSpecs[treasure.id];
    const forge = spec.forgeOptions.find(item => item.id === treasure.forge);
    const forging = forge ? `${forge.name} ${treasure.forgeValue}${forge.unit || '%'}` : '未锻造';
    return `${spec.name} · ${spec.firstName} ${treasure[spec.first]} / ${spec.secondName} ${treasure[spec.second]} · ${forging}`;
}

function troopLabel(army, { id, traits }) {
    const options = ARMY_OPTIONS[army];
    const type = options.types.find(item => item.id === id);
    return [type.name, ...traits.map(key => options.traits.find(item => item.id === key).name)].join(' · ');
}

export function describeChange(evaluation, slot, option, build) {
    const position = `${positions[slot.heroIndex]} · ${heroName(slot.heroId)}`;
    switch (evaluation) {
        case 'hero':
            return {
                position,
                before: `${heroName(slot.heroId)} · ${heroPoints(slot.currentAllocation)}`,
                after: `${heroName(option.id)} · ${heroPoints(build.heros[slot.heroIndex].extraAttrsAlloc)}`
            };
        case 'treasure':
            return { position, before: treasureLabel(slot.treasure), after: treasureLabel(option.treasure) };
        case 'army':
            return { position, before: troopLabel(slot.army, slot.troops), after: troopLabel(option.troops.army, option.troops) };
        default:
            return { position: `${position} · 战法 ${slot.slotIndex + 1}`, before: skillName(slot.skillId), after: skillName(option.id) };
    }
}

// Keep the actual simulated builds. Applying two independent best changes would
// produce a different, unmeasured lineup and may break skill constraints.
export function summarizeReplacements(report, getBuild) {
    const ranked = report.results.flatMap(slot => slot.replacements.map(option => ({ slot, option })))
        .sort((a, b) => b.option.score - a.option.score);
    const top = ranked.slice(0, 3);
    if (report.evaluation === 'hero' && top.every(({ slot, option }) => option.id === slot.heroId)) {
        const swap = ranked.find(({ slot, option }) => option.id !== slot.heroId);
        if (swap) top.push(swap);
    }
    const suggestions = top.map(({ slot, option }) => {
        const build = getBuild(option.buildIndex);
        return {
            build, score: option.score, rates: option.metrics.outcomeRates,
            ...describeChange(report.evaluation, slot, option, build)
        };
    });
    return { report, suggestions, best: suggestions[0] };
}
