<script setup>
import { computed, ref, watch } from 'vue';
import Icon from '../components/Icon.vue';
import { normalTeam } from '../battleTeams';
import { rosterName } from '../teamLibrary';
import Lineup from './Lineup.vue';
import Landscape from './Landscape.vue';

const props = defineProps({ library: Object, step: Number, selected: Object });
const emit = defineEmits(['edit', 'select', 'go']);
const {
    presets, importInput, importBuilds, exportBuilds, removeBuild, renameBuild, presetMessage, copyBuildToEnvironment,
    environmentTeams, environmentMessage, environmentImportInput, importSeasonTeams, importEnvironmentTeams,
    environmentWeight, environmentName, environmentSource, addEnvironmentTeam, renameEnvironmentTeam,
    selectedEnvironmentIds, toggleAllEnvironmentTeams, removeEnvironmentTeams, setEnvironmentWeight,
    copyEnvironmentToBuilds, exportEnvironmentTeams
} = props.library;
const seasons = [
    { month: 'december', name: '星团12月环境', count: 20 },
    { month: 'september', name: '星团9月赛季环境', count: 10 }
].map(season => {
    const data = import.meta.env.OFFLINE_SEASONS?.[season.month];
    const url = data ? `data:application/json;charset=utf-8,${encodeURIComponent(data)}`
        : `${import.meta.env.BASE_URL}environments/xingtuan-${season.month}.json`;
    return { ...season, data, url };
});
const importing = ref(false);
const sourceCamp = ref('blue');
const query = ref('');
const visible = computed(() => environmentTeams.value.filter(entry =>
    (entry.name + rosterName(entry.build.heros)).toLowerCase().includes(query.value.trim().toLowerCase())));
// 搜索或重命名后，批量操作只保留当前仍能看到的队伍。
watch(visible, entries => {
    const ids = new Set(entries.map(entry => entry.id));
    for (const id of selectedEnvironmentIds.value) {
        if (!ids.has(id)) selectedEnvironmentIds.value.delete(id);
    }
});
async function importSeason(season) {
    importing.value = true;
    environmentMessage.value = `正在导入${season.name}…`;
    try {
        let data = season.data;
        if (!data) {
            const response = await fetch(season.url);
            if (!response.ok) throw new Error(`读取失败（HTTP ${response.status}）`);
            data = await response.text();
        }
        environmentMessage.value = season.name + ' · ' + importSeasonTeams(data);
    } catch (error) {
        environmentMessage.value = `导入失败：${error.message}`;
    } finally {
        importing.value = false;
    }
}
function copy(entry) {
    const saved = copyEnvironmentToBuilds(entry);
    if (saved) emit('select', saved);
}
async function importMine(event) {
    const items = await importBuilds(event);
    if (items?.length) emit('select', items[0]);
}
function rename(item, save) {
    const name = window.prompt('请输入新名称', item.name)?.trim();
    if (!name || name === item.name) return;
    if (name.length > 60) { window.alert('名称最多 60 字'); return; }
    item.name = name;
    save(item);
}
</script>

