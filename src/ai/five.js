// Portable contracts. No DOM, Node, model runtime or solver dependencies.
export const schema='five-v1'
export const modes={
    efficiency:'综合效率 · 汇总敌方伤亡 ÷ 汇总己方死亡',
    balanced:'均衡 · 最大化最低单队效率',
    first:'主力优先 · 第一队效率优先，其次各队效率之和',
    merit:'总代理武勋 · 最大化加权敌方伤亡',
    coverage:'环境覆盖 · 至少一队胜率达到 50% 的对手权重之和',
    changes:'少改动 · 最少替换原位武将与学习战法槽'
}
export const emptyPositions=()=>Array.from({length:3},()=>({id:null,equipskill:[null,null]}))
export const defaults=()=>({schema,mode:'efficiency',floor:0.1,k:5,seed:122901,
    initial:30,keep:20,extra:10,rounds:1,screen:2,refine:8,validation:32,
    unlimited:false,hybrid:false,positions:[],bases:[],skillOnly:[],presets:[],opponents:[]})
export function signature(team){
    return team.build.heros.map(h=>[h.id,...[...h.equipskill].sort()].join('/')).sort().join('|')
}
export function diff(team,base){
    if(!base)return []
    return team.build.heros.flatMap((h,i)=>{
        const old=base.build.heros[i]
        return [h.id,...h.equipskill].flatMap((id,j)=>{
            const from=[old.id,...old.equipskill][j]
            return id!==from?[{position:i,slot:j,from,to:id}]:[]
        })
    })
}
export function accepts(team,locks,base,only){
    if(only){
        const fixed=t=>JSON.stringify([t.build.morale,t.build.generalPlatformLevel,t.build.fourCampLevels,t.build.zongheng,
            t.build.heros.map(({equipskill,skillLevels,...rest})=>rest)])
        if(!base||fixed(base)!==fixed(team))return false
    }
    return !locks||locks.every((p,i)=>{
        const h=team.build.heros[i]
        return (!p.id||p.id===h.id)&&p.equipskill.every((id,j)=>!id||id===h.equipskill[j])
    })
}
export function legacyStock(ids){
    return Object.fromEntries(ids.map(id=>[id,1]))
}
export const belowFloor=(row,c)=>row.score.efficiency==null||row.score.efficiency<c.floor
export function grade(row,c,i){
    if(c.mode==='changes')return -diff(row.team,c.bases[i]).length
    if(c.mode==='merit')return row.score.counts.merit
    if(c.mode==='coverage')return row.score.matrix.reduce((s,o)=>s+(o.win>=.5?o.weight:0),0)
    return row.score.efficiency
}
export function problem(c,rows,capacities,matches,k){
    // Integer combat totals have the same seeds, camps and encounter weights for every row.
    const scale=Math.max(1,Math.ceil(Math.max(0,...rows.map(r=>r.score.counts.merit))*rows.length/1e8))
    return {schema,objective:c.mode,seed:c.seed,limit:c.account.search.solverLimit,topK:k,capacities,scale,
        weights:rows[0]?.score.matrix.map(o=>o.weight)??[],
        slots:c.account.slots.map((_,i)=>rows.flatMap((r,j)=>matches(r,i)?
            [[j,c.mode==='changes'?grade(r,c,i):Math.min(1000000,Math.round(r.score.efficiency*1000))]]:[])),
        rows:rows.map(r=>({usage:r.usage,signature:signature(r.team),cover:r.score.matrix.map(o=>o.win>=.5),
            merit:Math.round(r.score.counts.merit/scale),denominator:Math.round(r.score.counts.ownActualLoss/scale)}))}
}
export function coverage(rows){
    return rows[0].score.matrix.reduce((n,o,i)=>n+(rows.some(r=>r.score.matrix[i].win>=.5)?o.weight:0),0)
}
