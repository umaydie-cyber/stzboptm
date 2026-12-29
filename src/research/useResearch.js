import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { validateEvaluationBuild } from '../buildPresets';
import { EVALUATION_LABELS, prepareBuildEvaluation } from '../battle/buildEvaluation';
import { sameRosterAndSpeed } from '../battle/environmentScore';
import { DEFAULT_EVALUATION_METRIC } from '../battle/statistics';
import { runEvaluation } from '../battle/runEvaluation';
import { rosterName } from '../teamLibrary';
import { summarizeReplacements } from './recommendations';

export function useResearch(library, workerCount) {
    const { presets, environmentTeams, environmentSnapshot, heroPool, savePreset } = library;
    const selectedId = ref(presets.value[0]?.id);
    const selected = computed(() => presets.value.find(item => item.id === selectedId.value));
    const step = ref(1);
    const camp = ref('blue');
    const metric = ref(DEFAULT_EVALUATION_METRIC);
    const battles = ref(10);
    const reports = shallowRef({});
    const progress = shallowRef(null);
    const message = ref('');
    let controller;

    const cancel = () => controller?.abort();
    const discard = () => controller?.abort('discard');
    onScopeDispose(discard);
    watch([() => selected.value?.build, selectedId, environmentTeams, camp, metric, battles], () => {
        discard();
        reports.value = {};
        message.value = '';
        if (!selected.value && step.value > 2) step.value = 2;
    }, { deep: true });
    watch(heroPool, () => {
        if (progress.value?.type === 'hero') discard();
        reports.value = { ...reports.value, hero: undefined };
    }, { deep: true });

    function context() {
        if (!selected.value) throw new Error('请先在第 2 步选择构筑。');
        if (!Number.isSafeInteger(battles.value) || battles.value < 1) throw new Error('每队场数须为正整数。');
        const build = validateEvaluationBuild(selected.value.build);
        const all = environmentSnapshot();
        if (!all.length) throw new Error('请先在第 1 步导入环境。');
        const opponents = all.filter(entry => !sameRosterAndSpeed(build, entry.build));
        if (!opponents.length) throw new Error('所有对手与当前构筑的武将和速度相同。请在第 1 步添加其他队伍。');
        return {
            name: selected.value.name, build, opponents, excluded: all.length - opponents.length,
            metric: metric.value, battlesPerOpponent: battles.value, workerCount: workerCount.value,
            ownCamp: camp.value, openingMode: false, includeEmptyTreasures: true, preserveSkills: true,
            heroPool: JSON.parse(JSON.stringify(heroPool.value))
        };
    }

    async function run(type) {
        if (controller) return;
        const request = new AbortController();
        controller = request;
        message.value = '';
        try {
            const payload = context();
            const finalStage = ['final', 'army', 'treasure'].includes(type);
            const baselineKey = finalStage ? 'finalEnvironment' : 'environment';
            const baseline = reports.value[baselineKey];
            let referenceMetrics = baseline?.interruption ? undefined : baseline?.overall;
            const queue = type === 'final' ? ['environment', 'army', 'treasure'] : [type];
            if (finalStage && !referenceMetrics && type !== 'final') queue.unshift('environment');
            // 定稿重新测原队时，先前的兵种、宝物成绩不能混入这一轮。
            const results = finalStage && queue.includes('environment') ? { army: undefined, treasure: undefined } : {};
            for (const [index, key] of queue.entries()) {
                const evaluation = key === 'environment' ? null : key;
                const plan = prepareBuildEvaluation({ ...payload, evaluation, referenceMetrics });
                let lastUpdate = 0;
                const result = await runEvaluation(plan, {
                    workerCount: payload.workerCount, signal: request.signal, keepPartial: true,
                    onProgress(completed, total) {
                        const now = performance.now();
                        if (completed && completed < total && now - lastUpdate < 100) return;
                        lastUpdate = now;
                        progress.value = {
                            type: key, title: EVALUATION_LABELS[key] || '环境评分', completed, total,
                            stage: queue.length > 1 ? `${index + 1} / ${queue.length}` : ''
                        };
                    }
                });
                if (request.signal.reason === 'discard') return;
                if (result.interruption?.completed === 0) {
                    message.value = `${EVALUATION_LABELS[key] || '环境评分'} · ${result.interruption.reason} 尚未收到第一场成绩。`;
                    results[evaluation || baselineKey] = undefined;
                    break;
                }
                if (evaluation) {
                    results[key] = summarizeReplacements(result, plan.getBuild);
                } else {
                    results[baselineKey] = result;
                    referenceMetrics = result.overall;
                }
                if (result.interruption) break;
            }
            reports.value = { ...reports.value, ...results };
        } catch (error) {
            if (error.name !== 'AbortError') message.value = error.message;
        } finally {
            controller = undefined;
            progress.value = null;
        }
    }

    function adopt(suggestion) {
        const name = `${rosterName(suggestion.build.heros, '／')} · ${suggestion.after}`.slice(0, 60);
        return savePreset(name, suggestion.build);
    }
    return { selectedId, selected, step, camp, metric, battles, reports, progress, message, context, run, cancel, adopt };
}
