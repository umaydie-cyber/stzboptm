import assert from 'node:assert/strict'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import {join,extname} from 'node:path'
import {createHash} from 'node:crypto'
export const hash=b=>createHash('sha256').update(b).digest('hex')
export const read=k=>JSON.parse(readFileSync(k))
export const base='/stzboptm/'
export const engine='stzb-v1-44789abdecfd327f08f590ad1344a9c4db8eab1688cf0c3126686babed9cc63b'
export const pool='opponents-v1-ae6716ce19df62b6a7f928d9cc25c06b5fead9ea1eabf009a87404b1001516ee'
export const inputs={regular:'f47c07deed8cc9f1c03e3bf47864f93cd55a9397d5c7f76c9f7d84585a8da4ab',book:'758126c3ffda7b19de64c3103fadd6e40323784f2110efecad58735895b640ee'}
export const editions=['five-book-1.0.0-rc.9','five-book-1.0.0-rc.8']
export const roles={app:'js',worker:'js',style:'css',regular:'json',book:'json'}
export const gate={policy:false,value:false,consistency:false,permission:false,files:[]}
export function modeCheck(mode){
    assert(['classic','book','hybrid'].includes(mode),'unknown edition')
    if(mode==='hybrid'){
        assert(gate.policy&&gate.value&&gate.consistency&&gate.permission&&gate.files.length,'Inference release denied')
        throw Error('No audited inference adapter for this engine')
    }
}
export function safe(k){
    assert(/^[^/]+(?:\/[^/]+)*$/.test(k)&&!/[\\:\x00-\x1f%?#]/.test(k)&&
        k.split('/').every(p=>p!=='.'&&p!=='..'&&!/[. ]$/.test(p)),'Invalid path '+k)
    return k
}
export function inventory(dir,source=false){
    const files={},folded=new Set()
    function visit(k){
        const path=join(dir,k),s=lstatSync(path)
        assert(!s.isSymbolicLink(),'Link rejected '+k)
        if(s.isDirectory()){
            for(const part of readdirSync(path).sort()){
                const name=safe(k?k+'/'+part:part)
                if(source&&['.git','node_modules','pages/node_modules'].includes(name))continue
                visit(name)
            }
        }else{
            assert(s.isFile()&&s.nlink===1&&!folded.has(k.toLowerCase()),'Duplicate or linked '+k)
            folded.add(k.toLowerCase())
            files[k]={bytes:s.size,sha256:hash(readFileSync(path))}
        }
    }
    visit('')
    return Object.fromEntries(Object.keys(files).sort().map(k=>[k,files[k]]))
}
export const kind=k=>extname(k).slice(1).toLowerCase()
export const noPrivate=/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|https?:\/\/(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|:1732[123]|\.work[\\/]|[a-z]:[\\/]stzb|sourceMappingURL|night-v1|lab-v1|AI强队开发|示范学习|策略发现平台|持续进化|夜间搜索|混合智能|NightSearch|NightSettings|TeamLab|StrategyPlatform|DemoPicker|onnxruntime|\/api\/(?:night|train|lab|platform|five)|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY|gh[pousr]_[a-z\d]{20,}|github_pat_[a-z\d_]{20,}|\bAKIA[A-Z\d]{16}\b)/i
export function checkGraph(x){
    assert.equal(x.schema,'five-release-v1')
    modeCheck(x.mode)
    assert( x.engine===engine && x.environment===pool && x.protocol==='five-v1' && x.metric==='D035' &&
        x.encoder===null && x.model===null && x.base===base && x.data===inputs.regular &&
        x.library===(x.mode==='classic'?null:inputs.book),'incompatible version')
    assert(editions.includes(x.app))
}
export function checkPack(p){
    checkGraph(p)
    assert.equal(p.mode,'book')
    assert.deepEqual(Object.keys(p.assets).sort(),Object.keys(roles).sort())
    for(const [role,ext] of Object.entries(roles)){
        const f=p.assets[role]
        assert.equal(f.path,'objects/'+f.sha256+'.'+ext)
        assert(/^[0-9a-f]{64}$/.test(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>0)
        if(inputs[role])assert.equal(f.sha256,inputs[role])
    }
    assert(Object.values(p.assets).reduce((s,f)=>s+f.bytes,0)<=6000000)
}
