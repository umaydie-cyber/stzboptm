<script setup>
import { ref, watch } from 'vue';
import { MAX_EVALUATION_WORKERS } from './battle/buildEvaluation';
import BattleMode from './components/BattleMode.vue';
import ResearchMode from './research/ResearchMode.vue';
import Icon from './components/Icon.vue';

const modes = [
    { key: 'battle', name: '模拟对战', icon: 'battle' },
    { key: 'research', name: '队伍研发', icon: 'scroll' },
    { key: 'opening', name: '开荒模式', icon: 'mountain' }
];
const MODE_STORAGE_KEY = 'stzboptm.lastMode.v1';
const mode = ref('battle');
try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    if (modes.some(item => item.key === saved)) mode.value = saved;
} catch {
    // 浏览器禁用本地存储时，使用默认模式。
}
const workspace = ref(null);
const settings = ref(null);
function switchMode(next) {
    settings.value.open = false;
    if (next === mode.value) return;
    mode.value = next;
    try {
        localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
        // 无法保存偏好时，仍可在本次访问中切换模式。
    }
    window.scrollTo(0, 0);
}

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
</script>

<template>
    <header class="masthead">
        <div class="mast-inner">
            <div class="brand"><Icon name="crest" />率土推演</div>
            <nav aria-label="模式切换">
                <button v-for="item in modes" :key="item.key" :aria-current="item.key === mode ? 'page' : undefined"
                    @click="switchMode(item.key)"><Icon :name="item.icon" />{{ item.name }}</button>
            </nav>
            <div class="tools">
                <button @click="workspace.openHeroPool()"><Icon name="users" />武将池</button>
                <button @click="workspace.openSkillPool()"><Icon name="book" />战法池</button>
                <details ref="settings" @keydown.esc="settings.open = false"
                    @focusout="!$event.currentTarget.contains($event.relatedTarget) && (settings.open = false)">
                    <summary aria-label="模拟设置" title="模拟设置"><Icon name="settings" /></summary>
                    <label>并行线程
                        <select v-model="evaluationWorkerCount">
                            <option v-for="n in MAX_EVALUATION_WORKERS" :key="n" :value="n">{{ n }}</option>
                        </select>
                        <small>用于战斗模拟和队伍测评</small>
                    </label>
                </details>
            </div>
        </div>
    </header>
    <KeepAlive>
        <component :is="mode === 'research' ? ResearchMode : BattleMode" :key="mode" ref="workspace"
            :early-game-mode="mode === 'opening'" v-model:worker-count="evaluationWorkerCount" />
    </KeepAlive>
</template>
