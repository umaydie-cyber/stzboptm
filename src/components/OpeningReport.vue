<script setup>
import { computed, onDeactivated, onUnmounted, ref, shallowRef } from 'vue';
import { __HEROS__ } from '../battle/heros';
import { formatOutcomeRates } from '../battle/statistics';
import { format, formatBattleMetrics, formatProbability, cityEffectiveKillsDescription } from './reportFormat';
import { prepareBuildEvaluation, EVALUATION_LABELS } from '../battle/buildEvaluation';
import { runEvaluation } from '../battle/runEvaluation';
import BuildEvaluationReport from './BuildEvaluationReport.vue';

const HEROS = Object.fromEntries(__HEROS__.map(hero => [hero.id, hero]));
const emit = defineEmits(['show']);
const environmentReport = shallowRef(null);
const showEnvironmentReport = ref(false);
const environmentScoring = ref(false);
const environmentProgress = ref(0);
const environmentTotal = ref(0);
const activeEvaluationWorkerCount = ref(0);
const environmentError = ref('');
const evaluationType = ref(null);
const evaluationTitle = computed(() => EVALUATION_LABELS[evaluationType.value] || '环境强度报告');
const environmentName = ref('');
let evaluationController;
onUnmounted(() => evaluationController?.abort());

const closeEnvironmentReport = () => {
    showEnvironmentReport.value = false;
    evaluationController?.abort();
};

const runBuildEvaluation = async (payload, workerCount) => {
    const controller = new AbortController();
    evaluationController = controller;
    try {
        const plan = prepareBuildEvaluation(payload);
        environmentReport.value = await runEvaluation(plan, {
            workerCount,
            signal: controller.signal,
            onProgress(completed, total, workers) {
                environmentProgress.value = completed;
                environmentTotal.value = total;
                activeEvaluationWorkerCount.value = workers;
            }
        });
    } catch (error) {
        if (error.name !== 'AbortError') environmentError.value = `${payload.evaluation ? '评测' : '环境评分'}失败：${error.message}`;
    } finally {
        evaluationController = undefined;
        environmentScoring.value = false;
    }
};

const scoreEnvironment = ({ workerCount, environmentLabel, ...payload }) => {
    if (environmentScoring.value) return;
    environmentScoring.value = true;
    environmentReport.value = null;
    environmentError.value = '';
    environmentProgress.value = 0;
    environmentTotal.value = 0;
    activeEvaluationWorkerCount.value = 0;
    evaluationType.value = payload.evaluation;
    environmentName.value = environmentLabel ? `${payload.name} · ${environmentLabel}` : payload.name;
    showEnvironmentReport.value = true;
    emit('show');
    runBuildEvaluation(payload, workerCount);
};

onDeactivated(closeEnvironmentReport);
defineExpose({ scoreEnvironment });
</script>

<template>
    <button v-if="environmentReport || environmentScoring || environmentError"
        @click="showEnvironmentReport = true; emit('show')">环境报告</button>
    <div class="statistics" v-if="showEnvironmentReport" role="dialog" :aria-label="evaluationTitle">
			<div class="statistics-header">
				<h2>{{ evaluationTitle }} · {{ environmentName }}</h2>
				<button type="button" @click="closeEnvironmentReport">{{ environmentScoring ? '取消评测' : '关闭 ✕' }}</button>
			</div>
			<p v-if="environmentScoring" role="status">
				{{ evaluationType ? `${evaluationTitle}中` : '对抗环境评分中' }}：{{ environmentTotal ? `${environmentProgress}/${environmentTotal} 场` : '准备中' }}
				<span v-if="activeEvaluationWorkerCount"> · {{ activeEvaluationWorkerCount }} 个 Worker</span>
			</p>
			<p v-if="environmentError" role="alert">{{ environmentError }}</p>
			<p v-if="environmentReport?.excluded">已自动过滤 {{ environmentReport.excluded }} 支武将和速度均相同的环境队伍。</p>
			<template v-if="environmentReport && evaluationType === 'opening'">
				<p>构筑为攻方，每支环境队伍模拟 {{ environmentReport.battlesPerOpponent }} 场，总体结果按队伍权重汇总。</p>
				<p>平均战损只计我方死亡兵力。{{ environmentReport.city ? cityEffectiveKillsDescription : '有效杀伤为守军伤兵与死亡兵力之和。' }}武将兵力归零计为阵亡，我方大营阵亡计为战败。</p>
				<div v-for="(row, index) in [environmentReport.overall, ...environmentReport.rows]"
					:key="row.id ?? 'overall'" class="environment-report-row">
					<h3 v-if="index === 0">总体开荒测评</h3>
					<h4 v-else>{{ row.name }} · 权重 {{ row.weight }}</h4>
					<div>平均战损 {{ format(row.ownDead) }} 兵 · 有效杀伤 {{ format(row.effectiveKills) }} 兵</div>
					<div>{{ formatOutcomeRates(row.outcomeRates) }}</div>
					<div>至少一名武将阵亡概率 {{ formatProbability(row.anyHeroDeathRate) }}</div>
					<div>各武将阵亡概率</div>
					<div v-for="(id, slot) in environmentReport.heroes" :key="slot">
						{{ ['大营', '中军', '前锋'][slot] }} {{ HEROS[id]?.name }} {{ formatProbability(row.heroDeathRates[slot]) }}
					</div>
				</div>
			</template>
			<BuildEvaluationReport v-else-if="environmentReport && evaluationType" :report="environmentReport" />
			<template v-else-if="environmentReport">
				<h3>总体环境评分 · {{ formatBattleMetrics(environmentReport.overall) }}</h3>
				<p>{{ formatOutcomeRates(environmentReport.overall.outcomeRates) }}</p>
				<p>构筑为{{ environmentReport.ownCamp === 'red' ? '守方' : '攻方' }}，每支环境队伍模拟 {{ environmentReport.battlesPerOpponent }} 场。总体评分先按环境权重汇总各对局双方的场均伤兵和死亡人数，再计算三个比值。胜平负按权重平均。</p>
				<p>武勋效率＝（敌方伤兵＋死亡）÷ 我方死亡。战损比＝敌方死亡 ÷ 我方死亡。武勋比＝（敌方伤兵＋死亡）÷（我方伤兵＋死亡）。分子和分母均为零时显示“—”，仅分母为零时显示“∞”。单个对局零战损时，造成的杀伤仍计入总体评分。</p>
				<div v-for="row in environmentReport.rows" :key="row.id" class="environment-report-row">
					<h4>{{ row.name }} · 权重 {{ row.weight }} · {{ environmentReport.battlesPerOpponent }} 场</h4>
					<div>{{ formatBattleMetrics(row) }}</div>
					<div>{{ formatOutcomeRates(row.outcomeRates) }}</div>
					<div>我方平均伤兵 {{ format(row.ownWounded) }}，死亡 {{ format(row.ownDead) }}；敌方平均伤兵 {{ format(row.enemyWounded) }}，死亡 {{ format(row.enemyDead) }}</div>
				</div>
			</template>
    </div>
</template>
