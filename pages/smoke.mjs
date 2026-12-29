import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'vite'
import {read,inputs,hash,engine,pool} from './contract.mjs'
for(const [key,id] of Object.entries(inputs))assert.equal(hash(readFileSync('pages/data/'+key+'.json')),id)
const book=read('pages/data/book.json'),regular=read('pages/data/regular.json')
assert.equal(book.engine,engine);assert.equal(book.pool,pool)
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'})
try{
    const {validateTeam,execute}=await server.ssrLoadModule('/src/ai/core.js')
    const {aggregate}=await server.ssrLoadModule('/src/ai/evaluationStats.js')
    for(const t of [...book.items.map(x=>x.build),...regular.anchors,...regular.opponents.map(x=>x.team)]){
        assert.deepEqual(validateTeam(t).errors,[])
    }
    assert.equal(book.items.length,160)
    assert.equal(new Set(book.items.map(x=>x.id)).size,160)
    assert(regular.opponents.every(o=>o.split==='train'&&o.team.mode==='regular'))
    const sample=read('src/defaultTeams.json')
    const [row]=execute([{teamA:sample.blue,teamB:sample.red,seeds:[122901]}],{},engine)
    aggregate([{battles:[row],camp:'blue',weight:1}],.5,true)
    console.log('PASS regular teams, book, panel and simulator')
}finally{await server.close()}
