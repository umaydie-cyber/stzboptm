import { DEFAULT_HERO_ARMS, heroAttributePoints } from '../heroPool';
import { ARMY_OPTIONS, effectiveArmy, withArmyChoice } from '../battle/armys';
import { supportsEquippedSkillLevel } from '../battle/equippedSkillLevels';
import { isZhenjiCuifengSkill } from '../battle/skills';
import { TeamConfig, attributes, heroes, skills, integer, isObject } from './teamConfig';
import { checkContext, limits, stockLeft, skillIssue, variants, validateTeam } from './teamValidator';
import { roster, unit, newArmy, generateRandomLegalTeam } from './teamSearch';
import { createRandom } from './random';

const selectable = [...skills.values()].filter(s=>s.study).map(s=>s.id);
const fields = ['id','level','up','arms','extraAttrsAlloc','army','equipskill','skillLevels','treasure'];
function only(obj,keys) {
    if (!isObject(obj) || Object.keys(obj).some(k=>!keys.includes(k)))
        throw Error('Invalid lock fields: '+JSON.stringify(obj));
}

export function makeGenerator({context={},core=[],positions=[],settings={}}={}) {
    const draft=TeamConfig.draft(context);
    if (checkContext(draft).length) throw Error('Invalid season or inventory');
    only(settings,['morale','generalPlatformLevel','fourCampLevels','zongheng']);
    if (!Array.isArray(core) || !Array.isArray(positions) || positions.length>3 ||
        core.length!==new Set(core).size || core.some(id=>!heroes.has(id))) throw Error('Invalid core or positions');
    const locks=Array.from({length:3},(_,i)=>positions[i] ?? {});
    for (const lock of locks) {
        only(lock,fields);
        if ('id' in lock && !heroes.has(lock.id)) throw Error('Invalid hero lock');
        if ('extraAttrsAlloc' in lock) {
            only(lock.extraAttrsAlloc,attributes);
            if (!Object.values(lock.extraAttrsAlloc).every(x=>integer(x,0))) throw Error('Invalid locked attributes');
        }
        if ('army' in lock) {
            only(lock.army,['army','id','traits']);
            if (!integer(lock.army.army,1,3) || typeof lock.army.id!=='string' ||
                (lock.army.traits!==undefined && !Array.isArray(lock.army.traits)) ||
                (lock.army.id==='basic' && lock.army.traits?.length)) throw Error('Invalid army lock');
        }
        if ('equipskill' in lock && (!Array.isArray(lock.equipskill) || lock.equipskill.length>2 ||
            lock.equipskill.some(id=>id!==null && !integer(id,0)))) throw Error('Invalid skill locks');
        if ('skillLevels' in lock && (!isObject(lock.skillLevels) ||
            Object.keys(lock.skillLevels).some(k=>!lock.equipskill?.includes(Number(k)))))
            throw Error('Lock the corresponding skill before locking its level');
        for (const k of ['arms','level','up']) if (k in lock && !integer(lock[k],k==='up'?0:1)) throw Error('Invalid '+k);
    }
    const ids=locks.map(l=>l.id ?? null);
    const free=core.filter(id=>!ids.includes(id));
    const reserved=locks.flatMap(l=>l.equipskill ?? []).filter(Boolean);
    const required=[...ids.filter(Boolean),...free];
    if (required.length>3 || reserved.length!==new Set(reserved).size ||
        !roster(draft,[...required,...Array(3-required.length).fill(null)],null,new Set(reserved)))
        throw Error('Infeasible core, fixed heroes, season or skill locks');
    const minimum=locks.reduce((sum,l)=>sum+(l.arms ?? 1),0);
    if (minimum>draft.season.maxTotalArms) throw Error('Locked troops exceed budget');
    if (!positions.length && !core.length && !Object.keys(settings).length)
        return seed=>generateRandomLegalTeam(seed,context);

    return seed=>{
        const rng=createRandom(seed);
        const pick=list=>list[Math.floor(rng()*list.length)];
        const roll=n=>1+Math.floor(rng()*n);
        const c=TeamConfig.draft(context);
        Object.assign(c.build,structuredClone(settings));
        const fixed=ids.slice();
        for (const id of free) fixed[pick([0,1,2].filter(i=>!fixed[i]))]=id;
        const selected=roster(c,fixed,rng,new Set(reserved));
        if (!selected) return null;
        const occupied=new Set([...reserved,...selected.map(id=>heroes.get(id).skill)]);
        const used=new Map();
        let series=reserved.some(id=>isZhenjiCuifengSkill(id));
        for (const {treasure:t} of locks) if (t) used.set(t.id,(used.get(t.id) ?? 0)+1);
        let spare=(c.season.maxTotalArms ?? Number.MAX_SAFE_INTEGER)-minimum;
        for (let i=0;i<3;i++) {
            const id=selected[i], lock=locks[i], cap=limits(c,id);
            let h=unit(c,id);
            const alloc=lock.extraAttrsAlloc ?? {};
            const requiredPoints=Object.values(alloc).reduce((a,b)=>a+b,0);
            const levels=Array.from({length:cap.level},(_,j)=>j+1).filter(n=>heroAttributePoints(n)>=requiredPoints);
            if (!levels.length) return null;
            h.level=lock.level ?? pick(levels);
            if (!levels.includes(h.level)) return null;
            h.up=lock.up ?? roll(cap.up+1)-1;
            h.arms=lock.arms ?? roll(Math.min(cap.arms,DEFAULT_HERO_ARMS,spare+1));
            if (!lock.arms) spare-=h.arms-1;
            const unlocked=attributes.filter(k=>!(k in alloc));
            Object.assign(h.extraAttrsAlloc,alloc);
            for (let j=requiredPoints;unlocked.length && j<heroAttributePoints(h.level);j++)
                h.extraAttrsAlloc[pick(unlocked)]++;
            if (lock.army) {
                h=withArmyChoice(h,lock.army);
                if (effectiveArmy(heroes.get(id),h)!==lock.army.army ||
                    h[ARMY_OPTIONS[lock.army.army].typeKey]!==lock.army.id) return null;
            } else h=newArmy(h,rng);

            const army=effectiveArmy(heroes.get(id),h);
            h.equipskill=[0,1].map(j=>lock.equipskill?.[j] ?? 0);
            for (let j=0;j<2;j++) {
                if (lock.equipskill?.[j]!=null) continue;
                const choices=selectable.filter(k=>!skillIssue(c,k,army,occupied,h.equipskill[1-j],series));
                if (!choices.length) continue;
                const skill=pick(choices);
                h.equipskill[j]=skill;
                occupied.add(skill);
                series ||= isZhenjiCuifengSkill(skill);
                if (supportsEquippedSkillLevel(skill)) (h.skillLevels ??= {})[skill]=roll(10);
            }
            if (lock.skillLevels) h.skillLevels={...h.skillLevels,...lock.skillLevels};
            if ('treasure' in lock) h.treasure=structuredClone(lock.treasure);
            else {
                const t=pick(variants.filter(t=>stockLeft(c,t.id,used)>0));
                if (t) {
                    h.treasure={...t};
                    used.set(t.id,(used.get(t.id) ?? 0)+1);
                }
            }
            c.build.heros[i]=h;
        }
        return validateTeam(c).valid ? c : null;
    };
}

export function heroNames(team) {
    return team.build.heros.map(h=>heroes.get(h.id).name);
}
