const store='session'
function db(){
    return new Promise((resolve,reject)=>{
        const req=indexedDB.open('stzb-five-local',1)
        req.onupgradeneeded=()=>req.result.createObjectStore(store)
        req.onsuccess=()=>resolve(req.result)
        req.onerror=()=>reject(req.error)
    })
}
export async function session(action,key='progress',data){
    const d=await db()
    try{return await new Promise((resolve,reject)=>{
        const tx=d.transaction(store,action==='get'?'readonly':'readwrite')
        const o=tx.objectStore(store),req=action==='put'?o.put(data,key):o[action](key)
        tx.oncomplete=()=>resolve(req.result)
        tx.onabort=()=>reject(tx.error)
        tx.onerror=()=>reject(tx.error)
    })}finally{d.close()}
}
