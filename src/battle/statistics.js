export const BATTLE_METRICS = {
    efficiency: '武勋效率',
    loss: '战损比',
    merit: '武勋比'
};

export const DEFAULT_EVALUATION_METRIC = 'efficiency';

export const BATTLE_OUTCOMES = { win: '胜率', draw: '平局率', loss: '负率' };

export function weightedOutcomeRates(rows, weightOf) {
    const totalWeight = rows.reduce((sum, row) => sum + weightOf(row), 0);
    return Object.fromEntries(Object.keys(BATTLE_OUTCOMES).map(outcome => [outcome,
        rows.reduce((sum, row) => sum + weightOf(row) * row.outcomeRates[outcome], 0) / totalWeight
    ]));
}

export function formatOutcomeRates(rates) {
    return Object.entries(BATTLE_OUTCOMES).map(([outcome, label]) =>
        `${label} ${(rates[outcome] * 100).toFixed(2)}%`).join(' · ');
}

export const OPENING_METRICS = {
    ownDead: '平均战损',
    effectiveKills: '有效杀伤',
    defeatRate: '战败概率',
    anyHeroDeathRate: '至少一名武将阵亡概率',
    campDeathRate: '大营阵亡概率',
    centerDeathRate: '中军阵亡概率',
    frontDeathRate: '前锋阵亡概率'
};

const openingPositionMetrics = ['campDeathRate', 'centerDeathRate', 'frontDeathRate'];
export const DEFAULT_OPENING_METRIC = 'ownDead';
export const evaluationMetrics = openingMode => openingMode ? OPENING_METRICS : BATTLE_METRICS;
export const lowerMetricIsBetter = key => Object.hasOwn(OPENING_METRICS, key) && key !== 'effectiveKills';

export function battleMetrics({ ownWounded, ownDead, enemyWounded, enemyDead }) {
    const ratio = (caused, suffered) => suffered === 0 ? (caused === 0 ? null : Infinity) : caused / suffered;
    const enemyCasualties = enemyWounded + enemyDead;
    return {
        efficiency: ratio(enemyCasualties, ownDead),
        loss: ratio(enemyDead, ownDead),
        merit: ratio(enemyCasualties, ownWounded + ownDead)
    };
}

export function scoreLabel(value) {
    return value === null ? '—' : value === Infinity ? '∞' : value.toFixed(2);
}

function evaluationUnit(key, delta) {
    if (!Object.hasOwn(OPENING_METRICS, key)) return '';
    return key === 'ownDead' || key === 'effectiveKills' ? ' 兵' : delta ? ' 个百分点' : '%';
}

export function evaluationScoreLabel(key, value) {
    if (value == null) return '—';
    const unit = evaluationUnit(key, false);
    return scoreLabel(unit === '%' ? value * 100 : value) + unit;
}

export function evaluationDeltaLabel(key, value, baseline) {
    if (value == null || baseline == null) return '—';
    if (value === baseline) return '持平';
    const unit = evaluationUnit(key, true);
    const amount = Math.abs(value - baseline) * (unit === ' 个百分点' ? 100 : 1);
    return `${value > baseline ? '上升' : '下降'} ${amount < 0.005 ? '<0.01' : scoreLabel(amount)}${unit}`;
}

export function summarizeBattles(battles) {
    const result = {
        count: battles.length,
        averageRounds: battles.reduce((sum, battle) => sum + Number(battle.Round || 0), 0) / battles.length,
        blue: {},
        red: {}
    };
    for (const camp of ['blue', 'red']) {
        const rows = battles.map(battle => {
            const team = camp === 'blue' ? battle.BlueTeam : battle.RedTeam;
            return { wounded: team.hurtArms, dead: team.total - team.arms - team.hurtArms };
        });
        const average = key => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
        const deviation = (key, mean) => Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean) ** 2, 0) / rows.length);
        const wounded = average('wounded');
        const dead = average('dead');
        const skills = {};
        for (const battle of battles) {
            for (const [key, item] of Object.entries(battle.Stats[camp])) {
                const row = skills[key] ||= { ...item, key, damage: 0, recovery: 0 };
                row.damage += item.damage;
                row.recovery += item.recovery;
            }
        }
        result[camp] = {
            wounded, dead, woundedStd: deviation('wounded', wounded), deadStd: deviation('dead', dead),
            skills: Object.values(skills).map(item => ({ ...item, damage: item.damage / battles.length, recovery: item.recovery / battles.length }))
        };
    }
    return withMetrics(result);
}

function withMetrics(result) {
    result.metrics = battleMetrics({
        ownWounded: result.blue.wounded,
        ownDead: result.blue.dead,
        enemyWounded: result.red.wounded,
        enemyDead: result.red.dead
    });
    return result;
}

export function combineBattleSummaries(summaries) {
    const count = summaries.reduce((sum, item) => sum + item.count, 0);
    const weighted = select => summaries.reduce((sum, item) => sum + item.count * select(item), 0) / count;
    const result = { count, averageRounds: weighted(item => item.averageRounds) };
    for (const camp of ['blue', 'red']) {
        const wounded = weighted(item => item[camp].wounded);
        const dead = weighted(item => item[camp].dead);
        const deviation = (key, mean) => Math.sqrt(weighted(item =>
            item[camp][`${key}Std`] ** 2 + (item[camp][key] - mean) ** 2));
        const skills = new Map();
        for (const item of summaries) {
            for (const skill of item[camp].skills) {
                const key = skill.key;
                if (!skills.has(key)) skills.set(key, { ...skill, damage: 0, recovery: 0 });
                const row = skills.get(key);
                row.damage += skill.damage * item.count / count;
                row.recovery += skill.recovery * item.count / count;
            }
        }
        result[camp] = {
            wounded, dead, woundedStd: deviation('wounded', wounded), deadStd: deviation('dead', dead),
            skills: [...skills.values()]
        };
    }
    return withMetrics(result);
}

export function combineOpeningScores(rows, weightOf) {
    const totalWeight = rows.reduce((sum, row) => sum + weightOf(row), 0);
    const average = select => rows.reduce((sum, row) => sum + weightOf(row) * select(row), 0) / totalWeight;
    return {
        ownDead: average(row => row.ownDead),
        effectiveKills: average(row => row.effectiveKills),
        heroDeathRates: rows[0].heroDeathRates.map((_, index) => average(row => row.heroDeathRates[index])),
        anyHeroDeathRate: average(row => row.anyHeroDeathRate),
        defeatRate: average(row => row.defeatRate),
        ...(rows[0].outcomeRates && { outcomeRates: weightedOutcomeRates(rows, weightOf) })
    };
}

export function weightedOpeningEvaluationScore(rows) {
    const { heroDeathRates, ...scores } = combineOpeningScores(rows, row => row.weight);
    openingPositionMetrics.forEach((key, index) => {
        scores[key] = heroDeathRates[index] ?? null;
    });
    return scores;
}
