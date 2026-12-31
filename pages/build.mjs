import assert from 'node:assert/strict'
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {build} from 'vite'
import vue from '@vitejs/plugin-vue'
import {base,hash,engine,pool,editions,inputs,checkPack,modeCheck,inventory,kind,read} from './contract.mjs'

const [mode='book',target='dist',version=editions[0],previous]=process.argv.slice(2)
modeCheck(mode)
assert(editions.includes(version))
assert(!existsSync(target),'use a new output directory')
process.env.NODE_ENV='production'
const text=k=>readFileSync(k,'utf8')
const put=(k,b)=>writeFileSync(join(target,k),b)
const encode=x=>JSON.stringify(x,null,2)+'\n'
const common={base,configFile:false,logLevel:'error',publicDir:false}
const {output}=await build({...common,build:{ssr:'src/ai/core.js',write:false,minify:false,target:'es2022'}})
assert.equal('stzb-v1-'+hash(output[0].code),engine,'engine drift')
const graph={schema:'five-release-v1',mode,base,app:version,engine,environment:pool,data:inputs.regular,
    library:mode==='classic'?null:inputs.book,protocol:'five-v1',metric:'D035',encoder:null,model:null}
const nav={name:'pages-only',enforce:'pre',transform(s,id){
    if(id.endsWith('/src/App.vue')&&mode==='book'){
        assert(s.includes('</nav>'))
        return s.replace('<script setup>',`<script setup>
function openFive(){location.assign(import.meta.env.BASE_URL+'five.html')}`)
            .replace('</nav>','<button type="button" @click="openFive"><Icon name="crest"/>智能配将</button></nav>')
    }
    if(id.endsWith('/src/style.css')&&mode==='book')return s.replace("--serif: 'FZLBJW_B',","--serif: 'Microsoft YaHei',")+
        '\n@media(max-width:1200px){.masthead nav{gap:2px}.masthead nav button{padding-inline:6px}}@media(max-width:550px){.masthead nav button{padding:0;white-space:nowrap}.masthead nav svg{display:none}}'
    if(/\/src\/.*\.(js|vue)$/.test(id))return s.replace(/https:\/\/cbg-stzb\.res\.netease\.com\/mvvm\/[^/]+\/images\/bz\/\$\{([^}]+)\}\.png/g,
        (_,army)=>base+"assets/${[null,'bow','infantry','cavalry']["+army+"]}/basic.png")
}}
await build({...common,publicDir:'public',plugins:[nav,vue()],build:{outDir:target,emptyOutDir:false}})
const licenses=['vue','pinyin-pro','@vue/runtime-dom','@vue/runtime-core','@vue/reactivity','@vue/shared','pages/node_modules/@noble/hashes']
const notice=licenses.map(name=>{
    const dir=name.startsWith('pages/')?name:'node_modules/'+name
    const p=read(dir+'/package.json')
    return p.name+' '+p.version+' ('+p.license+')\n'+text(dir+'/LICENSE')
}).join('\n\n')
put('NOTICE.txt',notice.replaceAll('\r\n','\n'))
const options={...common,plugins:[vue()],resolve:{alias:{
    'five-sha':resolve('pages/node_modules/@noble/hashes/sha2.js'),
    'five-shared':resolve('pages/shared.js'),'five-reward':resolve('pages/reward.js')}},
    define:{__FIVE_ENGINE__:JSON.stringify(engine),__FIVE_VERSION__:JSON.stringify(hash(encode(graph))),'process.env.NODE_ENV':'"production"'}}
