import {checkContext,validTreasure,heroAttributePoints,heroes,effectiveArmy} from '/pages/rules.js'
        import {validateTeam,canonicalizeTeam} from '/src/ai/core.js'
        import {schema,accepts,belowFloor,modes,emptyPositions,diff,coverage,signature,grade} from '/src/ai/five.js'
        import {aggregate,checkDesign} from '/src/ai/evaluationStats.js'
        import {createRandom} from '/src/ai/random.js'
        import {makeGenerator} from '/src/ai/randomCandidate.js'
        import * as bridge from '/src/ai/fiveBridge.js'
        import {assert,digest,seedOf,hashTeam,pool,panel,engineVersion} from '/src/browserFive/environment.js'
const integer=(v,lo=0,hi=1e9)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi
const only=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>fields.includes(k))
const add=(u,key,n=1)=>{u[key]=(u[key]??0)+n}
const distinct=v=>Array.isArray(v)&&v.length===new Set(v).size
const itemKey=t=>'item:'+digest(Object.entries(t).sort())
// Exact IDs still identify locks and battle effects. Both forms spend the same base copy.
const qiqinStock='shared:1073'
export function skillKeys(id){
    const key='skill:'+id
    return +id===1073||+id===1246?[key,qiqinStock]:[key]
}
export function availableSkill(caps,id){
    return Math.max(0,Math.min(...skillKeys(id).map(k=>caps[k]??0)))
}
export const roles=['stability','merit','efficiency','trade','win','defense']
export function roleScore(row,role='stability'){
    if(!row.eligible)return -101
    const m=row.metrics
    const sat=(x,s)=>100*x/(s+x)
    return {stability:m.stability,merit:sat(m.merit,10000),efficiency:sat(m.meritEfficiency,2),
        trade:sat(m.tradeEfficiency,1),win:100*m.winRate,defense:100*(1-m.extremeFailureRate)}[role]
}

