<script setup>
import { computed } from 'vue';
import { __ARMS__ } from '../battle/armys';
import { __HEROS__ } from '../battle/heros';
import { __SKILLS__ } from '../battle/skills';
import { BATTLE_OUTCOMES, evaluationMetrics, evaluationScoreLabel, evaluationDeltaLabel, formatOutcomeRates, lowerMetricIsBetter } from '../battle/statistics';
import { treasureImageUrl, treasureSpecs } from '../battle/treasures';
import { ARMY_OPTIONS } from '../battle/armyEvaluation';
import { HERO_ATTRIBUTES } from '../heroPool';

const props = defineProps({ report: { type: Object, required: true } });
const isHeroEvaluation = computed(() => props.report.evaluation === 'hero');
const isTreasureEvaluation = computed(() => props.report.evaluation === 'treasure');
const isArmyEvaluation = computed(() => props.report.evaluation === 'army');
const hasSlotSpecificCandidates = computed(() => isHeroEvaluation.value || isTreasureEvaluation.value || isArmyEvaluation.value);
const replacementLabel = computed(() => ({ treasure: '替换宝物', hero: '武将或加点方案', army: '兵种组合', skill: '替换战法' })[props.report.evaluation]);
const metricLabels = computed(() => evaluationMetrics(props.report.openingMode));
const metricLabel = computed(() => metricLabels.value[props.report.metric]);
const otherMetrics = computed(() => Object.entries(metricLabels.value).filter(([key]) => key !== props.report.metric));

const heroes = new Map(__HEROS__.map(hero => [hero.id, hero]));
const skills = new Map(__SKILLS__.map(skill => [skill.id, skill]));
const positions = ['大营', '中军', '前锋'];
const types = ['zh', 'zd', 'zj', 'bd'];
const armies = new Map(__ARMS__.map(army => [army.id, army.name]));
const candidateName = id => (isHeroEvaluation.value ? heroes : skills).get(Number(id)).name;
const currentHeroPoints = allocation => Object.entries(HERO_ATTRIBUTES)
    .filter(([key]) => Number(allocation[key]) > 0)
    .map(([key, label]) => `${label} ${allocation[key]}`).join(' · ') || '未加点';
const treasurePoints = treasure => {
    const spec = treasureSpecs[treasure.id];
    return `${spec.firstName} ${treasure[spec.first]} · ${spec.secondName} ${treasure[spec.second]}`;
};
const treasureForge = treasure => {
    const option = treasureSpecs[treasure.id].forgeOptions.find(item => item.id === treasure.forge);
    return option ? `锻造 ${option.name} ${treasure.forgeValue}${option.unit || '%'}` : '未锻造';
};
const replacementKey = option => {
    if (option.allocation) return `${option.id}-${option.allocation.attribute}`;
    if (option.treasure) return `${option.id}-${option.treasure.forge}-${option.treasure[treasureSpecs[option.id].first]}`;
    if (option.troops) return `${option.troops.army}-${option.id}-${option.troops.traits.join('-')}`;
    return option.id;
};
const troopType = (army, id) => ARMY_OPTIONS[army].types.find(type => type.id === id);
const troopTraits = (army, ids) => ids.map(id => ARMY_OPTIONS[army].traits.find(trait => trait.id === id).name).join(' · ');
const armyName = id => armies.get(heroes.get(Number(id)).army);
const campIcon = id => `${import.meta.env.BASE_URL}assets/ui/camp${heroes.get(Number(id)).camp}.png`;
const icon = (id, part) => {
    const skill = skills.get(Number(id));
    const file = part === 'type' ? types[skill.type - 1] : ['C', 'D'].includes(skill.level) ? 'b' : skill.level.toLowerCase();
    return `${import.meta.env.BASE_URL}assets/ui/skill_${file}.png`;
};
const improvement = (value, baseline) => {
    if (value === Infinity) return '+∞';
    if (baseline === 0) return '从 0 提升';
    const percent = (value / baseline - 1) * 100;
    return percent < 0.1 ? '+<0.1%' : `+${percent.toFixed(1)}%`;
};
</script>

