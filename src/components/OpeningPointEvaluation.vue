<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { ATTRIBUTE_POINT_STEP, openingPointAllocations, prepareOpeningPointEvaluation } from '../battle/buildEvaluation';
import { __HEROS__ } from '../battle/heros';
import { runEvaluation } from '../battle/runEvaluation';
import { DEFAULT_OPENING_METRIC, OPENING_METRICS, evaluationScoreLabel, lowerMetricIsBetter } from '../battle/statistics';
import { HERO_ATTRIBUTES, heroAttributePoints } from '../heroPool';

const { context } = defineProps({ context: { type: Object, required: true } });
const emit = defineEmits(['close', 'apply']);

const positions = ['大营', '中军', '前锋'];
const heroOptions = context.build.heros.flatMap((hero, index) => {
    const definition = __HEROS__.find(item => item.id === Number(hero.id));
    return definition && !definition.landGuard ? [{ hero, index, name: definition.name }] : [];
});
const heroIndex = ref(heroOptions[0].index);
const landLevel = ref(context.landLevel);
const metric = ref(context.metric);
const battles = ref(Number.isSafeInteger(context.battlesPerOpponent) && context.battlesPerOpponent > 0
    ? context.battlesPerOpponent : 1000);
const dialog = ref(null);
const report = shallowRef(null);
const progress = shallowRef(null);
const error = ref('');
let controller;

const hero = computed(() => context.build.heros[heroIndex.value]);
const opponents = computed(() => context.environments.find(environment => environment.level === landLevel.value).opponents);
const points = computed(() => heroAttributePoints(hero.value.level));
const variantCount = computed(() => {
    const grid = openingPointAllocations(points.value);
    const current = hero.value.extraAttrsAlloc;
    return grid.length + Number(!grid.some(allocation =>
        Object.keys(HERO_ATTRIBUTES).every(key => allocation[key] === Number(current[key]))));
});
const total = computed(() => variantCount.value * opponents.value.length * battles.value);
const canRun = computed(() => Number.isSafeInteger(total.value) && total.value > 0 &&
    Number.isSafeInteger(battles.value) && battles.value > 0);
const best = computed(() => report.value?.ranking[0]);
const formatPoints = allocation => Object.entries(HERO_ATTRIBUTES)
    .map(([key, label]) => `${label} ${allocation[key]}`).join(' · ');
const formatScore = value => evaluationScoreLabel(metric.value, value);
const isWorse = (score, baseline) => lowerMetricIsBetter(metric.value) ? score > baseline : score < baseline;

onMounted(() => dialog.value.showModal());
onBeforeUnmount(() => controller?.abort());

function clearReport() {
    report.value = null;
    error.value = '';
}

async function run() {
    clearReport();
    controller = new AbortController();
    try {
        const plan = prepareOpeningPointEvaluation({
            build: context.build, heroIndex: heroIndex.value, opponents: opponents.value,
            battlesPerOpponent: battles.value, metric: metric.value || DEFAULT_OPENING_METRIC
        });
        report.value = await runEvaluation(plan, {
            workerCount: context.workerCount,
            signal: controller.signal,
            onProgress: (completed, total) => { progress.value = { completed, total }; }
        });
    } catch (failure) {
        error.value = failure.name === 'AbortError' ? '已取消研判' : failure.message;
    } finally {
        progress.value = null;
    }
}

function apply(points) {
    emit('apply', { heroIndex: heroIndex.value, points });
}
</script>

