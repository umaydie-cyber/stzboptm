import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {inventory,hash,noPrivate,safe,inputs} from './contract.mjs'
const lock='pages/source-lock.json'
const file=readFileSync(lock)
const ref=JSON.parse(file)
const actual=inventory('.',true)
delete actual[lock]
assert.deepEqual(Object.keys(actual),Object.keys(ref.files),'source path set differs')
for(const k of Object.keys(actual)){
    safe(k)
    assert.deepEqual(actual[k],ref.files[k],k)
    assert(!/(?:^|\/)(?:ml|scripts|\.env|\.work|private|training|rollouts|checkpoints?|accounts?|models?|dataset|raw|candidates?|validation|tests?|registry)(?:\.|\/|$)|\.(?:py|map|pt|pth|ckpt|onnx|sqlite|bin|npz|pem|zip|gz)$/i.test(k),k)
    if(/^(?:src\/(?:browserFive|ai)\/|pages\/(?:data\/|shared|reward|entry|loader|rules))/.test(k))
        assert(!noPrivate.test(readFileSync(k,'utf8')),k)
    if(k.startsWith('pages/data/'))assert.equal(inputs[k.slice(11,-5)],actual[k].sha256,k)
}
if(process.argv.includes('--git')){
    const names=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean).sort()
    assert.deepEqual(names,[...Object.keys(actual),lock].sort(),'tracked set only')
}
const digest=hash(file)
if(process.env.APPROVED_SOURCE)assert.equal(digest,process.env.APPROVED_SOURCE)
console.log('PASS source',Object.keys(actual).length+1,digest)
