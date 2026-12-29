<script setup>
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { regularHeroes } from '../battle/heros';
import { filterSkillGroups } from '../skillSearch';
import { BATTLE_METRICS, scoreLabel } from '../battle/statistics';
import { prepareSkillPairEvaluation, rankSkillPairs } from '../battle/buildEvaluation';
import { runEvaluation } from '../battle/runEvaluation';
import InterruptedResults from './InterruptedResults.vue';

const props = defineProps(['context', 'groups', 'saveBuild']);
const emit = defineEmits(['close', 'download']);
const ctx = props.context;
const dialog = ref(null);
const managing = ref(!ctx.build);
const storageKey = 'stzboptm.skillPool.v1';
const skills = new Map(Object.values(props.groups).flat().map(skill => [skill.id, skill]));
const types = ['', '指挥', '主动', '追击', '被动'];
const sets = shallowRef([]);
const selected = ref('');
const name = ref('');
const ids = ref([]);
const query = ref('');
const category = ref('');
const selectedOnly = ref(false);
const message = ref('');
const current = computed(() => sets.value.find(set => set.name === selected.value));
const filtered = computed(() => filterSkillGroups(props.groups, query.value,
    skill => (!category.value || skill.type === category.value) && (!selectedOnly.value || ids.value.includes(skill.id))));
const visible = computed(() => filtered.value.flatMap(group => group.skills.map(skill => skill.id)));

function parseSets(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error('战法池格式错误');
    const names = new Set();
    return data.map(item => {
        if (typeof item?.name !== 'string' || !item.name.trim() || item.name.length > 40 ||
            names.has(item.name.trim()) || !Array.isArray(item.ids) || !item.ids.every(id => skills.has(id)))
            throw new Error('子集合名称重复、无效或包含不可学习的战法');
        names.add(item.name.trim());
        return { name: item.name.trim(), ids: [...new Set(item.ids)] };
    });
}
function edit(set) {
    selected.value = name.value = set?.name || '';
    ids.value = [...(set?.ids || [])];
    query.value = category.value = message.value = '';
    selectedOnly.value = false;
}
const dirty = computed(() => name.value !== (current.value?.name || '') ||
    ids.value.join() !== (current.value?.ids || []).join());
const discard = () => !dirty.value || window.confirm('放弃尚未保存的子集合修改？');
function persist(next, active) {
    try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        sets.value = next;
        edit(active);
        return true;
    } catch (error) { message.value = '保存失败，' + error.message; }
}
function save() {
    const entry = { name: name.value.trim(), ids: [...ids.value] };
    if (!entry.name || !entry.ids.length) return message.value = '请输入名称并至少选择一个战法';
    if (sets.value.some(set => set !== current.value && set.name === entry.name))
        return message.value = '已有同名子集合';
    const next = current.value ? sets.value.map(set => set === current.value ? entry : set) : [...sets.value, entry];
    if (persist(next, entry)) {
        message.value = '已保存「' + entry.name + '」';
        if (ctx.build) managing.value = false;
    }
}
function remove() {
    if (!window.confirm('删除子集合「' + selected.value + '」？')) return;
    const next = sets.value.filter(set => set !== current.value);
    persist(next, next[0]);
}
async function importSets(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !discard()) return;
    try {
        const incoming = parseSets(await file.text());
        if (!incoming.length) throw new Error('文件中没有子集合');
        const names = new Set(incoming.map(set => set.name));
        if (sets.value.some(set => names.has(set.name)) && !window.confirm('导入会覆盖同名子集合，继续？')) return;
        persist([...sets.value.filter(set => !names.has(set.name)), ...incoming], incoming[0]);
    } catch (error) { message.value = '导入失败，' + error.message; }
}