async function bundle(input){
    const r=await build({...options,build:{write:false,cssCodeSplit:false,rollupOptions:{
        input,output:{format:'es',inlineDynamicImports:true}}}})
    const js=r.output.find(f=>f.type==='chunk')
    assert(!js.imports.length&&!js.dynamicImports.length&&r.output.every(f=>f===js||f.fileName.endsWith('.css')))
    return {js:js.code,css:r.output.find(f=>f.type==='asset')?.source}
}
const config={...graph,disabled:mode==='classic',allowed:{},current:null}
if(mode==='book'){
    mkdirSync(join(target,'objects'));mkdirSync(join(target,'releases'))
    const assets={}
    function add(role,ext,b){
        const sha256=hash(b)
        const path='objects/'+sha256+'.'+ext
        assets[role]={path,bytes:Buffer.byteLength(b),sha256}
        put(path,b)
    }
    const ui=await bundle('pages/entry.js')
    add('app','js',ui.js);add('style','css',ui.css)
    add('worker','js',(await bundle('src/browserFive/worker.js')).js)
    for(const key of Object.keys(inputs))add(key,'json',readFileSync('pages/data/'+key+'.json'))
    const p={...graph,news:version===editions[0]?'新增五星群步妲己与指挥战法「青丘媚祸」。暴走从目标下次行动起持续一整回合，主动净化无法解除。叠加的降伤在下一次造成伤害时一次消耗。':'上一兼容版本 · 普通模式精选库',assets}
    checkPack(p)
    const data=encode(p),id=hash(data)
    put('releases/'+id+'.json',data)
    config.allowed[id]=version
    config.current=id
    // Pre-authorize only a byte-exact previous compatible package, never arbitrary cache URLs.
    if(version===editions[0]){
        const oldGraph={...graph,app:editions[1]}
        const old={...p,app:editions[1],news:'上一兼容版本 · 普通模式精选库',assets:structuredClone(assets)}
        for(const role of ['app','worker']){
            const t=text(join(target,assets[role].path)).replaceAll(hash(encode(graph)),hash(encode(oldGraph)))
            const h=hash(t)
            old.assets[role]={path:'objects/'+h+'.js',bytes:Buffer.byteLength(t),sha256:h}
        }
        config.allowed[hash(encode(old))]=editions[1]
    }
}
const stable=encode({schema:1,mode,current:config.current,app:version})
put('stable.json',stable)
config.stable=hash(stable)
const loader=text('pages/loader.js')
put('five.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>率土推演 · 精选库智能配将</title><style>
*{box-sizing:border-box}body{margin:0;background:#161c20;color:#efe7d4;font:14px/1.65 "Microsoft YaHei",sans-serif}button,select,input{font:inherit}
.bar{background:#20282d;border-bottom:1px solid #455052}.bar>div{max-width:1150px;margin:auto;padding:12px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.bar a,.bar button{background:transparent;color:#efcb8e;border:0;cursor:pointer;text-decoration:none;padding:0}.bar button:hover,.bar a:hover{text-decoration:underline}
#status{flex:1;min-width:180px;color:#9fd4c3}#notice{margin:0 auto;padding:10px 16px;max-width:1150px;color:#bdc9c9}
</style><div class="bar"><div><a href="./">← 率土推演</a><span id="status" role="status">正在核验版本…</span><button id="check">检查更新</button><button id="clear">清理资源缓存</button><a href="NOTICE.txt">许可</a></div></div>
<div id="notice"></div><div id="app"></div><script type="application/json" id="release">${JSON.stringify(config)}</script><script type="module">${loader}</script></html>`)
const files=inventory(target)
for(const k in files)files[k].type=kind(k)
const manifest={...graph,source:hash(readFileSync('pages/source-lock.json')),pack:config.current,files}
const body=encode(manifest)
put('manifest.json',body)
const oldFiles=read(previous||'pages/baseline.json').files
const keys=Object.keys(files)
const diff={version,mode,sha256:hash(body),count:keys.length+1,bytes:Buffer.byteLength(body)+keys.reduce((s,k)=>s+files[k].bytes,0),
    added:keys.filter(k=>!oldFiles[k]),removed:Object.keys(oldFiles).filter(k=>!files[k]),changed:keys.filter(k=>oldFiles[k]&&oldFiles[k].sha256!==files[k].sha256)}
writeFileSync(target+'-diff.json',encode(diff))
console.log('Candidate',mode,version,hash(body),diff.count,diff.bytes)
