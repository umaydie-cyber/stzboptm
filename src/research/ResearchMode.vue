<script setup>
import { computed, nextTick, ref, shallowRef, toRef } from 'vue';
import TeamConfig from '../components/TeamConfg.vue';
import BuildOptimization from '../components/BuildOptimization.vue';
import Icon from '../components/Icon.vue';
import { normalTeam } from '../battleTeams';
import { validateBuild, validateEvaluationBuild, serializeBuildPresets } from '../buildPresets';
import { BATTLE_METRICS } from '../battle/statistics';
import { downloadJson, rosterName, useTeamLibrary } from '../teamLibrary';
import { useResearch } from './useResearch';
import LibraryPanel from './LibraryPanel.vue';
import ResearchResults from './ResearchResults.vue';
import Lineup from './Lineup.vue';
import './research.css';

const props = defineProps({ workerCount: Number, earlyGameMode: Boolean });
const editor = ref(null);
const reportSection = ref(null);
const notice = ref(null);
const running = ref(null);
const editing = ref(false);
const draft = ref({});
const original = shallowRef(null);
const draftError = ref('');
const draftName = ref('');
const optimization = shallowRef(null);
const guided = ref(true);
const library = useTeamLibrary(false, draft, ref('blue'));
const { presets, environmentTeams, savePreset, updateBuild, presetMessage, updateEnvironmentTeam, environmentMessage } = library;
const {
    selectedId, selected, step, camp, metric, battles, reports, progress, message, context, run, cancel, adopt
} = useResearch(library, toRef(props, 'workerCount'));
const steps = [
    ['导入环境', '先选择对手', '导入一个赛季的常见队伍，或使用自己的环境文件。权重越高，该队伍对总分的影响越大。'],
    ['配置队伍', '选一支自己的队伍', '从环境队伍中点击「加入我的构筑」，或用对战阵容新建。选中构筑后，可编辑武将、战法、加点和宝物。'],
    ['环境测评', '这支队伍能打赢谁？', '先用默认设置测一次。看总体胜平负和武勋效率，再找出最难打的对手。'],
    ['战法优化', '看看这套战法的上限', '逐个替换已装备的战法，比较本轮最高分。选中建议另存后，可以复测新队或继续优化。'],
    ['换将测评', '还不满意？试试换将', '保留携带战法，每次换一名兼容的武将，并比较不同加点。可在武将池禁用没有的武将。满意就跳过这一步。'],
    ['定稿测评', '确定阵容，再选兵种和宝物', '确认下方构筑后，依次复测环境表现、与战法兼容的兵种特性和宝物搭配，查看最终结论。']
];
const done = computed(() => [
    environmentTeams.value.length, selected.value, reports.value.environment && !reports.value.environment.interruption,
    ...['skill', 'hero'].map(key => reports.value[key] && !reports.value[key].report.interruption),
    reports.value.finalEnvironment && !reports.value.finalEnvironment.interruption &&
        ['army', 'treasure'].every(key => reports.value[key] && !reports.value[key].report.interruption)
]);
const missing = computed(() => !environmentTeams.value.length ? 1 : !selected.value ? 2 : 0);
const stageType = computed(() => ({ 3: 'environment', 4: 'skill', 5: 'hero', 6: 'final' })[step.value]);
const task = computed(() => ({ 3: '开始环境测评', 4: '开始战法优化', 5: '开始换将测评', 6: '定稿并测评' })[step.value]);

defineExpose({
    openHeroPool: () => editor.value.openHeroPool(),
    openSkillPool: () => editor.value.openSkillPool()
});

async function evaluate(type) {
    const evaluation = run(type);
    await nextTick();
    running.value?.scrollIntoView({ block: 'nearest' });
    await evaluation;
    await nextTick();
    const target = message.value ? notice.value : reportSection.value?.querySelector('.interrupted') ?? reportSection.value;
    if (target?.isConnected) target.scrollIntoView({ block: 'start' });
}