export class AccountInventory {
    constructor(a,{unlimitedTreasures=false}={}){
        this.unlimitedTreasures=unlimitedTreasures
        assert.ok(only(a,['schemaVersion','name','heroes','skills','treasures','troops','resources','season',
            'armies','reserved','slots','objective','search','settings','exclusiveGroups','pointsPerRed','recruitment'])&&a.schemaVersion===1,'AccountInventory v1 required')
        assert.ok(integer(a.slots?.length,1,5)&&Array.isArray(a.slots),'Expected 1..5 team slots')
        assert.ok(['first','merit','efficiency','trade','balanced','roles'].includes(a.objective))
        assert.ok(integer(a.troops)&&distinct(a.armies)&&a.armies.every(x=>integer(x,1,3)))
        const reserved={heroes:[],skills:{},treasures:[],...a.reserved}
        assert.ok(only(reserved,['heroes','skills','treasures'])&&distinct(reserved.heroes)&&distinct(reserved.treasures))
        const inv={heroes:{},skills:{...a.skills},treasures:{}}
        const caps={troops:a.troops}
        for(const [id,h] of Object.entries(a.heroes)){
            assert.ok(only(h,['level','up','maxArms'])&&integer(h.level,1,50)&&integer(h.up,0,5)&&integer(h.maxArms,1),id)
            inv.heroes[id]={maxLevel:h.level,maxUp:h.up,maxArms:h.maxArms}
            caps['hero:'+id]=1
        }
        assert.deepEqual(checkContext({schemaVersion:1,mode:'regular',season:a.season,inventory:inv}),[])
        for(const id of reserved.heroes){
            assert.ok(integer(id)&&Object.hasOwn(inv.heroes,id),'Unknown reserved hero')
            delete inv.heroes[id]
            caps['hero:'+id]=0
        }
        for(const [id,n] of Object.entries(a.skills)){
            assert.ok(integer(n),'Invalid skill quantity')
            caps['skill:'+id]=n
        }
        // Older inventories may only list the awakened form. Do not grant a second copy.
        if(1073 in a.skills||1246 in a.skills)caps[qiqinStock]=a.skills[1073]??a.skills[1246]
        for(const [id,n] of Object.entries(reserved.skills)){
            assert.ok(integer(n)&&Object.hasOwn(inv.skills,id)&&n<=availableSkill(caps,id),'Unavailable reserved skill')
            for(const key of skillKeys(id))caps[key]-=n
        }
        for(const id of Object.keys(inv.skills))inv.skills[id]=availableSkill(caps,id)
        this.items={}
        for(const [uid,t] of Object.entries(a.treasures)){
            assert.ok(uid&&validTreasure(t),'Invalid treasure instance '+uid)
            if(reserved.treasures.includes(uid))continue
            const k=itemKey(t)
            this.items[k]??={item:t,ids:[]}
            this.items[k].ids.push(uid)
            add(caps,k)
            add(inv.treasures,t.id)
        }
        assert.ok(reserved.treasures.every(k=>Object.hasOwn(a.treasures,k)))
        for(const [key,r] of Object.entries(a.resources??{})){
            assert.ok(only(r,['limit','perTroop'])&&integer(r.limit)&&integer(r.perTroop)&&integer(a.troops*r.perTroop,0,Number.MAX_SAFE_INTEGER))
            caps['resource:'+key]=r.limit
        }
        assert.ok(only(a.settings,['morale','generalPlatformLevel','fourCampLevels','zongheng'])&&
            Object.keys(a.settings).length===4,'Supply explicit battle settings')
        if(a.pointsPerRed!=null)assert.ok(integer(a.pointsPerRed,0,10),'Invalid optional advancement budget')
        this.groups=a.exclusiveGroups??[]
        assert.ok(Array.isArray(this.groups))
        this.groups.forEach((group,i)=>{
            assert.ok(distinct(group)&&group.length>=2&&group.every(id=>integer(id)&&heroes.has(id)),'Unknown hero alias group')
            caps['group:'+i]=1
        })
        if(a.recruitment)assert.ok(a.recruitment.complete===true&&a.recruitment.scope==='uniform'&&
            a.recruitment.source?.trim()&&a.recruitment.version?.trim(),'Explicit complete recruitment schedule required')
        this.a=a
        this.capacities=caps
        if(unlimitedTreasures){
            assert.ok(!reserved.treasures.length,'不限宝物时请先取消宝物预留')
            delete inv.treasures
            for(const k of Object.keys(caps))if(k.startsWith('item:'))delete caps[k]
        }
        this.context={season:a.season,inventory:inv}
        const errors=checkContext({schemaVersion:1,mode:'regular',...this.context})
        assert.deepEqual(errors,[],'Invalid account season or stock '+JSON.stringify(errors))
        this.slots=a.slots.map(s=>{
            assert.ok(only(s,['role','heroes','skills','locked','minScore'])&&roles.includes(s.role??'stability'))
            assert.ok(s.minScore===undefined||Number.isFinite(s.minScore))
            const slot={heroes:[],skills:[],role:'stability',...s}
            for(const k of ['heroes','skills'])assert.ok(distinct(slot[k])&&slot[k].every(id=>integer(id)))
            if(s.locked){
                const team=this.bind(s.locked)
                slot.fixed=hashTeam(team)
                slot.locked=team
            }
            return slot
        })
    }
    points(h){
        const cap=heroAttributePoints(h.level)
        return this.a.pointsPerRed==null?cap:Math.min(cap,Math.floor(h.level/10)*10+h.up*this.a.pointsPerRed)
    }
    // Only newly generated proposals may be fitted to the account. Imported
    // locked builds are checked exactly, never projected or repaired.
    bind(t){
        const team=canonicalizeTeam({...t,...this.context})
        const report=validateTeam(team)
        for(const [i,h] of team.build.heros.entries()){
            const item=this.a.heroes[h.id]
            assert.ok(h.level===item.level&&h.up===item.up,'Hero level/redness mismatch '+h.id)
            assert.ok(Object.values(h.extraAttrsAlloc).reduce((s,n)=>s+n,0)<=this.points(h),'Exceeds optional point budget')
            assert.ok(this.a.armies.includes(report.summary.units[i].army),'Army unavailable')
            if(h.treasure&&!this.unlimitedTreasures)assert.ok(this.items[itemKey(h.treasure)],'Treasure attributes unavailable')
        }
        return team
    }
    fit(input,arms,rng,available=this.capacities){
        const team=structuredClone(input)
        const used={}
        for(const h of team.build.heros){
            const info=this.a.heroes[h.id]
            if(!info||!available['hero:'+h.id])return null
            for(const [i,group] of this.groups.entries())if(group.includes(h.id)){
                const key='group:'+i
                add(used,key)
                if(used[key]>available[key])return null
            }
            h.level=info.level
            h.up=info.up
            h.arms=Math.min(arms,info.maxArms,this.a.season.maxHeroArms??Infinity)
            if(!this.a.armies.includes(effectiveArmy(heroes.get(h.id),h)))return null
            const alloc=h.extraAttrsAlloc
            const points=this.points(h)
            const keys=Object.keys(alloc)
            let delta=points-Object.values(alloc).reduce((s,n)=>s+n,0)
            while(delta!==0){
                const choices=keys.filter(k=>delta>0||alloc[k]>0)
                alloc[choices[Math.floor(rng()*choices.length)]]+=Math.sign(delta)
                delta-=Math.sign(delta)
            }
            if(h.treasure&&!this.unlimitedTreasures){
                const options=Object.entries(this.items).filter(([k,v])=>v.item.id===h.treasure.id&&(used[k]??0)<available[k])
                if(!options.length)delete h.treasure
                else{
                    const [key,v]=options.find(([k])=>k===itemKey(h.treasure))??options[Math.floor(rng()*options.length)]
                    add(used,key)
                    h.treasure=structuredClone(v.item)
                }
            }
        }
        Object.assign(team,this.context)
        return validateTeam(team).valid?this.bind(team):null
    }
    usage(team){
        const u={troops:0}
        for(const h of team.build.heros){
            add(u,'hero:'+h.id)
            this.groups.forEach((ids,i)=>{if(ids.includes(h.id))add(u,'group:'+i)})
            add(u,'troops',h.arms)
            for(const id of h.equipskill)if(id)for(const key of skillKeys(id))add(u,key)
            if(h.treasure&&!this.unlimitedTreasures)add(u,itemKey(h.treasure))
        }
        for(const [k,r] of Object.entries(this.a.resources??{}))u['resource:'+k]=r.perTroop*u.troops
        return u
    }
    matches(row,i){
        const s=this.slots[i]
        if(!row.metrics||(!s.fixed&&!row.eligible)||s.fixed&&row.hash!==s.fixed)return false
        return s.heroes.every(id=>row.usage['hero:'+id])&&s.skills.every(id=>row.usage['skill:'+id])&&
            roleScore(row,s.role)>=(s.minScore??-Infinity)
    }
    audit(rows){
        assert.equal(rows.length,this.slots.length)
        const conflicts=[],ledger={},instances=[]
        for(const [key,limit] of Object.entries(this.capacities))ledger[key]={limit,used:0,owners:[]}
        for(const [i,r] of rows.entries()){
            if(!r){conflicts.push({slot:i+1,code:'EMPTY'});continue}
            const team=this.bind(r.team)
            const usage=this.usage(team)
            if(hashTeam(team)!==r.hash||!this.matches({...r,usage},i))conflicts.push({slot:i+1,code:'LOCK_OR_ROLE'})
            for(const [k,n] of Object.entries(usage)){
                ledger[k].used+=n
                ledger[k].owners.push({slot:i+1,n})
            }
            for(const [j,h] of team.build.heros.entries())if(h.treasure&&!this.unlimitedTreasures){
                const key=itemKey(h.treasure)
                const count=instances.filter(x=>x.key===key).length
                instances.push({slot:i+1,position:j,hero:h.id,key,uid:this.items[key].ids[count]})
            }
        }
        for(const [key,v] of Object.entries(ledger)){
            v.remaining=v.limit-v.used
            if(v.remaining<0)conflicts.push({key,code:'OVERDRAWN',...v})
        }
        return {valid:!conflicts.length,conflicts,ledger,instances}
    }
}

