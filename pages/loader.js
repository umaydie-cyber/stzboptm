// Only data and executables from a reviewed release graph may enter the active cache.
const config=JSON.parse(document.querySelector('#release').textContent)
const origin=new URL('/stzboptm/',location.origin)
const prefix='stzboptm-public-five-v1-'
const active=prefix+'active'
const note=document.querySelector('#notice')
const status=document.querySelector('#status')
const decoder=new TextDecoder()
const parse=b=>JSON.parse(decoder.decode(b))
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')
const check=(ok,msg='版本或摘要不符')=>{if(!ok)throw Error(msg)}
async function download(path){
    const url=new URL(path,origin)
    check(url.origin===origin.origin&&url.pathname===origin.pathname+path)
    const r=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store'})
    check(r.ok,'下载未完成')
    return new Uint8Array(await r.arrayBuffer())
}
function previous(){
    try{return JSON.parse(localStorage.getItem(active))}catch{return null}
}
async function install(id,saved){
    const expected=config.allowed[id]
    check(expected&&/^[a-f0-9]{64}$/.test(id))
    const dir=saved?.dir||prefix+crypto.randomUUID()
    check(dir.startsWith(prefix))
    let store
    try{store=await caches.open(dir)}catch{}
    let count=0
    async function file(path,sha,bytes){
        const key=new URL(path,origin).href
        const data=saved?new Uint8Array(await (await store.match(key)).arrayBuffer()):await download(path)
        count+=data.byteLength
        check(count<=6100000&&(!bytes||data.length===bytes)&&await digest(data)===sha)
        if(!saved&&store){
            try{await store.put(key,new Response(data))}catch{
                await caches.delete(dir).catch(()=>{})
                store=null
            }
        }
        return data
    }
    try{
        const p=parse(await file('releases/'+id+'.json',id))
        check(p.app===expected&&p.schema==='five-release-v1'&&p.mode==='book'&&p.base===origin.pathname&&
            p.engine===config.engine&&p.environment===config.environment&&p.data===config.data&&
            p.protocol==='five-v1'&&p.metric==='D035'&&p.model===null&&p.encoder===null&&p.library===config.library)
        const payload={}
        for(const [name,ext] of Object.entries({app:'js',style:'css',worker:'js',regular:'json',book:'json'})){
            const f=p.assets[name]
            check(/^[0-9a-f]{64}$/.test(f.sha256)&&f.path==='objects/'+f.sha256+'.'+ext&&f.bytes>0)
            payload[name]=await file(f.path,f.sha256,f.bytes)
        }
        const regular=parse(payload.regular),book=parse(payload.book)
        check(p.assets.book.sha256===p.library&&p.assets.regular.sha256===p.data&&book.engine===p.engine&&
            regular.engineVersion===p.engine&&book.pool===p.environment&&regular.version===p.environment&&
            book.items.length===160&&book.mode==='regular'&&book.origin==='synthetic')
        return {id,dir,store,p,payload,regular,book,hit:!!saved}
    }catch(e){
        if(!saved&&store)await caches.delete(dir).catch(()=>{})
        throw e
    }
}
async function mount(r,reason){
    const {payload,p,book,regular,hit}=r
    const url=parts=>URL.createObjectURL(new Blob(parts,{type:'text/javascript'}))
    const style=document.createElement('style')
    style.textContent=decoder.decode(payload.style)
    document.head.append(style)
    globalThis.fiveData={regular,hit}
    globalThis.fiveWorker=url(['globalThis.fiveData=',JSON.stringify({book,hit}),';\n',payload.worker])
    const app=url([payload.app])
    try{
        await import(app)
        check(document.querySelector('#app .sf'),'应用启动失败')
    }finally{URL.revokeObjectURL(app)}
    if(!hit&&r.store){
        try{localStorage.setItem(active,JSON.stringify({id:r.id,dir:r.dir}))}catch{r.store=null}
    }
    status.textContent=p.app+' · '+(reason?'已回退至兼容版':hit?'已验证缓存':r.store?'更新完成':'仅本次使用')
    note.textContent=(reason?reason+'。':'')+p.news
}
async function boot(){
    if(config.disabled){status.textContent='智能配将已关闭';note.textContent='存档保留，可返回普通模拟器。';return}
    const old=previous()
    try{
        const bytes=await download('stable.json')
        if(parse(bytes).mode==='classic'){
            status.textContent='智能配将已关闭'
            note.textContent='请返回普通模拟器，原有存档保留。'
            return
        }
        check(await digest(bytes)===config.stable,'站点版本有变化，请刷新')
        const s=parse(bytes)
        check(s.mode==='book'&&s.current===config.current)
        if(old?.id===s.current){
            try{return await mount(await install(s.current,old))}catch{}
        }
        await mount(await install(s.current))
    }catch(e){
        if(old&&config.allowed[old.id]&&!globalThis.fiveWorker){
            try{return await mount(await install(old.id,old),e.message)}catch{}
        }
        status.textContent='已降级至普通模拟器'
        note.textContent=e.message+'。未启用未经校验的配将资源，请返回模拟器或重新检查。'
    }
}
document.querySelector('#clear').onclick=async()=>{
    try{
        const keys=await caches.keys()
        for(const k of keys)if(k.startsWith(prefix))await caches.delete(k)
        localStorage.removeItem(active)
        note.textContent='配将资源缓存已清除。构筑、库存、结果和断点均已保留。'
    }catch{note.textContent='存储不可用，请检查浏览器设置。'}
}
document.querySelector('#check').onclick=()=>location.reload()
boot()
