import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,unlinkSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {verify,scan} from '../verify-pages.mjs'
import {hash,read,modeCheck,safe} from './contract.mjs'
const root=process.argv[2]||'dist'
const real=read(root+'/manifest.json')
const pin=hash(readFileSync(root+'/manifest.json'))
const tmp=mkdtempSync('negative-')
function reject(name,fn,reason){
    assert.throws(fn,reason,name)
    console.log('REJECT',name)
}
for(const k of ['index.html','stable.json','five.html','manifest.json',...(real.pack?['releases/'+real.pack+'.json',...Object.keys(real.files).filter(k=>k.startsWith('objects/'))]:[])]){
    mkdirSync(dirname(join(tmp,k)),{recursive:true})
    copyFileSync(join(root,k),join(tmp,k))
}
for(const k of ['../x','/outside','C:/x','a/../x','encoded%2fescape','a\\b','x?file'])reject(k,()=>safe(k),/Invalid path/)
for(const k of ['raw.json','account.json','test.json','labels.json','validation.json','candidates.json','training.json','s.ckpt','s.pt','r.onnx','x.wasm','x.map','secret.pem','z.sqlite','registry.json','private.zip','NightSearch.js'])
    reject(k,()=>scan(k,tmp+'/index.html'),assert.AssertionError)
for(const s of ['http://127.0.0.1:17323','/api/train','夜间搜索','sourceMappingURL','-----BEGIN PRIVATE KEY-----','StrategyPlatform']){
    writeFileSync(tmp+'/extra.js',s)
    reject(s,()=>verify(tmp),/Unexpected local feature/)
}
unlinkSync(tmp+'/extra.js')
writeFileSync(tmp+'/unexpected.txt','a')
reject('unlisted file',()=>verify(tmp),/extra path/)
unlinkSync(tmp+'/unexpected.txt')
for(const change of [{app:'unknown'},{engine:'old'},{environment:'stale'},{encoder:'x'},{model:'experimental'},{metric:'wrong'}]){
    writeFileSync(tmp+'/manifest.json',JSON.stringify({...real,...change}))
    reject(Object.keys(change)[0],()=>verify(tmp),assert.AssertionError)
}
reject('manifest drift',()=>verify(tmp,pin),/unapproved manifest/)
reject('model gate',()=>modeCheck('hybrid'),/denied/)
if(real.pack){
    copyFileSync(root+'/manifest.json',tmp+'/manifest.json')
    writeFileSync(tmp+'/releases/'+real.pack+'.json','{}')
    reject('broken bundle',()=>verify(tmp),assert.AssertionError)
}
const name=real.pack?read(root+'/releases/'+real.pack+'.json').assets.worker.path:'index.html'
const path=join(root,name),bytes=readFileSync(path)
try{
    const b=Buffer.from(bytes);b[b.length-1]^=1;writeFileSync(path,b)
    reject('same length tamper',()=>verify(root,pin),/digest\/size/)
}finally{writeFileSync(path,bytes)}
verify(root,pin)
console.log('PASS negative cases, original artifact restored')