export function preflight(inv){
    const errors=[]
    const need={}
    function require(key,n){need[key]=(need[key]??0)+n}
    for(const [i,s] of inv.slots.entries()){
        if(s.locked){
            const usage=inv.usage(s.locked)
            if(s.heroes.some(id=>!usage['hero:'+id])||s.skills.some(id=>!usage['skill:'+id]))
                errors.push({code:'INCONSISTENT_LOCK',slot:i+1})
            for(const [k,n] of Object.entries(usage))require(k,n)
        }else{
            if(s.heroes.length>3||s.skills.length>6)errors.push({code:'LOCK_SIZE',slot:i+1})
            for(const id of s.heroes){
                require('hero:'+id,1)
                inv.groups.forEach((ids,i)=>{if(ids.includes(id))require('group:'+i,1)})
            }
            for(const id of s.skills)for(const key of skillKeys(id))require(key,1)
        }
    }
    for(const [key,n] of Object.entries(need))if(n>(inv.capacities[key]??0))
        errors.push({code:'INSUFFICIENT',key,required:n,available:inv.capacities[key]??0})
    const total=Object.keys(inv.context.inventory.heroes).length
    if(total<3*inv.slots.length)errors.push({code:'HERO_COUNT',required:3*inv.slots.length,available:total})
    return errors
}

function switchSkill(a,b,i,j){
    const x=a.equipskill[i],y=b.equipskill[j]
    const lx=a.skillLevels?.[x],ly=b.skillLevels?.[y]
    if(x===y)return
    delete a.skillLevels?.[x]
    delete b.skillLevels?.[y]
    a.equipskill[i]=y
    b.equipskill[j]=x
    if(ly!=null)(a.skillLevels??={})[y]=ly
    if(lx!=null)(b.skillLevels??={})[x]=lx
}

export function exchange(left,right,kind,i,j,l=0,r=0){
    const teams=structuredClone([left,right])
    const [a,b]=teams.map(t=>t.build.heros)
    if(kind==='unit')[a[i],b[j]]=[b[j],a[i]]
    else if(kind==='skill')switchSkill(a[i],b[j],l,r)
    else if(kind==='treasure')[a[i].treasure,b[j].treasure]=[b[j].treasure??null,a[i].treasure??null]
    else throw Error('Unknown exchange')
    return teams
}

const fail=message=>{throw Error(message)}
const check=(b,msg)=>b||fail(msg)
const int=(x,l,h,k)=>check(Number.isInteger(x)&&x>=l&&x<=h,k+' 应在 '+l+'～'+h)