function go(number) {
    if (progress.value) return;
    step.value = number;
    if (number !== 1) library.selectedEnvironmentIds.value.clear();
    message.value = '';
    nextTick(() => window.scrollTo(0, 0));
}
function select(item, target = 2) {
    if (!item) return;
    selectedId.value = item.id;
    go(target);
}
function edit(item, environment = false, side = 'blue') {
    const build = item?.build ?? normalTeam.value[side];
    try {
        draft.value = { blue: validateBuild(build) };
        draftName.value = item?.name || rosterName(build.heros);
        draftError.value = '';
        original.value = item ? { item, environment } : null;
        editing.value = true;
    } catch (error) {
        message.value = error.message;
    }
}
function saveEdit(overwrite) {
    try {
        if (overwrite) {
            const { item, environment } = original.value;
            if (environment) {
                if (!updateEnvironmentTeam(item)) throw new Error(environmentMessage.value);
            } else {
                if (!updateBuild(item)) throw new Error(presetMessage.value);
                select(item);
            }
        } else {
            select(savePreset(draftName.value, draft.value.blue));
        }
        editing.value = false;
    } catch (error) { draftError.value = error.message; }
}
function advanced(pairs) {
    try {
        const data = context();
        if (pairs) editor.value.openSkillPool(data);
        else optimization.value = data;
    } catch (error) { message.value = error.message; }
}
function apply(suggestion) {
    try { select(adopt(suggestion), 3); }
    catch (error) { message.value = error.message; }
}
function exportFinal() {
    try {
        const { id, name, build } = selected.value;
        downloadJson(serializeBuildPresets([{ id, name, build: validateEvaluationBuild(build) }]), name + '.json');
    } catch (error) { message.value = error.message; }
}
</script>

