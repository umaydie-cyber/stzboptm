import {digest} from '/src/browserFive/environment.js'
import {aggregate,checkDesign,metricsOf,uncertainty} from '/src/ai/evaluationStats.js'
const defaults = {
    mode:'stability', epsilon:1, extremeLossFraction:0.5,
    constraints:{minEffectiveOutput:0.1, minMerit:3000, minEngagedTroops:10000},
    scales:{merit:10000, enemyActualLoss:5000, ownActualLoss:10000, meritEfficiency:2, tradeEfficiency:1},
    weights:{merit:2, enemyActualLoss:1, ownActualLoss:1, meritEfficiency:2, tradeEfficiency:1,
        winRate:2, extremeFailureRate:2, volatility:1},
    recruitment:null
};


const object = x => x!==null && typeof x==='object' && !Array.isArray(x);
const nonnegative = x => Number.isFinite(x) && x>=0;
const positive = x => Number.isFinite(x) && x>0;
function merge(base, patch) {
    if (!object(patch) || Object.keys(patch).some(k=>!Object.hasOwn(base,k))) throw TypeError('Unknown reward setting');
    return {...base,...patch};
}
function freeze(x) {
    if (object(x) || Array.isArray(x)) {
        for (const v of Object.values(x)) freeze(v);
        Object.freeze(x);
    }
    return x;
}

function settings(options) {
    const c = merge(defaults,structuredClone(options));
    for (const key of ['constraints','scales','weights']) c[key]=merge(defaults[key],c[key]);
    if (!['meritEfficiency','tradeEfficiency','stability','pareto'].includes(c.mode) ||
        !positive(c.epsilon) || !positive(c.extremeLossFraction) || c.extremeLossFraction>1 ||
        !Object.values(c.constraints).every(nonnegative) || c.constraints.minEffectiveOutput>1 ||
        !Object.values(c.scales).every(positive) || !Object.values(c.weights).every(nonnegative) ||
        !positive(Object.values(c.weights).reduce((a,b)=>a+b,0))) throw RangeError('Invalid reward settings');
    const r = c.recruitment;
    if (r!==null) {
        if (!object(r)) throw TypeError('Invalid recruitment rule');
        // A rate sheet must explicitly declare that one uniform rate covers every casualty.
        const complete = r.complete===true && r.scope==='uniform' &&
            ['source','version'].every(k=>typeof r[k]==='string' && r[k].trim()) &&
            nonnegative(r.secondsPerSoldier) && object(r.resourcesPerSoldier) &&
            Object.keys(r.resourcesPerSoldier).length>0 && Object.values(r.resourcesPerSoldier).every(nonnegative);
        if (!complete) c.recruitment = null;
        else c.recruitment = {complete:true,scope:'uniform',source:r.source,version:r.version,
            secondsPerSoldier:r.secondsPerSoldier,
            resourcesPerSoldier:Object.fromEntries(Object.entries(r.resourcesPerSoldier).sort(([a],[b])=>a<b?-1:1))};
    }
    return freeze(c);
}

function cost(rule,loss) {
    if (!rule) return {available:false,reason:'MISSING_COMPLETE_UNIFORM_RULE'};
    const resources = Object.fromEntries(Object.entries(rule.resourcesPerSoldier).map(([k,v])=>[k,v*loss]));
    const seconds = rule.secondsPerSoldier*loss;
    if (![seconds,...Object.values(resources)].every(Number.isFinite)) throw RangeError('Recruitment cost overflow');
    return {available:true,source:rule.source,version:rule.version,resources,seconds};
}

function components(m,{scales:s}) {
    return {
        merit:Math.min(1,m.merit/s.merit),
        enemyActualLoss:Math.min(1,m.enemyActualLoss/s.enemyActualLoss),
        ownActualLoss:0-Math.min(1,m.ownActualLoss/s.ownActualLoss),
        meritEfficiency:m.meritEfficiency/(s.meritEfficiency+m.meritEfficiency),
        tradeEfficiency:m.tradeEfficiency/(s.tradeEfficiency+m.tradeEfficiency),
        winRate:m.winRate, extremeFailureRate:0-m.extremeFailureRate,
        volatility:0-2*Math.sqrt(m.resultVariance)
    };
}

function estimate(data,c,omit) {
    const metrics = metricsOf(data,c.epsilon,omit);
    const terms = components(metrics,c);
    let sum = 0, weight = 0;
    for (const [key,w] of Object.entries(c.weights)) {
        sum += w*terms[key];
        weight += w;
    }
    metrics.stability = 100*(sum/weight);
    return metrics;
}

function violations(m,data,limits) {
    const checks = {
        minMerit:m.merit,
        minEffectiveOutput:m.outputRate,
        minEngagedTroops:data.minTroops
    };
    return Object.entries(checks).filter(([k,v])=>v<limits[k])
        .map(([key,actual])=>({key,actual,minimum:limits[key]}));
}

function summarize(cells,c,weighted=false) {
    const data = aggregate(cells,c.extremeLossFraction,weighted);
    const metrics = estimate(data,c);
    const failures = violations(metrics,data,c.constraints);
    const eligible = failures.length===0;
    const total = data.total;
    const objectives = {
        merit:metrics.merit, enemyActualLoss:metrics.enemyActualLoss,
        meritEfficiency:metrics.meritEfficiency, tradeEfficiency:metrics.tradeEfficiency,
        winRate:metrics.winRate, negativeOwnLoss:0-metrics.ownActualLoss,
        negativeExtremeRate:0-metrics.extremeFailureRate, negativeVariance:0-metrics.resultVariance
    };
    return {
        battleCount:data.battleCount, seedCount:data.blocks.length,
        weightCount:data.weightSum*data.blocks.length, minEngagedTroops:data.minTroops,
        totals:{merit:total.merit, ownActualLoss:total.ownActualLoss, enemyActualLoss:total.enemyActualLoss,
            wins:total.winRate,draws:total.drawRate,losses:total.lossRate},
        metrics, components:components(metrics,c), objectives, eligible, failures,
        score:eligible && c.mode!=='pareto' ? metrics[c.mode] : null,
        uncertainty:uncertainty(metrics,data.blocks,i=>estimate(data,c,data.blocks[i])),
        recruitmentPerBattle:cost(c.recruitment,metrics.ownActualLoss)
    };
}

