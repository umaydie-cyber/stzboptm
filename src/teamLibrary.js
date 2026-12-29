import { ref, computed, watch } from 'vue';
import { PRESET_STORAGE_KEY, EARLY_GAME_PRESET_STORAGE_KEY, ENVIRONMENT_STORAGE_KEY, EARLY_GAME_ENVIRONMENT_STORAGE_KEY, validateBuild, validateEvaluationBuild, parseBuildPresets, serializeBuildPresets, validateEnvironmentWeight, refreshSeasonPoints, parseEnvironmentTeams, serializeEnvironmentTeams, parseHeroPool, serializeHeroPool } from './buildPresets';
import { HERO_POOL_STORAGE_KEY } from './heroPool';
import { __HEROS__ } from './battle/heros';
import { defaultEarlyGameEnvironment, landEnvironments, guardLineupsByKey } from './landEnvironments';

const HEROS = Object.fromEntries(__HEROS__.map(hero => [hero.id, hero]));
export const rosterName = (heros, separator = ' · ') => heros.map(({ id }) => HEROS[id]?.name || '未知武将').join(separator);
// 从手机通过局域网 HTTP 打开时，浏览器可能不提供 randomUUID。
const newEntryId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');

// 各模式共享已保存的数据，草稿、文件输入和操作提示由各自的页面持有。
const buildPresets = ref({});
const environments = ref({});
const heroPool = ref({});
const heroPoolMessage = ref('');
try {
    const stored = localStorage.getItem(HERO_POOL_STORAGE_KEY);
    if (stored) heroPool.value = parseHeroPool(stored, { allowLegacy: true });
} catch (error) {
    heroPoolMessage.value = `读取武将池失败：${error.message}`;
}
const saveHeroPool = pool => {
    localStorage.setItem(HERO_POOL_STORAGE_KEY, serializeHeroPool(pool));
    heroPool.value = pool;
};
const presetReadErrors = {};
const loadPresets = key => {
    try {
        const stored = localStorage.getItem(key);
        if (stored) return parseBuildPresets(stored, { repairZhenjiConflict: true })
            .map(item => ({ ...item, id: item.id || newEntryId() }));
    } catch (error) {
        presetReadErrors[key] = `读取本地构筑失败：${error.message}`;
    }
    return [];
};
const environmentReadErrors = {};
const writeEnvironment = (key, teams) => {
    const builtInCount = guardLineupsByKey[key]?.length;
    localStorage.setItem(key, serializeEnvironmentTeams(teams, builtInCount));
};
const loadEnvironment = (key, fallback) => {
    let teams;
    let builtInCount;
    let updated = false;
    try {
        const stored = localStorage.getItem(key);
        if (!stored) return fallback;
        teams = parseEnvironmentTeams(stored, { repairZhenjiConflict: true })
            .map(item => ({ ...item, id: item.id || newEntryId() }));
        if (guardLineupsByKey[key]) {
            builtInCount = JSON.parse(stored).builtInCount ?? (key === EARLY_GAME_ENVIRONMENT_STORAGE_KEY ? 1 : 0);
        }
        if (key === EARLY_GAME_ENVIRONMENT_STORAGE_KEY) {
            for (const [index, team] of fallback.entries()) {
                const saved = teams.find(entry => entry.id === team.id);
                if (!saved) continue;
                if (saved.name === `五级地守军 ${index + 1}` || saved.name === rosterName(saved.build.heros)) {
                    saved.name = rosterName(saved.build.heros, '·');
                    updated = true;
                }
            }
        }
    } catch (error) {
        environmentReadErrors[key] = `读取环境队伍失败：${error.message}`;
        return fallback;
    }
    if (Number.isInteger(builtInCount) && builtInCount >= 0 && builtInCount < fallback.length) {
        teams.push(...fallback.slice(builtInCount).filter(entry => !teams.some(saved => saved.id === entry.id)));
        updated = true;
    }
    if (updated) {
        try {
            writeEnvironment(key, teams);
        } catch (error) {
            environmentReadErrors[key] = `保存环境队伍更新失败：${error.message}`;
        }
    }
    return teams;
};
export function downloadJson(text, filename) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useTeamLibrary(earlyGameMode, team, camp, onSaved) {
    const presetName = ref('');
    const presetMessage = ref('');
    const importInput = ref(null);
    const environmentName = ref('');
    const environmentWeight = ref(50);
    const environmentSource = ref('current');
    const environmentMessage = ref('');
    const environmentImportInput = ref(null);
    const heroPoolImportInput = ref(null);
    const importHeroPool = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > 2_000_000) { heroPoolMessage.value = 'JSON 文件不能超过 2 MB'; return; }
        try {
            const imported = parseHeroPool(await file.text());
            saveHeroPool({ ...heroPool.value, ...imported });
            heroPoolMessage.value = `已导入 ${Object.keys(imported).length} 个武将配置，并保存到此浏览器`;
        } catch (error) { heroPoolMessage.value = `导入失败：${error.message}`; }
    };
    const exportHeroPool = () => {
        downloadJson(serializeHeroPool(heroPool.value), '武将池.json');
        heroPoolMessage.value = `已导出 ${Object.keys(heroPool.value).length} 个武将配置`;
    };

    const presetKey = earlyGameMode ? EARLY_GAME_PRESET_STORAGE_KEY : PRESET_STORAGE_KEY;
    buildPresets.value[presetKey] ??= loadPresets(presetKey);
    const presets = computed(() => buildPresets.value[presetKey]);
    presetMessage.value = presetReadErrors[presetKey] ?? '';

    if (earlyGameMode) {
        for (const { level, key, lineups } of landEnvironments) {
            environments.value[key] ??= loadEnvironment(key, defaultEarlyGameEnvironment(lineups, level));
        }
    } else {
        environments.value[ENVIRONMENT_STORAGE_KEY] ??= loadEnvironment(ENVIRONMENT_STORAGE_KEY, []);
    }
    const environmentLandLevel = ref(5);
    const selectedLandEnvironment = computed(() => landEnvironments.find(({ level }) => level === environmentLandLevel.value));
    const environmentKey = computed(() => earlyGameMode ? selectedLandEnvironment.value.key : ENVIRONMENT_STORAGE_KEY);
    const environmentTeams = computed(() => environments.value[environmentKey.value]);
    const selectedEnvironmentIds = ref(new Set());
    const toggleAllEnvironmentTeams = (checked, entries = environmentTeams.value) => {
        selectedEnvironmentIds.value = new Set(checked ? entries.map(entry => entry.id) : []);
    };
    watch(environmentKey, key => {
        selectedEnvironmentIds.value.clear();
        environmentMessage.value = environmentReadErrors[key] ?? '';
    }, { immediate: true });
    const persistPresets = (key = presetKey) => {
        try {
            localStorage.setItem(key, serializeBuildPresets(buildPresets.value[key]));
            return true;
        } catch (error) {
            if (presetKey === key) presetMessage.value = `保存失败：${error.message}`;
            return false;
        }
    };
    const saveCurrentBuild = () => {
        try {
            savePreset(presetName.value, team.value[camp.value]);
            presetName.value = '';
        } catch (error) { presetMessage.value = error.message; }
    };
    const loadBuild = preset => {
        team.value[camp.value] = validateBuild(preset.build);
        onSaved?.();
        presetMessage.value = `已将「${preset.name}」载入${camp.value === 'blue' ? '攻方' : '守方'}，可继续编辑武将、战法和宝物`;
    };
    const updateBuild = preset => {
        try {
            const old = preset.build;
            preset.build = validateBuild(team.value[camp.value]);
            if (persistPresets()) { presetMessage.value = `已更新「${preset.name}」`; return true; }
            else preset.build = old;
        } catch (error) { presetMessage.value = error.message; }
    };
    const renameBuild = preset => {
        const name = preset.name.trim();
        if (!name || name.length > 60) { presetMessage.value = '请输入 1 至 60 字的构筑名称'; return; }
        preset.name = name;
        if (persistPresets()) presetMessage.value = `已重命名为「${name}」`;
    };
    const removeBuild = preset => {
        if (!window.confirm(`删除构筑「${preset.name}」？`)) return;
        const index = presets.value.indexOf(preset);
        presets.value.splice(index, 1);
        if (persistPresets()) presetMessage.value = `已删除「${preset.name}」`;
        else presets.value.splice(index, 0, preset);
    };
    const exportBuilds = () => {
        try {
            const items = presets.value.map(preset => ({ ...preset, build: validateEvaluationBuild(preset.build) }));
            downloadJson(serializeBuildPresets(items), '我的构筑.json');
            presetMessage.value = `已导出 ${items.length} 套构筑`;
        } catch (error) { presetMessage.value = `导出失败：${error.message}`; }
    };
    const importBuilds = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > 2_000_000) { presetMessage.value = 'JSON 文件不能超过 2 MB'; return; }
        const key = presetKey;
        try {
            const imported = parseBuildPresets(await file.text());
            const previous = buildPresets.value[key];
            const known = new Set(previous.map(item => item.id));
            const added = imported.map(item => {
                const id = !item.id || known.has(item.id) ? newEntryId() : item.id;
                known.add(id);
                return { ...item, id };
            });
            buildPresets.value[key] = [...previous, ...added];
            if (!persistPresets(key)) buildPresets.value[key] = previous;
            else {
                presetMessage.value = `已导入 ${added.length} 套构筑`;
                return added;
            }
        } catch (error) {
            if (presetKey === key) presetMessage.value = `导入失败：${error.message}`;
        }
    };
    const persistEnvironment = (key = environmentKey.value) => {
        try {
            writeEnvironment(key, environments.value[key]);
            return true;
        } catch (error) {
            if (environmentKey.value === key) environmentMessage.value = `保存环境队伍失败：${error.message}`;
            return false;
        }
    };
    const exportEnvironmentTeams = () => {
        try {
            const teams = environmentTeams.value.map(entry => ({ ...entry, build: validateEvaluationBuild(entry.build) }));
            downloadJson(serializeEnvironmentTeams(teams), '环境构筑.json');
            environmentMessage.value = `已导出 ${teams.length} 支环境队伍`;
        } catch (error) { environmentMessage.value = `导出失败：${error.message}`; }
    };
    const importSeasonTeams = text => {
        const key = ENVIRONMENT_STORAGE_KEY;
        const previous = environments.value[key];
        const known = new Set(previous.map(team => team.id));
        const imported = parseEnvironmentTeams(text);
        const added = imported.filter(team => !known.has(team.id));
        const byId = new Map(imported.map(team => [team.id, team]));
        const next = previous.map(team => refreshSeasonPoints(team, byId.get(team.id)));
        const updated = next.filter((team, index) => team !== previous[index]).length;
        if (!added.length && !updated) return '队伍均已存在，无需重复导入';
        next.push(...added);
        writeEnvironment(key, next);
        environments.value[key] = next;
        const skipped = imported.length - added.length - updated;
        environmentMessage.value = `已导入 ${added.length} 支环境队伍` +
            (updated ? `，更新 ${updated} 支队伍的加点` : '') +
            (skipped ? `，跳过 ${skipped} 支已有队伍` : '');
        return environmentMessage.value;
    };
    const importEnvironmentTeams = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > 2_000_000) { environmentMessage.value = 'JSON 文件不能超过 2 MB'; return; }
        const key = environmentKey.value;
        try {
            const imported = parseEnvironmentTeams(await file.text());
            const previous = environments.value[key];
            const known = new Set(previous.map(item => item.id));
            const added = imported.map(item => {
                const id = !item.id || known.has(item.id) ? newEntryId() : item.id;
                known.add(id);
                return { ...item, id };
            });
            environments.value[key] = [...previous, ...added];
            if (!persistEnvironment(key)) environments.value[key] = previous;
            else if (environmentKey.value === key) environmentMessage.value = `已导入 ${added.length} 支环境队伍`;
        } catch (error) {
            if (environmentKey.value === key) environmentMessage.value = `导入失败：${error.message}`;
        }
    };
    const addEnvironmentTeam = (current = team.value[camp.value]) => {
        const name = environmentName.value.trim();
        if (!name || name.length > 60) { environmentMessage.value = '请输入 1 至 60 字的队伍名称'; return; }
        try {
            const source = environmentSource.value === 'current'
                ? current
                : presets.value.find(item => item.id === environmentSource.value)?.build;
            if (!source) throw new Error('所选构筑不存在');
            const entry = { id: newEntryId(), name, weight: validateEnvironmentWeight(environmentWeight.value), build: validateBuild(source) };
            environmentTeams.value.push(entry);
            if (persistEnvironment()) { environmentName.value = ''; environmentMessage.value = `已添加「${name}」`; }
            else environmentTeams.value.pop();
        } catch (error) { environmentMessage.value = error.message; }
    };
    const loadEnvironmentTeam = entry => {
        team.value[camp.value] = validateBuild(entry.build);
        onSaved?.();
        environmentMessage.value = `已将「${entry.name}」载入${camp.value === 'blue' ? '攻方' : '守方'}，编辑后可覆盖保存`;
    };
    const updateEnvironmentTeam = entry => {
        try {
            const old = entry.build;
            entry.build = validateBuild(team.value[camp.value]);
            if (persistEnvironment()) { environmentMessage.value = `已更新「${entry.name}」的队伍配置`; return true; }
            else entry.build = old;
        } catch (error) { environmentMessage.value = error.message; }
    };
    const renameEnvironmentTeam = entry => {
        const name = entry.name.trim();
        if (!name || name.length > 60) { environmentMessage.value = '请输入 1 至 60 字的队伍名称'; return; }
        entry.name = name;
        if (persistEnvironment()) environmentMessage.value = `已重命名为「${name}」`;
    };
    const setEnvironmentWeight = (entry, event) => {
        try {
            const weight = validateEnvironmentWeight(event.target.value);
            const old = entry.weight;
            entry.weight = weight;
            if (persistEnvironment()) environmentMessage.value = `「${entry.name}」权重已设为 ${weight}`;
            else entry.weight = old;
        } catch (error) { environmentMessage.value = error.message; }
        event.target.value = entry.weight;
    };
    const removeEnvironmentTeams = (ids = selectedEnvironmentIds.value) => {
        const key = environmentKey.value;
        const previous = environmentTeams.value;
        const targets = previous.filter(entry => ids.has(entry.id));
        if (!targets.length) return;
        const description = targets.length === 1 ? `「${targets[0].name}」` : `选中的 ${targets.length} 支环境队伍`;
        if (!window.confirm(`确定删除${description}？此操作无法撤销。`)) return;
        environments.value[key] = previous.filter(entry => !ids.has(entry.id));
        if (!persistEnvironment(key)) {
            environments.value[key] = previous;
            return;
        }
        for (const entry of targets) selectedEnvironmentIds.value.delete(entry.id);
        environmentMessage.value = `已删除${description}`;
    };
    const copyEnvironmentToBuilds = entry => {
        try {
            const saved = savePreset(entry.name, entry.build);
            environmentMessage.value = presetMessage.value = `已将「${entry.name}」加入我的构筑`;
            return saved;
        } catch (error) { environmentMessage.value = error.message; }
    };
    const copyBuildToEnvironment = preset => {
        try {
            const name = preset.name.trim();
            if (!name || name.length > 60) throw new Error('请先设置 1 至 60 字的构筑名称');
            const entry = {
                id: newEntryId(),
                name,
                weight: validateEnvironmentWeight(environmentWeight.value),
                build: validateBuild(preset.build)
            };
            environmentTeams.value.push(entry);
            if (persistEnvironment()) {
                presetMessage.value = `已将「${entry.name}」加入环境队伍，权重 ${entry.weight}`;
                environmentMessage.value = presetMessage.value;
            } else {
                environmentTeams.value.pop();
                presetMessage.value = environmentMessage.value;
            }
        } catch (error) { presetMessage.value = `加入环境队伍失败：${error.message}`; }
    };
    const environmentSnapshot = (
        entries = environmentTeams.value,
        city = earlyGameMode && selectedLandEnvironment.value.city
    ) => entries.map(entry => ({
        id: entry.id, name: entry.name, weight: validateEnvironmentWeight(entry.weight), build: validateEvaluationBuild(entry.build),
        city: Boolean(city)
    }));

    const savePreset = (name, build) => {
        name = name.trim();
        if (!name || name.length > 60) throw new Error('请输入 1 至 60 字的构筑名称');
        presets.value.push({ id: newEntryId(), name, build: validateBuild(build) });
        if (!persistPresets()) {
            presets.value.pop();
            throw new Error(presetMessage.value);
        }
        presetMessage.value = `已保存「${name}」`;
        return presets.value.at(-1);
    };

    return {
        presets, presetName, presetMessage, importInput, savePreset, saveCurrentBuild, loadBuild, updateBuild,
        renameBuild, removeBuild, exportBuilds, importBuilds, copyBuildToEnvironment,
        environments, environmentLandLevel, selectedLandEnvironment, environmentTeams, environmentName,
        environmentWeight, environmentSource, environmentMessage, environmentImportInput, selectedEnvironmentIds,
        toggleAllEnvironmentTeams, importSeasonTeams, exportEnvironmentTeams, importEnvironmentTeams,
        addEnvironmentTeam, loadEnvironmentTeam, updateEnvironmentTeam, renameEnvironmentTeam, setEnvironmentWeight,
        removeEnvironmentTeams, copyEnvironmentToBuilds, environmentSnapshot,
        heroPool, heroPoolImportInput, heroPoolMessage, saveHeroPool, importHeroPool, exportHeroPool
    };
}