<template>
    <TeamConfig ref="editor" v-model:show="editing" :team="draft" :early-game-mode="false" :worker-count="workerCount"
        :research="true" @optimized="select($event, 3)">
        <template #editor>
            <div class="draft-bar">
                <button v-if="original" class="gold-button" @click="saveEdit(true)">更新{{ original.environment ? '环境队伍' : '原构筑' }}</button>
                <input v-model="draftName" maxlength="60" :aria-label="original ? '另存名称' : '构筑名称'" :placeholder="original ? '另存名称' : '给队伍取名'">
                <button :class="original ? 'line-button' : 'gold-button'" @click="saveEdit(false)">{{ original ? '另存为新构筑' : '保存到我的构筑' }}</button>
                <span role="alert" v-if="draftError">{{ draftError }}</span>
            </div>
        </template>
    </TeamConfig>
    <BuildOptimization v-if="optimization" :context="optimization"
        :save-build="(name, build) => select(savePreset(name, build), 3)" @close="optimization = null" />
    <main class="research">
        <div class="mode-heading">
            <div><h1>队伍研发</h1><span>环境队伍 {{ environmentTeams.length }} 支　/　我的构筑 {{ presets.length }} 套</span></div>
            <button class="guide-switch" :aria-expanded="guided" @click="guided = !guided">
                <Icon name="compass" />{{ guided ? '收起新手指引' : '展开新手指引' }}
            </button>
        </div>
        <nav class="steps" aria-label="队伍研发步骤">
            <button v-for="([label], i) in steps" :key="i" :aria-current="step === i+1 ? 'step' : undefined"
                :disabled="!!progress && step !== i+1" @click="go(i+1)">
                <span v-if="guided">STEP {{ i+1 }} <Icon v-if="done[i]" name="check" /></span>
                <b>{{ label }}</b><small v-if="i === 4">可选</small>
            </button>
        </nav>
        <div class="step-intro">
            <div v-if="guided">
                <h2>{{ steps[step-1][1] }}</h2>
                <p>{{ steps[step-1][2] }}</p>
            </div>
            <button v-if="step < 3 && done[step-1]" class="gold-button" @click="go(step + 1)">
                下一步 · {{ steps[step][0] }}<Icon name="arrow" />
            </button>
        </div>
        <p role="alert" class="notice" ref="notice" v-if="message">{{ message }}</p>
        <LibraryPanel v-if="step < 3" :step="step" :library="library" :selected="selected"
            @edit="edit" @select="select" @go="go" />
        <div class="panel missing" v-else-if="missing">
            <p>{{ missing === 1 ? '还没有测评对手，请先导入环境。' : '请先选择或保存一套自己的构筑。' }}</p>
            <button class="gold-button" @click="go(missing)">前往第 {{ missing }} 步 · {{ steps[missing-1][0] }}<Icon name="arrow" /></button>
        </div>
        <template v-else>
            <section class="panel study">
                <div class="section-title">
                    <h2>{{ step === 6 ? '定稿阵容' : '当前构筑' }}</h2>
                    <select v-model="selectedId" aria-label="当前构筑" :disabled="!!progress">
                        <option v-for="item in presets" :key="item.id" :value="item.id">{{ item.name }}</option>
                    </select>
                    <button class="text-link" :disabled="!!progress" @click="edit(selected)"><Icon name="pen" /> 编辑构筑</button>
                </div>
                <Lineup :build="selected.build" />
                <div class="settings-row">
                    <label>我方位置<select v-model="camp" :disabled="!!progress"><option value="blue">攻方</option><option value="red">守方</option></select></label>
                    <label>测评指标<select v-model="metric" :disabled="!!progress">
                        <option v-for="(label, key) in BATTLE_METRICS" :key="key" :value="key">{{ label }}</option>
                    </select></label>
                    <label>每队场数<input v-model.number="battles" type="number" min="1" step="1" :disabled="!!progress"></label>
                    <button class="gold-button" v-if="!progress" @click="evaluate(stageType)"><Icon name="chart" />{{ task }}</button>
                </div>
                <div class="running" ref="running" v-if="progress" role="status">
                    <span>{{ progress.stage }} {{ progress.title }} · {{ progress.completed.toLocaleString() }} / {{ progress.total.toLocaleString() }} 场</span>
                    <progress :value="progress.completed" :max="progress.total"></progress>
                    <button @click="cancel" class="text-link">中止并查看结果</button>
                </div>
                <div v-else class="sub-actions">
                    <small>{{ step === 3 ? '每个对手各模拟指定场数，按环境权重汇总。' : '每个方案对每支队伍分别模拟。建议先少量试测，再增加场数复核。' }}</small>
                    <template v-if="step === 4">
                        <button class="text-link" @click="advanced(false)">多轮辅助优化</button>
                        <button class="text-link" @click="advanced(true)">武将战法研判</button>
                    </template>
                    <button v-if="step === 5" class="text-link" @click="editor.openHeroPool()">管理武将池</button>
                    <template v-if="step === 6">
                        <button class="text-link" @click="evaluate('army')">单测兵种</button>
                        <button class="text-link" @click="evaluate('treasure')">单测宝物</button>
                    </template>
                </div>
            </section>
            <div class="results" ref="reportSection" v-if="!progress">
                <ResearchResults :step="step" :reports="reports" :metric="metric" :name="selected.name" @apply="apply" @export="exportFinal" />
            </div>
        </template>
        <footer class="step-actions" v-if="step > 1 && !progress">
            <button class="text-link" @click="go(step - 1)">‹ 上一步 · {{ steps[step - 2][0] }}</button>
            <template v-if="!missing">
                <button v-if="step === 4" class="line-button" @click="go(5)">不满意，试试换将</button>
                <button v-if="step === 4 || step === 5" class="gold-button" @click="go(6)">
                    {{ step === 5 && !reports.hero ? '跳过换将，直接定稿' : '满意，去定稿' }}<Icon name="arrow" />
                </button>
                <button v-if="step === 3 && reports.environment" class="gold-button" @click="go(4)">下一步 · 战法优化<Icon name="arrow" /></button>
            </template>
        </footer>
    </main>
</template>