const heroIndex = ref(0);
const metric = ref(ctx.metric);
const count = ref(ctx.battlesPerOpponent);
const progress = shallowRef(null);
const report = shallowRef(null);
const positions = ['大营', '中军', '前锋'];
const heroName = unit => regularHeroes.find(hero => hero.id === Number(unit.id))?.name;
const pairName = build => build.heros[heroIndex.value].equipskill.map(id => skills.get(Number(id))?.name || '空槽').join(' + ');
const preview = computed(() => {
    if (!ctx.build || managing.value) return {};
    if (!current.value) return { error: '请先在战法池中新建子集合' };
    if (!ctx.opponents.length) return { error: '请先添加与本构筑武将或速度不同的环境队伍' };
    try {
        return prepareSkillPairEvaluation({ ...ctx, heroIndex: heroIndex.value,
            skillIds: current.value.ids, battlesPerOpponent: count.value });
    } catch (error) { return { error: error.message }; }
});
const ranking = computed(() => rankSkillPairs(report.value?.candidates ?? [], metric.value));
watch([heroIndex, current, count], () => { report.value = null; message.value = ''; });
let controller;
async function run() {
    if (!preview.value.pairCount || progress.value) return;
    controller = new AbortController();
    message.value = '';
    report.value = null;
    try {
        report.value = await runEvaluation(preview.value.createPlan(), {
            workerCount: ctx.workerCount, signal: controller.signal, keepPartial: true,
            onProgress: (done, total) => { progress.value = { done, total }; }
        });
    } catch (error) { message.value = error.name === 'AbortError' ? '已取消研判' : error.message; }
    finally { progress.value = null; controller = null; }
}
function savePair(build) {
    const title = window.prompt('另存到我的构筑', (ctx.name + ' · ' + pairName(build)).slice(0, 60));
    if (title == null) return;
    try {
        props.saveBuild(title, build);
        message.value = '已另存「' + title.trim() + '」';
    } catch (error) { message.value = error.message; }
}
function close() {
    if (managing.value && !discard()) return;
    if (managing.value && ctx.build) {
        edit(current.value || sets.value[0]);
        managing.value = false;
        return;
    }
    if (!progress.value || window.confirm('关闭将取消当前研判，继续？')) emit('close');
}
onMounted(() => {
    dialog.value.showModal();
    try {
        sets.value = parseSets(localStorage.getItem(storageKey) || '[]');
        edit(sets.value[0]);
    } catch (error) { message.value = '战法池读取失败，' + error.message; }
});
onBeforeUnmount(() => controller?.abort());
</script>

<template>
<Teleport to="body">
<dialog ref="dialog" aria-labelledby="pool-title" @cancel.prevent="close">
    <header>
        <h2 id="pool-title">{{ managing ? '战法池' : '武将战法研判' }}</h2>
        <button @click="close">{{ managing && ctx.build ? '返回研判' : '关闭' }}</button>
    </header>
    <section v-if="managing">
        <div class="line">
            <button class="primary" @click="discard() && edit()">＋ 新建子集合</button>
            <button @click="$refs.file.click()">导入</button>
            <input ref="file" hidden type="file" accept=".json" @change="importSets">
            <button :disabled="!sets.length" @click="emit('download', JSON.stringify(sets, null, 2), '战法池.json')">导出战法池</button>
        </div>
        <nav v-if="sets.length" class="line">
            <button v-for="set in sets" :key="set.name" :aria-pressed="selected === set.name"
                @click="discard() && edit(set)">{{ set.name }} · {{ set.ids.length }}</button>
        </nav>
        <div class="line">
            <input v-model="name" maxlength="40" placeholder="子集合名称" aria-label="子集合名称">
            <strong>已选 {{ ids.length }} 个</strong>
            <button class="primary" @click="save">保存子集合</button>
            <button v-if="current" class="danger" @click="remove">删除</button>
        </div>
        <div class="line">
            <input v-model="query" type="search" placeholder="战法名 / 拼音首字母">
            <select v-model="category" aria-label="战法类型">
                <option value="">全部类型</option>
                <option v-for="n in 4" :key="n" :value="n">{{ types[n] }}</option>
            </select>
            <label><input v-model="selectedOnly" type="checkbox"> 只看已选</label>
            <button @click="ids = [...new Set([...ids, ...visible])]">全选筛选结果</button>
            <button @click="ids = ids.filter(id => !visible.includes(id))">取消筛选结果勾选</button>
        </div>
        <p v-if="message" role="status">{{ message }}</p>
        <div class="catalog">
            <p v-if="!visible.length">没有匹配的战法</p>
            <div v-for="group in filtered" :key="group.type">
                <h3>{{ types[group.type] }} · {{ group.skills.length }}</h3>
                <div class="grid">
                    <label v-for="skill in group.skills" :key="skill.id" :title="skill.desc" :class="{active: ids.includes(skill.id)}">
                        <input type="checkbox" v-model="ids" :value="skill.id">
                        <b>{{ skill.level }}</b> {{ skill.name }}
                    </label>
                </div>
            </div>
        </div>
    </section>
    <section v-else>
        <h3>{{ ctx.name }} · {{ ctx.ownCamp === 'blue' ? '攻方' : '守方' }}</h3>
        <fieldset :disabled="!!progress" class="line">
            <label>武将
                <select v-model="heroIndex">
                    <option v-for="(unit,i) in ctx.build.heros" :key="i" :value="i">{{ positions[i] }} · {{ heroName(unit) }}</option>
                </select>
            </label>
            <label>子集合
                <select v-model="selected">
                    <option v-if="!sets.length" value="">暂无子集合</option>
                    <option v-for="set in sets" :key="set.name" :value="set.name">{{ set.name }} · {{ set.ids.length }} 个</option>
                </select>
            </label>
            <button @click="edit(current); managing = true">管理战法池</button>
            <label>每队场数 <input v-model.number="count" type="number" min="1" step="1"></label>
        </fieldset>
        <div class="line">
            <label>测评指标
                <select v-model="metric">
                    <option v-for="(label,key) in BATTLE_METRICS" :key="key" :value="key">{{ label }}</option>
                </select>
            </label>
            <span>原搭配 · {{ pairName(ctx.build) }}</span>
            <strong v-if="report?.baseline">{{ scoreLabel(report.baseline[metric]) }}</strong>
        </div>
        <p>按勾选顺序装配，每对只测一次。排除兵种不符、已被队友或自带战法占用以及互斥的组合。</p>
        <p v-if="ctx.excluded">已过滤 {{ ctx.excluded }} 支武将及速度相同的环境队伍。</p>
        <div class="line">
            <span v-if="preview.error">{{ preview.error }}</span>
            <span v-else>{{ preview.pairCount }} 个组合 · {{ ctx.opponents.length }} 支环境队伍 · 含原搭配共 {{ preview.total.toLocaleString() }} 场</span>
            <button v-if="progress" @click="controller.abort()">中止并查看结果</button>
            <button v-else class="primary" :disabled="!preview.pairCount" @click="run">{{ report ? '重新研判' : '开始研判' }}</button>
        </div>
        <div v-if="progress" class="line" role="status">
            <progress :value="progress.done" :max="progress.total"></progress>
            {{ progress.done.toLocaleString() }} / {{ progress.total.toLocaleString() }}
        </div>
        <p v-if="message" role="status">{{ message }}</p>
        <InterruptedResults v-if="report?.interruption" label="武将战法研判" :report="report"
            :sample-name="sample => pairName(sample.build)" />
        <template v-if="report?.candidates?.length">
            <p v-if="report.interruption">以下仅对已测完的 {{ report.candidates.length }} 个组合排名。</p>
            <h3>推荐搭配 · 按环境权重汇总伤亡后计算{{ BATTLE_METRICS[metric] }}，取前 10 名</h3>
            <p v-if="ranking.length < 10">有 {{ ranking.length }} 个组合可计算该指标。</p>
            <div v-if="ranking.length" class="results">
                <table>
                    <thead><tr><th>排名</th><th>战法搭配</th>
                        <th v-for="(label,key) in BATTLE_METRICS" :key="key" :class="{gold:key === metric}">{{ label }}</th><th>构筑</th>
                    </tr></thead>
                    <tbody><tr v-for="(row,i) in ranking" :key="pairName(row.build)">
                        <td>{{ i+1 }}</td><td>{{ pairName(row.build) }}</td>
                        <td v-for="(_,key) in BATTLE_METRICS" :key="key" :class="{gold:key === metric}">{{ scoreLabel(row.metrics[key]) }}</td>
                        <td><button @click="savePair(row.build)">另存</button></td>
                    </tr></tbody>
                </table>
            </div>
        </template>
    </section>
