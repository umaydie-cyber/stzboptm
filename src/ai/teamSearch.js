import { createHeroConfig, heroAttributePoints, DEFAULT_HERO_ARMS } from '../heroPool';
import { ARMY_OPTIONS, armyTypesForHero, effectiveArmy, withArmyChoice } from '../battle/armys';
import { isZhenjiCuifengSkill } from '../battle/skills';
import { supportsEquippedSkillLevel, keepEquippedSkillLevels, isEquippedSkillLevel } from '../battle/equippedSkillLevels';
import { TeamConfig, asConfig, heroes, skills, attributes, integer, isObject } from './teamConfig';
import {
    checkContext, validateTeam, requireTeam, limits, heroAllowed, skillIssue,
    stockLeft, validArmy, validTreasure, variants
} from './teamValidator';
import { createRandom } from './random';
import { treasureSpecs, TREASURE_BASE_POINTS, TREASURE_MAX_POINTS } from '../battle/treasures';

const selectable = [...skills.values()].filter(s => s.study === true).map(s => s.id);
const byCost = [...heroes.values()].sort((a,b) => a.cost - b.cost || a.id - b.id);
const pick = (list,rng) => list[Math.floor(rng()*list.length)];
const roll = (max,rng) => 1 + Math.floor(rng()*max);
const clamp = (n,lo,hi) => Number.isSafeInteger(n) ? Math.max(lo,Math.min(hi,n)) : lo;

export function unit(c,id) {
    const bound = limits(c,id);
    const h = createHeroConfig(id,1);
    h.level = Math.min(h.level,bound.level);
    h.up = Math.min(h.up,bound.up);
    h.equipskill = [0,0];
    return h;
}

// Fill only empty positions. Reserve the cheapest possible completion before each random pick.
export function roster(c, ids, rng, forbidden = new Set()) {
    const fixed = ids.filter(id => id != null);
    const taken = new Set(fixed);
    if (taken.size !== fixed.length || fixed.some(id => !heroAllowed(c,heroes.get(id)))) return null;
    let budget = (c.season.maxCost10 ?? Infinity) - fixed.reduce((sum,id)=>sum+heroes.get(id).cost,0);
    if (budget < 0 || c.season.maxTotalArms < 3) return null;
    if (fixed.length === 3) return ids;
    const pool = byCost.filter(h => !taken.has(h.id) && !forbidden.has(h.skill) && heroAllowed(c,h));
    let missing = 3 - taken.size;
    if (pool.length < missing) return null;
    const result = ids.slice();
    for (let i=0; i<3; i++) {
        if (ids[i] != null) continue;
        missing--;
        const choices = pool.filter((hero,index) => {
            let cost = hero.cost;
            for (let j=0; j<missing; j++) cost += pool[j >= index ? j+1 : j].cost;
            return cost <= budget;
        });
        if (!choices.length) return null;
        const chosen = rng ? pick(choices,rng) : choices[0];
        pool.splice(pool.indexOf(chosen),1);
        result[i] = chosen.id;
        budget -= chosen.cost;
    }
    return result;
}

export function newArmy(h,rng) {
    const choice = pick(armyTypesForHero(heroes.get(h.id)),rng);
    const traits = ARMY_OPTIONS[choice.army].traits.map(t=>t.id);
    const first = pick(traits,rng);
    return withArmyChoice(h,{...choice,traits:[first,pick(traits.filter(id=>id!==first),rng)]});
}

// Selection and repair share the same occupancy rules. Repair leaves rejected slots empty.
function equip(c,rng) {
    const units = c.build.heros;
    const occupied = new Set(units.map(h=>heroes.get(h.id).skill));
    const used = new Map();
    let seriesUsed = false;
    for (const h of units) {
        const army = effectiveArmy(heroes.get(h.id),h);
        const previous = h.equipskill;
        h.equipskill = [0,0];
        for (let j=0; j<2; j++) {
            const legal = id => !skillIssue(c,id,army,occupied,h.equipskill[1-j],seriesUsed);
            const id = rng ? pick(selectable.filter(legal),rng) : previous[j];
            if (!id || !legal(id)) continue;
            h.equipskill[j] = id;
            occupied.add(id);
            seriesUsed ||= isZhenjiCuifengSkill(id);
            if (rng && supportsEquippedSkillLevel(id)) (h.skillLevels ??= {})[id] = roll(10,rng);
        }
        if (h.skillLevels) {
            const levels = keepEquippedSkillLevels(h);
            h.skillLevels = Object.fromEntries(Object.entries(levels).filter(([id,value]) =>
                String(Number(id)) === id && isEquippedSkillLevel(value)));
        }
        if (rng) {
            const choices = c.inventory.treasures || c.season.bannedTreasures ?
                variants.filter(t => stockLeft(c,t.id,used) > 0) : variants;
            const option = pick(choices,rng);
            if (option) h.treasure = {...option};
        }
        if (h.treasure != null) {
            const id = h.treasure.id;
            if (!validTreasure(h.treasure) || stockLeft(c,id,used) <= 0) delete h.treasure;
            else used.set(id,(used.get(id) ?? 0)+1);
        }
    }
}