<template>
    <template v-if="step === 1">
        <div class="season-grid">
            <section class="season" v-for="season in seasons" :key="season.month" :class="season.month">
                <Landscape :autumn="season.month === 'september'" />
                <small>赛季环境　/　{{ season.count }} 支队伍</small>
                <h2>{{ season.name }}</h2>
                <div>
                    <button class="line-button" :disabled="importing" @click="importSeason(season)">直接导入<Icon name="arrow" /></button>
                    <a :href="season.url" :download="season.name + '.json'"><Icon name="download" /> 下载</a>
                </div>
            </section>
            <button class="file-drop" @click="environmentImportInput.click()">
                <Icon name="upload" /><b>导入本地环境</b><small>选择 JSON 文件 · 最大 2 MB</small>
            </button>
            <input ref="environmentImportInput" type="file" hidden accept=".json,application/json"
                aria-label="选择环境构筑 JSON" @change="importEnvironmentTeams">
        </div>
    </template>
    <section v-else class="panel">
        <div class="section-title">
            <h2>我的构筑 <small>{{ presets.length }} 套</small></h2>
            <button class="text-link" @click="importInput.click()"><Icon name="upload" /> 导入构筑</button>
            <button class="text-link" :disabled="!presets.length" @click="exportBuilds">导出全部</button>
            <input ref="importInput" type="file" hidden accept=".json,application/json" aria-label="选择构筑 JSON" @change="importMine">
            <button class="line-button" @click="emit('edit', null, false, 'blue')"><Icon name="plus" />用攻方新建</button>
            <button class="line-button" @click="emit('edit', null, false, 'red')">用守方新建</button>
        </div>
        <p role="status" v-if="presetMessage" class="notice">{{ presetMessage }}</p>
        <div v-if="selected" class="chosen">
            <div class="section-title">
                <strong>{{ selected.name }}</strong>
                <button class="text-link" @click="emit('edit', selected)"><Icon name="pen" /> 编辑构筑</button>
                <button class="text-link" @click="emit('go', 3)">测这支队伍 <Icon name="arrow" /></button>
            </div>
            <Lineup :build="selected.build" />
        </div>
        <div v-for="item in presets" :key="item.id" class="library-row">
            <button class="pick" :aria-pressed="selected?.id === item.id" @click="emit('select', item)">
                <span class="radio"></span><span>{{ item.name }}<small>{{ rosterName(item.build.heros) }}</small></span>
            </button>
            <button class="text-link" @click="emit('edit', item)">编辑</button>
            <button class="text-link" @click="rename(item, renameBuild)">重命名</button>
            <button class="text-link" @click="copyBuildToEnvironment(item)">加入环境队伍</button>
            <button class="remove" @click="removeBuild(item)">删除</button>
        </div>
        <p v-if="!presets.length" class="empty">还没有构筑。可以直接从下方环境队伍复制一支，再按自己的情况调整。</p>
    </section>

    <section class="panel">
        <div class="section-title">
            <h2>环境队伍 <small>{{ environmentTeams.length }} 支</small></h2>
            <input v-if="environmentTeams.length" type="search" v-model="query" placeholder="搜索队伍或武将" aria-label="搜索队伍或武将">
            <button v-if="step === 1" class="text-link" :disabled="!environmentTeams.length" @click="exportEnvironmentTeams">
                <Icon name="download" /> 导出环境
            </button>
            <button v-else class="text-link" @click="emit('go', 1)">导入或管理环境</button>
        </div>
        <p v-if="environmentMessage && (step === 1 || !presets.length)" class="notice" role="status">{{ environmentMessage }}</p>
        <details class="manual" v-if="step === 1">
            <summary>手动添加队伍</summary>
            <div>
                <input v-model="environmentName" maxlength="60" placeholder="环境队伍名称" aria-label="环境队伍名称">
                <select v-model="environmentSource" aria-label="队伍来源">
                    <option value="current">模拟对战阵容</option>
                    <option v-for="item in presets" :key="item.id" :value="item.id">{{ item.name }}</option>
                </select>
                <select v-if="environmentSource === 'current'" v-model="sourceCamp" aria-label="阵容位置">
                    <option value="blue">攻方</option><option value="red">守方</option>
                </select>
                <label>权重 <input type="number" v-model.number="environmentWeight" min="1" max="100"></label>
                <button class="line-button" @click="addEnvironmentTeam(normalTeam[sourceCamp])">添加队伍</button>
            </div>
        </details>
        <template v-if="environmentTeams.length">
            <div class="selection" v-if="step === 1">
                <label><input type="checkbox" :disabled="!visible.length" :checked="visible.length > 0 && selectedEnvironmentIds.size === visible.length"
                    :indeterminate="selectedEnvironmentIds.size > 0 && selectedEnvironmentIds.size < visible.length"
                    @change="toggleAllEnvironmentTeams($event.target.checked, visible)">{{ query.trim() ? '全选搜索结果' : '全选队伍' }}</label>
                <button class="remove" :disabled="!selectedEnvironmentIds.size" @click="removeEnvironmentTeams()">删除所选（{{ selectedEnvironmentIds.size }}）</button>
                <small>权重 1–100，搜索和勾选不影响测评范围</small>
            </div>
            <div class="library-row" v-for="entry in visible" :key="entry.id">
                <input type="checkbox" v-if="step === 1" :value="entry.id" v-model="selectedEnvironmentIds" :aria-label="'选择' + entry.name">
                <Lineup compact :build="entry.build" />
                <div class="identity">{{ entry.name }}<small>{{ rosterName(entry.build.heros) }}</small></div>
                <template v-if="step === 1">
                    <label>权重 <input type="number" min="1" max="100" :value="entry.weight" :aria-label="entry.name + '权重'" @change="setEnvironmentWeight(entry, $event)"></label>
                    <button class="text-link" @click="emit('edit', entry, true)">编辑</button>
                    <button class="text-link" @click="rename(entry, renameEnvironmentTeam)">重命名</button>
                    <button class="remove" @click="removeEnvironmentTeams(new Set([entry.id]))">删除</button>
                </template>
                <button class="line-button" @click="copy(entry)"><Icon name="plus" />加入我的构筑</button>
            </div>
            <p v-if="!visible.length" class="empty">没有找到匹配的队伍，请换个关键词。</p>
        </template>
        <p class="empty" v-else>还没有环境队伍。{{ step === 1 ? '首次使用，建议从上方选择一个赛季直接导入。' : '请先在第 1 步导入环境。' }}</p>
    </section>
</template>
