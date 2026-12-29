import {readFileSync,existsSync,lstatSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {safe,inventory,kind,read,hash,noPrivate,checkGraph,checkPack,inputs} from './pages/contract.mjs'

const forbidden=/NightSearch|NightSettings|TeamLab|StrategyPlatform|DemoPicker|\.(?:py|pt|pth|sqlite|ckpt|zip|onnx|gz|map|npz|env|pem|pkl|safetensors|bin|wasm|db|tar|rar|7z)$|(?:^|[/\\])(?:registry|labels|rollouts|training|candidates|validation|test|testset|account|accounts|credentials|private|raw|secret|dataset|checkpoint|model|models)(?:[./\\_-]|$)/i
export function scan(k,path){
    safe(k)
    assert.doesNotMatch(k,forbidden)
    assert(!lstatSync(path).isSymbolicLink(),'link')
    if(/\.(?:m?js|css|html|json|svg|txt)$/i.test(k)){
        const found=readFileSync(path,'utf8').match(noPrivate)
        if(found)throw Error('Unexpected local feature in '+k+' '+found[0])
    }
}
export function verify(root,approved,strict=true){
    assert(lstatSync(root).isDirectory())
    const file=k=>join(root,safe(k))
    if(approved)assert.equal(hash(readFileSync(file('manifest.json'))),approved,'unapproved manifest')
    const paths=readdirSync(root,{recursive:true,withFileTypes:true})
    for(const x of paths){
        assert(!x.isSymbolicLink(),'symbolic link')
        const k=join(x.parentPath,x.name)
        if(x.isFile())scan(x.name,k)
    }
    assert.ok(readFileSync(file('index.html'),'utf8').includes('script'))
    if(!strict&&!existsSync(file('manifest.json'))&&!['five.html','stable.json','objects','releases'].some(k=>existsSync(file(k)))){
        for(const k of readdirSync(root,{recursive:true}))assert.doesNotMatch(k,forbidden)
        return
    }
    const manifest=read(file('manifest.json'))
    checkGraph(manifest)
    const lock=read('pages/source-lock.json')
    assert.equal(hash(readFileSync('pages/source-lock.json')),manifest.source)
    const {files}=manifest
    const permitted=new Set(['index.html','NOTICE.txt','five.html','stable.json'])
    const controlled={}
    for(const [k,v] of Object.entries(lock.files))if(k.startsWith('public/')){
        const p=k.slice(7)
        permitted.add(p)
        controlled[p]=v
    }
    const stable=read(file('stable.json'))
    assert.deepEqual(stable,{schema:1,mode:manifest.mode,current:manifest.pack,app:manifest.app})
    const shell=readFileSync(file('five.html'),'utf8')
    const config=JSON.parse(shell.match(/id="release">([^<]+)</)[1])
    assert.equal(config.stable,hash(readFileSync(file('stable.json'))))
    assert.equal(config.current,manifest.pack)
    assert.equal(config.disabled,manifest.mode==='classic')
    if(manifest.mode==='book'){
        assert(/^[0-9a-f]{64}$/.test(manifest.pack))
        const k='releases/'+manifest.pack+'.json'
        assert.equal(hash(readFileSync(file(k))),manifest.pack)
        permitted.add(k)
        const pack=read(file(k))
        checkPack(pack)
        assert.equal(pack.app,manifest.app)
        assert.equal(config.allowed[manifest.pack],pack.app)
        for(const item of Object.values(pack.assets)){
            permitted.add(item.path)
            controlled[item.path]={sha256:item.sha256,bytes:item.bytes}
        }
        const book=read(file(pack.assets.book.path)),regular=read(file(pack.assets.regular.path))
        assert.equal(book.origin,'synthetic');assert.equal(book.items.length,160)
        assert.equal(book.mode,'regular');assert.equal(book.engine,pack.engine);assert.equal(book.pool,pack.environment)
        assert.equal(regular.account.name,'Synthetic inventory for regular-mode testing')
        assert(regular.opponents.length===6&&regular.opponents.every(o=>o.team.mode==='regular'&&o.split==='train'))
    }else assert.equal(manifest.pack,null)
    for(const re of [/^assets\/index-[a-f0-9]{8}\.js$/,/^assets\/index-[a-f0-9]{8}\.css$/,/^assets\/buildEvaluation\.worker-[a-f0-9]{8}\.js$/]){
        const found=Object.keys(files).filter(k=>re.test(k));assert.equal(found.length,1)
        permitted.add(found[0])
    }
    const dirs=new Set()
    let total=0
    for(const [k,v] of Object.entries(files)){
        safe(k);assert.doesNotMatch(k,forbidden)
        assert(permitted.delete(k),'not allowlisted '+k)
        assert(['js','css','html','json','jpg','webp','png','ttf','svg','txt'].includes(kind(k)),k)
        assert.equal(v.type,kind(k))
        assert(Number.isSafeInteger(v.bytes)&&v.bytes>0&&v.bytes<100000000,k)
        assert(/^[a-f0-9]{64}$/.test(v.sha256))
        if(controlled[k])assert.deepEqual(v,{...controlled[k],type:kind(k)},k)
        const parts=k.split('/')
        for(let j=1;j<parts.length;j++)dirs.add(parts.slice(0,j).join('/'))
        total+=v.bytes
    }
    assert.equal(permitted.size,0)
    for(const k of readdirSync(root,{recursive:true})){
        const p=k.replaceAll('\\','/')
        assert(p==='manifest.json'||dirs.has(p)||Object.hasOwn(files,p),'extra path '+p)
    }
    const actual=inventory(root)
    assert(total+actual['manifest.json'].bytes<1000000000)
    delete actual['manifest.json']
    for(const k in actual)actual[k].type=kind(k)
    assert.deepEqual(Object.keys(actual),Object.keys(files))
    for(const k in files)assert.deepEqual(actual[k],files[k],'digest/size '+k)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const root=process.argv[2]||'dist'
    const strict=existsSync('pages/source-lock.json')||process.argv.includes('--strict')||!!process.env.APPROVED_MANIFEST
    verify(root,process.env.APPROVED_MANIFEST||undefined,strict)
    console.log('PASS Pages artifact · no local AI controls or training files')
}
