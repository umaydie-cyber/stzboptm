// Same integer problem as ml/account_solver.py. All incumbents are complete assignments.
const sum=a=>a.reduce((x,y)=>x+y,0)
export function objective(p,ids){
    const picks=ids.map(i=>p.rows[i]),scores=ids.map((i,k)=>p.slots[k].find(([j])=>i===j)[1])
    let value
    switch(p.objective){
        case 'efficiency':{
            const den=sum(picks.map(r=>r.denominator))
            if(den<=0)return null
            value=sum(picks.map(r=>r.merit))/den
            break
        }
        case 'balanced':value=Math.min(...scores);break
        case 'first':value=scores[0];break
        case 'merit':value=sum(picks.map(r=>r.merit));break
        case 'coverage':value=sum(p.weights.map((w,i)=>picks.some(r=>r.cover[i])?w:0));break
        case 'changes':value=sum(scores);break
        default:throw Error('未知目标')
    }
    return {value,tie:sum(scores)}
}
export function solve(p,{ms=1200,nodes=200000}={}){
    const start=performance.now(),end=start+ms
    const {rows,slots,capacities,objective:mode}=p
    const n=slots.length,cap={...capacities},chosen=Array(n),picks=new Set(),best=[]
    const limit=p.topK||1,exclusions=(p.exclude||[]).map(a=>new Set(a))
    const usage=rows.map(r=>Object.entries(r.usage))
    const count={nodes:0,complete:0,pruned:0}
    const options=slots.map(a=>[...a].sort(([i,x],[j,y])=>mode==='merit'?rows[j].merit-rows[i].merit:y-x||i-j))
    const order=options.map((_,i)=>i).sort((a,b)=>options[a].length-options[b].length||a-b)
    const equal=slots.map(s=>JSON.stringify(s))
    const prev=order.map((i,d)=>order.slice(0,d).reverse().find(j=>equal[j]===equal[i]&&!(mode==='first'&&(i===0||j===0))))
    const available=i=>!picks.has(i)&&usage[i].every(([k,v])=>cap[k]>=v)
    const compare=(a,b)=>b.value-a.value||b.tie-a.tie
    let stop
    function accept(){
        count.complete++
        if(exclusions.some(group=>chosen.every(i=>group.has(i))))return
        const result=objective(p,chosen)
        if(!result)return
        const sig=chosen.map(i=>rows[i].signature).sort().join(';')
        const x=best.findIndex(r=>sig===r.sig)
        if(x>=0&&compare(best[x],result)<=0)return
        if(x>=0)best.splice(x,1)
        best.push({...result,indices:chosen.slice(),sig})
        best.sort(compare)
        if(best.length>limit)best.pop()
    }
    function bound(d,merit,den,total,min,first){
        if(best.length<limit||mode==='coverage')return true
        const cutoff=best.at(-1).value
        let remaining=mode==='efficiency'?merit-cutoff*den:mode==='merit'?merit:total
        for(let k=d;k<n;k++){
            const slot=order[k]
            let upper=-Infinity
            for(const [i,v] of options[slot]){
                if(picks.has(i))continue
                upper=Math.max(upper,mode==='efficiency'?rows[i].merit-cutoff*rows[i].denominator:mode==='merit'?rows[i].merit:v)
                if(mode!=='efficiency')break
            }
            remaining+=upper
            min=Math.min(min,upper)
            if(!slot)first=upper
        }
        if(mode==='efficiency')return remaining>=-1e-6
        return (mode==='balanced'?min:mode==='first'?first:remaining)>=cutoff
    }
    function visit(d,merit,den,total,min,first){
        if(++count.nodes>nodes){stop='node-limit';return}
        if((d===0||count.nodes%64===0)&&performance.now()>=end){stop='time-limit';return}
        if(d===n)return accept()
        if(!bound(d,merit,den,total,min,first)){count.pruned++;return}
        const slot=order[d]
        for(const [i,v] of options[slot]){
            if(prev[d]!=null&&i<=chosen[prev[d]]||!available(i))continue
            picks.add(i);chosen[slot]=i
            for(const [k,a] of usage[i])cap[k]-=a
            visit(d+1,merit+rows[i].merit,den+rows[i].denominator,total+v,Math.min(min,v),slot===0?v:first)
            for(const [k,a] of usage[i])cap[k]+=a
            picks.delete(i)
            if(stop)return
        }
    }
    visit(0,0,0,0,Infinity,0)
    return {status:stop?best.length?'FEASIBLE':'UNKNOWN':best.length?'OPTIMAL':'INFEASIBLE',
        reason:stop||'exhausted',ms:performance.now()-start,...count,solutions:best}
}
