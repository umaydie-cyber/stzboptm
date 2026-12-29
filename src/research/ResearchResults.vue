<script setup>
import { computed, ref } from 'vue';
import { BATTLE_METRICS, evaluationDeltaLabel, formatOutcomeRates, scoreLabel } from '../battle/statistics';
import BuildEvaluationReport from '../components/BuildEvaluationReport.vue';
import InterruptedResults from '../components/InterruptedResults.vue';
import Icon from '../components/Icon.vue';

const props = defineProps({ reports: Object, step: Number, metric: String, name: String });
defineEmits(['apply', 'export']);
const label = computed(() => BATTLE_METRICS[props.metric]);
const environment = computed(() => props.step === 6 ? props.reports.finalEnvironment : props.reports.environment);
const rows = computed(() => (environment.value?.rows || []).slice().sort((a, b) =>
    (a[props.metric] ?? Infinity) - (b[props.metric] ?? Infinity)));
const weakest = computed(() => rows.value.find(row => row[props.metric] != null));
const expanded = ref({});
const headings = { skill: '战法优化', hero: '换将与加点', army: '兵种测评', treasure: '宝物测评' };
const types = computed(() => ({ 3: [], 4: ['skill'], 5: ['hero'], 6: ['army', 'treasure'] })[props.step]
    .filter(key => props.reports[key]));
const finished = computed(() => props.step === 6 && environment.value && !environment.value.interruption &&
    types.value.length === 2 && types.value.every(key => !props.reports[key].report.interruption));
const percent = rate => (rate * 100).toFixed(1) + '%';
</script>

<template>
    <section class="panel" v-if="(step === 3 || step === 6) && environment">
        <div class="section-title">
            <h2>{{ finished ? '最终结论' : '环境表现' }}</h2>
            <button v-if="finished" class="line-button" @click="$emit('export')"><Icon name="download" />导出定稿构筑</button>
        </div>
        <InterruptedResults v-if="environment.interruption" label="环境测评" :report="environment" />
        <p>{{ name }} · {{ environment.ownCamp === 'blue' ? '攻方' : '守方' }} · {{ rows.length }} 支对手
            <span v-if="!environment.interruption"> · 每队 {{ environment.battlesPerOpponent }} 场</span>
            <span v-if="environment.excluded"> · 已过滤 {{ environment.excluded }} 支武将和速度均相同的队伍</span>
        </p>
        <div class="metrics">
            <div v-for="(text, key) in BATTLE_METRICS" :key="key" :class="{ emphasized: metric === key }">
                {{ text }}<b>{{ scoreLabel(environment.overall[key]) }}</b>
            </div>
            <div>加权胜率<b>{{ percent(environment.overall.outcomeRates.win) }}</b></div>
            <div>平局率<b>{{ percent(environment.overall.outcomeRates.draw) }}</b></div>
            <div>负率<b>{{ percent(environment.overall.outcomeRates.loss) }}</b></div>
        </div>
        <p v-if="weakest">本轮{{ label }}最低的对局是「{{ weakest.name }}」，得分 {{ scoreLabel(weakest[metric]) }}，胜率 {{ percent(weakest.outcomeRates.win) }}。建议优先复测这组对局。</p>
        <template v-if="finished">
            <p v-for="key in types" :key="key">
                <b>{{ headings[key] }}</b> ·
                <template v-if="reports[key].best">可尝试将{{ reports[key].best.position }}调整为「{{ reports[key].best.after }}」，本轮{{ label }}较原队{{ evaluationDeltaLabel(metric, reports[key].best.score, reports[key].report.baseline) }}。</template>
                <template v-else-if="reports[key].report.baseline == null || !reports[key].report.candidateCount">没有可比较的结果。</template>
                <template v-else>没有测到更优方案，建议保留当前配置。</template>
            </p>
            <small>各项建议均单独测试，提升幅度不能相加。定稿导出保留当前阵容，采用建议后请再复测。</small>
        </template>
        <details>
            <summary>查看对局明细与评分规则</summary>
            <p>按权重汇总双方场均伤亡后计算比值。武勋效率为敌方伤亡除以我方死亡，战损比为敌方死亡除以我方死亡，武勋比为敌方伤亡除以我方伤亡。胜平负按权重平均。分母为零显示 ∞，双方均为零显示 —。</p>
            <div class="matchups">
                <div v-for="row in rows" :key="row.id">
                    <strong>{{ row.name }}</strong> · 权重 {{ row.weight }}
                    <span v-if="environment.interruption"> · 已测 {{ row.count }} 场</span>
                    <div>{{ formatOutcomeRates(row.outcomeRates) }}</div>
                    <div>武勋效率 {{ scoreLabel(row.efficiency) }} · 战损比 {{ scoreLabel(row.loss) }} · 武勋比 {{ scoreLabel(row.merit) }}</div>
                    <small>场均伤兵 / 死亡　我方 {{ row.ownWounded.toFixed(1) }} / {{ row.ownDead.toFixed(1) }}　敌方 {{ row.enemyWounded.toFixed(1) }} / {{ row.enemyDead.toFixed(1) }}</small>
                </div>
            </div>
        </details>
    </section>
    <section class="panel" v-for="key in types" :key="key">
        <InterruptedResults v-if="reports[key].report.interruption" :label="headings[key]" :report="reports[key].report" />
        <h2 v-else>{{ headings[key] }} <small>{{ reports[key].report.candidateCount }} 个方案 · {{ reports[key].report.opponentCount }} 支对手</small></h2>
        <p v-if="!reports[key].report.baselineMetrics || !reports[key].report.candidateCount">暂无完整可比的方案，建议重新测评。</p>
        <template v-else>
            <p>原队{{ label }} {{ scoreLabel(reports[key].report.baseline) }}　/　
                <strong>{{ reports[key].report.interruption ? '已测完方案中的最高分（含原队）' : key === 'skill' ? '本轮单槽实测上限' : '本轮最高分' }} {{ scoreLabel(reports[key].best?.score ?? reports[key].report.baseline) }}</strong>
            </p>
            <small>每次只调整一个位置，每队 {{ reports[key].report.battlesPerOpponent }} 场。分数越高越好，结果受随机波动影响。</small>
            <div class="suggestion" v-for="(item, index) in reports[key].suggestions" :key="index">
                <div>
                    <small>{{ item.position }}</small>
                    <div>{{ item.before }} → <b>{{ item.after }}</b></div>
                    <small>{{ formatOutcomeRates(item.rates) }}</small>
                </div>
                <strong>{{ scoreLabel(item.score) }}<small>{{ evaluationDeltaLabel(metric, item.score, reports[key].report.baseline) }}</small></strong>
                <button class="line-button" @click="$emit('apply', item)">另存并去复测</button>
            </div>
            <p v-if="reports[key].report.baseline == null">原队指标无法计算，请增加测评场数或更换指标。</p>
            <p v-else-if="!reports[key].best">已测完的方案中没有更高分，可保留原配置。</p>
            <details @toggle="expanded[key] = $event.target.open">
                <summary>{{ reports[key].report.interruption ? '查看已测完方案' : '查看各位置完整测评' }}</summary>
                <BuildEvaluationReport v-if="expanded[key]" :report="reports[key].report" />
            </details>
        </template>
    </section>
</template>
