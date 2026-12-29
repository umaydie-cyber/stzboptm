<script setup>
import { computed, onUnmounted, onDeactivated, ref, shallowRef, toRefs } from 'vue';
import { BattleManger } from '../battle/battleManger';
import { LARGE_DAMAGE_REDUCTION } from '../battle/battleCalcFunc';
import { __HEROS__, getHeroPortraitId, isPlainPortrait, isPortraitCard } from '../battle/heros';
import { combineBattleSummaries, combineOpeningScores, formatOutcomeRates } from '../battle/statistics';
import { format, formatBattleMetrics, formatProbability, cityEffectiveKillsDescription } from './reportFormat';
import { runEvaluation } from '../battle/runEvaluation';
import { useBattleTeam } from '../battleTeams';
import TeamConfig from './TeamConfg.vue';
import OpeningReport from './OpeningReport.vue';
import InterruptedResults from './InterruptedResults.vue';
import { validateEvaluationBuild } from '../buildPresets';
import Formation from './Formation.vue';
import Icon from './Icon.vue';

const props = defineProps({ earlyGameMode: Boolean, workerCount: Number });
const emit = defineEmits(['update:workerCount']);
const { earlyGameMode, workerCount: evaluationWorkerCount } = toRefs(props);
const { team, persist } = useBattleTeam(earlyGameMode.value);
const HEROS = Object.fromEntries(__HEROS__.map(hero => [hero.id, hero]));
const teamConfigRef = ref(null);
const showTeamConfig = ref(false);
defineExpose({
    openHeroPool: () => teamConfigRef.value.openHeroPool(),
    openSkillPool: () => teamConfigRef.value.openSkillPool()
});
const openingReport = ref(null);
const battleinfo = shallowRef({});
const validatedTeam = () => ({
    blue: validateEvaluationBuild(team.value.blue),
    red: validateEvaluationBuild(team.value.red)
});
const teamChanged = () => {
    simulationController?.abort('discard');
    persist();
    simulationError.value = '';
    battleinfo.value = {};
    simulation.value = null;
    showStatistics.value = false;
    showBattleRecord.value = false;
};
const showBattleRecord = ref(false);
const recordCardImage = hero => {
	if (!hero) return '';
	const portraitId = getHeroPortraitId(hero.Id);
	const extension = isPortraitCard(hero.Id) ? '.png' : portraitId === '02' ? '.jpg' : '_long.jpg';
	return `/stzboptm/assets/card/${portraitId}${extension}`;
};
const showStatistics = ref(false);
const simulation = ref(null);
const simulationProgress = ref(0);
const simulationCount = 10000;
const simulationWorkers = ref(0);
let simulationController;
onUnmounted(() => simulationController?.abort('discard'));
const simulating = ref(false);
const simulationError = ref('');
const formatModifier = value => `${value >= 0 ? '+' : ''}${Number(value.toFixed(2))}%`;
function formatModifierEntry(item, entries) {
    if (item.value === -LARGE_DAMAGE_REDUCTION) return '大幅降低';
    if (item.name === '增减伤下限' && entries.some(entry => entry.value === -LARGE_DAMAGE_REDUCTION)) return '已触发';
    return formatModifier(item.value);
}
const rowsFor = (stats, camp) => Object.values(stats?.[camp] || {});
const heroRows = (stats, camp) => {
    const rows = {};
    for (const item of rowsFor(stats, camp)) {
        const row = rows[item.hero] ||= { hero: item.hero, damage: 0, recovery: 0 };
        row.damage += item.damage;
        row.recovery += item.recovery;
    }
    return Object.values(rows);
};

const battleStart = () => {
    try {
        battleinfo.value = new BattleManger(validatedTeam());
        simulationError.value = '';
        showStatistics.value = false;
    } catch (error) {
        simulationError.value = error.message;
        showStatistics.value = true;
    }
};