<template>
    <dialog ref="dialog" aria-labelledby="point-evaluation-title" @cancel.prevent="emit('close')">
        <header>
            <h2 id="point-evaluation-title">开荒加点研判</h2>
            <button type="button" @click="emit('close')">关闭</button>
        </header>

        <form @submit.prevent="run" @change="clearReport">
            <fieldset :disabled="!!progress" aria-label="研判设置">
                <label>武将
                    <select v-model="heroIndex">
                        <option v-for="{ index, name } in heroOptions" :key="index" :value="index">
                            {{ positions[index] }} · {{ name }}
                        </option>
                    </select>
                </label>
                <label>环境
                    <select v-model="landLevel">
                        <option v-for="{ level } in context.environments" :key="level" :value="level">{{ level }}级地</option>
                    </select>
                </label>
                <label>排名指标
                    <select v-model="metric">
                        <option v-for="(label, key) in OPENING_METRICS" :key="key" :value="key">{{ label }}</option>
                    </select>
                </label>
                <label>每种点法对每队的场数
                    <input v-model.number="battles" type="number" min="1" step="1" required @input="clearReport">
                </label>
            </fieldset>
            <p>将 {{ points }} 点按 {{ ATTRIBUTE_POINT_STEP }} 点一档分给攻击、防御、谋略和速度。</p>
            <p v-if="opponents.length">
                {{ variantCount }} 种点法（含当前点法） × {{ opponents.length }} 支环境队伍<span v-if="canRun"> · 共 {{ total.toLocaleString() }} 场</span>
            </p>
            <p v-else>该地块等级暂无环境队伍。</p>
            <button v-if="progress" type="button" @click="controller.abort()">取消研判</button>
            <button v-else type="submit" :disabled="!canRun">开始研判</button>
        </form>

        <div v-if="progress" class="progress">
            <label for="point-progress">已模拟 {{ progress.completed.toLocaleString() }} / {{ progress.total.toLocaleString() }} 场</label>
            <progress id="point-progress" :value="progress.completed" :max="progress.total"></progress>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>

        <div v-if="report" class="results">
            <h3>{{ landLevel }}级地总体推荐</h3>
            <p>按环境队伍权重汇总 · {{ OPENING_METRICS[metric] }}{{ lowerMetricIsBetter(metric) ? '越低越好' : '越高越好' }}</p>
            <p>当前点法 {{ formatPoints(report.baseline.points) }} · {{ formatScore(report.baseline.score) }}</p>
            <p v-if="isWorse(best.score, report.baseline.score)">本次模拟中，当前点法的总体表现优于所有 10 点组合。</p>
            <ol>
                <li v-for="option in report.ranking.slice(0, 5)" :key="option.index">
                    {{ formatPoints(option.points) }} · {{ formatScore(option.score) }}
                    <span v-if="option.index === 0">（当前）</span>
                    <button v-else type="button" @click="apply(option.points)">应用</button>
                </li>
            </ol>
            <details v-if="report.ranking.length > 5">
                <summary>其余 {{ report.ranking.length - 5 }} 种点法</summary>
                <ol start="6">
                    <li v-for="option in report.ranking.slice(5)" :key="option.index">
                        {{ formatPoints(option.points) }} · {{ formatScore(option.score) }}
                        <span v-if="option.index === 0">（当前）</span>
                        <button v-else type="button" @click="apply(option.points)">应用</button>
                    </li>
                </ol>
            </details>

            <h3>逐队推荐</h3>
            <div class="table-scroll">
                <table>
                    <thead>
                        <tr><th scope="col">环境队伍</th><th scope="col">推荐点法</th><th scope="col">当前</th><th scope="col">推荐</th><th scope="col">操作</th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in report.opponents" :key="row.id">
                            <th scope="row">{{ row.name }}<small>权重 {{ row.weight }}</small></th>
                            <td>{{ formatPoints(row.recommendation.points) }}</td>
                            <td>{{ formatScore(row.baseline) }}</td>
                            <td>{{ formatScore(row.recommendation.score) }}</td>
                            <td>
                                <span v-if="row.recommendation.index === 0">当前点法</span>
                                <span v-else-if="isWorse(row.recommendation.score, row.baseline)">保留当前</span>
                                <button v-else type="button" @click="apply(row.recommendation.points)">应用</button>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p>结果来自随机模拟，分数接近时可增加场数再比较。</p>
        </div>
    </dialog>
</template>

<style scoped>
dialog {
    width: min(820px, calc(100% - 24px));
    max-height: calc(100dvh - 24px);
    box-sizing: border-box;
    padding: 20px;
    border: 1px solid #746851;
    border-radius: 12px;
    background: #1d2025;
    color: #f0eadc;
    font: 15px/1.5 system-ui, sans-serif;
}
dialog::backdrop { background: #08090bcc; }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
h2 { margin: 0; font-size: 23px; }
fieldset { display: flex; flex-wrap: wrap; gap: 12px; border: 0; padding: 0; margin: 16px 0 0; min-width: 0; }
label { display: flex; flex-direction: column; gap: 4px; }
input, select, button {
    box-sizing: border-box;
    font: inherit;
    padding: 4px 8px;
    border: 1px solid #95846a;
    border-radius: 4px;
    background: #34302a;
    color: inherit;
}
input { width: 10em; }
button { cursor: pointer; }
button:disabled { cursor: default; opacity: .55; }
.progress { margin-top: 12px; }
progress { width: 100%; accent-color: #d0ab68; }
.results { margin-top: 16px; border-top: 1px solid #51483c; }
li { margin-bottom: 6px; }
summary { cursor: pointer; }
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 8px; border-bottom: 1px solid #51483c; }
td:nth-child(n + 3), td button { white-space: nowrap; }
small { display: block; color: #c9bfad; }
</style>
