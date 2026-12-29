// Restore only the original approved tree, without executing its legacy deployment workflow.
import {readFileSync,existsSync,writeFileSync,cpSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {hash,inventory,kind} from './contract.mjs'
import {scan} from '../verify-pages.mjs'
const pin='cb8b2153d02747013cc1cca4a30b7b365420c637664256143b5273227ae17857'
const bytes=readFileSync('pages/baseline.json')
assert.equal(hash(bytes),pin)
if(process.env.APPROVED_MANIFEST)assert.equal(process.env.APPROVED_MANIFEST,pin)
const {files,commit}=JSON.parse(bytes)
const [dir,dest]=process.argv.slice(2)
function check(root){
    const actual=inventory(root)
    assert.deepEqual(Object.keys(actual),Object.keys(files))
    for(const k of Object.keys(actual)){
        scan(k,join(root,k))
        assert.deepEqual({...actual[k],type:kind(k)},files[k],k)
    }
}
check(dir)
if(dest){
    assert(!existsSync(dest))
    cpSync(dir,dest,{recursive:true,errorOnExist:true,force:false})
    check(dest)
    writeFileSync(dest+'-diff.json',JSON.stringify({mode:'rollback',commit,pin,files:Object.keys(files).length}))
}
console.log('PASS baseline',commit,pin,Object.keys(files).length)
