import { battleMetrics } from './battle/statistics'
import { weightedEnvironmentScore } from './battle/environmentScore'

// Night archives keep enemy casualties and deaths, but not own wounded.
// Only full battle summaries support 武勋比, which is distinct from 武勋效率.
export function simulatorScores(opponents, camp = 'combined') {
    const rows = opponents.map(o => {
        const m = (camp === 'combined' ? o.combined : o.byCamp?.[camp])?.metrics
        if (!m && camp !== 'combined') throw Error('缺少攻守分项')
        const ownDead = m ? m.ownActualLoss : o.own
        const enemyDead = m ? m.enemyActualLoss : o.enemy
        const casualties = m ? m.merit : o.merit
        if (![ownDead, enemyDead, casualties, o.weight].every(Number.isFinite) || o.weight <= 0)
            throw Error('对阵统计不完整')
        const counts = {
            ownDead, ownWounded: m?.ownWounded,
            enemyDead, enemyWounded: m ? m.enemyWounded : casualties - enemyDead
        }
        const scores = battleMetrics(counts)
        return {
            id: o.id, name: o.name, weight: o.weight, ...counts, ...scores,
            merit: counts.ownWounded == null ? null : scores.merit,
            casualties, winRate: m ? m.winRate : o.winRate
        }
    })
    return { rows, overall: weightedEnvironmentScore(rows) }
}
