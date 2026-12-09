<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { ATTRIBUTE_POINT_STEP, openingPointAllocationCount, prepareOpeningPointEvaluation } from '../battle/buildEvaluation';
import { __HEROS__ } from '../battle/heros';
import { __SKILLS__ } from '../battle/skills';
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
const pointStep = ref(ATTRIBUTE_POINT_STEP);
const battles = ref(Number.isSafeInteger(context.battlesPerOpponent) && context.battlesPerOpponent > 0
    ? context.battlesPerOpponent : 1000);
const dialog = ref(null);
const report = shallowRef(null);
const progress = shallowRef(null);
const error = ref('');
const copyStatus = ref('');
const manualCopyText = ref('');
const rankingPage = ref(0);
const pageSize = 25;
const featuredCount = 5;
let controller;

const hero = computed(() => context.build.heros[heroIndex.value]);
const selectedEnvironment = computed(() => context.environments.find(environment => environment.level === landLevel.value));
const opponents = computed(() => selectedEnvironment.value.opponents);
const points = computed(() => heroAttributePoints(hero.value.level));
const validStep = computed(() => Number.isSafeInteger(pointStep.value) &&
    pointStep.value >= 1 && pointStep.value <= points.value);
const variantCount = computed(() => validStep.value
    ? openingPointAllocationCount(points.value, pointStep.value, hero.value.extraAttrsAlloc) : 0);
const remainder = computed(() => validStep.value ? points.value % pointStep.value : 0);
const total = computed(() => variantCount.value * opponents.value.length * battles.value);
const canRun = computed(() => Number.isSafeInteger(total.value) && total.value > 0 &&
    Number.isSafeInteger(battles.value) && battles.value > 0);
const best = computed(() => report.value?.ranking[0]);
const remainingPages = computed(() => Math.max(0, Math.ceil(((report.value?.ranking.length ?? 0) - featuredCount) / pageSize)));
const pageStart = computed(() => featuredCount + rankingPage.value * pageSize);
const formatPoints = allocation => Object.entries(HERO_ATTRIBUTES)
    .map(([key, label]) => `${label} ${allocation[key]}`).join(' · ');
const formatScore = value => evaluationScoreLabel(metric.value, value);
const isWorse = (score, baseline) => lowerMetricIsBetter(metric.value) ? score > baseline : score < baseline;

onMounted(() => dialog.value.showModal());
onBeforeUnmount(() => controller?.abort());

function clearReport() {
    report.value = null;
    error.value = '';
    copyStatus.value = '';
    manualCopyText.value = '';
    rankingPage.value = 0;
}

