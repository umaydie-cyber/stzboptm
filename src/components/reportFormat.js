import { BATTLE_METRICS, scoreLabel } from '../battle/statistics';

export const formatBattleMetrics = metrics => Object.entries(BATTLE_METRICS)
    .map(([key, label]) => `${label} ${scoreLabel(metrics[key])}`).join(' · ');
export const formatProbability = rate => `${(rate * 100).toFixed(2)}%`;
export const format = value => Number(value || 0).toFixed(1);
export const cityEffectiveKillsDescription = '城皮有效杀伤计入守军死亡兵力及阵亡武将的伤兵。击杀守军大营时，按守军开战总兵力计算。';