const simulate = async () => {
    if (simulating.value) return;
    const controller = new AbortController();
    simulationController = controller;
    simulating.value = true;
    simulationProgress.value = 0;
    simulation.value = null;
    simulationError.value = '';
    try {
        const config = validatedTeam();
        const opening = earlyGameMode.value;
        const city = opening && config.red.heros.every(hero => HEROS[hero.id]?.landGuard?.city);
        const batchSize = 50;
        const summaries = new Array(Math.ceil(simulationCount / batchSize));
        const plan = {
            total: simulationCount,
            jobCount: summaries.length,
            job: index => ({
                index, config, ownCamp: 'blue',
                collectStatistics: !opening, collectHeroDeaths: opening, city,
                battlesPerOpponent: Math.min(batchSize, simulationCount - index * batchSize)
            }),
            record(index, row) { summaries[index] = row; },
            partialReport: snapshots => combineBattleSummaries([
                ...summaries.filter(Boolean), ...snapshots.map(task => task.snapshot)
            ]),
            report: () => opening
                ? { city, opening: combineOpeningScores(summaries, row => row.count), heroes: config.blue.heros.map(hero => hero.id) }
                : combineBattleSummaries(summaries)
        };
        const result = await runEvaluation(plan, {
            workerCount: evaluationWorkerCount.value, keepPartial: !opening,
            signal: controller.signal,
            onProgress(completed, _total, workers) {
                simulationProgress.value = completed;
                simulationWorkers.value = workers;
            }
        });
        if (controller.signal.reason !== 'discard') {
            simulation.value = result;
            showStatistics.value = true;
        }
    } catch (error) {
        if (error.name !== 'AbortError') {
            simulationError.value = `模拟失败：${error.message}`;
            showStatistics.value = true;
        }
    } finally {
        simulationController = undefined;
        simulating.value = false;
    }
};

onDeactivated(() => simulationController?.abort('discard'));
const outcome = computed(() => {
    if (!battleinfo.value.BattleHeros) return '';
    const { BlueTeam, RedTeam } = battleinfo.value;
    const lost = team => team.hero.some(hero => hero.Posname === '大营' && hero.Arms <= 0);
    return lost(BlueTeam) === lost(RedTeam) ? '平局' : lost(BlueTeam) ? '守方胜' : '攻方胜';
});
</script>

