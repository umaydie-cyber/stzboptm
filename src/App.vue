<script setup>
import { BattleManger } from './battle/battleManger'
import { __SKILLS__ as SKILLS } from './battle/skills';
import { __HEROS__, getHeroPortraitId, isPortraitCard } from './battle/heros';
import { computed, onUnmounted, ref, watch } from 'vue'
import BuildEvaluationReport from './components/BuildEvaluationReport.vue';
import TeamConfig from './components/TeamConfg.vue';
import TroopBadge from './components/TroopBadge.vue';
import { combineBattleSummaries, combineOpeningScores, BATTLE_METRICS, formatOutcomeRates, scoreLabel } from './battle/statistics';
import { prepareBuildEvaluation, EVALUATION_LABELS, MAX_EVALUATION_WORKERS } from './battle/buildEvaluation';
import { runEvaluation } from './battle/runEvaluation';
import { validateBuild } from './buildPresets';
import defaultTeams from './defaultTeams.json';
import { createHeroConfig, DEFAULT_HERO_ARMS, EARLY_GAME_HERO_LEVEL, earlyGameHeroArms } from './heroPool';

const seasons = [
    { month: 'december', name: '星团12月环境' },
    { month: 'september', name: '星团9月赛季环境' }
].map(season => {
    const data = import.meta.env.OFFLINE_SEASONS?.[season.month];
    const url = data ? `data:application/json;charset=utf-8,${encodeURIComponent(data)}`
        : `${import.meta.env.BASE_URL}environments/xingtuan-${season.month}.json`;
    return { ...season, data, url };
});
const importingSeason = ref(false);
const seasonMessage = ref('');
const importSeason = async season => {
    importingSeason.value = true;
    seasonMessage.value = `正在导入${season.name}…`;
    try {
        let data = season.data;
        if (!data) {
            const response = await fetch(season.url);
            if (!response.ok) throw new Error(`读取失败（HTTP ${response.status}）`);
            data = await response.text();
        }
        if (earlyGameMode.value) { seasonMessage.value = ''; return; }
        seasonMessage.value = season.name + ' · ' + teamConfigRef.value.importSeasonTeams(data);
    } catch (error) {
        seasonMessage.value = `导入失败：${error.message}`;
    } finally {
        importingSeason.value = false;
    }
};

let HEROS = {};
__HEROS__.forEach(e => {
	HEROS[e.id] = e;
});

const record = ref([]);
const battleinfo = ref({});
const showTeamConfig = ref(false);
const teamConfigRef = ref(null);
const editTeamHero = (camp, index) => {
	teamConfigRef.value?.editHero(camp, index);
};
const teamChanged = () => {
	simulationController?.abort();
	try {
		localStorage.setItem(earlyGameMode.value ? EARLY_GAME_TEAM_STORAGE_KEY : TEAM_STORAGE_KEY, JSON.stringify(team.value));
	} catch {
		// Keep the current configuration usable when browser storage is unavailable.
	}
	battleinfo.value = {};
	simulation.value = null;
	showStatistics.value = false;
};
const EVALUATION_WORKERS_STORAGE_KEY = 'stzboptm.evaluationWorkers.v1';
const evaluationWorkerCount = ref(Math.min(4, navigator.hardwareConcurrency || 2));
try {
    const saved = Number(localStorage.getItem(EVALUATION_WORKERS_STORAGE_KEY));
    if (Number.isInteger(saved) && saved >= 1 && saved <= MAX_EVALUATION_WORKERS) {
        evaluationWorkerCount.value = saved;
    }
} catch {
    // Use the default when browser storage is unavailable.
}
watch(evaluationWorkerCount, count => {
    try {
        localStorage.setItem(EVALUATION_WORKERS_STORAGE_KEY, String(count));
    } catch {
        // The current selection still applies to this session.
    }
});
const showBattleRecord = ref(false);
const battleCardImage = (id, animated) =>
    `/stzboptm/assets/card/${getHeroPortraitId(id)}.${isPortraitCard(id) ? 'png' : animated ? 'webp' : 'jpg'}`;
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
onUnmounted(() => simulationController?.abort());
const simulating = ref(false);
const simulationError = ref('');
const environmentReport = ref(null);
const showEnvironmentReport = ref(false);
const earlyGameEnvironmentReport = ref(false);
const environmentScoring = ref(false);
const environmentProgress = ref(0);
const environmentTotal = ref(0);
const activeEvaluationWorkerCount = ref(0);
const environmentError = ref('');
const evaluationType = ref(null);
const evaluationTitle = computed(() => EVALUATION_LABELS[evaluationType.value] || '环境强度报告');
const environmentName = ref('');
const formatBattleMetrics = metrics => Object.entries(BATTLE_METRICS)
    .map(([key, label]) => `${label} ${scoreLabel(metrics[key])}`).join(' · ');
