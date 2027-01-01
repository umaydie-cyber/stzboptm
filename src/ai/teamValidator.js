import { validateBuild } from '../buildPresets';
import { heroAttributePoints, isHeroTrait } from '../heroPool';
import { armyTypesForHero, effectiveArmy, ARMY_OPTIONS } from '../battle/armys';
import { conflictsWithAwakening, isZhenjiCuifengSkill, skillSupportsArmy } from '../battle/skills';
import { isEquippedSkillLevel, supportsEquippedSkillLevel } from '../battle/equippedSkillLevels';
import {
    treasureSpecs, TREASURE_BASE_POINTS as base, TREASURE_MAX_POINTS as max,
    TREASURE_SECOND_UNLOCK_POINTS as unlock, treasureEvaluationVariants
} from '../battle/treasures';
import {
    heroes, skills, attributes, campKeys, integer, isObject, asConfig, describe, normalized
} from './teamConfig';

const caps = ['maxCost10','maxHeroArms','maxTotalArms'];
const campIds = new Set([...heroes.values()].map(h => h.camp));
const study = id => skills.get(id)?.study === true;
const treasureId = id => typeof id === 'string' && Object.hasOwn(treasureSpecs,id);
const filters = {
    allowedCamps: id => campIds.has(id), bannedHeroes: id => heroes.has(id),
    bannedSkills: id => skills.has(id), bannedTreasures: treasureId
};
const fields = ['id','level','up','arms','equipskill','skillLevels','extraAttrsAlloc','treasure','animation','heroTrait',
    ...Object.values(ARMY_OPTIONS).flatMap(a => [a.typeKey,a.traitsKey])];
const only = (o,keys) => isObject(o) && Object.keys(o).every(k => keys.includes(k));
const error = (code,path,message) => ({code,path,message});

export function checkContext(c) {
    const errors = [];
    if (!only(c,['schemaVersion','mode','build','season','inventory']) ||
        c.schemaVersion !== 1 || c.mode !== 'regular') {
        return [error('SCHEMA','$','仅支持 TeamConfig v1 普通模式')];
    }
    const {season:s, inventory:inv} = c;
    if (!only(s,['id',...caps,...Object.keys(filters)]) || !only(inv,['heroes','skills','treasures']))
        return [error('CONTEXT','$','赛季或库存结构无效，不能忽略未知约束')];
    for (const [key,value] of Object.entries(s)) {
        const ok = key === 'id' ? typeof value === 'string' && value.trim() :
            caps.includes(key) ? integer(value,1) :
            Array.isArray(value) && new Set(value).size === value.length && value.every(filters[key]);
        if (!ok) errors.push(error('SEASON','season.'+key,'无效的赛季参数'));
    }
    for (const [kind,stock] of Object.entries(inv)) {
        if (!isObject(stock)) {
            errors.push(error('INVENTORY','inventory.'+kind,'库存必须是 ID 映射'));
            continue;
        }
        for (const [key,item] of Object.entries(stock)) {
            const id = Number(key);
            const ok = kind === 'heroes' ?
                String(id) === key && heroes.has(id) && only(item,['maxLevel','maxUp','maxArms']) &&
                Object.entries(item).every(([k,v]) => k === 'maxUp' ? integer(v,0,5) :
                    k === 'maxLevel' ? integer(v,1,50) : integer(v,1)) :
                integer(item,0) && (kind === 'skills' ? String(id) === key && study(id) : treasureId(key));
            if (!ok) errors.push(error('INVENTORY',`inventory.${kind}.${key}`,'未知库存项或数量、上限无效'));
        }
    }
    return errors;
}

export function heroAllowed(c, hero) {
    const {season:s,inventory:inv} = c;
    return !!hero && (!inv.heroes || Object.hasOwn(inv.heroes, hero.id)) &&
        (!s.allowedCamps || s.allowedCamps.includes(hero.camp)) &&
        !s.bannedHeroes?.includes(hero.id) && !s.bannedSkills?.includes(hero.skill);
}

export function limits(c,id) {
    const item = c.inventory.heroes?.[id];
    return {
        level: item?.maxLevel ?? 50, up: item?.maxUp ?? 5,
        arms: Math.min(item?.maxArms ?? Infinity, c.season.maxHeroArms ?? Infinity)
    };
}