export function generateRandomLegalTeam(seed, context = {}) {
    const rng = createRandom(seed);
    const c = TeamConfig.draft(context);
    const errors = checkContext(c);
    if (errors.length) throw Object.assign(Error('Invalid context'),{errors});
    const ids = roster(c,[null,null,null],rng);
    if (!ids) throw Object.assign(Error('没有可行的三将阵容'),{code:'NO_ROSTER'});
    let remaining = c.season.maxTotalArms ?? Number.MAX_SAFE_INTEGER;
    c.build.heros = ids.map((id,i)=>{
        const h = unit(c,id);
        const bound = limits(c,id);
        h.level = roll(bound.level,rng);
        h.up = roll(bound.up+1,rng)-1;
        const ceiling = Number.isFinite(bound.arms) ? bound.arms : DEFAULT_HERO_ARMS;
        h.arms = roll(Math.min(ceiling,remaining-(2-i)),rng);
        remaining -= h.arms;
        const points = heroAttributePoints(h.level);
        for (let j=0; j<points; j++) h.extraAttrsAlloc[pick(attributes,rng)]++;
        return newArmy(h,rng);
    });
    equip(c,rng);
    requireTeam(c);
    return c;
}

function changedPaths(before,after,path='build') {
    if (before === after) return [];
    if (before && after && typeof before === 'object' && typeof after === 'object') {
        const keys = new Set([...Object.keys(before),...Object.keys(after)]);
        return [...keys].flatMap(k=>changedPaths(before[k],after[k],path+'.'+k));
    }
    return [{path,before,after}];
}

export function repairTeam(input) {
    const initial = validateTeam(input);
    const failed = errors => ({success:false, team:null, errors, changes:[]});
    const c = asConfig(input);
    if (initial.valid) return {success:true, team:structuredClone(c), errors:[], changes:[]};
    if (checkContext(c).length || !Array.isArray(c.build?.heros) || c.build.heros.length !== 3)
        return failed(initial.errors);
    const team = structuredClone(c);
    const units = team.build.heros;
    // Try all retained position subsets, largest first. Never change account or season constraints.
    let ids;
    for (const mask of [7,3,5,6,1,2,4,0]) {
        ids = roster(team,Array.from(units,(h,i)=>mask & (1<<i) ? h?.id : null));
        if (ids) break;
    }
    if (!ids) return failed([...initial.errors,{code:'NO_ROSTER',path:'build.heros',message:'没有可行的三将阵容'}]);
    let remaining = c.season.maxTotalArms ?? Number.MAX_SAFE_INTEGER;
    team.build.heros = ids.map((id,i)=>{
        let h = units[i]?.id === id ? units[i] : unit(team,id);
        const bound = limits(team,id);
        h.level = clamp(h.level,1,bound.level);
        h.up = clamp(h.up,0,bound.up);
        h.arms = clamp(h.arms,1,Math.min(bound.arms,remaining-(2-i)));
        remaining -= h.arms;
        let budget = heroAttributePoints(h.level);
        h.extraAttrsAlloc = Object.fromEntries(attributes.map(key=>{
            const n = clamp(h.extraAttrsAlloc?.[key],0,budget);
            budget -= n;
            return [key,n];
        }));
        if (!validArmy(heroes.get(id),h)) h = withArmyChoice(h,{army:heroes.get(id).army,id:'basic'});
        if (!Array.isArray(h.equipskill)) h.equipskill = [];
        if (!isObject(h.skillLevels)) delete h.skillLevels;
        return h;
    });
    equip(team,null);
    const checked = validateTeam(team);
    return checked.valid ? {success:true,team,changes:changedPaths(c.build,team.build),errors:[],originalErrors:initial.errors}
        : failed(checked.errors);
}

// A draft uses null for an open position, 0 for a vacant learned slot, and 1 arm per new unit.
function completable(c) {
    const units = c.build.heros;
    const forbidden = new Set(units.flatMap(h=>h?.equipskill ?? []));
    const ids = roster(c,units.map(h=>h?.id),null,forbidden);
    if (!ids) return false;
    const heros = units.map((h,i)=>h ?? unit(c,ids[i]));
    return validateTeam({...c,build:{...c.build,heros}}).valid;
}