const pos=['大营','中军','前锋']
function validatePromises(c,inv){
    const owners={},promises=[]
    for(const [i,slot] of inv.slots.entries()){
        const label='第'+(i+1)+'队',locks=c.positions[i],base=c.bases[i]
        const hs=slot.locked?.build.heros
        if(c.skillOnly[i]||c.mode==='changes')check(base,label+' 需要指定原阵容')
        if(hs)check(accepts(slot.locked,locks,base,c.skillOnly[i]),label+' 整队锁与位置锁或只换战法冲突')
        if(c.skillOnly[i]){
            const clean=structuredClone(base)
            for(const h of clean.build.heros){h.equipskill=[0,0];delete h.skillLevels}
            try{inv.bind(clean)}catch(e){fail(label+' 仅重配战法无法更改原武将、兵力和宝物 · '+e.message)}
        }
        const need={},learned=[],members=[]
        function use(key,where,n=1){
            need[key]=(need[key]??0)+n
            ;(owners[key]??=[]).push(label+where)
        }
        function hero(id,where){
            check(!members.includes(id),label+where+' 重复武将 '+id)
            if(inv.context.inventory.heroes[id])check(bridge.heroAllowed(inv.context,bridge.heroes.get(id)),label+where+' 赛季禁用武将 '+id)
            members.push(id);use('hero:'+id,where)
            inv.groups.forEach((g,j)=>{if(g.includes(id))use('group:'+j,where)})
        }
        function skill(id,where){
            check(!learned.includes(id),label+where+' 重复战法 '+id)
            check(!c.account.season.bannedSkills?.includes(id),label+where+' 赛季禁用战法 '+id)
            learned.push(id)
            for(const key of skillKeys(id))use(key,where)
        }
        locks.forEach((p,j)=>{
            const h=hs?.[j],b=c.skillOnly[i]?base.build.heros[j]:null
            if(b&&p.id)check(p.id===b.id,label+pos[j]+' 与原武将冲突')
            const id=h?.id||b?.id||p.id
            if(id)hero(id,pos[j])
            const ids=h?.equipskill??p.equipskill
            check(!bridge.conflictsWithAwakening(...ids),label+pos[j]+' 两槽不能同时携带可觉醒战法')
            ids.forEach((x,k)=>{if(x)skill(x,pos[j]+'战法'+(k+1))})
        })
        for(const id of slot.heroes)if(!members.includes(id))hero(id,'核心')
        for(const id of slot.skills)if(!learned.includes(id))skill(id,'必带')
        check(members.length<=3&&learned.length<=6,label+' 必选项超过栏位数')
        for(const id of members)check(!learned.includes(bridge.heroes.get(id)?.skill),label+' 学习战法与武将 '+id+' 自带战法冲突')
        if(hs||c.skillOnly[i])for(const [key,v] of Object.entries(inv.usage(slot.locked??base)))
            if(!/^(hero|skill|shared|group):/.test(key))use(key,'固定资源',v)
        promises.push(need)
    }
    const errors=[]
    for(const [key,where] of Object.entries(owners)){
        const n=promises.reduce((s,r)=>s+(r[key]??0),0),left=inv.capacities[key]??0
        if(n>left)errors.push(where.join('、')+' '+key+' 需 '+n+' 可用 '+left+' 缺 '+(n-left))
    }
    const heroCount=Object.keys(inv.context.inventory.heroes).filter(id=>bridge.heroAllowed(inv.context,bridge.heroes.get(+id))).length
    if(heroCount<3*inv.slots.length)errors.push('可用武将 '+heroCount+' 缺 '+(3*inv.slots.length-heroCount))
    const keys=Object.keys(inv.a.skills).map(Number).filter(id=>!inv.a.season.bannedSkills?.includes(id))
    const qty=keys.filter(id=>![1073,1246].includes(id)).reduce((s,id)=>s+availableSkill(inv.capacities,id),0)
        +Math.max(0,...keys.filter(id=>[1073,1246].includes(id)).map(id=>availableSkill(inv.capacities,id)))
    const required=inv.slots.reduce((s,r)=>s+(r.locked?r.locked.build.heros.flatMap(h=>h.equipskill).filter(Boolean).length:6),0)
    if(qty<required)errors.push('学习战法 '+qty+' 份，完整配队缺 '+(required-qty)+' 份')
    check(!errors.length,'库存或锁定冲突 · '+errors.join('；'))
    const more=preflight(inv)
    check(!more.length,'锁定冲突 '+JSON.stringify(more))
    return promises
}
export function prepare(input){
    const c=structuredClone(input),a=c.account
    check(c.unlimited===true||c.unlimited===false,'请选择是否限制宝物')
    check(a&&a.settings&&a.season&&a.skills&&a.heroes&&a.search,'账号缺少库存、赛季或战斗设置')
    const settings=a.settings
    int(settings.generalPlatformLevel,0,10,'点将台')
    check(typeof settings.zongheng==='boolean'&&Number.isFinite(settings.morale)&&settings.morale>=0&&settings.morale<=200,'纵横或士气无效')
    for(const k of ['iron','swift','martial','strategy'])int(settings.fourCampLevels?.[k],0,10,'四营')
    check(c.schema===schema&&Object.hasOwn(modes,c.mode),'多队请求版本或目标错误')
    int(a.slots.length,1,5,'队数')
    for(const [key,l,h] of [['seed',0,4294967295],['initial',5,300],['keep',a.slots.length,c.initial],
        ['extra',0,150],['rounds',0,6],['screen',1,50],['refine',c.screen,200],['validation',2,500],['k',1,10]])int(c[key],l,h,key)
    check(Number.isFinite(c.floor)&&c.floor>=0&&c.floor<=100,'最低效率应在 0～100')
    check(Number.isFinite(a.search.solverLimit)&&a.search.solverLimit>0&&a.search.solverLimit<=10,'求解时限无效')
    check(a.search.arms.length>0&&a.search.arms.every(v=>Number.isInteger(v)&&v>0),'兵力档位无效')
    check(Array.isArray(c.presets)&&c.presets.length<=300,'最多 300 支候选')
    check(!c.presets.some(p=>p.engineVersion&&p.engineVersion!==engineVersion),'历史优队引擎版本不一致，请用无旧成绩的普通构筑重评')
    check(c.opponents.every(o=>!o.split||o.split==='train')&&c.presets.every(o=>!o.split||o.split==='train'),'拒绝非训练分区输入')
    check(!c.split||c.split==='train','任务必须使用训练分区')
    for(const r of c.presets)check(!r.mode||r.mode==='regular','仅接收普通构筑')
    for(const t of [...c.bases,...a.slots.map(s=>s.locked)])check(!t?.mode||t.mode==='regular','仅接收普通模式队伍')
    c.positions=a.slots.map((s,i)=>{
        const ps=c.positions[i]??emptyPositions()
        check(ps.length===3&&ps.every(p=>p.equipskill?.length===2),'位置锁须含三将六槽')
        return ps
    })
    c.bases=a.slots.map((s,i)=>{
        try{
            const t=c.bases[i]??s.locked
            return t?pool.trainingCandidate(t.build??t):null
        }catch(e){fail('第'+(i+1)+'队原阵容 '+e.message)}
    })
    const inv=new AccountInventory({...a,objective:'efficiency',slots:a.slots.map(({locked,...s})=>s)},{unlimitedTreasures:!!c.unlimited})
    for(const [i,s] of a.slots.entries())if(s.locked){
        try{
            const t=inv.bind(pool.trainingCandidate(s.locked.build??s.locked))
            Object.assign(inv.slots[i],{locked:t,fixed:hashTeam(t)})
        }catch(e){
            const items=(s.locked.build??s.locked)?.heros??[]
            const detail=items.flatMap((h,j)=>[
                ...(!inv.context.inventory.heroes[h.id]?[pos[j]+'武将 '+h.id+' 缺 1']:[]),
                ...h.equipskill.flatMap((id,k)=>id&&!availableSkill(inv.capacities,id)?[pos[j]+'槽'+(k+1)+' 战法 '+id+' 缺 1']:[])
            ])
            fail('第'+(i+1)+'队整队锁 '+detail.join('、')+' '+e.message)
        }
    }
    const promises=validatePromises(c,inv)
    // Legacy role gates apply to training only, never to validation or raw inventory checks.
    const gates=inv.slots.map(s=>s.minScore)
    for(const slot of inv.slots)delete slot.minScore
    const plans=panel(c)
    const estimate=(c.initial*c.screen+c.keep*(c.refine-c.screen)+c.extra*c.rounds*c.refine)*plans.refine.opponents.length*2+
        (c.k+2)*a.slots.length*c.validation*plans.validation.opponents.length*2
    check(estimate<=2000000,'单任务上限 200 万场，请缩小预算')
    function matches(r,i,threshold=true){
        const s=inv.slots[i]
        if(threshold&&gates[i]!=null&&roleScore(r.score.reward,s.role)<gates[i])return false
        if(!s.fixed&&r.team.build.heros.some(h=>!h.equipskill.every(Boolean)))return false
        return (!s.fixed||s.fixed===r.hash)&&s.heroes.every(id=>r.usage['hero:'+id])&&s.skills.every(id=>r.usage['skill:'+id])
            &&accepts(r.team,c.positions[i],c.bases[i],c.skillOnly[i])&&(!threshold||!belowFloor(r,c))
    }
    return {c,inv,plans,promises,matches,estimate}
}
export function candidate(env,t,source){
    const team=env.inv.bind(pool.trainingCandidate(t.build??t)),usage=env.inv.usage(team)
    for(const [key,n] of Object.entries(usage))check(n<=(env.inv.capacities[key]??0),key+' 库存不足')
    const r={hash:hashTeam(team),team,usage,source}
    check(env.inv.slots.some((s,i)=>env.matches(r,i,false)),'不满足队位或六个学习槽')
    return r
}
export function audit(env,rows){
    assert.equal(rows.length,env.inv.slots.length)
    for(const [i,r] of rows.entries()){
        const checked=candidate(env,r.team,r.source)
        assert.equal(checked.hash,r.hash);assert.deepEqual(checked.usage,r.usage)
        assert(env.matches(checked,i,false))
    }
    const report=env.inv.audit(rows.map(r=>({...r,eligible:true,metrics:{stability:0}})))
    assert(report.valid,JSON.stringify(report.conflicts))
    assert(report.instances.every(x=>x.uid))
    return report
}