function design(raw) {
    return digest({version:raw.engineVersion,split:raw.split,seeds:raw.seeds,camps:raw.camps,
        poolVersion:raw.poolVersion,setVersion:raw.setVersion,
        opponents:raw.opponents.map(o=>[o.id,o.hash,o.weight])});
}

function dominates(a,b) {
    const keys = Object.keys(a);
    return keys.every(k=>a[k]>=b[k]) && keys.some(k=>a[k]>b[k]);
}

export class RewardEngine {
    constructor(options={}) {
        this.config = settings(options);
        this.rewardVersion = 'stzb-reward-v1-'+digest(this.config);
        Object.freeze(this);
    }

    // Only persisted counters enter this module. No Vite or simulator imports.
    score(raw) {
        if (raw.finalProtocol && (raw.split!=='test' || raw.finalProtocol.rewardVersion!==this.rewardVersion))
            throw Error('Final evaluation reward is frozen');
        const cells = checkDesign(raw);
        const c = this.config;
        const overall = summarize(cells,c);
        const environment = summarize(cells,c,true);
        const byOpponent = raw.opponents.map(o=>{
            const group = cells.filter(x=>x.id===o.id);
            const byCamp = Object.fromEntries(group.map(x=>[x.camp,summarize([x],c)]));
            return {id:o.id,hash:o.hash,name:o.name ?? o.id,weight:o.weight,combined:summarize(group,c),byCamp};
        });
        return {
            ...(raw.finalProtocol ? {finalProtocol:raw.finalProtocol} : {}),
            ...(raw.poolVersion ? {poolVersion:raw.poolVersion,setVersion:raw.setVersion} : {}),
            rewardVersion:this.rewardVersion,config:c,teamHash:raw.teamHash,engineVersion:raw.engineVersion,
            designHash:design(raw),meritMode:'proxy_enemy_wounded_plus_dead',
            eligible:environment.eligible, score:environment.score, overall,environment,byOpponent
        };
    }

    // Real-valued seasonal frequencies are independent of the integer pool weights.
    distribution(raw, probabilities) {
        if (raw.split!=='train' || raw.finalProtocol) throw Error('Training matrix required');
        const cells=checkDesign(raw);
        if (Object.keys(probabilities).length!==raw.opponents.length ||
            raw.opponents.some(o=>!Object.hasOwn(probabilities,o.id)||!positive(probabilities[o.id])))
            throw Error('Missing or invalid seasonal weight');
        for (const cell of cells) cell.weight=probabilities[cell.id];
        return summarize(cells,this.config,true);
    }

    // Secondary training-environment view. Preserve the original weights
    // within each three-hero family, with one unit of mass per family.
    familyBalanced(raw,familyOf) {
        if (raw.split!=='train'||raw.finalProtocol) throw Error('Training environment required');
        const cells=checkDesign(raw);
        const groups=new Map(), totals=new Map();
        for (const o of raw.opponents) {
            const family=familyOf(o.team);
            groups.set(o.id,family);
            totals.set(family,(totals.get(family)??0)+o.weight);
        }
        for (const cell of cells) cell.weight/=totals.get(groups.get(cell.id));
        return summarize(cells,this.config,true);
    }

    // Reject cross-protocol ranking and remove ineligible teams before dominance checks.
    rank(reports) {
        if (reports.some(r=>r.finalProtocol)) throw Error('Final evaluation cannot rank candidates');
        if (reports.some(r=>r.rewardVersion!==this.rewardVersion || r.designHash!==reports[0].designHash))
            throw Error('Incompatible reward or evaluation design');
        const eligible = reports.filter(r=>r.eligible);
        const excluded = reports.filter(r=>!r.eligible);
        if (this.config.mode==='pareto') {
            const front = eligible.filter(r=>!eligible.some(other=>
                dominates(other.environment.objectives,r.environment.objectives)));
            return {front,excluded};
        }
        return {ranked:eligible.sort((a,b)=>b.score-a.score),excluded};
    }

    compare(left,right) {
        if (left.finalProtocol || right.finalProtocol) throw Error('Final evaluation cannot select candidates');
        const cells = [checkDesign(left),checkDesign(right)];
        if (design(left)!==design(right)) throw Error('Paired comparison requires the same evaluation design');
        const c = this.config;
        const [a,b] = cells.map(group=>aggregate(group,c.extremeLossFraction,true));
        const diff = i=>{
            const x = estimate(a,c,a.blocks[i]), y = estimate(b,c,b.blocks[i]);
            return Object.fromEntries(Object.keys(x).map(k=>[k,x[k]-y[k]]));
        };
        const failures = [a,b].map(data=>violations(estimate(data,c),data,c.constraints));
        return {left:left.teamHash,right:right.teamHash,rewardVersion:this.rewardVersion,
            seedCount:a.blocks.length,eligible:failures.every(list=>!list.length),failures,
            differences:uncertainty(diff(),a.blocks,diff,true)};
    }
}