const formatProbability = rate => `${(rate * 100).toFixed(2)}%`;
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
const defaultHeroArms = (hero, camp) => earlyGameMode.value
    ? HEROS[hero.id].landGuard?.arms ?? earlyGameHeroArms(hero.level, camp) : DEFAULT_HERO_ARMS;
const configuredArms = camp => team.value[camp].heros.reduce((sum, hero) => sum + (Number(hero.arms) || defaultHeroArms(hero, camp)), 0);
const previewScale = camp => Math.max(
    team.value[camp].heros.reduce((sum, hero) => sum + defaultHeroArms(hero, camp), 0),
    configuredArms(camp)
);
const format = value => Number(value || 0).toFixed(1);
const formatModifier = value => `${value >= 0 ? '+' : ''}${Number(value.toFixed(2))}%`;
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

const TEAM_STORAGE_KEY = 'stzboptm.currentTeams.v1';
const EARLY_GAME_TEAM_STORAGE_KEY = 'stzboptm.earlyGameTeams.v2';
const loadTeams = key => {
	try {
		const saved = JSON.parse(localStorage.getItem(key));
		if (saved) {
			return { blue: validateBuild(saved.blue, { repairZhenjiConflict: true }),
				red: validateBuild(saved.red, { repairZhenjiConflict: true }) };
		}
	} catch {
		// Use the mode defaults when storage is unavailable or invalid.
	}
	return null;
};
const normalTeam = ref(loadTeams(TEAM_STORAGE_KEY) ?? structuredClone(defaultTeams));
const earlyGameTeam = ref(null);
const earlyGameMode = ref(false);
const team = computed(() => earlyGameMode.value ? earlyGameTeam.value : normalTeam.value);

const createEarlyGameTeam = () => {
	const teams = structuredClone(defaultTeams);
	for (const [camp, build] of Object.entries(teams)) {
		build.generalPlatformLevel = 0;
		build.fourCampLevels = { swift: 3, iron: 3, strategy: 3, martial: 3 };
		build.heros = build.heros.map(({ id }) => ({
			...createHeroConfig(id, earlyGameHeroArms(EARLY_GAME_HERO_LEVEL, camp)),
			level: EARLY_GAME_HERO_LEVEL,
			equipskill: [0, 0]
		}));
	}
	return teams;
};

const migrateEarlyGameTeam = () => {
	const teams = loadTeams('stzboptm.earlyGameTeams.v1');
	if (!teams) return null;
	for (const hero of teams.blue.heros) {
		// 旧版只保存兵力数值，按是否恰好等于旧默认值判断。
		if (!HEROS[hero.id].landGuard && Number(hero.arms) === hero.level * 10) {
			hero.arms = earlyGameHeroArms(hero.level, 'blue');
		}
	}
	return teams;
};

const changeEarlyGameMode = enabled => {
	if (enabled && !earlyGameTeam.value) {
		earlyGameTeam.value = loadTeams(EARLY_GAME_TEAM_STORAGE_KEY) ?? migrateEarlyGameTeam() ?? createEarlyGameTeam();
	}
	earlyGameMode.value = enabled;
	showEnvironmentReport.value = false;
	teamChanged();
};

const battleStart = () => {
	const bm = new BattleManger(team.value);
	// record.value = bm.Record.Records;
	battleinfo.value = bm;
	showStatistics.value = false;
}