<template>
    <main class="battle-mode">
        <TeamConfig ref="teamConfigRef" v-model:show="showTeamConfig" :team="team" :early-game-mode="earlyGameMode"
            :worker-count="workerCount" @update:worker-count="emit('update:workerCount', $event)"
            @saved="teamChanged" @score-environment="openingReport?.scoreEnvironment($event)" />
        <div class="mode-heading">
            <div>
                <h1>{{ earlyGameMode ? '开荒演练' : '模拟对战' }}</h1>
                <span>{{ earlyGameMode ? '配置守军与地块环境，评估开荒战损' : '点击武将调整属性，配置队伍可更换武将与战法' }}</span>
            </div>
            <button class="line-button" @click="showTeamConfig = true"><Icon name="tune" />配置队伍</button>
        </div>
        <div class="battle-grid">
            <Formation v-for="camp in ['blue', 'red']" :key="camp" :camp="camp" :build="team[camp]" :opening="earlyGameMode"
                :result="camp === 'blue' ? battleinfo.BlueTeam : battleinfo.RedTeam"
                @edit="teamConfigRef.editHero(camp, $event)" @configure="teamConfigRef.configure(camp)" />
            <div class="versus" aria-hidden="true"><i>VS</i></div>
        </div>
        <div class="battle-actions">
            <div class="battle-links">
                <button :disabled="!battleinfo.Record" @click="showBattleRecord = !showBattleRecord"><Icon name="scroll" />{{ showBattleRecord ? '收起战报' : '查看战报' }}</button>
                <button @click="showStatistics = true"><Icon name="chart" />战斗统计</button>
                <OpeningReport v-if="earlyGameMode" ref="openingReport" @show="showStatistics = false" />
            </div>
            <div class="battle-start">
                <button class="gold-button" @click="battleStart"><Icon name="battle" />开始战斗</button>
                <button class="line-button" v-if="simulating" @click="simulationController.abort()">{{ earlyGameMode ? '取消模拟' : '中止并查看结果' }} {{ Math.floor(simulationProgress / simulationCount * 100) }}%</button>
                <button class="line-button" v-else @click="simulate"><Icon name="repeat" />战斗模拟 <small>万场</small></button>
            </div>
            <div v-if="outcome" class="outcome" role="status">{{ battleinfo.Round }} 回合 · {{ outcome }}</div>
        </div>
        <div class="statistics" v-if="showStatistics" role="dialog" aria-label="战斗统计">
			<div class="statistics-header"><h2>战斗统计</h2><button type="button" @click="showStatistics = false" aria-label="关闭统计">关闭 ✕</button></div>
			<p v-if="simulationError">{{ simulationError }}</p>
            <InterruptedResults v-if="simulation?.interruption" label="战斗模拟" :report="simulation" />
			<p v-if="!battleinfo.BattleHeros && !simulation">请先点击“开始战斗”或“战斗模拟”。</p>
			<template v-if="battleinfo.BattleHeros">
				<h3>上一次战斗 · {{ battleinfo.Round }} 回合</h3>
				<div v-for="camp in ['blue', 'red']" :key="camp">
					<h4>{{ camp === 'blue' ? '攻方' : '守方' }}：伤兵 {{ (camp === 'blue' ? battleinfo.BlueTeam : battleinfo.RedTeam).hurtArms }}，死亡 {{ (camp === 'blue' ? battleinfo.BlueTeam : battleinfo.RedTeam).total - (camp === 'blue' ? battleinfo.BlueTeam : battleinfo.RedTeam).arms - (camp === 'blue' ? battleinfo.BlueTeam : battleinfo.RedTeam).hurtArms }}</h4>
					<p>武将伤害 / 恢复</p><div v-for="row in heroRows(battleinfo.Stats, camp)" :key="row.hero">{{ row.hero }}：{{ format(row.damage) }} / {{ format(row.recovery) }}</div>
					<p>战法伤害 / 恢复</p><div v-for="row in rowsFor(battleinfo.Stats, camp)" :key="row.hero + row.skill">{{ row.hero }} · {{ row.skill }}：{{ format(row.damage) }} / {{ format(row.recovery) }}</div>
				</div>
			</template>
			<template v-if="simulation?.opening">
				<h3>开荒模拟 · {{ simulationCount }} 场</h3>
				<p>使用当前攻守阵容，以下为攻方结果。平均战损只计攻方死亡兵力。{{ simulation.city ? cityEffectiveKillsDescription : '有效杀伤为守方伤兵与死亡兵力之和。' }}攻方大营阵亡计为战败。</p>
				<p>平均战损 {{ format(simulation.opening.ownDead) }} 兵 · 有效杀伤 {{ format(simulation.opening.effectiveKills) }} 兵 · {{ formatOutcomeRates(simulation.opening.outcomeRates) }}</p>
				<p>至少一名武将阵亡概率 {{ formatProbability(simulation.opening.anyHeroDeathRate) }}</p>
				<div>各武将阵亡概率</div>
				<div v-for="(id, slot) in simulation.heroes" :key="slot">
					{{ ['大营', '中军', '前锋'][slot] }} {{ HEROS[id]?.name }} {{ formatProbability(simulation.opening.heroDeathRates[slot]) }}
				</div>
			</template>
			<template v-else-if="simulation?.count">
				<h3>{{ simulation.count }} 局模拟（每局平均） · {{ simulationWorkers }} 个 Worker</h3>
				<p>平均回合数：{{ format(simulation.averageRounds) }}</p>
				<p>攻方 · {{ formatBattleMetrics(simulation.metrics) }}</p>
				<div v-for="camp in ['blue', 'red']" :key="camp">
					<h4>{{ camp === 'blue' ? '攻方' : '守方' }}：伤兵 {{ format(simulation[camp].wounded) }} ± {{ format(simulation[camp].woundedStd) }}；死亡 {{ format(simulation[camp].dead) }} ± {{ format(simulation[camp].deadStd) }}</h4>
					<p>武将平均伤害 / 恢复</p><div v-for="row in heroRows({ [camp]: simulation[camp].skills }, camp)" :key="row.hero">{{ row.hero }}：{{ format(row.damage) }} / {{ format(row.recovery) }}</div>
					<p>战法平均伤害 / 恢复</p><div v-for="row in simulation[camp].skills" :key="row.hero + row.skill">{{ row.hero }} · {{ row.skill }}：{{ format(row.damage) }} / {{ format(row.recovery) }}</div>
				</div>
			</template>
		</div>
		<div class="record" v-if="showBattleRecord">
			<div class="record-item" v-for="e in battleinfo.Record?.Records"
				:class="{ 'round-title': e.roundTitle == 1, 'hero-round-start': e.heroRoundStart == 1,
					'effect-conflict': typeof e.msg === 'string' && e.msg.includes('效果冲突') }">
				<div v-if="e.heroRoundStart == 1 && e.hero1" class="record-hero-art"
					:class="{ 'portrait-card-art': isPortraitCard(e.hero1.Id), 'plain-portrait': isPlainPortrait(e.hero1.Id) }"
					:style="{ backgroundImage: `url(${recordCardImage(e.hero1)})` }"></div>

				<div class="sub" v-if="e.level == 1"></div>
				<span v-if="e.hero1"
					:style="{ 'color': (e.hero1?.BattleCamp == 'blue' ? 'rgb(154,213,137)' : 'rgb(255,72,71)') }">【{{
		e.hero1?.Name }}】</span>
				<span v-if="e.predicate">{{ e.predicate }}</span>
				<span v-if="e.hero2"
					:style="{ 'color': (e.hero2?.BattleCamp == 'blue' ? 'rgb(154,213,137)' : 'rgb(255,72,71)') }">【{{
		e.hero2?.Name }}】</span>
				{{ e.msg }}
				<details v-if="e.damageModifiers" class="damage-modifiers">
					<summary>增减伤 {{ formatModifier(e.damageModifiers.total) }}</summary>
					<div v-if="!e.damageModifiers.entries.length">无额外增减伤</div>
					<div v-for="(item, index) in e.damageModifiers.entries" :key="index">
						{{ item.hero ? `${item.hero} · ` : '' }}{{ item.name }}：{{ formatModifierEntry(item, e.damageModifiers.entries) }}
					</div>
				</details>
				<span v-if="e.heroRoundStart == 1" style="flex-grow: 2;text-align: right;">兵力 {{ e.arms }}</span>
			</div>
		</div>
    </main>