<template>
    <h3>原构筑环境{{ metricLabel }} {{ evaluationScoreLabel(report.metric, report.baseline) }}</h3>
    <p>{{ formatOutcomeRates(report.baselineMetrics.outcomeRates) }}</p>
    <p v-if="isTreasureEvaluation">共测评 {{ report.candidateCount }} 个方案，每个方案对 {{ report.opponentCount }} 支环境队伍各模拟 {{ report.battlesPerOpponent }} 场。每个位置也测当前宝物的其他搭配，按第一条和第二条 6/6 或 11/1 加点，分别搭配每条满值锻造词条。</p>
    <p v-else-if="isArmyEvaluation">共测评 {{ report.candidateCount }} 个方案，每个方案对 {{ report.opponentCount }} 支环境队伍各模拟 {{ report.battlesPerOpponent }} 场。每次只调整一名武将，测试各进阶兵种的双特性组合，也包含当前进阶兵种的其他特性组合。</p>
    <p v-else-if="isHeroEvaluation">共测评 {{ report.candidateCount }} 个方案，每个方案对 {{ report.opponentCount }} 支环境队伍各模拟 {{ report.battlesPerOpponent }} 场。未上阵且未禁用的武将分别测全攻、全防、全谋、全速。当前武将也会测与原配置不同的加点。</p>
    <p v-else>共测评 {{ report.candidateCount }} 个战法替换方案，每个方案对 {{ report.opponentCount }} 支环境队伍各模拟 {{ report.battlesPerOpponent }} 场。</p>
    <p v-if="isHeroEvaluation">替换武将使用武将池中的等级、进阶、兵力、兵种和特性，沿用原位置的宝物及可兼容的携带战法。</p>
    <p><template v-if="!report.openingMode">先按环境权重汇总双方场均伤亡，再计算各项比值。</template>按{{ metricLabel }}排序，{{ lowerMetricIsBetter(report.metric) ? '数值越低越好' : '数值越高越好' }}。模拟有随机波动，接近的结果可能互换。</p>
    <p v-if="report.baseline === null">原构筑{{ metricLabel }}无法计算，本次没有可比较的结果。</p>
    <section v-for="slot in report.candidateCount ? report.results : []" :key="`${slot.heroIndex}-${slot.slotIndex ?? ''}`" class="evaluation-slot">
        <h4>
            {{ positions[slot.heroIndex] }} · {{ heroes.get(Number(slot.heroId)).name }}
            <template v-if="hasSlotSpecificCandidates"> · {{ slot.candidateCount }} 个替换方案</template>
            <template v-else> · 战法 {{ slot.slotIndex + 1 }} · {{ slot.candidateCount }} 个替换方案</template>
        </h4>
        <div class="evaluation-comparison">
            <div class="evaluation-card" :class="{ 'wide-card': hasSlotSpecificCandidates }">
                <template v-if="isHeroEvaluation">
                    <img class="evaluation-camp" :src="campIcon(slot.heroId)" alt="">
                    <span>{{ candidateName(slot.heroId) }}</span>
                    <small>{{ armyName(slot.heroId) }} · 当前武将</small>
                    <small>{{ currentHeroPoints(slot.currentAllocation) }}</small>
                </template>
                <span v-else-if="isTreasureEvaluation && !slot.treasure">未装备宝物</span>
                <template v-else-if="isTreasureEvaluation">
                    <img class="evaluation-treasure" :src="treasureImageUrl(slot.treasure.id)" alt="">
                    <span>{{ treasureSpecs[slot.treasure.id].name }} · 当前宝物</span>
                    <small>{{ treasurePoints(slot.treasure) }}</small>
                    <small>{{ treasureForge(slot.treasure) }}</small>
                </template>
                <template v-else-if="isArmyEvaluation">
                    <img v-if="troopType(slot.army, slot.troops.id).image" class="evaluation-army"
                        :src="troopType(slot.army, slot.troops.id).image" alt="">
                    <span>{{ troopType(slot.army, slot.troops.id).name }} · 当前兵种</span>
                    <small>{{ troopTraits(slot.army, slot.troops.traits) || '无特性' }}</small>
                </template>
                <template v-else>
                    <span class="evaluation-icon">
                        <img :src="icon(slot.skillId, 'border')" alt="">
                        <img :src="icon(slot.skillId, 'type')" alt="">
                    </span>
                    <span>{{ candidateName(slot.skillId) }}</span>
                    <small>当前战法</small>
                </template>
            </div>
            <p v-if="!slot.replacements.length">本次未测得所选指标更优的{{ replacementLabel }}。</p>
            <ul v-else class="evaluation-options">
                <li v-for="option in slot.replacements" :key="replacementKey(option)" class="evaluation-card"
                    :class="{ 'wide-card': hasSlotSpecificCandidates || report.openingMode }"
                    :title="`环境${metricLabel} ${evaluationScoreLabel(report.metric, option.score)}`">
                    <img v-if="isHeroEvaluation" class="evaluation-camp" :src="campIcon(option.id)" alt="">
                    <img v-else-if="isTreasureEvaluation" class="evaluation-treasure" :src="treasureImageUrl(option.id)" alt="">
                    <template v-else-if="isArmyEvaluation">
                        <img v-if="troopType(option.troops.army, option.id).image" class="evaluation-army" :src="troopType(option.troops.army, option.id).image" alt="">
                    </template>
                    <span v-else class="evaluation-icon">
                        <img :src="icon(option.id, 'border')" alt="">
                        <img :src="icon(option.id, 'type')" alt="">
                    </span>
                    <span v-if="isArmyEvaluation">{{ troopType(option.troops.army, option.id).name }}</span>
                    <span v-else>{{ isTreasureEvaluation ? treasureSpecs[option.id].name : candidateName(option.id) }}</span>
                    <template v-if="isHeroEvaluation">
                        <small>{{ option.id === slot.heroId ? '当前武将换加点' : armyName(option.id) }}</small>
                        <small>全加{{ HERO_ATTRIBUTES[option.allocation.attribute] }} · {{ option.allocation.points }} 点</small>
                    </template>
                    <template v-if="isTreasureEvaluation">
                        <small>{{ treasurePoints(option.treasure) }}</small>
                        <small>{{ treasureForge(option.treasure) }}</small>
                    </template>
                    <small v-if="isArmyEvaluation">{{ troopTraits(option.troops.army, option.troops.traits) }}</small>
                    <small v-if="hasSlotSpecificCandidates || report.openingMode">{{ metricLabel }} {{ evaluationScoreLabel(report.metric, option.score) }}</small>
                    <strong v-if="report.openingMode">{{ evaluationDeltaLabel(report.metric, option.score, report.baseline) }}</strong>
                    <strong v-else>{{ improvement(option.score, report.baseline) }}</strong>
                    <small v-for="(label, key) in BATTLE_OUTCOMES" :key="key">
                        {{ label }} {{ (option.metrics.outcomeRates[key] * 100).toFixed(2) }}%
                    </small>
                    <details v-if="report.openingMode" class="other-metrics">
                        <summary>其他指标变化</summary>
                        <div v-for="[key, label] in otherMetrics" :key="key">
                            {{ label }} {{ evaluationScoreLabel(key, option.metrics[key]) }}
                            <small>（{{ evaluationDeltaLabel(key, option.metrics[key], report.baselineMetrics[key]) }}）</small>
                        </div>
                    </details>
                </li>
            </ul>
        </div>
    </section>
