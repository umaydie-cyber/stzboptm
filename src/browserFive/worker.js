import {Draft,prepare,candidate,audit,score,group,interval} from 'five-shared'
import {execute,createRandom} from '../ai/core'
import {problem} from '../ai/five'
import {aggregate} from '../ai/evaluationStats'
import {asset} from './assets'
import {session} from './localSession'
import {solve} from './solve'
import {assert,digest,hashTeam,engineVersion,seedOf} from './environment'

const send=(type,data={})=>postMessage({type,...data})
let pause=false,storage=true,last=0,t0,elapsed
const now=()=>Math.round(performance.now()-t0+elapsed)
const tick=()=>new Promise(r=>setTimeout(r,0))
async function checkpoint(state,force=false){
    if(!storage||!force&&performance.now()-last<1400)return
    state.elapsed=now()
    try{await session('put','progress',{version:__FIVE_VERSION__,state,hash:digest(state)})}
    catch{storage=false;send('warning',{message:'本机存储不可用，本次只能在当前页面暂停和恢复。'})}
    last=performance.now()
}
async function yieldToUser(s,phase){
    await tick()
    send('progress',{phase,n:s.n,ms:now(),first:s.first,cycle:s.cycle})
    await checkpoint(s,pause)
    if(pause){
        send('paused')
        const mark=performance.now()
        while(pause)await new Promise(r=>setTimeout(r,100))
        t0+=performance.now()-mark
    }
}
function retrieve(env,book){
    const rng=createRandom(seedOf(env.c.seed,'book')),rows=[]
    for(const item of book.items){
        try{
            const i=rows.length%env.inv.slots.length
            let t
            if(env.c.skillOnly[i]){
                t=structuredClone(env.c.bases[i])
                t.build.heros.forEach((h,k)=>{h.equipskill=item.build.heros[k].equipskill;delete h.skillLevels})
            }else t=env.inv.fit({schemaVersion:1,mode:'regular',build:item.build},env.inv.a.search.arms[0],rng)
            if(t)rows.push(candidate(env,t,item.alternative?'库内替代':'精选库'))
        }catch{/* inventory or position conflict */}
        if(rows.length>=env.c.initial)break
    }
    return rows
}
function initial(env,book){
    const draft=new Draft(env),all=draft.initial(),lib=retrieve(env,book)
    const reserve=all.filter(r=>!['组合','剩余库存'].includes(r.source)&&!r.source.includes('替代'))
    const chosen=[]
    function take(list,n){
        for(const r of list){
            if(n<=0||chosen.length===env.c.initial)break
            if(chosen.some(x=>x.hash===r.hash))continue
            chosen.push(r);n--
        }
    }
    take(reserve,env.inv.slots.length)
    take(all.slice(0,env.inv.slots.length),env.inv.slots.length)
    take(lib,Math.ceil((env.c.initial-chosen.length)*.65))
    take(all,env.c.initial)
    take(lib,env.c.initial)
    if(!chosen.length)throw Error('未生成可用候选。请检查同阵营条件、战法数量、锁定与兵力。')
    return {chosen,warnings:draft.warnings,library:lib.length}
}
async function measure(s,row,plan,phase){
    const key=plan.split+row.hash
    if(s.scores[key])return {...row,score:s.scores[key]}
    const raw=s.raw??={engineVersion,rawVersion:1,teamHash:row.hash,split:plan.split,seeds:plan.seeds,camps:['blue','red'],
        opponents:plan.opponents.map(({id,name,weight})=>({id,name,weight,hash:id,battles:[]}))}
    assert(raw.teamHash===row.hash&&raw.split===plan.split,'断点与候选不匹配')
    for(const [index,o] of raw.opponents.entries()){
        const other=plan.opponents[index].team
        for(const [i,camp] of raw.camps.entries()){
            const n=plan.seeds.length
            while(o.battles.length<(i+1)*n){
                const offset=o.battles.length-i*n
                const seeds=plan.seeds.slice(offset,offset+8)
                const batch=execute([{teamA:i?other:row.team,teamB:i?row.team:other,seeds}],{},engineVersion)
                assert(batch.length===seeds.length&&batch.every((x,j)=>x.seed===seeds[j]),'场次不完整')
                try{aggregate([{battles:batch,camp,weight:o.weight}],.5,true)}
                catch(e){
                    if(e.message!=='Invalid troop accounting')throw e
                    const invalid={engineVersion,team:row.team,opponent:other,camp,batch,reason:e.message}
                    ;(s.quarantine??=[]).push(invalid)
                    try{await session('put','quarantine',s.quarantine)}catch{}
                    const reason='引擎兵力校验失败，已隔离候选 '+row.hash.slice(0,10)+'，未计入该构筑成绩'
                    if(plan.split!=='train')throw Error(reason+'，复评中止')
                    s.init.warnings.push(reason)
                    delete s.raw
                    return null
                }
                o.battles.push(...batch.map(x=>({...x,ownCamp:camp})))
                s.n+=batch.length
                await yieldToUser(s,phase)
            }
        }
    }
    s.scores[key]=score(raw,s.legacy)
    delete s.raw
    return {...row,score:s.scores[key]}
}
function optimize(env,rows){
    const p=problem(env.c,rows,env.inv.capacities,env.matches,env.c.k)
    const result=solve(p)
    for(const plan of result.solutions){
        const picks=plan.indices.map(i=>rows[i])
        assert(picks.every((r,j)=>env.matches(r,j)),'队位或效率保护不通过')
        audit(env,picks)
    }
    return result
}
async function run(s){
    t0=performance.now();elapsed=s.elapsed||0
    const env=prepare(s.request)
    s.legacy=env.c.account.slots.some(x=>x.minScore!=null)
    const {data:book,hit}=await asset('book')
    send('library',{count:book.items.length,hit})
    if(!s.init){
        s.init=initial(env,book);s.rows=[];s.next=s.init.chosen;s.round=0
    }
    for(;;){
        while(s.next.length){
            const r=await measure(s,s.next[0],env.plans.refine,'筛选与实测')
            if(r)s.rows.push(r)
            s.next.shift()
        }
        if(!s.frozen){
            const result=optimize(env,s.rows)
            const first=result.solutions[0]?.indices.map(i=>s.rows[i])
            if(first&&!s.first){s.first=now();send('feasible',{ms:s.first})}
            if(s.round<env.c.rounds){
                s.round++
                s.next=new Draft(env,s.round,s.rows).improve(first||env.inv.slots.map(()=>null),env.c.extra)
                await yieldToUser(s,'换将与战法交换')
                continue
            }
            if(!first)throw Error(result.status==='UNKNOWN'?'求解已到上限，暂未找到可行解。':'候选池不足，当前最低效率与锁定条件下未配齐。可增加候选或检查锁定。')
            s.frozen=result
            s.transfer=new Draft(env,s.round+1,s.rows).transfer(first)
            await checkpoint(s,true)
        }
        const review=async picks=>{
            const checked=[]
            for(const r of picks)checked.push(await measure(s,r,env.plans.validation,'冻结后复评'))
            const ledger=audit(env,checked)
            return {checked,ledger,overall:group(checked,env.c)}
        }
        const plans=[]
        for(const {indices} of s.frozen.solutions)plans.push(await review(indices.map(i=>s.rows[i])))
        let transfer
        if(s.transfer){
            const {next,...how}=s.transfer
            const alt=await review(next)
            transfer={...how,delta:alt.overall.efficiency-plans[0].overall.efficiency,ci:interval(alt.checked,plans[0].checked)}
        }
        const {solutions,...solver}=s.frozen
        const result={version:__FIVE_VERSION__,request:s.request,plans,transfer,solver,n:s.n,ms:now(),first:s.first,
            cycle:s.cycle,library:s.init.library,warnings:s.init.warnings,quarantine:s.quarantine,model:'none'}
        if(!s.continuous||s.cycle>=s.limit){
            try{await session('put','last',{result,hash:digest(result)});await session('delete')}catch{send('warning',{message:'无法保存本地结果，请导出 JSON。'})}
            send('complete',{result})
            return
        }
        send('round',{result})
        s.cycle++;s.round++
        const picks=solutions[0].indices.map(i=>s.rows[i])
        s.next=new Draft(env,s.round,s.rows).improve(picks,env.c.extra)
        delete s.frozen;delete s.transfer
        await checkpoint(s,true)
        await yieldToUser(s,'持续优化')
    }
}
onmessage=async({data:q})=>{
    try{
        if(q.op==='pause'||q.op==='resume'){pause=q.op==='pause';return}
        if(q.op==='restore'){
            const saved=await session('get')
            assert(saved&&saved.version===__FIVE_VERSION__&&saved.hash===digest(saved.state),'断点版本或摘要不符，请重新研判。')
            send('request',{request:saved.state.request})
            return await run(saved.state)
        }
        if(q.op==='audit'){
            const {result,hash}=q.saved
            assert(hash===digest(result)&&result.version===__FIVE_VERSION__,'存档版本或摘要不符，请重新研判。')
            const env=prepare(result.request)
            for(const p of result.plans){
                assert(digest(audit(env,p.checked))===digest(p.ledger),'库存审计不一致')
                assert(digest(group(p.checked,env.c))===digest(p.overall),'方案指标不一致')
            }
            return send('audited',{result})
        }
        await run({request:q.request,n:0,scores:{},cycle:1,limit:q.limit,continuous:q.limit>1})
    }catch(e){send('error',{message:e.message})}
}