async function run() {
    clearReport();
    controller = new AbortController();
    try {
        const plan = prepareOpeningPointEvaluation({
            build: context.build, heroIndex: heroIndex.value, opponents: opponents.value,
            battlesPerOpponent: battles.value, metric: metric.value || DEFAULT_OPENING_METRIC, step: pointStep.value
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

function buildReportText(result) {
    const { build } = context;
    const selected = heroOptions.find(option => option.index === heroIndex.value);
    const metricLabel = OPENING_METRICS[metric.value];
    const scoreDirection = lowerMetricIsBetter(metric.value) ? '越低越好' : '越高越好';
    const recommendation = (option, baseline) => {
        if (option.index === 0) return '维持当前点法';
        if (isWorse(option.score, baseline)) return '保留当前点法（模拟评分更好）';
        if (option.score === baseline) return '与当前点法持平';
        return '优于当前点法';
    };
    const roster = build.heros.map((hero, index) => {
        const name = __HEROS__.find(item => item.id === Number(hero.id))?.name ?? hero.id;
        const skills = hero.equipskill.map(id =>
            __SKILLS__.find(skill => skill.id === Number(id))?.name ?? '空').join(' / ');
        return `- ${positions[index]} ${name} · Lv.${hero.level} · 兵力 ${hero.arms} · 当前加点 ${formatPoints(hero.extraAttrsAlloc)} · 携带战法 ${skills}`;
    });
    const { swift, iron, strategy, martial } = build.fourCampLevels;

    return [
        '开荒加点研判报告',
        '',
        '一、研判条件',
        `- 待研判阵容：当前${context.sourceCamp === 'blue' ? '攻方' : '守方'}阵容，模拟时作为攻方`,
        ...roster,
        `- 士气 ${build.morale} · 点将台 ${build.generalPlatformLevel}级 · 纵横${build.zongheng ? '开启' : '关闭'}`,
        `- 四大营等级：疾风 ${swift} · 铁壁 ${iron} · 军机 ${strategy} · 尚武 ${martial}`,
        `- 研判武将：${positions[selected.index]} ${selected.name}（Lv.${selected.hero.level}）`,
        `- 开荒环境：${selectedEnvironment.value.label} · ${result.opponents.length} 支环境队伍`,
        `- 加点范围：共 ${points.value} 点，按 ${pointStep.value} 点步长枚举攻击、防御、谋略、速度的所有满点组合`,
        ...(remainder.value ? [`- 余点：${remainder.value} 点，分别尝试补到四种属性中的任意一种`] : []),
        `- 模拟规模：${variantCount.value} 种点法（含当前点法）× ${result.opponents.length} 支队伍 × ${battles.value} 场，共 ${total.value.toLocaleString()} 场`,
        `- 实际并行 Worker 数：${Math.min(context.workerCount, variantCount.value * result.opponents.length)}`,
        `- 排名指标：${metricLabel}（${scoreDirection}）；总体分按环境队伍权重汇总`,
        '',
        '二、总体结果',
        `- 当前点法：${formatPoints(result.baseline.points)} · ${metricLabel} ${formatScore(result.baseline.score)}`,
        `- 满点组合第一名：${formatPoints(best.value.points)} · ${metricLabel} ${formatScore(best.value.score)} · ${recommendation(best.value, result.baseline.score)}`,
        ...result.ranking.map((option, index) =>
            `${index + 1}. ${formatPoints(option.points)} · ${metricLabel} ${formatScore(option.score)}${option.index === 0 ? '（当前点法）' : ''}`),
        '',
        '三、逐队结果',
        ...result.opponents.map(({ name, weight, baseline, recommendation: option }, index) =>
            `${index + 1}. ${name}（权重 ${weight}）\n   满点组合第一名：${formatPoints(option.points)}\n   ${metricLabel}：当前 ${formatScore(baseline)} · 第一名 ${formatScore(option.score)} · ${recommendation(option, baseline)}`),
        '',
        '结果来自随机模拟，分数接近时可增加场数再比较。'
    ].join('\n');
}

async function copyReport() {
    const result = report.value;
    if (!result) return;
    const content = buildReportText(result);
    copyStatus.value = '';
    manualCopyText.value = '';
    try {
        await navigator.clipboard.writeText(content);
        if (report.value === result) copyStatus.value = '报告已复制到剪贴板';
    } catch {
        if (report.value !== result) return;
        manualCopyText.value = content;
        copyStatus.value = '浏览器未能写入剪贴板，请手动复制下方报告。';
    }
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
                        <option v-for="{ level, label } in context.environments" :key="level" :value="level">{{ label }}</option>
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
                <label>加点步长
                    <input v-model.number="pointStep" type="number" min="1" :max="points" step="1" required @input="clearReport">
                </label>
            </fieldset>
            <p v-if="validStep">
                将 {{ points }} 点按 {{ pointStep }} 点一档分给攻击、防御、谋略和速度。
                <span v-if="remainder">剩余 {{ remainder }} 点分别尝试补到四种属性中的任意一种。</span>
            </p>
            <p v-else>加点步长须为 1 至 {{ points }} 的整数。</p>
            <p v-if="opponents.length && validStep">
                {{ variantCount }} 种点法（含当前点法） × {{ opponents.length }} 支环境队伍<span v-if="canRun"> · 共 {{ total.toLocaleString() }} 场</span>
            </p>
            <p v-else-if="!opponents.length">该地块等级暂无环境队伍。</p>
            <div class="report-actions">
                <button v-if="progress" type="button" @click="controller.abort()">取消研判</button>
                <button v-else type="submit" :disabled="!canRun">开始研判</button>
                <button type="button" :disabled="!report || !!progress" @click="copyReport">生成报告</button>
                <span role="status">{{ copyStatus }}</span>
            </div>
            <textarea v-if="manualCopyText" class="report-text" :value="manualCopyText"
                aria-label="研判报告文本" rows="8" readonly @focus="$event.target.select()"></textarea>
        </form>

        <div v-if="progress" class="progress">
            <label for="point-progress">已模拟 {{ progress.completed.toLocaleString() }} / {{ progress.total.toLocaleString() }} 场</label>
            <progress id="point-progress" :value="progress.completed" :max="progress.total"></progress>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>

        <div v-if="report" class="results">
            <h3>{{ selectedEnvironment.label }}总体推荐</h3>
            <p>按环境队伍权重汇总 · {{ OPENING_METRICS[metric] }}{{ lowerMetricIsBetter(metric) ? '越低越好' : '越高越好' }}</p>
            <p>当前点法 {{ formatPoints(report.baseline.points) }} · {{ formatScore(report.baseline.score) }}</p>
            <p v-if="isWorse(best.score, report.baseline.score)">本次模拟中，当前点法的总体表现优于所有满点组合。</p>
            <ol>
                <li v-for="option in report.ranking.slice(0, featuredCount)" :key="option.index">
                    {{ formatPoints(option.points) }} · {{ formatScore(option.score) }}
                    <span v-if="option.index === 0">（当前）</span>
                    <button v-else type="button" @click="apply(option.points)">应用</button>
                </li>
            </ol>
            <details v-if="remainingPages">
                <summary>其余 {{ report.ranking.length - featuredCount }} 种点法</summary>
                <ol :start="pageStart + 1">
                    <li v-for="option in report.ranking.slice(pageStart, pageStart + pageSize)" :key="option.index">
                        {{ formatPoints(option.points) }} · {{ formatScore(option.score) }}
                        <span v-if="option.index === 0">（当前）</span>
                        <button v-else type="button" @click="apply(option.points)">应用</button>
                    </li>
                </ol>
                <div v-if="remainingPages > 1" class="report-actions">
                    <button type="button" :disabled="rankingPage === 0" @click="rankingPage--">上一页</button>
                    <span>{{ rankingPage + 1 }} / {{ remainingPages }}</span>
                    <button type="button" :disabled="rankingPage + 1 === remainingPages" @click="rankingPage++">下一页</button>
                </div>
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
.report-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.report-text { box-sizing: border-box; width: 100%; margin-top: 8px; background: #34302a; color: inherit; }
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