export function skillIssue(c,id,army,occupied,other,seriesUsed) {
    if (!study(id)) return 'SKILL_NOT_LEARNABLE';
    if (c.season.bannedSkills?.includes(id) || (c.inventory.skills && !c.inventory.skills[id])) return 'SKILL_UNAVAILABLE';
    if (occupied.has(id)) return 'SKILL_OCCUPIED';
    if (!skillSupportsArmy(skills.get(id),army)) return 'SKILL_ARMY';
    if (conflictsWithAwakening(id,other)) return 'AWAKENING';
    if (seriesUsed && isZhenjiCuifengSkill(id)) return 'ZHENJI';
    return null;
}

export function stockLeft(c,id,used) {
    if (c.season.bannedTreasures?.includes(id)) return 0;
    const stock = c.inventory.treasures;
    return (stock ? stock[id] ?? 0 : Infinity) - (used.get(id) ?? 0);
}

export const variants = treasureEvaluationVariants();
const fullPoints = new Set(variants.map(t => {
    const s = treasureSpecs[t.id];
    return t[s.first] + ',' + t[s.second];
}));

export function validTreasure(t) {
    if (!isObject(t) || !treasureId(t.id)) return false;
    const spec = treasureSpecs[t.id];
    const a = t[spec.first], b = t[spec.second];
    const forge = spec.forgeOptions.find(f => f.id === t.forge);
    return only(t,['id',spec.first,spec.second,'forge','forgeValue']) &&
        integer(a,base,max) && integer(b,base,max) && (b === base || a >= unlock) &&
        (a+b < max+base || (a+b === max+base && fullPoints.has(a+','+b))) &&
        !!forge && integer(t.forgeValue,forge.min,forge.max);
}

export function validArmy(hero,h) {
    const army = effectiveArmy(hero,h);
    const type = h[ARMY_OPTIONS[army].typeKey] ?? 'basic';
    if (!armyTypesForHero(hero).some(t => t.army === army && t.id === type)) return false;
    return Object.entries(ARMY_OPTIONS).every(([key,spec]) => {
        const name = h[spec.typeKey] ?? 'basic', ids = h[spec.traitsKey] ?? [];
        return (Number(key) === army || name === 'basic') &&
            Array.isArray(ids) && ids.length <= 2 && new Set(ids).size === ids.length &&
            (!ids.length || name !== 'basic') && ids.every(id => spec.traits.some(t => t.id === id));
    });
}