</template>

<style lang="scss" scoped>
.battle-mode {
&>.record {
		flex-shrink: 0;
		width: 100%;
		border-top: solid 1px rgba(240, 221, 167, .2);
		box-sizing: border-box;
		padding-top: 1vh;
		padding-left: 1vw;
		font-size: 14px;
		line-height: 1.8;
		color: #fff;
		position: relative;

		.record-item {
			display: flex;
			position: relative;
			padding: 0 7.2vw;
			&.effect-conflict {
				color: #ffce86;
				background-color: rgba(142, 83, 19, .18);
				& > span { flex-shrink: 0; }
			}

			.damage-modifiers {
				margin-left: 0.6em;
				color: #e4dd9e;
				summary { cursor: pointer; }
				div { padding-left: 1em; color: #d8d2c4; }
			}

			&.round-title {
				font-family: "FZLBJW_B";
				background-color: rgba(0, 0, 0, .5);
				padding: 0.3vw 0;
				margin: .3vw 0;
				justify-content: center;
				align-items: center;
				font-size: 17px;
				color: #e4dd9e;
			}

			&.hero-round-start {
				background-color: rgba(0, 0, 0, .5);
				padding-top: 0.6vw;
				padding-bottom: 0.6vw;
				margin: .3vw 0;
				color: #e4dd9e;
				overflow: hidden;
			}

			.record-hero-art {
				position: absolute;
				inset: 0 auto 0 0;
				width: 6.8vw;
				background-repeat: no-repeat;
				background-size: cover;
				background-position: center;
				border-right: 1px solid rgba(240, 221, 167, .25);

				&.portrait-card-art {
					background-size: 125% auto;
					background-position: right 18%;
				}

				&.plain-portrait {
					background-size: cover;
					background-position: center 21%;
				}
			}


			.sub {
				width: 1vw;
				height: 1vw;
			}
		}
	}
	& :deep(.statistics) {
		position: fixed;
		z-index: 100;
		top: 5vh;
		left: 50%;
		transform: translateX(-50%);
		width: min(1200px, calc(100vw - 32px));
		height: 90vh;
		height: 90dvh;
		box-sizing: border-box;
		padding: 0 24px 30px;
		color: #f5e8c2;
		background: #171a20;
		border: 2px solid #a89565;
		box-shadow: 0 12px 60px rgba(0, 0, 0, .8);
		font-size: clamp(15px, 1vw, 18px);
		line-height: 1.7;
		overflow: auto;
		.statistics-header {
			position: sticky;
			top: 0;
			z-index: 1;
			display: flex;
			align-items: center;
			justify-content: space-between;
			background: #171a20;
			border-bottom: 1px solid #a89565;
			padding: 10px 0;
			button { background: #423b2d; color: #f5e8c2; border: 1px solid #a89565; padding: 8px 14px; cursor: pointer; font: inherit; }
		}
		h2, h3, h4 { margin: 8px 0; }
		p { margin: 10px 0 3px; color: #d2c297; }
		.environment-report-row { padding: 12px 0; border-top: 1px solid #554d3b; }
	}

}
</style>