function armyChoices(h) {
    const rows = [];
    for (const type of armyTypesForHero(heroes.get(h.id))) {
        const pool = type.id === 'basic' ? [] : ARMY_OPTIONS[type.army].traits.map(t=>t.id);
        const choices = [[],...pool.map(a=>[a]),...pool.flatMap(a=>pool.filter(b=>b!==a).map(b=>[a,b]))];
        for (const traits of choices) rows.push(withArmyChoice(h,{...type,traits}));
    }
    return rows;
}

// Actions replace exactly one position. Integer intervals avoid expanding large troop counts.
export function getLegalActions(input, target = {}) {
    const original = asConfig(input);
    if (checkContext(original).length || !Array.isArray(original.build?.heros) || original.build.heros.length > 3) return [];
    const units = Array.from({length:3}, (_,i) => {
        const h = original.build.heros[i];
        if (h == null) return null;
        if (!heroes.has(h.id)) return h;
        const defaults = unit(original,h.id);
        const next = {...defaults,...h};
        if (Array.isArray(h.equipskill) && h.equipskill.length < 2)
            next.equipskill = [h.equipskill[0] ?? 0,0];
        if (isObject(h.extraAttrsAlloc)) next.extraAttrsAlloc = {...defaults.extraAttrsAlloc,...h.extraAttrsAlloc};
        return next;
    });
    const c = {...original,build:{...original.build,heros:units}};
    const empty = units.findIndex(h=>!h);
    const vacant = units.findIndex(h=>Array.isArray(h?.equipskill) && h.equipskill.some(x=>!x));
    const position = target.position ?? (empty >= 0 ? empty : vacant);
    if (!integer(position,0,2)) return [];
    const h = units[position];
    const field = target.field ?? (h ? 'skill' : 'hero');
    const actions = [];
    function offer(replacement, value) {
        const heros = units.slice();
        heros[position] = replacement;
        if (completable({...c,build:{...c.build,heros}}))
            actions.push({position,field,value,hero:structuredClone(replacement)});
    }
    if (field === 'hero') {
        for (const def of byCost) offer(unit(c,def.id),def.id);
    } else if (heroes.has(h?.id) && completable(c)) {
        if (field === 'skill') {
            const slot = target.slot ?? h.equipskill.findIndex(x=>!x);
            if (!integer(slot,0,1)) return [];
            for (const id of [0,...selectable]) {
                if (id === (h.equipskill[slot] ?? 0)) continue;
                const equipskill = h.equipskill.slice();
                equipskill[slot] = id;
                offer({...h,equipskill,skillLevels:keepEquippedSkillLevels(h,equipskill)},id);
            }
        } else if (field === 'treasure') {
            for (const t of [null,...variants]) offer({...h,treasure:t},t && {...t});
        } else if (field === 'treasurePoints' && h.treasure) {
            const {first,second} = treasureSpecs[h.treasure.id];
            for (let a=TREASURE_BASE_POINTS; a<=TREASURE_MAX_POINTS; a++) {
                for (let b=TREASURE_BASE_POINTS; b<=TREASURE_MAX_POINTS; b++) {
                    const treasure = {...h.treasure,[first]:a,[second]:b};
                    if (validTreasure(treasure)) offer({...h,treasure},[a,b]);
                }
            }
        } else if (field === 'forge' && h.treasure) {
            for (const forge of treasureSpecs[h.treasure.id].forgeOptions) {
                for (let n=forge.min; n<=forge.max; n++) {
                    const treasure = {...h.treasure,forge:forge.id,forgeValue:n};
                    offer({...h,treasure},[forge.id,n]);
                }
            }
        } else if (field === 'army') {
            for (const item of armyChoices(h)) {
                const army = effectiveArmy(heroes.get(h.id),item);
                offer(item,item[ARMY_OPTIONS[army].typeKey]);
            }
        } else if (field === 'skillLevel') {
            const id = h.equipskill[target.slot];
            if (supportsEquippedSkillLevel(id)) for (let n=1; n<=10; n++)
                offer({...h,skillLevels:{...h.skillLevels,[id]:n}},n);
        } else if (field === 'arms') {
            const other = units.reduce((n,u,i)=>n+(i===position ? 0 : u?.arms ?? 1),0);
            const max = Math.min(limits(c,h.id).arms,(c.season.maxTotalArms ?? Number.MAX_SAFE_INTEGER)-other);
            actions.push({position,field,min:1,max});
        } else if (field === 'level' || field === 'up') {
            for (let n=field==='level'?1:0; n<=limits(c,h.id)[field]; n++) offer({...h,[field]:n},n);
        } else if (attributes.includes(field)) {
            const remaining = heroAttributePoints(h.level)-attributes.filter(k=>k!==field).reduce((n,k)=>n+h.extraAttrsAlloc[k],0);
            actions.push({position,field,min:0,max:remaining});
        }
    }
    return actions;
}
