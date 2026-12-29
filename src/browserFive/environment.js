import {sha256} from 'five-sha'
import {canonicalizeTeam} from '../ai/core'
export const engineVersion=__FIVE_ENGINE__
export const hex=bytes=>Array.from(sha256(bytes),n=>n.toString(16).padStart(2,'0')).join('')
export const digest=x=>hex(new TextEncoder().encode(JSON.stringify(x)))
export const hashTeam=t=>digest(canonicalizeTeam(t))
export const seedOf=(...keys)=>parseInt(digest(keys).slice(0,8),16)
export const assert=(yes,message)=>{if(!yes)throw Error(message||'库存或队伍条件无效')}
assert.ok=assert
assert.equal=(a,b,msg)=>assert(a===b,msg)
assert.deepEqual=(a,b,msg)=>assert(digest(a)===digest(b),msg||JSON.stringify(a))
export const pool={trainingCandidate:canonicalizeTeam}
const draws=(c,n,offset)=>Array.from({length:n},(_,i)=>seedOf('five',c.seed,i+offset))
export function panel(c){
    assert(c.opponents.length>0&&c.opponents.length<=40,'请选择 1～40 支普通对手')
    const opponents=c.opponents.map(({id,name,weight,team,build})=>{
        assert(Number.isInteger(weight)&&weight>=1&&weight<=100,'环境权重须为 1～100')
        const t=canonicalizeTeam(team??build)
        assert(!team||team.mode==='regular','仅支持普通对手')
        return {id:hashTeam(t),name,weight,team:t}
    })
    assert(new Set(opponents.map(r=>r.id)).size===opponents.length,'对手重复')
    return {refine:{opponents,seeds:draws(c,c.refine,0),split:'train'},
        validation:{opponents,seeds:draws(c,c.validation,10000),split:'evaluation'}}
}