const simulate = async () => {
    if (simulating.value) return;
    const controller = new AbortController();
    simulationController = controller;
    simulating.value = true;
    simulationProgress.value = 0;
    simulation.value = null;
    simulationError.value = '';
    try {
        const config = JSON.parse(JSON.stringify(team.value));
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
            report: () => opening
                ? { city, opening: combineOpeningScores(summaries, row => row.count), heroes: config.blue.heros.map(hero => hero.id) }
                : combineBattleSummaries(summaries)
        };
        const result = await runEvaluation(plan, {
            workerCount: evaluationWorkerCount.value,
            signal: controller.signal,
            onProgress(completed, _total, workers) {
                simulationProgress.value = completed;
                simulationWorkers.value = workers;
            }
        });
        if (!controller.signal.aborted) {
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

const cityEffectiveKillsDescription = '城皮有效杀伤计入守军死亡兵力及阵亡武将的伤兵。击杀守军大营时，按守军开战总兵力计算。';

const scoreEnvironment = ({ workerCount, environmentLabel, ...payload }) => {
    if (environmentScoring.value) return;
    earlyGameEnvironmentReport.value = earlyGameMode.value;
    environmentScoring.value = true;
    environmentReport.value = null;
    environmentError.value = '';
    environmentProgress.value = 0;
    environmentTotal.value = 0;
    activeEvaluationWorkerCount.value = 0;
    evaluationType.value = payload.evaluation;
    environmentName.value = environmentLabel ? `${payload.name} · ${environmentLabel}` : payload.name;
    showEnvironmentReport.value = true;
    showStatistics.value = false;
    runBuildEvaluation(payload, workerCount);
};
</script>

<template>
	<TeamConfig ref="teamConfigRef" v-model:show="showTeamConfig" :team="team" :early-game-mode="earlyGameMode" v-model:worker-count="evaluationWorkerCount" @saved="teamChanged" @score-environment="scoreEnvironment" />
	<div class="main">
		<div class="home-controls">
			<label class="early-game-toggle">
				<input type="checkbox" role="switch" :checked="earlyGameMode" @change="changeEarlyGameMode($event.target.checked)">
				开荒模式
			</label>
			<template v-if="!earlyGameMode">
                <div v-for="season in seasons" :key="season.month" class="season-environment" role="group" :aria-label="season.name">
                    <span>{{ season.name }}</span>
                    <a :href="season.url" :download="season.name + '.json'">下载</a>
                    <button type="button" :disabled="importingSeason" @click="importSeason(season)">直接导入</button>
                </div>
                <button v-if="seasonMessage" class="season-message" type="button" role="status"
                    title="关闭提示" @click="seasonMessage = ''">{{ seasonMessage }} ×</button>
			</template>
		</div>
		<div class="battle" v-if="battleinfo.BattleHeros != undefined">
			<div class="header-area">
				<div class="blue-team">
					<div class="role-name">攻方队伍</div>
					<div class="bar-box">
						<div class="text">{{ battleinfo.BlueTeam?.arms }}/<span>{{ battleinfo.BlueTeam?.total }}</span>
						</div>
						<div class="bar">
							<div class="hurt"
								:style="`width: calc(${battleinfo.BlueTeam?.hurtArms + battleinfo.BlueTeam?.arms} / ${battleinfo.BlueTeam?.total} * 100%)`">
							</div>
							<div class="current"
								:style="`width: calc(${battleinfo.BlueTeam?.arms} / ${battleinfo.BlueTeam?.total} * 100%)`">
							</div>
						</div>
					</div>
				</div>

				<div class="red-team">
					<div class="role-name">守方队伍</div>
					<div class="bar-box">
						<div class="bar">
							<div class="hurt"
								:style="`width: calc(${battleinfo.RedTeam?.hurtArms + battleinfo.RedTeam?.arms} / ${battleinfo.RedTeam?.total} * 100%)`">
							</div>
							<div class="current"
								:style="`width: calc(${battleinfo.RedTeam?.arms} / ${battleinfo.RedTeam?.total} * 100%)`">
							</div>
						</div>
						<div class="text">{{ battleinfo.RedTeam?.arms }}/<span>{{ battleinfo.RedTeam?.total }}</span>
						</div>
					</div>
				</div>
			</div>
			<div class="card-area">
				<div class="card-box">
					<div class="card" v-for="(item, index) in [...battleinfo.BlueTeam.hero].reverse()" @click="editTeamHero('blue', team.blue.heros.length - 1 - index)">
						<div class="battle-card-art" :class="{ 'portrait-card-art': isPortraitCard(item.Id) }">
							<img :src="battleCardImage(item.Id, item.Animation)" class="card-img" v-if="item && item.Arms > 0">
							<img :src="battleCardImage(item.Id, item.Animation)" class="card-img gray" v-else>
						</div>

						<img src="/assets/ui/card.png" class="card-border">
						<TroopBadge class="card-troop" :hero="HEROS[item.Id]" :config="team.blue.heros[team.blue.heros.length - 1 - index]" />
						<div class="camp">
							<img :src="`/stzboptm/assets/ui/camp${item.Camp}.png`">
						</div>
						<div class="hero-name">
							{{ item.Name }}
						</div>
						<div class="level">
							Lv<span>.{{ item.Level }}</span>
						</div>
						<div class="juexing"></div>
						<div class="arms">{{ item.Arms }}</div>
						<div class="hurtarms">{{ item.HurtArms }}</div>
						<div class="stars">
							<div class="star" :class="{'up': item.Up >= (i+1)}" v-for="(s,i) in HEROS[item.Id].star"></div>
						</div>
						<div class="range">
							<div class="army">
								<img :src="`https://cbg-stzb.res.netease.com/mvvm/rc6f73b651ed47551555446b20/images/bz/${HEROS[item.Id].army}.png`">
							</div>
							<span class="icon-text">{{ HEROS[item.Id].limit }}</span>
						</div>
						<div class="cost">
							<div class="cost-icon"></div>
							<div>{{ HEROS[item.Id].cost / 10 }}</div>
						</div>
						<div class="skills">
							<div class="skill" v-for="e in item.SkillsOrder">
								<div class="level" v-if="e">{{ item.Skills[e].level }}</div>{{ e ? item.Skills[e].name : ' - ' }}<small v-if="e && item.Skills[e].battleLevel"> Lv.{{ item.Skills[e].battleLevel }}</small>
							</div>
						</div>
					</div>
				</div>
				<div class="card-box">
					<div class="card" v-for="(item, index) in [...battleinfo.RedTeam.hero].reverse()" @click="editTeamHero('red', team.red.heros.length - 1 - index)">
						<div class="battle-card-art" :class="{ 'portrait-card-art': isPortraitCard(item.Id) }">
							<img :src="battleCardImage(item.Id, item.Animation)" class="card-img" v-if="item && item.Arms > 0">
							<img :src="battleCardImage(item.Id, item.Animation)" class="card-img gray" v-else>
						</div>
						<img src="/assets/ui/card.png" class="card-border">
						<TroopBadge class="card-troop" :hero="HEROS[item.Id]" :config="team.red.heros[team.red.heros.length - 1 - index]" />
						<div class="camp">
							<img :src="`/stzboptm/assets/ui/camp${item.Camp}.png`">
						</div>
						<div class="hero-name">
							{{ item.Name }}
						</div>
						<div class="level">
							Lv<span>.{{ item.Level }}</span>
						</div>
						<div class="juexing"></div>
						<div class="arms">{{ item.Arms }}</div>
						<div class="hurtarms">{{ item.HurtArms }}</div>
						<div class="stars">
							<div class="star up" v-for="s in HEROS[item.Id].star"></div>
						</div>
						<div class="range">
							<div class="army">
								<img :src="`https://cbg-stzb.res.netease.com/mvvm/rc6f73b651ed47551555446b20/images/bz/${HEROS[item.Id].army}.png`">
							</div>
							<span class="icon-text">{{ HEROS[item.Id].limit }}</span>
						</div>
						<div class="cost">
							<div class="cost-icon"></div>
							<div>{{ HEROS[item.Id].cost / 10 }}</div>
						</div>
						<div class="skills">
							<div class="skill" v-for="e in item.SkillsOrder">
								<div class="level" v-if="e">{{ item.Skills[e].level }}</div>{{ e ? item.Skills[e].name : ' - ' }}<small v-if="e && item.Skills[e].battleLevel"> Lv.{{ item.Skills[e].battleLevel }}</small>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<!-- 未开始战斗的ui -->
		<div class="battle" v-if="battleinfo.BattleHeros == undefined">
			<div class="header-area">
				<div class="blue-team">
					<div class="role-name">攻方队伍</div>
					<div class="bar-box">
						<div class="text">{{ configuredArms('blue') }}/<span>{{ previewScale('blue') }}</span></div>
						<div class="bar">
							<div class="current" :style="`width: ${configuredArms('blue') / previewScale('blue') * 100}%`"></div>
						</div>
					</div>
				</div>

				<div class="red-team">
					<div class="role-name">守方队伍</div>
					<div class="bar-box">
						<div class="bar">
							<div class="current" :style="`width: ${configuredArms('red') / previewScale('red') * 100}%`"></div>
						</div>
						<div class="text">{{ configuredArms('red') }}/<span>{{ previewScale('red') }}</span></div>
					</div>
				</div>
			</div>
			<div class="card-area">
				<div class="card-box" v-for="camp in ['blue', 'red']" :key="camp">
					<div class="card" v-for="(item, index) in [...team[camp].heros].reverse()" :key="index" @click="editTeamHero(camp, team[camp].heros.length - 1 - index)">
						<div class="battle-card-art" :class="{ 'portrait-card-art': isPortraitCard(item.id) }">
							<img :src="battleCardImage(item.id, item.animation)" class="card-img" @error="$event.target.src = '/stzboptm/assets/card/02.jpg'">
						</div>
						<img src="/assets/ui/card.png" class="card-border">
						<TroopBadge class="card-troop" :hero="HEROS[item.id]" :config="item" />
						<div class="camp">
							<img :src="`/stzboptm/assets/ui/camp${HEROS[item.id].camp}.png`">
						</div>
						<div class="hero-name">{{ HEROS[item.id].name }}</div>
						<div class="level">
							Lv<span>.{{ item.level }}</span>
						</div>
						<div class="juexing"></div>
						<div class="arms">{{ item.arms ?? defaultHeroArms(item, camp) }}</div>
						<div class="stars"><div class="star" :class="{ up: item.up >= i }" v-for="i in HEROS[item.id].star" :key="i"></div></div>
						<div class="range">
							<div class="army"><img :src="`https://cbg-stzb.res.netease.com/mvvm/rc6f73b651ed47551555446b20/images/bz/${HEROS[item.id].army}.png`"></div>
							<span class="icon-text">{{ HEROS[item.id].limit }}</span>
						</div>
						<div class="cost">
							<div class="cost-icon"></div>
							<div>{{ HEROS[item.id].cost / 10 }}</div>
						</div>
						<div class="skills">
							<div class="skill" v-for="(skill, slot) in [HEROS[item.id].skill, ...item.equipskill]" :key="slot">{{ SKILLS.find(s => s.id === skill)?.name || ' - ' }}<small v-if="skill && HEROS[item.id].landGuard"> Lv.{{ HEROS[item.id].landGuard.skillLevel }}</small></div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<div class="stbtn-box">
			<button type="button" class="stbtn-1" @click="battleStart">开始战斗</button>
			<button type="button" class="stbtn-1" @click="simulate" :aria-busy="simulating">
				<template v-if="simulating">
					<span>模拟中</span>
					<span class="simulation-progress">{{ simulationProgress }}/{{ simulationCount }}</span>
				</template>
				<template v-else>战斗模拟</template>
			</button>
			<button type="button" class="stbtn-1" @click="showStatistics = !showStatistics; showEnvironmentReport = false">统计</button>
			<button type="button" v-if="earlyGameEnvironmentReport === earlyGameMode && (environmentReport || environmentScoring || environmentError)" class="stbtn-1" @click="showEnvironmentReport = true; showStatistics = false">环境报告</button>
			<button type="button" class="stbtn-1" @click="showTeamConfig = true">配置队伍</button>
			<button type="button" class="stbtn-1" @click="teamConfigRef?.openHeroPool()">武将池</button>
			<button type="button" class="stbtn-1" @click="teamConfigRef?.openSkillPool()">战法池</button>
			<button type="button" class="stbtn-1" @click="showBattleRecord = !showBattleRecord">{{ showBattleRecord ? '隐藏战报' : '显示战报' }}</button>
		</div>
		<div class="statistics" v-if="showStatistics">
			<div class="statistics-header"><h2>战斗统计</h2><button type="button" @click="showStatistics = false" aria-label="关闭统计">关闭 ✕</button></div>
			<p v-if="simulationError">{{ simulationError }}</p>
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
			<template v-else-if="simulation">
				<h3>{{ simulationCount }} 局模拟（每局平均） · {{ simulationWorkers }} 个 Worker</h3>
				<p>平均回合数：{{ format(simulation.averageRounds) }}</p>
				<p>攻方 · {{ formatBattleMetrics(simulation.metrics) }}</p>
				<div v-for="camp in ['blue', 'red']" :key="camp">
					<h4>{{ camp === 'blue' ? '攻方' : '守方' }}：伤兵 {{ format(simulation[camp].wounded) }} ± {{ format(simulation[camp].woundedStd) }}；死亡 {{ format(simulation[camp].dead) }} ± {{ format(simulation[camp].deadStd) }}</h4>
					<p>武将平均伤害 / 恢复</p><div v-for="row in heroRows({ [camp]: simulation[camp].skills }, camp)" :key="row.hero">{{ row.hero }}：{{ format(row.damage) }} / {{ format(row.recovery) }}</div>
					<p>战法平均伤害 / 恢复</p><div v-for="row in simulation[camp].skills" :key="row.hero + row.skill">{{ row.hero }} · {{ row.skill }}：{{ format(row.damage) }} / {{ format(row.recovery) }}</div>
				</div>
			</template>
		</div>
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
		<div class="record" v-if="showBattleRecord">
			<div class="record-item" v-for="e in battleinfo.Record?.Records"
				:class="{ 'round-title': e.roundTitle == 1, 'hero-round-start': e.heroRoundStart == 1,
					'effect-conflict': typeof e.msg === 'string' && e.msg.includes('效果冲突') }">
				<div v-if="e.heroRoundStart == 1 && e.hero1" class="record-hero-art"
					:class="{ 'portrait-card-art': isPortraitCard(e.hero1.Id) }"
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
						{{ item.hero ? `${item.hero} · ` : '' }}{{ item.name }}：{{ formatModifier(item.value) }}
					</div>
				</details>
				<span v-if="e.heroRoundStart == 1" style="flex-grow: 2;text-align: right;">兵力 {{ e.arms }}</span>
			</div>
		</div>
	</div>
</template>

<style lang="scss" scoped>
.header {
	position: relative;
	width: 100vw;
	height: 4vh;
	background-color: #f8f8f8;

	.logo {
		position: relative;
		width: 40%;
		height: 100%;
		margin: 0 auto;
		background-size: contain;
		background-repeat: no-repeat;
		background-position: center;
		background-image: url(/assets/ui/logo.png);
	}
}

.main {
	// width: calc((100vh - 4vh) / 0.5625);
	// height: calc(100vh - 4vh);
	flex-shrink: 0;
	width: min(100vw, calc(100vh / 0.5625));
	height: min(100vh, calc(100vw * 0.5625));
	// background-image: url(assets/ui/bg.png);
	background-position: right;
	background-repeat: no-repeat;
	background-size: cover;
	display: flex;
	position: relative;
	flex-direction: column;
	align-items: center;
	user-select: none;

	&>.home-controls {
		position: absolute;
		top: 12px;
		right: 12px;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 8px;
	}

	.season-environment {
        gap: 10px;
        a, button { color: #f1cd79; font: inherit; cursor: pointer; }
        button { background: transparent; border: 0; border-left: 1px solid #786340; padding: 0 0 0 10px; }
        button:disabled { opacity: .6; cursor: wait; }
        button:hover { text-decoration: underline; }
    }
    .season-message {
        position: absolute;
        top: calc(100% + 6px);
        right: 0;
        border: 1px solid #786340;
        cursor: pointer;
    }
    .season-message,
    .season-environment,
	.early-game-toggle {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		min-height: 36px;
		padding: 8px 12px;
		color: #f8e8bb;
		background: #242019;
		font-size: 14px;
		text-underline-offset: 3px;

		&:focus-visible {
			outline: 2px solid #d6b568;
			outline-offset: 2px;
		}
	}

	.early-game-toggle {
		gap: 6px;
		cursor: pointer;

		input {
			width: 16px;
			height: 16px;
			margin: 0;
			accent-color: #d6b568;
		}

		&:focus-within {
			outline: 2px solid #d6b568;
			outline-offset: 2px;
		}
	}

	&>.battle {
		flex-shrink: 0;
		position: relative;
		width: 98%;
		height: 75%;
		margin-top: max(54px, min(10vh, 5.625vw));
		// background-color: rebeccapurple;

		.header-area {
			display: flex;
			justify-content: space-between;
			position: relative;
			width: 100%;
			height: 15%;

			.blue-team,
			.red-team {
				display: flex;
				flex-direction: column;
				align-items: flex-end;
				width: 43%;
				height: 100%;
				position: relative;
				justify-content: space-evenly;
				// background-color: red;

				.bar-box {
					display: flex;
					height: 30%;
					width: 100%;
					justify-content: space-between;
					align-items: center;

					.text {
						font-size: 0.95vw;
						color: #fff;

						span {
							color: #a3a3a3;
						}
					}
				}

				.role-name {
					color: #e4dd9e;
					font-size: 0.95vw;
				}

			}

			.blue-team {
				.bar {
					position: relative;
					width: 80%;
					height: 65%;
					background-color: black;
					display: flex;
					flex-direction: row-reverse;

					.current {
						position: relative;
						width: 100%;
						height: 100%;
						background-image: url(/assets/ui/blue-hp-bar.png);
						background-repeat: no-repeat;
						background-position: left;
						background-size: cover;
					}

					.hurt {
						position: absolute;
						width: 0%;
						height: 100%;
						opacity: .5;
						background-color: #598ed7;
					}
				}
			}

			.red-team {
				align-items: flex-start;

				.bar {
					position: relative;
					width: 80%;
					height: 65%;
					background-color: black;

					.current {
						position: relative;
						width: 100%;
						height: 100%;
						background-image: url(/assets/ui/red-hp-bar.png);
						background-repeat: no-repeat;
						background-position: right;
						background-size: cover;
					}

					.hurt {
						position: absolute;
						width: 0%;
						height: 100%;
						opacity: .5;
						background-color: #d15e3f;
					}
				}
			}
		}

		.card-area {
			display: flex;
			align-items: center;
			justify-content: space-between;
			position: relative;
			width: 100%;
			height: 65%;
			// background-color: red;

			.card-box {
				position: relative;
				width: 43%;
				height: 75%;
				// background-color: blue;
				// display: grid;
				// grid-template-columns: repeat(3, 30%);
				display: flex;
				align-items: center;
				justify-content: space-between;

				&:first-child {
					flex-direction: row-reverse
				}

				.card {
					position: relative;
					width: 30%;
					height: 93%;
					.card-troop {
						position: absolute;
						z-index: 1;
						left: 50%;
						bottom: 19%;
						transform: translateX(-50%);
					}
					background-color: #555;
					background-image: url(/assets/card/02.jpg);
					background-repeat: no-repeat;
					background-size: cover;
					background-position: center;
					// transform: scale(1.02);

					.card-img,
					.card-border {
						position: absolute;
						width: 100%;
						height: 100%;
						object-fit: cover;
						object-position: left;
					}

					.card-border {
						object-fit: fill;
					}

					.camp {
						position: absolute;
						width: 20%;
						height: 15%;
						display: flex;
						align-items: center;
						justify-content: center;

						img {
							width: 90%;
							height: 90%;
							object-fit: contain;
						}
					}

					.hero-name {
						position: absolute;
						width: 12%;
						top: 18%;
						left: 4%;
						text-align: center;
						color: #e4dd9e;
						font-size: 0.95vw;
					}

					&>.level {
						position: absolute;
						color: #e4dd9e;
						bottom: 2%;
						left: 4%;
						font-size: 0.95vw;
						letter-spacing: 0.08vw;

						span {
							color: #fff;
						}
					}

					.juexing {
						transform: scale(1.15);
						position: absolute;
						right: -9%;
						top: -5%;
						width: 20%;
						height: 20%;
						background-image: url(data:image/png;base64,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);
						background-size: contain;
						background-repeat: no-repeat;
					}

					.arms {
						position: absolute;
						color: #fff;
						font-size: 0.7vw;
						left: 22%;
						top: 2%;
					}

					.hurtarms {
						position: absolute;
						color: red;
						font-size: 0.7vw;
						left: 22%;
						top: 7%;
					}

					.skills {
						display: flex;
						display: none;
						flex-direction: column;
						align-items: center;
						position: absolute;
						width: 100%;
						height: 30%;
						background: rgba(0, 0, 0, .25);
						bottom: -30%;
						border: solid 1px rgba(0, 0, 0, .25);
						box-sizing: border-box;

						.skill {
							cursor: pointer;
							position: relative;
							display: flex;
							width: 100%;
							text-align: center;
							height: calc(100% / 3);
							color: #fff;
							font-size: 0.75vw;
							font-weight: 600;
							box-sizing: border-box;
							border-bottom: solid 1px rgba(0, 0, 0, .25);
							align-items: center;
							justify-content: center;

							&>.level {
								display: flex;
								width: 13%;
								height: 90%;
								position: absolute;
								left: 3%;
								top: 5%;
								border-radius: 50%;
								border: solid 0.11vw rgba(255, 255, 255, .8);
								box-sizing: border-box;
								align-items: center;
								justify-content: center;
								transform: scale(.8);
								font-size: 0.8vw;
								color: #e4dd9e;
							}

							&:last-child {
								border-bottom: none;
							}
						}
					}

					.stars {
						display: flex;
						position: absolute;
						top: 3%;
						right: 10%;
						transform: scale(1.1);

						&>.star {
							width: 1vw;
							height: 1vw;
							background: url(data:image/png;base64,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) no-repeat;
							background-size: 100% 100%;

							&.up {
								background-image: url(data:image/png;base64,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);
							}
						}
					}

					.range {
						display: flex;
						position: absolute;
						bottom: 1.3%;
						right: 2%;
						color: #fff;
						text-shadow: 0 .2vw .2vw #000;
						white-space: nowrap;
						width: 2.8vw;
						height: 2.8vw;

						&>span {
							display: block;
							position: absolute;
							right: 10%;
							bottom: 1%;
							font-size: 110%;
						}

						&>.army {
							position: relative;
							background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAApVBMVEUAAAAREREICAgVFRUTExMREREZGRkXFxcNDQ0SEhIQEBAUFBQgICAeHh4QEBAVFRUWFhYfHx8VFRUcHBwLCwsWFhYWFhYKCgoODg4UFBQdHR0RERENDQ0MDAwICAgHBwciIiIgICAfHx8eHh4hISEMDAwSEhIeHh4hISEiIiIUFBQPDw8XFxcbGxsfHx8JCQkwMDAlJSU0NDQrKys3NzcoKCg6OjoMbVbWAAAAKnRSTlMAFuaKIhzj2dAoCgb28MWqnnEt692YkmUPtoSAd29cVEpDPDX52Lx6Z2EQI/wwAAABrElEQVRYw93N6VLCMBSG4aCggiiIggsuuGu2Nl24/0vzNJPMmdKmhtM/jt9h+AHzvGF/fpOefnHw1NMnSZ/CGDwWaF7rJHns440hF4bWC4EFkk8SW7je3185TyyM0FMK1psSvC8YKNA9FEqTiId4/+69sLdvYeA9OFxpRGRhcCIEeLd64T7W57wZ4DkWCB4LNI+Fdae/QR8ukD13hcOwPxeirDxvO5uQeYmFkA/N/iPTYGHS+b7l8O0KIZ9KERxgO1tYhT3vOMGryTTnfLXrPzhvvs8bw8Ky4fNUBsDvhdNb9PGFOdVjgeixsHaBGTFwPGAxBdk2laay8liQ8Evs0ONmEgqK7LEQ70dsZ/Pogsq8bxYyFeePwEcW1O5ZP2StW9pCDdUbMPRdBUTO2bn3FfjgVkqlmVbBaecJBfRj1rlDWwj7S/ThQlboVl9k1hMK6BcsYneuUH3w0EcXwNffP0MfXfBn/SuL3qcvKG1nikyjjyponRUGKM3DLnzB+xfGqAWzzfQUPKWwNehJhWJrzLbQ02fGyAX0hH1BAT2xoN82rMe+DXpiYcP+/X4AX3AhFMcnM/MAAAAASUVORK5CYII=) no-repeat;
							background-size: 100% 100%;
							height: 100%;
							width: 100%;

							img {
								width: 100%;
								height: 100%;
								transform: scale(.85);
							}
						}
					}

					.cost {
						display: flex;
						position: absolute;
						bottom: 1%;
						left: 35%;
						color: #fff;
						text-shadow: 0 .2vw .2vw #000;
						white-space: nowrap;
						font-size: .8vw;
						align-items: center;

						.cost-icon {
							background: url(data:image/png;base64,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) no-repeat;
							background-size: 100% 100%;
							width: 2.8vw;
							height: 1.3vw;
							margin-bottom: 0.2vw;
						}
					}
				}
			}
		}
	}

	&>.record {
		flex-shrink: 0;
		width: 100%;
		// background-color: red;
		border-top: solid 1px rgba(240, 221, 167, .2);
		box-sizing: border-box;
		padding-top: 1vh;
		padding-left: 1vw;
		font-size: 0.8vw;
		line-height: 2.4vh;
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
				font-size: .9vw;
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
			}


			.sub {
				width: 1vw;
				height: 1vw;
			}
		}
	}
	&>.statistics {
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
	.card-area .card { cursor: pointer; }

	&>.stbtn-box {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		align-items: center;
		gap: min(1vw, 1.78vh);
		width: 98%;
		min-height: 10%;
		flex-shrink: 0;

		&>.stbtn-1 {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			box-sizing: border-box;
			min-width: 0;
			height: 2.2em;
			padding: 0 4px;
			font-size: clamp(14px, min(1.6vw, 2.84vh), 42px);
			line-height: 1.1;
			white-space: nowrap;
		}

		.simulation-progress {
			font: 0.72em/1.1 Arial, sans-serif;
			font-variant-numeric: tabular-nums;
			letter-spacing: normal;
		}
	}
}

@media (max-width: 900px) {
	.main {
		width: 100%;
		height: auto;
		min-height: 100dvh;
		padding: 16px 10px calc(24px + env(safe-area-inset-bottom));
		box-sizing: border-box;
		gap: 16px;
		background-position: center;

		&>.home-controls {
			position: static;
			align-self: flex-end;
		}

		&>.battle {
			width: 100%;
			height: auto;
			margin-top: 0;

			.header-area {
				height: auto;
				gap: 12px;
				.blue-team, .red-team {
					width: calc(50% - 6px);
					display: grid;
					grid-template-columns: minmax(0, 1fr);
					align-content: start;
					gap: 6px;
					.role-name, .bar-box .text { font-size: 12px; }
					.bar-box {
						display: grid;
						grid-template-columns: minmax(0, 1fr);
						grid-template-rows: auto 12px;
						justify-content: stretch;
						height: auto;
						gap: 4px;
						.text { grid-row: 1; }
						.bar { grid-row: 2; width: 100%; height: 12px; }
					}
				}
				.red-team .bar-box .text { text-align: right; }
			}

			.card-area {
				width: 100%;
				height: auto;
				display: flex;
				flex-direction: column;
				gap: 34px;
				.card-box {
					width: 100%;
					height: auto;
					gap: 5px;
					.card {
						width: calc((100% - 10px) / 3);
						height: auto;
						aspect-ratio: 12 / 17;
						flex: none;
						.hero-name, &>.level { font-size: clamp(11px, 3vw, 15px); }
						.arms, .hurtarms { font-size: 10px; }
						.skills { display: none; }
						.stars .star { width: 9px; height: 9px; }
						.range { width: 24px; height: 24px; font-size: 10px; }
						.range .army { width: 24px; height: 24px; }
						.cost { font-size: 10px; }
						.cost .cost-icon { width: 24px; height: 12px; }
					}
				}
			}
		}

		&>.stbtn-box {
			width: 100%;
			min-height: 0;
			grid-auto-flow: row;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 10px;
			&>.stbtn-1 {
				height: 44px;
				font-size: 16px;
			}
		}
		&>.record {
			box-sizing: border-box;
			padding: 10px 4px;
			font-size: 13px;
			line-height: 1.6;
			.record-item { padding: 5px 8px; flex-wrap: wrap; }
			.record-item.round-title { font-size: 15px; padding: 8px; margin: 8px 0; }
			.record-item.hero-round-start { min-height: 64px; padding: 8px 8px 8px 104px; margin: 8px 0; align-items: center; }
			.record-item .record-hero-art { width: 96px; }
			.record-item .sub { width: 8px; height: 8px; }
		}
	}
}
</style>
