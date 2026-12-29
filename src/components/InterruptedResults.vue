<script setup>
import { computed } from 'vue';
import { evaluationMetrics, evaluationScoreLabel, formatOutcomeRates } from '../battle/statistics';
import { describeChange } from '../research/recommendations';

const props = defineProps({ report: Object, opening: Boolean, label: String, sampleName: Function });
const stop = computed(() => props.report.interruption);
const metrics = computed(() => evaluationMetrics(props.opening));
function name(sample) {
    if (props.sampleName) return props.sampleName(sample);
    if (!sample.option) return '原队';
    const { position, after } = describeChange(props.report.evaluation, sample.slot, sample.option, sample.build);
    return (sample.complete ? '已测完方案最高分 · ' : '') + position + ' → ' + after;
}
</script>

<template>
    <section class="interrupted" role="status">
        <strong>{{ label }} · {{ stop.completed ? '部分结果' : '暂无结果' }}</strong>
        <div>{{ stop.reason }}　已完成 {{ stop.completed.toLocaleString() }} / {{ stop.total.toLocaleString() }} 场</div>
        <div v-if="!stop.completed">尚未收到第一场的成绩，请重新开始。</div>
        <template v-else>
            <div v-if="report.plannedCandidateCount != null">
                已测完 {{ report.candidateCount }} / {{ report.plannedCandidateCount }} 个方案。仅完整测评的方案参与排名。
            </div>
            <div v-for="sample in report.samples" :key="sample.index" class="sample">
                <b>{{ name(sample) }}</b>
                <span>{{ sample.complete ? '已测完' : '暂计' }} · {{ sample.opponentCount }} 支对手 · {{ sample.count.toLocaleString() }} 场</span>
                <div class="numbers">
                    <span v-for="(title, key) in metrics" :key="key">{{ title }} {{ evaluationScoreLabel(key, sample.metrics[key]) }}</span>
                </div>
                <div v-if="sample.metrics.outcomeRates">{{ formatOutcomeRates(sample.metrics.outcomeRates) }}</div>
            </div>
            <div v-if="report.samples?.some(sample => !sample.complete)" class="hint">暂计成绩仅按已交手的对手加权。各方案覆盖范围可能不同，建议复测后再决定。</div>
        </template>
    </section>
</template>

<style scoped>
.interrupted { margin: 12px 0; border: 1px solid #947342; border-radius: 6px; padding: 14px 16px; color: #d9d3c7; background: #ad813015; font: 14px/1.7 system-ui,sans-serif; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.interrupted strong { display: block; color: #f5d390; font-size: 16px; }
.sample { margin-top: 10px; padding-top: 9px; border-top: 1px solid #e6c28a33; }
.sample b { color: #ffefd2; margin-right: 12px; }
.sample > span, .hint { font-size: 13px; color: #c5beb1; }
.numbers { display: flex; flex-wrap: wrap; column-gap: 18px; color: #f4e9d8; }
.hint { margin-top: 8px; }
</style>