const copy=structuredClone
const fits=(cap,r)=>Object.entries(r.usage).every(([key,n])=>n<=cap[key])
function spare(env,picks,i){
    const cap={...env.inv.capacities}
    env.promises.forEach((p,j)=>{
        if(i!==j)for(const [key,n] of Object.entries(picks[j]?.usage??p))cap[key]-=n
    })
    return cap
}
export function greedy(env,rows){
    const {c,inv,matches}=env
    const picked=inv.slots.map(s=>s.fixed?rows.find(r=>r.hash===s.fixed):null)
    for(const i of picked.keys()){
        const cap=spare(env,picked,i)
        picked[i]=rows.filter(r=>matches(r,i)&&fits(cap,r))
            .sort((a,b)=>grade(b,c,i)-grade(a,c,i)||a.hash.localeCompare(b.hash))[0]??null
    }
    return picked
}

function replace(t,index,id){
    const h=t.build.heros[index>>1],j=index%2
    delete h.skillLevels?.[h.equipskill[j]]
    h.equipskill[j]=id
}
export class Draft {
    constructor(env,offset=0,seen=[]){
        this.env=env
        this.rng=createRandom(seedOf('draft',env.c.seed,offset))
        this.seen=new Set(seen.map(r=>r.hash))
        this.rows=[]
        this.warnings=[]
    }
    pick(items){return items[Math.floor(this.rng()*items.length)]}
    shuffle(items){
        const list=[...items]
        for(let j=list.length-1;j>0;j--){const i=Math.floor(this.rng()*(j+1));[list[i],list[j]]=[list[j],list[i]]}
        return list
    }
    add(r){
        if(!r||this.seen.has(r.hash))return false
        this.rows.push(r);this.seen.add(r.hash)
        return true
    }
    try(t,source,i,cap){
        try{
            const r=candidate(this.env,t,source)
            if((i==null||this.env.matches(r,i,false))&&(!cap||fits(cap,r)))return r
        }catch(e){this.lastReason=e.message}
    }
    generate(i,picked,source='剩余库存'){
        const env=this.env,{inv,c}=env,s=inv.slots[i]
        if(s.fixed)return this.try(s.locked,'锁队',i)
        const cap=spare(env,picked,i)
        const context=copy(inv.context),stock=context.inventory
        for(const id of Object.keys(stock.heroes))if(!cap['hero:'+id]||inv.groups.some((g,j)=>g.includes(+id)&&!cap['group:'+j]))delete stock.heroes[id]
        for(const id of Object.keys(stock.skills))stock.skills[id]=availableSkill(cap,id)
        if(!Object.keys(stock.heroes).length)return
        const arms=Math.min(this.pick(inv.a.search.arms),Math.floor(cap.troops/3),Math.floor((context.season.maxTotalArms??Infinity)/3))
        if(arms<=0)return
        const base=c.skillOnly[i]&&c.bases[i]
        for(let attempt=0;attempt<16;attempt++){
            const locks=c.positions[i].map((p,j)=>({
                ...(base||p.id?{id:base?.build.heros[j].id??p.id}:{}),equipskill:[...p.equipskill],
                ...(base?{treasure:base.build.heros[j].treasure??null}:{})}))
            const available=this.shuffle([0,1,2,3,4,5].filter(k=>!locks[k>>1].equipskill[k%2]))
            for(const id of s.skills)if(!locks.some(p=>p.equipskill.includes(id))){
                const k=available.pop()
                locks[k>>1].equipskill[k%2]=id
            }
            let generator
            try{generator=makeGenerator({positions:locks,core:s.heroes,settings:inv.a.settings,context})}
            catch(e){this.lastReason=e.message;return}
            const raw=generator(Math.floor(this.rng()*2**32))
            if(!raw)continue
            let t
            if(base){
                t=copy(base)
                t.build.heros.forEach((h,j)=>{
                    h.equipskill=raw.build.heros[j].equipskill
                    delete h.skillLevels
                })
            }else t=inv.fit(raw,arms,this.rng,cap)
            if(!t)continue
            const r=this.try(t,source,i,cap)
            if(r&&!this.seen.has(r.hash))return r
        }
    }
    fill(limit,start=[],source){
        const {inv}=this.env
        for(let j=0;j<Math.min(60,limit*2)&&this.rows.length<limit;j++){
            const picks=j?[]:[...start]
            let count=0
            const order=this.shuffle([...inv.slots.keys()]).sort((a,b)=>Object.keys(this.env.promises[b]).length-Object.keys(this.env.promises[a]).length)
            for(const i of order){
                if(this.rows.length>=limit)break
                if(picks[i]||inv.slots[i].fixed)continue
                const r=this.generate(i,picks,source)
                if(this.add(r)){picks[i]=r;count++}
            }
            if(!count&&j>0)break
        }
        return this.rows
    }
    initial(){
        const {c,inv}=this.env
        for(const s of inv.slots)if(s.fixed)this.add(candidate(this.env,s.locked,'锁队'))
        const seeds=[...c.bases.filter(Boolean),...c.presets]
        const variants=[]
        for(const [i,x] of seeds.entries()){
            if(this.rows.length>=c.initial){this.warnings.push('初筛预算已满，未处理余下 '+(seeds.length-i)+' 支原队');break}
            const name=x.name||'原队'+(i+1)
            let t
            try{t=canonicalizeTeam(x.build??x)}catch(e){this.warnings.push(name+' '+e.message);continue}
            let r=this.try(t,name)
            if(!r)this.warnings.push(name+' 原队未入池 · '+this.lastReason)
            if(!r&&t.build.heros.every(h=>inv.a.heroes[h.id])){
                for(let j=0;j<6;j++){
                    const id=t.build.heros[j>>1].equipskill[j%2]
                    if(!availableSkill(inv.capacities,id))replace(t,j,0)
                }
                for(const h of t.build.heros){const b=inv.a.heroes[h.id];h.level=b.level;h.up=b.up;h.arms=Math.min(b.maxArms,h.arms)}
                for(let z=0;z<24&&!r;z++){
                    const v=copy(t)
                    for(let k=0;k<6;k++)if(!v.build.heros[k>>1].equipskill[k%2])replace(v,k,this.pick(this.skills()))
                    r=this.try(v,name+' · 库存适配后重测')
                }
            }
            if(!r)continue
            this.add(r)
            for(let j=0;j<6;j++){
                const v=copy(r.team)
                replace(v,j,this.pick(this.skills()))
                const alt=this.try(v,name+' · 替代')
                if(alt)variants.push(alt)
            }
        }
        for(const v of variants.slice(0,Math.max(0,Math.floor((c.initial-this.rows.length)/3))))this.add(v)
        return this.fill(c.initial,[],'组合')
    }
    skills(){return Object.keys(this.env.inv.context.inventory.skills).map(Number).filter(id=>availableSkill(this.env.inv.capacities,id))}
    improve(selected,limit){
        const {inv}=this.env
        if(selected.some(x=>!x))return this.fill(limit,selected,'补缺')
        const open=[...selected.keys()].filter(i=>!inv.slots[i].fixed).sort((i,j)=>selected[i].score.efficiency-selected[j].score.efficiency)
        if(!open.length)return []
        for(const i of open.slice(0,Math.min(2,limit)))this.add(this.generate(i,selected,'弱队重组'))
        if(open.length>1){
            for(const kind of ['skill','unit','rebuild']){
                if(this.rows.length+2>limit)break
                for(let z=0;z<40;z++){
                    const [i,j]=this.shuffle(open)
                    let pair
                    if(kind==='rebuild'){
                        const rest=[...selected];rest[i]=rest[j]=null
                        rest[i]=this.generate(i,rest,'拆分重配')
                        if(!rest[i])continue
                        rest[j]=this.generate(j,rest,'拆分重配')
                        pair=[rest[i],rest[j]]
                    }else{
                        const roll=n=>Math.floor(this.rng()*n)
                        pair=exchange(selected[i].team,selected[j].team,kind,roll(3),roll(3),roll(2),roll(2))
                            .map((t,k)=>this.try(t,kind==='skill'?'战法互换':'换将',k?j:i))
                    }
                    if(pair.every(r=>r&&!this.seen.has(r.hash))){
                        const all=[...selected];[all[i],all[j]]=pair
                        try{audit(this.env,all)}catch{continue}
                        for(const r of pair)this.add(r)
                        break
                    }
                }
            }
        }
        for(let z=0;z<30&&this.rows.length<limit;z++){
            const i=this.pick(open),v=copy(selected[i].team)
            replace(v,this.pick([0,1,2,3,4,5]),this.pick(this.skills()))
            this.add(this.try(v,'单槽替代',i,spare(this.env,selected,i)))
        }
        return this.fill(limit)
    }
    transfer(selected){
        const {inv}=this.env
        for(const [i,r] of selected.entries())for(const [j,b] of selected.entries()){
            if(i===j||inv.slots[i].fixed||inv.slots[j].fixed)continue
            for(let l=0;l<6;l++){
                const id=r.team.build.heros[l>>1].equipskill[l%2]
                if(!id||availableSkill(inv.capacities,id)!==1)continue
                for(let k=0;k<6;k++){
                    const both=exchange(r.team,b.team,'skill',l>>1,k>>1,l%2,k%2)
                    const next=[...selected]
                    next[i]=this.try(both[0],'转交',i);next[j]=this.try(both[1],'转交',j)
                    if(!next[i]||!next[j])continue
                    try{audit(this.env,next)}catch{continue}
                    return {i,j,l,k,id,replacement:b.team.build.heros[k>>1].equipskill[k%2],next}
                }
            }
        }
    }
}
export function refineSet(env,rows){
    const sorted=[...rows].sort((a,b)=>b.score.efficiency-a.score.efficiency)
    const keep=new Set(rows.filter(r=>r.source==='锁队'))
    if(env.c.mode==='changes')for(const [i,t] of env.c.bases.entries()){
        const original=rows.find(r=>env.matches(r,i,false)&&!diff(r.team,t).length)
        if(original)keep.add(original)
    }
    // Preserve a feasible full pack before truncation; no solver in this common screening step.
    for(const r of rows.filter(r=>r.source==='组合').slice(0,env.inv.slots.length-keep.size))keep.add(r)
    const sig=new Set([...keep].map(r=>signature(r.team)))
    for(const r of sorted)if(keep.size<env.c.keep&&!sig.has(signature(r.team))){keep.add(r);sig.add(signature(r.team))}
    for(const r of sorted)if(keep.size<env.c.keep)keep.add(r)
    return [...keep]
}