</dialog>
</Teleport>
</template>

<style scoped>
dialog { margin:auto; padding:0; width:min(900px,95vw); max-height:92dvh; background:#20252c; color:#efe9dd; border:1px solid #89734e; border-radius:10px; font:15px/1.5 system-ui,sans-serif; color-scheme:dark; }
dialog::backdrop { background:#080b11bc; }
header,.line { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
header { position:sticky; top:0; z-index:1; justify-content:space-between; border-bottom:1px solid #5f5542; background:#292d33; padding:12px 18px; }
section { padding:6px 18px 18px; }
h2,h3,p,.line { margin:10px 0; }
h2 { font-size:20px; margin:0; }
h3 { font-size:16px; }
h2,h3,strong,b,.gold,[role=status] { color:#f0ce8e; }
p { color:#c3c8cc; font-size:14px; }
fieldset { padding:0; border:0; min-width:0; }
button,select,input:not([type=checkbox]) { font:inherit; color:inherit; background:#303841; padding:6px 10px; border:1px solid #59616a; border-radius:5px; max-width:100%; }
button,label,select { cursor:pointer; }
input[type=number] { width:85px; }
select { max-width:min(240px,65vw); }
input[type=checkbox],progress { accent-color:#eac17a; }
button:hover:not(:disabled),button[aria-pressed=true],.grid label.active { background:#4c4131; border-color:#d7b272; }
button.primary { background:#edca8a; color:#251d12; font-weight:bold; }
button.primary:hover:not(:disabled) { background:#ffdea5; }
button.danger { color:#ffad99; }
button:disabled { opacity:.5; cursor:default; }
nav,.catalog,.results { overflow:auto; }
nav { max-height:110px; }
.catalog { max-height:50dvh; border-top:1px solid #525862; }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:6px; }
.grid label { display:flex; align-items:center; gap:6px; padding:8px; border-radius:5px; background:#2a3039; border:1px solid transparent; }
table { width:100%; white-space:nowrap; text-align:left; font-variant-numeric:tabular-nums; border-collapse:collapse; }
th,td { padding:6px 9px; border-bottom:1px solid #424851; }
th { background:#303841; }
progress { flex:1; }
</style>