</template>

<style scoped>
.evaluation-slot { border-top: 1px solid #554d3b; margin-top: 14px; padding-top: 8px; }
.evaluation-comparison { display: flex; align-items: flex-start; gap: 12px; }
.evaluation-options { display: flex; flex-wrap: wrap; gap: 8px; padding: 0; margin: 0; list-style: none; }
.evaluation-card { display: grid; justify-items: center; align-content: start; gap: 3px; width: 92px; flex-shrink: 0; box-sizing: border-box; padding: 6px 2px; background: #252830; border: 1px solid #554d3b; font-size: 14px; text-align: center; }
.evaluation-icon { display: grid; width: 36px; height: 36px; }
.evaluation-icon img { grid-area: 1 / 1; width: 100%; height: 100%; object-fit: contain; }
.evaluation-camp { width: 36px; height: 36px; object-fit: contain; }
.evaluation-card.wide-card { width: 132px; }
.evaluation-army { width: 85px; height: 36px; object-fit: contain; }
.evaluation-treasure { width: 48px; height: 48px; object-fit: contain; }
.evaluation-icon img + img { width: 78%; height: 78%; place-self: center; }
.evaluation-card strong { color: #a8d59b; }
.evaluation-card small { color: #d2c297; }
.other-metrics { font-size: 12px; }
.other-metrics summary { cursor: pointer; }
.other-metrics div { margin-top: 4px; }
.other-metrics small { display: block; font-size: inherit; }
</style>