import {RewardEngine} from 'five-reward'
const legacyReward=new RewardEngine()
const keys=['merit','ownActualLoss','enemyActualLoss','ownWounded','enemyWounded','winRate','drawRate','lossRate']
const compact=t=>Object.fromEntries(keys.map(k=>[k,t[k]]))
export const total=rows=>Object.fromEntries(keys.map(k=>[k,rows.reduce((s,t)=>s+t[k],0)]))
function summary(t,n){
    const metrics=bridge.battleMetrics({ownDead:t.ownActualLoss,enemyDead:t.enemyActualLoss,
        enemyWounded:t.enemyWounded,ownWounded:t.ownWounded})
    return {...metrics,win:t.winRate/n,draw:t.drawRate/n,defeat:t.lossRate/n,output:t.merit/n}
}
export function score(raw,legacy=false){
    const cells=checkDesign(raw)
    const stats=list=>{
        const {blocks,total:t,weightSum}=aggregate(list,0.5,true)
        return {...summary(t,weightSum*blocks.length),counts:compact(t),blocks:blocks.map(compact),n:weightSum*blocks.length}
    }
    const sub=list=>{const {counts,blocks,n,...x}=stats(list);return x}
    let reward
    if(legacy&&raw.split==='train'){
        const {eligible,metrics}=legacyReward.score(raw).environment
        reward={eligible,metrics}
    }
    return {...(reward?{reward}:{}),...stats(cells),attack:sub(cells.filter(o=>o.camp==='blue')),defense:sub(cells.filter(o=>o.camp==='red')),
        matrix:raw.opponents.map(({name,id,weight})=>({name,id,weight,...sub(cells.filter(o=>o.id===id))}))}
}
const blocks=rows=>rows[0].score.blocks.map((_,i)=>total(rows.map(r=>r.score.blocks[i])))
export function interval(rows,prior){
    const a=blocks(rows),b=prior&&blocks(prior),rng=createRandom(81791)
    const values=[]
    for(let j=0;j<1000;j++){
        let m=0,d=0,u=0,v=0
        for(let i=0;i<a.length;i++){
            const k=Math.floor(rng()*a.length)
            m+=a[k].merit;d+=a[k].ownActualLoss
            if(b){u+=b[k].merit;v+=b[k].ownActualLoss}
        }
        if(d&&(!b||v))values.push(m/d-(b?u/v:0))
    }
    values.sort((x,y)=>x-y)
    return values.length===1000?[values[24],values[974]]:null
}
export function group(rows,c){
    const counts=total(rows.map(r=>r.score.counts))
    const result=summary(counts,rows.reduce((n,r)=>n+r.score.n,0))
    // Report the sum of each team's expected output, but rates per deployed team.
    result.output=counts.merit/rows[0].score.n
    const min=Math.min(...rows.map(r=>r.score.efficiency))
    return {...result,counts,weakest:min,weakSlot:rows.findIndex(r=>r.score.efficiency===min)+1,
        coverage:coverage(rows),changes:rows.map((r,i)=>diff(r.team,c.bases[i])),
        below:rows.flatMap((r,i)=>r.score.efficiency<c.floor?[i+1]:[]),ci:interval(rows)}
}
