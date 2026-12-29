<script setup>
import {computed,ref,shallowRef,onMounted,onBeforeUnmount,onDeactivated} from 'vue'
// All regular portraits arrive together with the verified public catalog.
import {heroes,skills} from '../ai/teamConfig'
import {defaults,emptyPositions,legacyStock,modes} from '../ai/five'
import {parseBuildPresets,parseEnvironmentTeams,parseHeroPool,serializeBuildPresets,PRESET_STORAGE_KEY,ENVIRONMENT_STORAGE_KEY} from '../buildPresets'
import {HERO_POOL_STORAGE_KEY} from '../heroPool'
import {asset} from './assets'
import {digest,assert} from './environment'
import {session} from './localSession'
const clone=x=>JSON.parse(JSON.stringify(x))
const names=['极速推荐','标准研判','深度研判','持续优化']
const budgets=[[15,5,2,6],[40,10,14,44],[90,30,60,200],[25,8,4,12]]
const hero=id=>heroes.get(+id)?.name??id,skill=id=>skills.get(+id)?.name??id
const image=id=>data.value.thumbs[id]
const label=t=>t.build.heros.map(h=>hero(h.id)).join(' · ')
const resource=k=>k.startsWith('hero:')?hero(k.slice(5)):k.startsWith('skill:')?skill(k.slice(6)):k.startsWith('shared:')?'七擒共享':k.startsWith('item:')?'宝物 '+k.slice(5,10):k
const fmt=x=>Number.isFinite(x)?x.toFixed(3):'—'
const c=ref(),data=shallowRef(),a=computed(()=>c.value?.account),n=computed(()=>a.value?.slots.length)
const preview=ref(),sets=ref([]),status=ref('idle'),msg=ref(''),error=ref(''),progress=ref(),cache=ref(''),result=shallowRef(),tab=ref(0)
const saved=ref(false),recoverable=ref(false),tier=ref(0),limit=ref(5),edit=ref(),keyword=ref(''),editor=ref('')
const plan=computed(()=>result.value?.plans[tab.value])
const busy=computed(()=>['running','paused','waiting'].includes(status.value))
const stock=computed(()=>Object.keys(a.value.skills).filter(id=>(skill(id)+id).includes(keyword.value)))
const heroesOwned=computed(()=>Object.keys(a.value.heroes))
let worker
function act(fn){error.value='';return Promise.resolve().then(fn).catch(e=>error.value=e.message)}
function size(v){
    a.value.slots=Array.from({length:v},(_,i)=>a.value.slots[i]??{role:'stability'})
    for(const [k,fn] of [['positions',emptyPositions],['bases',()=>null],['skillOnly',()=>false]])
        c.value[k]=a.value.slots.map((_,i)=>c.value[k]?.[i]??fn())
}
function choose(i){
    tier.value=i
    const [initial,extra,refine,validation]=budgets[i]
    Object.assign(c.value,{initial,keep:initial,extra,screen:Math.min(50,refine),refine,validation})
}
function apply(request){
    c.value=clone(request)
    a.value.reserved??={}
    a.value.reserved.heroes??=[];a.value.reserved.skills??={};a.value.reserved.treasures??=[]
    size(n.value);preview.value=null;editor.value='';error.value='';edit.value=null
}
function sample(){
    const {anchors,account,opponents}=data.value
    apply({...defaults(),account,k:3,opponents:opponents.slice(0,3),bases:anchors.map(build=>({build}))})
    choose(0)
    msg.value='已载入合成账号。五支参考阵容可锁定，未锁位置可自由重组。'
}
onMounted(()=>act(async()=>{
    data.value=(await asset('regular')).data
    sample()
    try{saved.value=!!await session('get','last');recoverable.value=!!await session('get')}catch{msg.value='浏览器未提供本地存储。'}
}))
function draft(x,text){
    assert(x.schema==='five-v1'&&x.account?.heroes&&x.account.skills&&x.account.slots?.length&&x.account.slots.length<=5&&x.account.search&&x.account.settings&&x.account.treasures&&Array.isArray(x.opponents)&&Array.isArray(x.presets),'账号字段不完整，请核对库存')
    assert(!x.split||x.split==='train','仅接收普通模式配置')
    x.opponents=x.opponents.map(o=>{
        assert(!o.split||o.split==='train','仅接收普通训练对手')
        if(o.team||o.build)return o
        const known=data.value.opponents.find(r=>r.id===o.id)
        assert(known,'缺少普通对手构筑，需重新选择环境')
        return {...known,weight:o.weight}
    })
    for(const r of [...x.presets,...x.opponents,...(x.bases||[]),...x.account.slots.map(s=>s.locked)].filter(Boolean)){
        assert((!r.mode||r.mode==='regular')&&(!r.split||r.split==='train')&&(r.build??r.team?.build??r).heros?.length===3,'构筑类型或站位不合法')
    }
    preview.value={x,text}
}
function read(text,type){
    if(!text)throw Error('当前站点未找到对应存档，可从原站导出 JSON 再导入')
    text=text.replace(/^\uFEFF/,'')
    const x=JSON.parse(text)
    const next=clone(c.value)
    if(x.schema==='five-v1')return draft(x,'研判请求')
    if(x.schemaVersion===1&&x.slots)return draft({...defaults(),opponents:next.opponents,account:x},'完整账号')
    if(Array.isArray(x)){
        assert(x.every(s=>s.name&&s.ids?.every(id=>skills.has(+id))),'战法池格式不正确')
        sets.value=x;msg.value='请选择下方战法子集，预览库存草稿。';return
    }
    if(x.presets||x.teams){
        assert([x,...(x.presets||x.teams)].every(t=>(!t.split||t.split==='train')&&(!t.mode||t.mode==='regular')),'仅接收普通构筑')
        if(x.presets)next.presets=parseBuildPresets(text)
        else next.opponents=parseEnvironmentTeams(text)
    }else{
        const entries=Object.values(parseHeroPool(text,{allowLegacy:true})).filter(x=>x.enabled)
        assert(entries.length,'没有已启用武将')
        next.account.heroes=Object.fromEntries(entries.map(({config:h})=>[h.id,{level:h.level,up:h.up,maxArms:h.arms}]))
        next.account.reserved.heroes=[];next.bases=[];next.positions=[];next.skillOnly=[]
        next.account.slots=next.account.slots.map(()=>({role:'stability'}))
    }
    draft(next,type+' · 请核对库存、锁定及剩余合成设置')
}
function subset(s){
    const x=clone(c.value)
    x.account.skills=legacyStock(s.ids);x.account.reserved.skills={}
    draft(x,'旧池仅含 ID。按每种一份初始化，七擒两版合计一份，确认后生效。')
}
function local(k){act(()=>read(localStorage.getItem(k),'本机数据'))}
function lock(i,value){
    if(value)a.value.slots[i].locked=clone(c.value.bases[i])
    else delete a.value.slots[i].locked
}
function newWorker(){
    worker?.terminate()
    worker=new Worker(globalThis.fiveWorker,{type:'module'})
    worker.onerror=e=>{error.value=e.message;status.value='error'}
    worker.onmessage=({data:q})=>{
        if(q.type==='library')cache.value=q.count+' 支精选 · '+(q.hit?'缓存命中':'已校验')
        if(q.type==='progress')progress.value=q
        if(q.type==='warning')msg.value=q.message
        if(q.type==='request')apply(q.request)
        if(q.type==='paused')status.value='paused'
        if(q.type==='error'){status.value='error';error.value=q.message;worker.terminate()}
        if(q.result){
            result.value=q.result;tab.value=0
            if(q.type!=='round'){
                status.value='done';worker.terminate();apply(q.result.request)
                if(q.type==='audited')msg.value='审计通过 · 重新核对了版本、摘要、队位、库存和汇总效率。'
                else{saved.value=true;recoverable.value=false}
            }
        }
    }
}
function start(op='start'){
    act(async()=>{
        assert(!busy.value&&!preview.value,'请先确认或取消导入草稿')
        const request=clone(c.value)
        if(op==='start'){
            if(recoverable.value&&!confirm('新任务将替换上次未完成的断点，继续？'))return
            if(saved.value&&!confirm('新结果将替换上次本机研判快照。已保存构筑不受影响，继续？'))return
            assert(Number.isInteger(limit.value)&&limit.value>=1&&limit.value<=50,'轮数应在 1～50')
            request.keep=request.initial;request.screen=Math.min(50,request.refine)
        }
        const old=op==='audit'?await session('get','last'):undefined
        status.value='running';msg.value='';result.value=null;progress.value=null
        newWorker()
        worker.postMessage({op,request,saved:old,limit:tier.value===3?limit.value:1})
    })
}
function pause(){
    if(status.value!=='running')return
    status.value='waiting';worker.postMessage({op:'pause'})
}
function resume(){worker.postMessage({op:'resume'});status.value='running'}
function cancel(){worker?.terminate();status.value='idle';msg.value='任务已取消';recoverable.value=false;session('delete').catch(()=>{})}
function visibility(){if(document.hidden)pause()}
document.addEventListener('visibilitychange',visibility)
onDeactivated(pause)
onBeforeUnmount(()=>{worker?.terminate();document.removeEventListener('visibilitychange',visibility)})
function usePlan(){
    apply(result.value.request)
    c.value.bases=plan.value.checked.map(r=>clone(r.team))
    msg.value='已将当前方案设为参考。可锁定、指定战法或仅改战法后再研判。'
}
function change(row,j,k,id){
    usePlan()
    for(let i=0;i<n.value;i++)lock(i,i!==row)
    c.value.skillOnly[row]=true
    c.value.positions[row][j].equipskill[k]=+id
    msg.value='指定战法已锁定，保持本队三将与其余整队。点击开始研判复评。'
}
function save(){
    act(()=>{
        const raw=localStorage.getItem(PRESET_STORAGE_KEY)
        const existing=raw?parseBuildPresets(raw):[]
        const more=plan.value.checked.map(({team,hash},i)=>({id:'five-'+hash.slice(0,16),name:'配将 '+(i+1)+' · '+label(team),build:team.build}))
        const out=[...existing]
        for(const item of more){
            const i=out.findIndex(r=>r.id===item.id||r.name===item.name)
            if(i<0)out.push(item)
            else if(confirm('覆盖已有构筑「'+out[i].name+'」？'))out[i]=item
            else return
        }
        const text=serializeBuildPresets(out);parseBuildPresets(text)
        assert(localStorage.getItem(PRESET_STORAGE_KEY)===raw,'存档已变更，请重新读取')
        localStorage.setItem(PRESET_STORAGE_KEY,text);msg.value='已保存到我的构筑 · '+more.length+' 支'
    })
}
function download(request=false){
    const text=request?JSON.stringify(c.value,null,2):serializeBuildPresets(plan.value.checked.map((r,i)=>({build:r.team.build,name:'配将 '+(i+1),id:'five-'+r.hash.slice(0,16)})))
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
    link.download=request?'five-v1.json':'teams.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
</script>
<template>
<main class="sf">
<header><div><small>普通模式　 /　 无模型版</small><h1>精选库智能配将</h1></div><div class="tag">●　强队库模式　{{cache||'数据仅留在本机'}}</div></header>
<div v-if="error" role="alert">{{error}}</div>
<template v-if="c">
<div class="sfGrid">
<aside>
<fieldset :disabled="busy">
<section><div class="line"><h2>账号与库存</h2><button @click="sample">载入合成账号</button></div>
<div class="summary"><span><b>{{heroesOwned.length}}</b>武将</span><span><b>{{Object.keys(a.skills).length}}</b>战法</span><span><b>{{c.unlimited?'不限':Object.keys(a.treasures).length}}</b>宝物</span></div>
<div class="line"><label class="file">导入 JSON<input type="file" accept=".json" @change="e=>{const f=e.target.files[0];e.target.value='';if(f)act(async()=>read(await f.text(),f.name))}"></label><button @click="download(true)">导出请求</button><button @click="local(PRESET_STORAGE_KEY)">我的构筑</button></div>
<div class="line"><button @click="local(HERO_POOL_STORAGE_KEY)">武将池</button><button @click="local('stzboptm.skillPool.v1')">战法池</button><button @click="local(ENVIRONMENT_STORAGE_KEY)">我的环境</button></div>
<button v-for="s in sets" @click="subset(s)">{{s.name}} · 每种一份草稿</button>
<div v-if="preview" class="notice">导入预览 · {{preview.text}}<p>{{Object.keys(preview.x.account.heroes).length}} 将 · {{Object.keys(preview.x.account.skills).length}} 种战法 · {{preview.x.presets.length}} 支候选</p>
<details><summary>查看新配置</summary><pre>{{JSON.stringify(preview.x,null,2)}}</pre></details>
<button class="primary" @click="apply(preview.x)">确认应用</button> <button @click="preview=null">取消导入</button></div>
<details><summary>武将等级、红度与预留</summary><div class="scroll"><div v-for="id in heroesOwned" class="line"><label><input type="checkbox" v-model="a.reserved.heroes" :value="+id">留 {{hero(id)}}</label><label>级<input type="number" v-model.number="a.heroes[id].level"></label><label>红<input type="number" v-model.number="a.heroes[id].up"></label></div></div></details>
<details><summary>战法份数与预留</summary><p>七擒普通库存为总数，觉醒份数受总数限制。</p><input v-model="keyword" placeholder="搜索战法或 ID"><div class="scroll"><div v-for="id in stock" class="line"><span>{{skill(id)}}</span><label>有<input type="number" min="0" v-model.number="a.skills[id]"></label><label>留<input type="number" min="0" :value="a.reserved.skills[id]||0" @change="a.reserved.skills[id]=+$event.target.value"></label></div></div></details>
<details><summary>原始配置 · 宝物、兵力、赛季与互斥组</summary><button @click="editor=JSON.stringify(c,null,2)">读取当前草稿</button><textarea v-model="editor" rows="10"/><button @click="act(()=>read(editor,'手动配置'))">预览更新</button></details></section>
<section><h2>普通环境</h2><div class="line"><button v-for="month in [12,9]" @click="c.opponents=clone(data.opponents.filter(o=>o.month===month))">{{month}} 月主流</button></div>
<div class="line" v-for="(o,j) in c.opponents"><span>{{o.name}}</span><label>权重 <input type="number" v-model.number="o.weight" min="1" max="100"></label><button :disabled="c.opponents.length===1" @click="c.opponents.splice(j,1)">移除</button></div>
<details><summary>对手与构筑选择</summary><button v-for="o in data.opponents.filter(o=>!c.opponents.some(x=>x.id===o.id))" @click="c.opponents.push(clone(o))">＋{{o.name}}</button>
<p>已选 {{c.presets.length}} 支额外候选</p><div class="scroll"><div class="line" v-for="(x,i) in c.presets">{{x.name}}<button @click="c.presets.splice(i,1)">移除</button></div></div></details></section>
</fieldset>
</aside>
<div class="right"><fieldset :disabled="busy"><section>
<div class="line"><h2>出战编组</h2><div class="line"><label>队数 <select :value="n" @change="size(+$event.target.value)"><option v-for="v in 5">{{v}}</option></select></label><label>方案 <input type="number" min="1" max="10" v-model.number="c.k"></label></div></div>
<p>参考阵容仅在锁定后固定。点击调整可锁武将、战法槽或仅换战法。</p>
<div class="roster" v-for="(s,i) in a.slots">
<strong>{{i+1}}</strong><div class="units"><template v-for="h in c.bases[i]?.build.heros"><span><img :src="image(h.id)">{{hero(h.id)}}</span></template><span v-if="!c.bases[i]">自由补队</span></div>
<div class="buttons"><button :class="{active:s.locked}" :disabled="!c.bases[i]" @click="lock(i,!s.locked)">{{s.locked?'已锁定':'锁整队'}}</button><button @click="edit=edit===i?null:i">调整</button></div>
<div class="line wide" v-if="edit===i">
<select @change="e=>{lock(i,false);c.bases[i]=c.presets[e.target.value]||null;c.skillOnly[i]=false}"><option value="">选择我的构筑</option><option v-for="(p,j) in c.presets" :value="j">{{p.name}}</option></select>
<label><input type="checkbox" :disabled="!c.bases[i]||!!s.locked" v-model="c.skillOnly[i]">仅重配战法</label>
<div v-for="(p,j) in c.positions[i]" class="line wide"><span>{{['大营','中军','前锋'][j]}}</span><select v-model="p.id"><option :value="null">自由选将</option><option v-for="id in heroesOwned" :value="+id">{{hero(id)}}</option></select><select v-for="k in [0,1]" v-model="p.equipskill[k]"><option :value="null">战法 {{k+1}} 自由</option><option v-for="id in Object.keys(a.skills)" :value="+id">{{skill(id)}}</option></select></div>
</div></div>
<div class="line"><button @click="a.slots.forEach((s,i)=>lock(i,i<2))" :disabled="n<3||!c.bases[0]||!c.bases[1]">锁前两队，补余队</button><button @click="a.slots.forEach((s,i)=>lock(i,false))">解除整队锁</button><span>锁定 {{a.slots.filter(s=>s.locked).length}} / {{n}}</span></div>
</section>
<section><h2>研判强度</h2><div class="tiers"><button v-for="(x,i) in names" :class="{active:tier===i}" @click="choose(i)">{{x}}</button></div>
<div class="line"><select v-model="c.mode"><option v-for="(v,k) in modes" :value="k">{{v}}</option></select><label>最低效率 <input type="number" min="0" step=".01" v-model.number="c.floor"></label></div>
<details><summary>模拟预算 · 初选 {{c.initial}} 支，改进 {{c.extra}} 支，复评 {{c.validation}} 个种子</summary><div class="line">
<label v-for="(v,k) in {initial:'初选',extra:'改进',refine:'初选种子',validation:'复评种子',seed:'种子'}">{{v}} <input type="number" v-model.number="c[k]"></label></div></details>
<label v-if="tier===3">最多优化轮数 <input type="number" min="1" max="50" v-model.number="limit"></label></section></fieldset>
<section><div class="line"><button class="primary" v-if="!busy" @click="start()">开始研判</button>
<button v-if="recoverable&&!busy" @click="start('restore')">恢复断点</button>
<button v-if="saved&&!busy" @click="start('audit')">重载并审计</button>
<template v-if="busy"><button v-if="status==='paused'" @click="resume">继续</button><button v-else :disabled="status==='waiting'" @click="pause">暂停</button><button @click="cancel">取消任务</button></template></div>
<p class="live" v-if="progress">{{status==='paused'?'已暂停':busy?progress.phase:'已结束'}} · 第 {{progress.cycle}} 轮 · 已完成 {{progress.n}} 场 · {{(progress.ms/1000).toFixed(1)}} 秒</p>
<p v-if="msg" role="status">{{msg}}</p>
<p>模型预测　未启用。浏览器在本机筛选并模拟，复评使用同一环境和新种子。切至后台自动暂停。</p></section>
</div></div>
<section v-if="plan" class="report">
<div class="line"><h2>模拟器复评</h2><span>已完成 {{result.n}} 场 · {{result.solver.status==='OPTIMAL'?'有限候选池已穷尽':result.solver.reason+' · 当前可行解'}} · {{result.library}} 支库内可用</span></div>
<div class="line"><button v-for="(p,i) in result.plans" :class="{active:tab===i}" @click="tab=i">方案 {{i+1}}　{{fmt(p.overall.efficiency)}}</button></div>
<p>汇总效率 {{fmt(plan.overall.efficiency)}}　最弱第 {{plan.overall.weakSlot}} 队 {{fmt(plan.overall.weakest)}}　复评区间 {{plan.overall.ci?.map(fmt).join(' ～ ')}}</p>
<article v-for="(r,i) in plan.checked"><h3>第 {{i+1}} 队　{{label(r.team)}}　{{fmt(r.score.efficiency)}} <small>{{r.source}}　攻 {{fmt(r.score.attack.efficiency)}} / 守 {{fmt(r.score.defense.efficiency)}}</small></h3>
<div class="line" v-for="(h,j) in r.team.build.heros"><span>{{['大营','中军','前锋'][j]}}　{{hero(h.id)}}　{{h.level}} 级 · {{h.up}} 红 · {{h.arms}} 兵</span>
<span v-for="(id,k) in h.equipskill">{{skill(id)}} <select class="swap" :aria-label="'换战法'+i+j+k" :disabled="busy" :value="''" @change="change(i,j,k,$event.target.value);$event.target.value=''"><option disabled value="">替换</option><option v-for="s in Object.keys(result.request.account.skills).filter(s=>+s!==id)" :value="s">{{skill(s)}}</option></select></span></div>
<details><summary>对阵与改动</summary><p v-for="o in r.score.matrix">{{o.name}}　效率 {{fmt(o.efficiency)}}　胜率 {{fmt(o.win*100)}}%</p><p v-for="d in plan.overall.changes[i]">{{d.position+1}} 位 · {{d.slot?'战法'+d.slot:'武将'}}　{{(d.slot?skill:hero)(d.from)}} → {{(d.slot?skill:hero)(d.to)}}</p></details></article>
<p v-if="!tab&&result.transfer">转交试验 · 第 {{result.transfer.i+1}} 队的{{skill(result.transfer.id)}} 与第 {{result.transfer.j+1}} 队的{{skill(result.transfer.replacement)}} 交换，复评全案效率变化 {{fmt(result.transfer.delta)}}，区间 {{result.transfer.ci?.map(fmt).join(' ～ ')}}。</p>
<details><summary>库存消耗与剩余 · 审计通过</summary><div class="scroll"><p v-for="(l,k) in plan.ledger.ledger">{{resource(k)}}　用 {{l.used}}　剩 {{l.remaining}}　{{l.owners.map(x=>'第'+x.slot+'队').join('、')}}</p></div></details>
<p v-if="result.quarantine?.length" class="notice">兵力校验异常，已隔离 {{result.quarantine.length}} 支候选。异常战报未计入排名。</p>
<details v-if="result.warnings.length"><summary>跳过的候选</summary><p v-for="x in result.warnings">{{x}}</p></details>
<div class="line"><button class="primary" @click="save">保存到我的构筑</button><button @click="download(false)">导出阵容</button><button :disabled="busy" @click="usePlan">作为参考继续配将</button></div></section>
</template></main>
</template>
<style scoped src="./smart.css"></style>