export function validateTeam(input) {
    const c = asConfig(input);
    const errors = checkContext(c);
    const unverified = [];
    const fail = (code,path,message) => errors.push(error(code,path,message));
    const result = summary => ({valid: !errors.length, errors, unverified, summary: summary ?? null});
    if (errors.length) return result();
    const {season,inventory,build:b} = c;
    for (const k of caps) if (season[k] == null) unverified.push('season.'+k);
    if (!season.id) unverified.push('season.id');
    for (const k of ['heroes','skills','treasures']) if (!inventory[k]) unverified.push('inventory.'+k);
    unverified.push('seasonCoverage','sameNameVariants','redPointRelation','mainSkillLevel',
        'treasureInstances','crossTeamResources');
    if (!only(b,['heros','morale','fourCampLevels','generalPlatformLevel','zongheng']) ||
        !Array.isArray(b.heros) || b.heros.length !== 3) {
        fail('FORMATION','build.heros','必须为大营、中军、前锋三个有序槽位');
        return result();
    }
    if (!Number.isFinite(b.morale) || b.morale < 0 || b.morale > 200 ||
        !integer(b.generalPlatformLevel,0,10) || !only(b.fourCampLevels,campKeys) ||
        !campKeys.every(k => integer(b.fourCampLevels[k],0,10)) ||
        ('zongheng' in b && typeof b.zongheng !== 'boolean'))
        fail('TEAM_SETTINGS','build','士气、点将台、纵横或四大营设置无效');

    const seen = new Set(), occupied = new Set(), used = new Map();
    let seriesUsed = false;
    for (const h of b.heros) {
        const hero = heroes.get(h?.id);
        if (hero) occupied.add(hero.skill);
    }
    for (const [i,h] of b.heros.entries()) {
        const path = `build.heros[${i}]`;
        const hero = heroes.get(h?.id);
        if (!only(h,fields) || !hero || !skills.has(hero.skill) ||
            ('animation' in h && typeof h.animation !== 'boolean')) {
            fail('HERO',path,'武将或字段不属于普通模式配置');
            continue;
        }
        if (seen.has(h.id)) fail('DUPLICATE_HERO',path+'.id','重复武将');
        seen.add(h.id);
        if (!heroAllowed(c,hero)) fail('HERO_UNAVAILABLE',path+'.id','武将、自带战法或阵营不在可用范围');
        const bound = limits(c,h.id);
        for (const key of ['level','up','arms']) {
            if (!integer(h[key],key === 'up' ? 0 : 1,bound[key]))
                fail(key.toUpperCase(),path+'.'+key,'超出武将或场景允许的整数范围');
        }
        const alloc = h.extraAttrsAlloc;
        if (!only(alloc,attributes) || !attributes.every(k => integer(alloc[k],0)) ||
            (integer(h.level,1,50) && attributes.reduce((n,k)=>n+alloc[k],0) > heroAttributePoints(h.level)))
            fail('ATTRIBUTES',path+'.extraAttrsAlloc','四维加点必须是非负整数且总和不超过预算');
        if (!validArmy(hero,h)) fail('ARMY',path,'兵种或特性不匹配');
        if (h.heroTrait !== undefined && !isHeroTrait(h.heroTrait)) fail('HERO_TRAIT',path + '.heroTrait','未知武将特性');
        if (h.treasure != null) {
            const t = h.treasure;
            if (!validTreasure(t)) fail('TREASURE',path+'.treasure','非法词条、点数分配或锻造值');
            else {
                if (stockLeft(c,t.id,used) <= 0) fail('TREASURE_UNAVAILABLE',path+'.treasure','宝物禁用或库存不足');
                used.set(t.id,(used.get(t.id) ?? 0)+1);
            }
        }
        if (!Array.isArray(h.equipskill) || h.equipskill.length !== 2 ||
            ![0,1].every(j => h.equipskill[j] === null || integer(h.equipskill[j],0))) {
            fail('SKILL_SLOTS',path+'.equipskill','必须保留两个学习战法槽');
            continue;
        }
        for (const [j,id] of h.equipskill.entries()) {
            if (id === 0 || id === null) continue;
            const issue = skillIssue(c,id,effectiveArmy(hero,h),occupied,h.equipskill[1-j],seriesUsed);
            if (issue) fail(issue,`${path}.equipskill[${j}]`,'不可学习、已占用、互斥或超出可用范围');
            occupied.add(id);
            seriesUsed ||= isZhenjiCuifengSkill(id);
        }
        if ('skillLevels' in h && (!isObject(h.skillLevels) ||
            Object.entries(h.skillLevels).some(([id,v]) => String(Number(id)) !== id ||
                !h.equipskill.includes(Number(id)) || !supportsEquippedSkillLevel(id) || !isEquippedSkillLevel(v))))
            fail('SKILL_LEVEL',path+'.skillLevels','仅已装备且支持调级的学习战法可指定等级');
    }
    if (errors.length) return result();
    const summary = describe(b);
    if (summary.totalCost10 > season.maxCost10) fail('COST_LIMIT','build.heros','总统率超出场景上限');
    if (!Number.isSafeInteger(summary.totalArms) || summary.totalArms > season.maxTotalArms)
        fail('TOTAL_ARMS','build.heros','总兵力超出范围');
    try {
        const checked = validateBuild(b);
        if (checked.heros.some((h,i) => h.equipskill.some((id,j) => id !== b.heros[i].equipskill[j])))
            fail('MIGRATION','build.heros','战法数据需要显式迁移');
    } catch (e) {
        fail('ENGINE_BUILD','build',e.message);
    }
    return result(summary);
}

export function requireTeam(input) {
    const report = validateTeam(input);
    if (!report.valid) throw Object.assign(new Error(report.errors.map(e => e.path+' '+e.code+' '+e.message).join(', ')),report);
    return asConfig(input);
}

export function canonicalizeTeam(input) {
    return normalized(requireTeam(input));
}
