// One independent observation for uncertainty estimates is a seed shared across all matchups.
// A side swap or a second opponent with the same seed does not increase the sample size.
const outcomes = {win:1, draw:0.5, loss:0};
const metricKeys = [
    'merit','ownActualLoss','enemyActualLoss','ownInitial','enemyInitial',
    'ownRemaining','enemyRemaining','ownWounded','enemyWounded','rounds',
    'winRate','drawRate','lossRate','extremeFailureRate','outputRate','result'
];
const sumKeys = [...metricKeys,'resultSquared'];
const zero = () => Object.fromEntries(sumKeys.map(k=>[k,0]));

function checkSide(side) {
    if (!side || ![side.initial,side.remaining,side.wounded,side.dead].every(n=>Number.isSafeInteger(n) && n>=0)
        || side.initial===0 || side.initial!==side.remaining+side.wounded+side.dead)
        throw Error('Invalid troop accounting');
}

function observation(row, camp, threshold) {
    checkSide(row.teamA);
    checkSide(row.teamB);
    if (!Object.hasOwn(outcomes,row.outcome) || !Number.isInteger(row.rounds)) throw Error('Invalid battle result');
    const blue = camp==='blue';
    const own = blue ? row.teamA : row.teamB;
    const enemy = blue ? row.teamB : row.teamA;
    const result = blue ? outcomes[row.outcome] : 1-outcomes[row.outcome];
    const merit = enemy.wounded + enemy.dead;
    return {
        merit, ownActualLoss:own.dead, enemyActualLoss:enemy.dead,
        ownInitial:own.initial, enemyInitial:enemy.initial,
        ownRemaining:own.remaining, enemyRemaining:enemy.remaining,
        ownWounded:own.wounded, enemyWounded:enemy.wounded, rounds:row.rounds,
        winRate:Number(result===1), drawRate:Number(result===0.5), lossRate:Number(result===0),
        extremeFailureRate:Number(result===0 && own.dead/own.initial>=threshold),
        outputRate:merit/enemy.initial, result, resultSquared:result*result
    };
}

export function uniqueList(values,allowed) {
    return Array.isArray(values) && values.length>0 && new Set(values).size===values.length &&
        values.every(allowed);
}

export function checkDesign(raw) {
    const {seeds,camps,opponents} = raw;
    if (raw.rawVersion!==1 || !raw.engineVersion || !raw.teamHash ||
        !uniqueList(seeds,n=>Number.isInteger(n) && n>=0 && n<=0xffffffff) ||
        !uniqueList(camps,c=>c==='blue'||c==='red') || !Array.isArray(opponents) ||
        !uniqueList(opponents.map(o=>o.id),id=>typeof id==='string' && id.trim()))
        throw Error('Invalid evaluation design, repeated ID or repeated seed');
    const cells = [];
    for (const o of opponents) {
        if (!o.hash || !Number.isInteger(o.weight) || o.weight<1 || o.weight>100 ||
            !Array.isArray(o.battles) || o.battles.length!==camps.length*seeds.length)
            throw Error('Invalid opponent weight or incomplete results');
        for (const [index,camp] of camps.entries()) {
            const battles = o.battles.slice(index*seeds.length,(index+1)*seeds.length);
            for (const [i,row] of battles.entries()) {
                if (row.seed!==seeds[i] || row.engineVersion!==raw.engineVersion || row.ownCamp!==camp)
                    throw Error('Battle version, order, camp or seed mismatch');
            }
            cells.push({id:o.id,weight:o.weight,camp,battles});
        }
    }
    return cells;
}

export function aggregate(cells,threshold,weighted) {
    const blocks = Array.from({length:cells[0].battles.length},zero);
    const total = zero();
    let minTroops = Infinity, weightSum = 0;
    for (const {battles,camp,weight} of cells) {
        const w = weighted ? weight : 1;
        weightSum += w;
        for (const [i,row] of battles.entries()) {
            const sample = observation(row,camp,threshold);
            minTroops = Math.min(minTroops,sample.ownInitial,sample.enemyInitial);
            for (const k of sumKeys) blocks[i][k] += w*sample[k];
        }
    }
    for (const block of blocks) for (const k of sumKeys) total[k] += block[k];
    if (sumKeys.some(k=>!Number.isFinite(total[k]))) throw RangeError('Evaluation total overflow');
    return {blocks,total,minTroops,weightSum,battleCount:cells.length*blocks.length};
}

// Subtract one seed block for the jackknife. Both ratios are recomputed from totals.
export function metricsOf(data,epsilon,omit) {
    const {total,weightSum,blocks} = data;
    const count = weightSum*(blocks.length-(omit ? 1 : 0));
    const sum = k => total[k]-(omit?.[k] ?? 0);
    const m = {};
    for (const k of metricKeys) m[k] = sum(k)/count;
    m.resultVariance = Math.max(0,sum('resultSquared')/count - m.result*m.result);
    const denominator = sum('ownActualLoss') + epsilon*count;
    m.meritEfficiency = sum('merit')/denominator;
    m.tradeEfficiency = sum('enemyActualLoss')/denominator;
    if (![denominator,m.meritEfficiency,m.tradeEfficiency].every(Number.isFinite))
        throw RangeError('Efficiency overflow, adjust epsilon');
    return m;
}

// Two-sided 95% Student critical values. Use the next smaller tabulated df between entries.
const critical95 = [0,12.706,4.303,3.182,2.776,2.571,2.447,2.365,2.306,2.262,2.228,
    2.201,2.179,2.160,2.145,2.131,2.120,2.110,2.101,2.093,2.086,
    2.080,2.074,2.069,2.064,2.060,2.056,2.052,2.048,2.045,2.042];
function quantile(df) {
    return critical95[df] ?? (df<40 ? 2.042 : df<60 ? 2.021 : df<120 ? 2.000 : 1.980);
}

export function uncertainty(estimates, blocks, recompute, paired=false) {
    const n = blocks.length;
    const keys = Object.keys(estimates);
    const stats = Object.fromEntries(keys.map(k=>[k,{avg:0,m2:0}]));
    if (n>1) for (let i=0; i<n; i++) {
        const sample = recompute(i);
        for (const k of keys) {
            const s = stats[k], delta = sample[k]-s.avg;
            s.avg += delta/(i+1);
            s.m2 += delta*(sample[k]-s.avg);
        }
    }
    return Object.fromEntries(keys.map(k=>{
        const estimate = estimates[k];
        if (n<2) return [k,{estimate,standardError:null,ci95:null}];
        const standardError = Math.sqrt(Math.max(0,stats[k].m2)*(n-1)/n);
        const margin = quantile(n-1)*standardError;
        if (!Number.isFinite(margin)) throw RangeError('Uncertainty overflow');
        const rate = k.endsWith('Rate') || k==='result';
        const low = rate ? (paired ? -1 : 0) : -Infinity;
        const high = rate ? 1 : Infinity;
        let ci95 = [Math.max(low,estimate-margin),Math.min(high,estimate+margin)];
        let method = 'seed-jackknife-t';
        // With no events the empirical standard error vanishes. Use a bounded-mean
        // interval instead of reporting certainty from a finite sample.
        if (rate && standardError===0) {
            const radius = (high-low)*Math.sqrt(Math.log(40)/(2*n));
            ci95 = [Math.max(low,estimate-radius), Math.min(high,estimate+radius)];
            method = 'hoeffding';
        }
        return [k,{estimate,standardError,ci95,method}];
    }));
}
