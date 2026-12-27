<script setup>
import { ref, toRefs, computed, shallowRef, watch } from 'vue'
import { __HEROS__, getHeroPortraitId, isPortraitCard, regularHeroes } from '../battle/heros';
import { __SKILLS__, conflictsWithAwakening, skillSupportsArmy, canEquipZhenjiCuifengSkill, hasZhenjiCuifengConflict } from '../battle/skills';
import { MAX_EQUIPPED_SKILL_LEVEL, getEquippedSkillLevel, isEquippedSkillLevel, keepEquippedSkillLevels, supportsEquippedSkillLevel } from '../battle/equippedSkillLevels';
import { filterSkillGroups } from '../skillSearch';
import { ARMY_OPTIONS, armyTypesForHero, effectiveArmy, withArmyChoice } from '../battle/armys';
import { BOW_TRAITS } from '../battle/bowTraits';
import { INFANTRY_TRAITS } from '../battle/infantryTraits';
import { CAVALRY_TRAITS } from '../battle/cavalryTraits';
import { keepTwoDecimal } from "../uilts"
import { PRESET_STORAGE_KEY, EARLY_GAME_PRESET_STORAGE_KEY, ENVIRONMENT_STORAGE_KEY, EARLY_GAME_ENVIRONMENT_STORAGE_KEY, LEVEL_FOUR_ENVIRONMENT_STORAGE_KEY, LEVEL_SIX_ENVIRONMENT_STORAGE_KEY, LEVEL_SEVEN_ENVIRONMENT_STORAGE_KEY, LEVEL_EIGHT_ENVIRONMENT_STORAGE_KEY, LEVEL_SEVEN_CITY_ENVIRONMENT_STORAGE_KEY, validateBuild, parseBuildPresets, serializeBuildPresets, validateEnvironmentWeight, refreshSeasonPoints, parseEnvironmentTeams, serializeEnvironmentTeams, parseHeroPool, serializeHeroPool } from '../buildPresets';
import { sameRosterAndSpeed } from '../battle/environmentScore';
import { bannerCavalryTitle, hasBannerCavalryTitle, hasSimaFamilyTitle, simaFamilyTitle, hasPeachGardenTitle, peachGardenTitle } from '../battle/teamTitles';
import { MAX_EVALUATION_WORKERS } from '../battle/buildEvaluation';
import BuildOptimization from './BuildOptimization.vue';
import SkillPool from './SkillPool.vue';
import OpeningPointEvaluation from './OpeningPointEvaluation.vue';
import TroopBadge from './TroopBadge.vue';
import { createHeroConfig, createLandGuardConfig, heroAttributePoints, HERO_ATTRIBUTES, HERO_POOL_STORAGE_KEY, DEFAULT_HERO_ARMS, DEFAULT_HERO_LEVEL, EARLY_GAME_HERO_LEVEL, earlyGameHeroArms } from '../heroPool';
import { DEFAULT_EVALUATION_METRIC, DEFAULT_OPENING_METRIC, evaluationMetrics } from '../battle/statistics';
import { treasureSpecs, treasureImageUrl, TREASURE_BASE_POINTS, TREASURE_MAX_POINTS, TREASURE_UPGRADE_POINTS, TREASURE_SECOND_UNLOCK_POINTS } from '../battle/treasures';

let SKILLS = {};
let SKILL_LIST = {1:[],2:[],3:[],4:[]};
__SKILLS__.forEach(e => {
    SKILLS[e.id] = e;
    if(e.study == true)SKILL_LIST[e.type].push(e);
});
// 定义 level 的排序顺序
const levelOrder = { "S": 1, "A": 2, "B": 3, "C": 4, "D": 5 };

// 对每个数组进行排序
for (let key in SKILL_LIST) {
    SKILL_LIST[key].sort((a, b) => levelOrder[a.level] - levelOrder[b.level]);
}
let HEROS = {};
__HEROS__.forEach(e => {
    HEROS[e.id] = e;
});

const props = defineProps(['show', 'team', 'workerCount', 'earlyGameMode']);
const emit = defineEmits(['update:show', 'update:team', 'update:workerCount', 'saved', 'score-environment']);

const { show, team } = toRefs(props);
const camp = ref('blue');
const normalBattleCount = ref(100);
const openingBattleCount = ref(1000);
const evaluationBattleCount = computed({
    get: () => props.earlyGameMode ? openingBattleCount.value : normalBattleCount.value,
    set: count => {
        const selection = props.earlyGameMode ? openingBattleCount : normalBattleCount;
        selection.value = count;
    }
});
const evaluationWorkerCount = computed({
    get: () => props.workerCount,
    set: count => emit('update:workerCount', count)
});
const normalMetric = ref(DEFAULT_EVALUATION_METRIC);
const openingMetric = ref(DEFAULT_OPENING_METRIC);
const metricLabels = computed(() => evaluationMetrics(props.earlyGameMode));
const evaluationMetric = computed({
    get: () => props.earlyGameMode ? openingMetric.value : normalMetric.value,
    set: key => {
        const selection = props.earlyGameMode ? openingMetric : normalMetric;
        selection.value = key;
    }
});
const presetName = ref('');
const presetMessage = ref('');
const presetEvaluation = ref({});
const importInput = ref(null);
const environmentName = ref('');
const environmentWeight = ref(50);
const environmentSource = ref('current');
const environmentMessage = ref('');
const environmentImportInput = ref(null);
const optimization = shallowRef(null);
const skillPoolContext = shallowRef(null);
const openSkillPool = () => { skillPoolContext.value = {}; };
const pointEvaluation = shallowRef(null);
const pointEvaluationError = ref('');
const heroPool = ref({});
const heroPoolImportInput = ref(null);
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
const presetReadErrors = {};
const loadPresets = key => {
    try {
        const stored = localStorage.getItem(key);
        if (stored) return parseBuildPresets(stored, { repairZhenjiConflict: true })
            .map(item => ({ ...item, id: item.id || crypto.randomUUID() }));
    } catch (error) {
        presetReadErrors[key] = `读取本地构筑失败：${error.message}`;
    }
    return [];
};
const buildPresets = ref({
    [PRESET_STORAGE_KEY]: loadPresets(PRESET_STORAGE_KEY),
    [EARLY_GAME_PRESET_STORAGE_KEY]: loadPresets(EARLY_GAME_PRESET_STORAGE_KEY)
});
const presetKey = computed(() => props.earlyGameMode ? EARLY_GAME_PRESET_STORAGE_KEY : PRESET_STORAGE_KEY);
const presets = computed(() => buildPresets.value[presetKey.value]);
watch(presetKey, key => {
    presetName.value = '';
    presetEvaluation.value = {};
    environmentSource.value = 'current';
    optimization.value = null;
    presetMessage.value = presetReadErrors[key] ?? '';
}, { immediate: true });
const earlyGameGuardLineups = [
    [1061, 1060, 1059],
    [1064, 1063, 1062],
    [1067, 1066, 1065],
    [1070, 1069, 1068],
    [1071, 1073, 1072],
    [1074, 1075, 1076],
    [1077, 1078, 1079],
    [1080, 1082, 1083],
    [1084, 1085, 1086],
    [1087, 1088, 1089],
    [1064, 1090, 1091],
    [1094, 1093, 1092],
    [{ id: 1071, equipskill: [1045, 0] }, 1096, 1095],
    [1099, 1098, 1097],
    [{ id: 1065, equipskill: [1205, 0] }, 1100, { id: 1068, equipskill: [1189, 0] }],
    [{ id: 1074, equipskill: [1045, 0] }, 1101, 1102]
];
const levelFourGuardLineups = [
    [1103, 1104, 1105],
    [1106, 1107, 1108],
    [1109, 1110, 1111],
    [1112, 1113, 1114],
    [1115, 1116, 1117],
    [1118, 1119, 1120],
    [1121, 1122, 1123],
    [1124, 1125, 1126],
    [{ id: 1112, equipskill: [0, 0] }, 1127, 1128],
    [1129, 1130, 1131],
    [1132, 1133, 1134],
    [1135, { id: 1124, equipskill: [1244, 0] }, 1136]
];
const landEnvironments = [
    {
        level: 'city-7', label: '7级城', city: true, key: LEVEL_SEVEN_CITY_ENVIRONMENT_STORAGE_KEY,
        lineups: [[1213, 1214, 1215], [1218, 1219, 1220], [1223, 1224, 1225], [1227, 1228, 1229], [1232, 1233, 1234], [1236, 1237, 1238], [1242, 1243, 1244], [1247, 1248, 1249], [1251, 1252, 1253], [1254, 1255, 1256], [1257, 1258, 1260], [1261, 1262, 1263], [1264, 1265, 1267], [1268, 1269, 1270], [1271, 1272, 1274], [1275, 1276, 1277], [1278, 1279, 1280], [1281, 1282, 1283], [1284, 1286, 1287], [1323, 1324, 1325]]
    },
    {
        level: 8, label: '8级地', key: LEVEL_EIGHT_ENVIRONMENT_STORAGE_KEY,
        lineups: [
            [1290, 1291, 1292], [1293, 1294, 1295], [1296, 1297, 1298],
            [1299, 1300, 1301], [1302, 1303, 1304], [1305, 1306, 1307],
            [1308, 1309, 1310], [1311, 1312, 1313], [1317, 1318, 1319],
            [1320, 1321, 1322]
        ]
    },
    {
        level: 7, label: '7级地', key: LEVEL_SEVEN_ENVIRONMENT_STORAGE_KEY,
        lineups: [
            [1173, 1174, 1175], [1176, 1177, 1178], [1179, 1180, 1181],
            [1182, 1183, 1178], [1184, 1185, 1186], [1187, 1188, 1189], [1190, 1191, 1192],
            [1193, 1194, 1195], [1196, 1197, 1198], [1199, 1200, 1201], [1202, 1203, 1204],
            [1205, 1206, 1207], [1208, 1209, 1210], [1314, 1315, 1316]
        ]
    },
    {
        level: 6, label: '6级地', key: LEVEL_SIX_ENVIRONMENT_STORAGE_KEY,
        lineups: [
            [1137, 1138, 1139], [1140, 1141, 1142], [1143, 1144, 1145],
            [1146, 1147, 1148], [1149, 1150, 1151], [1152, 1153, 1154],
            [1155, 1156, 1157], [1158, 1159, 1160], [1161, 1162, 1163],
            [1164, 1165, 1166], [1167, 1168, 1169], [1170, 1171, 1172]
        ]
    },
    { level: 5, label: '5级地', key: EARLY_GAME_ENVIRONMENT_STORAGE_KEY, lineups: earlyGameGuardLineups },
    { level: 4, label: '4级地', key: LEVEL_FOUR_ENVIRONMENT_STORAGE_KEY, lineups: levelFourGuardLineups }
];
const guardLineupsByKey = Object.fromEntries(landEnvironments.map(({ key, lineups }) => [key, lineups]));
const rosterName = (heros, separator = ' · ') => heros.map(({ id }) => HEROS[id]?.name || '未知武将').join(separator);
const heroCardImage = id => {
    const portraitId = getHeroPortraitId(id);
    return `/stzboptm/assets/card/${portraitId}.${isPortraitCard(id) ? 'png' : 'jpg'}`;
};
const defaultEarlyGameEnvironment = (lineups, landLevel) => lineups.map((lineup, index) => {
    const heros = lineup.map(slot => {
        const { id, equipskill } = typeof slot === 'number' ? { id: slot } : slot;
        return createLandGuardConfig(HEROS[id], equipskill);
    });
    return {
        id: `land-${landLevel}-team-${index + 1}`,
        name: rosterName(heros, '·'),
        weight: 50,
        build: {
            morale: 110,
            generalPlatformLevel: 0,
            fourCampLevels: { swift: 0, iron: 0, strategy: 0, martial: 0 },
            heros
        }
    };
});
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
            .map(item => ({ ...item, id: item.id || crypto.randomUUID() }));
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
const environments = ref({
    [ENVIRONMENT_STORAGE_KEY]: loadEnvironment(ENVIRONMENT_STORAGE_KEY, []),
    ...Object.fromEntries(landEnvironments.map(({ level, key, lineups }) =>
        [key, loadEnvironment(key, defaultEarlyGameEnvironment(lineups, level))]))
});
const environmentLandLevel = ref(5);
watch(() => props.earlyGameMode, enabled => {
    if (enabled) environmentLandLevel.value = 5;
    pointEvaluation.value = null;
    pointEvaluationError.value = '';
});
const selectedLandEnvironment = computed(() => landEnvironments.find(({ level }) => level === environmentLandLevel.value));
const environmentKey = computed(() => props.earlyGameMode ? selectedLandEnvironment.value.key : ENVIRONMENT_STORAGE_KEY);
const environmentTeams = computed(() => environments.value[environmentKey.value]);
const selectedEnvironmentIds = ref(new Set());
const toggleAllEnvironmentTeams = checked => {
    selectedEnvironmentIds.value = new Set(checked ? environmentTeams.value.map(entry => entry.id) : []);
};
watch(show, () => selectedEnvironmentIds.value.clear());
watch(environmentKey, key => {
    selectedEnvironmentIds.value.clear();
    environmentMessage.value = environmentReadErrors[key] ?? '';
}, { immediate: true });
const persistPresets = (key = presetKey.value) => {
    try {
        localStorage.setItem(key, serializeBuildPresets(buildPresets.value[key]));
        return true;
    } catch (error) {
        if (presetKey.value === key) presetMessage.value = `保存失败：${error.message}`;
        return false;
    }
};
const saveCurrentBuild = () => {
    const name = presetName.value.trim();
    if (!name || name.length > 60) { presetMessage.value = '请输入 1 至 60 字的构筑名称'; return; }
    try {
        const build = validateBuild(team.value[camp.value]);
        presets.value.push({ id: crypto.randomUUID(), name, build });
        if (persistPresets()) { presetName.value = ''; presetMessage.value = `已保存「${name}」`; }
        else presets.value.pop();
    } catch (error) { presetMessage.value = error.message; }
};
const loadBuild = preset => {
    team.value[camp.value] = validateBuild(preset.build);
    emit('saved');
    presetMessage.value = `已将「${preset.name}」载入${camp.value === 'blue' ? '攻方' : '守方'}，可继续编辑武将、战法和宝物`;
};
const updateBuild = preset => {
    try {
        const old = preset.build;
        preset.build = validateBuild(team.value[camp.value]);
        if (persistPresets()) presetMessage.value = `已更新「${preset.name}」`;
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
function downloadJson(text, filename) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const exportBuilds = () => {
    downloadJson(serializeBuildPresets(presets.value), '我的构筑.json');
    presetMessage.value = `已导出 ${presets.value.length} 套构筑`;
};
const importBuilds = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 2_000_000) { presetMessage.value = 'JSON 文件不能超过 2 MB'; return; }
    const key = presetKey.value;
    try {
        const imported = parseBuildPresets(await file.text());
        const previous = buildPresets.value[key];
        const known = new Set(previous.map(item => item.id));
        const added = imported.map(item => {
            const id = !item.id || known.has(item.id) ? crypto.randomUUID() : item.id;
            known.add(id);
            return { ...item, id };
        });
        buildPresets.value[key] = [...previous, ...added];
        if (!persistPresets(key)) buildPresets.value[key] = previous;
        else if (presetKey.value === key) presetMessage.value = `已导入 ${added.length} 套构筑`;
    } catch (error) {
        if (presetKey.value === key) presetMessage.value = `导入失败：${error.message}`;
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
        const teams = parseEnvironmentTeams(serializeEnvironmentTeams(environmentTeams.value));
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
            const id = !item.id || known.has(item.id) ? crypto.randomUUID() : item.id;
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
const addEnvironmentTeam = () => {
    const name = environmentName.value.trim();
    if (!name || name.length > 60) { environmentMessage.value = '请输入 1 至 60 字的队伍名称'; return; }
    try {
        const source = environmentSource.value === 'current'
            ? team.value[camp.value]
            : presets.value.find(item => item.id === environmentSource.value)?.build;
        if (!source) throw new Error('所选构筑不存在');
        const entry = { id: crypto.randomUUID(), name, weight: validateEnvironmentWeight(environmentWeight.value), build: validateBuild(source) };
        environmentTeams.value.push(entry);
        if (persistEnvironment()) { environmentName.value = ''; environmentMessage.value = `已添加「${name}」`; }
        else environmentTeams.value.pop();
    } catch (error) { environmentMessage.value = error.message; }
};
const loadEnvironmentTeam = entry => {
    team.value[camp.value] = validateBuild(entry.build);
    emit('saved');
    environmentMessage.value = `已将「${entry.name}」载入${camp.value === 'blue' ? '攻方' : '守方'}，编辑后可覆盖保存`;
};
const updateEnvironmentTeam = entry => {
    try {
        const old = entry.build;
        entry.build = validateBuild(team.value[camp.value]);
        if (persistEnvironment()) environmentMessage.value = `已更新「${entry.name}」的队伍配置`;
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
    const build = validateBuild(entry.build);
    presets.value.push({ id: crypto.randomUUID(), name: entry.name, build });
    if (persistPresets()) { presetMessage.value = `已将「${entry.name}」加入我的构筑`; environmentMessage.value = presetMessage.value; }
    else presets.value.pop();
};
const copyBuildToEnvironment = preset => {
    try {
        const name = preset.name.trim();
        if (!name || name.length > 60) throw new Error('请先设置 1 至 60 字的构筑名称');
        const entry = {
            id: crypto.randomUUID(),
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
    city = props.earlyGameMode && selectedLandEnvironment.value.city
) => entries.map(entry => ({
    id: entry.id, name: entry.name, weight: validateEnvironmentWeight(entry.weight), build: validateBuild(entry.build),
    city: Boolean(city)
}));

const startPointEvaluation = () => {
    try {
        const sourceCamp = camp.value;
        const build = validateBuild(team.value[sourceCamp]);
        if (build.heros.every(hero => HEROS[hero.id]?.landGuard)) {
            throw new Error('当前阵容没有可加点的武将');
        }
        pointEvaluationError.value = '';
        pointEvaluation.value = {
            sourceCamp, build,
            landLevel: environmentLandLevel.value,
            environments: landEnvironments.map(({ level, label, key, city = false }) => ({
                level, label,
                opponents: environmentSnapshot(environments.value[key], city)
            })),
            battlesPerOpponent: evaluationBattleCount.value,
            workerCount: evaluationWorkerCount.value,
            metric: evaluationMetric.value
        };
    } catch (error) {
        pointEvaluationError.value = error.message;
    }
};

const applyPointAllocation = ({ heroIndex, points }) => {
    const { sourceCamp, build } = pointEvaluation.value;
    const hero = team.value[sourceCamp].heros[heroIndex];
    if (hero.id !== build.heros[heroIndex].id || hero.level !== build.heros[heroIndex].level) {
        pointEvaluationError.value = '武将配置已变化，请重新研判';
    } else {
        hero.extraAttrsAlloc = { ...points };
        pointEvaluationError.value = '';
        emit('saved');
    }
    pointEvaluation.value = null;
};

const startOptimization = preset => {
    try {
        if (!environmentTeams.value.length) throw new Error('请先添加至少一支环境队伍');
        if (!Number.isSafeInteger(evaluationBattleCount.value) || evaluationBattleCount.value < 1) {
            throw new Error('测评场数必须是正整数');
        }
        presetMessage.value = '';
        optimization.value = {
            name: preset.name,
            build: validateBuild(preset.build),
            opponents: environmentSnapshot(),
            battlesPerOpponent: evaluationBattleCount.value,
            workerCount: evaluationWorkerCount.value,
            metric: evaluationMetric.value,
            openingMode: props.earlyGameMode,
            ownCamp: props.earlyGameMode ? 'blue' : camp.value,
            heroPool: JSON.parse(JSON.stringify(heroPool.value))
        };
    } catch (error) {
        presetMessage.value = error.message;
    }
};

function startSkillPairs(preset) {
    try {
        const build = validateBuild(preset.build);
        const opponents = environmentSnapshot().filter(entry => !sameRosterAndSpeed(build, entry.build));
        skillPoolContext.value = {
            build, name: preset.name, opponents, excluded: environmentTeams.value.length - opponents.length,
            ownCamp: camp.value, metric: normalMetric.value, battlesPerOpponent: normalBattleCount.value,
            workerCount: evaluationWorkerCount.value
        };
        presetMessage.value = '';
    } catch (error) {
        presetMessage.value = error.message;
    }
}

const saveOptimizedBuild = (name, build) => {
    name = name.trim();
    if (!name || name.length > 60) throw new Error('请输入 1 至 60 字的构筑名称');
    presets.value.push({ id: crypto.randomUUID(), name, build: validateBuild(build) });
    if (!persistPresets()) {
        presets.value.pop();
        throw new Error(presetMessage.value);
    }
    presetMessage.value = `已另存优化构筑「${name}」`;
};

const scoreEnvironment = (preset, evaluation = null) => {
    const battlesPerOpponent = evaluationBattleCount.value;
    if (!Number.isSafeInteger(battlesPerOpponent) || battlesPerOpponent < 1) {
        presetMessage.value = '测评场数必须是正整数';
        return;
    }
    if (!environmentTeams.value.length) {
        presetMessage.value = '请先添加至少一支环境队伍';
        return;
    }
    try {
        const build = validateBuild(preset.build);
        if (evaluation === 'treasure' && !build.heros.some(hero => Object.hasOwn(treasureSpecs, hero.treasure?.id))) {
            presetMessage.value = '这套构筑没有装备宝物，请装备后保存构筑';
            return;
        }
        const allOpponents = environmentSnapshot();
        const opponents = (props.earlyGameMode && evaluation) || evaluation === 'treasure' || evaluation === 'army'
            ? allOpponents
            : allOpponents.filter(entry => !sameRosterAndSpeed(build, entry.build));
        const excluded = allOpponents.length - opponents.length;
        if (!opponents.length) {
            presetMessage.value = `没有可评分的环境队伍：${excluded} 支队伍与本构筑武将及速度相同，已自动过滤`;
            return;
        }
        emit('score-environment', {
            name: preset.name, build, opponents, excluded, evaluation, battlesPerOpponent, workerCount: evaluationWorkerCount.value,
            ...(props.earlyGameMode && { environmentLabel: selectedLandEnvironment.value.label, openingMode: true }),
            ...(evaluation && { metric: evaluationMetric.value }),
            ...((!evaluation || evaluation === 'army') && { ownCamp: camp.value }),
            ...(evaluation === 'hero' && { heroPool: JSON.parse(JSON.stringify(heroPool.value)) })
        });
        emit('update:show', false);
    } catch (error) { presetMessage.value = `评分失败：${error.message}`; }
};
const generalPlatformLevels = Array.from({ length: 11 }, (_, level) => level);
const fourCampDefinitions = [
    { key: 'swift', name: '疾风营', attr: '速度', special: '10级：首回合全体速度额外+10' },
    { key: 'iron', name: '铁壁营', attr: '防御', special: '10级：单体免疫首次伤害' },
    { key: 'strategy', name: '军机营', attr: '谋略', special: '10级：随机单体首回合洞察' },
    { key: 'martial', name: '尚武营', attr: '攻击', special: '10级：单体首次攻击无视相克' }
];
const teamBonusHeroCount = computed(() => team.value[camp.value].heros.filter(hero => !HEROS[hero.id]?.landGuard).length);
const guardTeamInfo = computed(() => {
    if (teamBonusHeroCount.value !== 0) return '';
    const guards = team.value[camp.value].heros.map(hero => HEROS[hero.id].landGuard);
    if (!guards.length) return '';
    const { landLevel, city, attributeBonus } = guards[0];
    if (!guards.every(guard => guard.landLevel === landLevel && guard.city === city)) return '开荒守军';
    return `${landLevel}级${city ? '城' : '地'}守军${attributeBonus ? ` · 全属性 +${attributeBonus}` : ''}`;
});
const currentGeneralPlatformLevel = computed(() => {
    const level = Number(team.value[camp.value].generalPlatformLevel ?? 10);
    return Math.max(0, Math.min(10, Math.round(level)));
});
const setGeneralPlatformLevel = value => {
    team.value[camp.value].generalPlatformLevel = Math.max(0, Math.min(10, Math.round(Number(value) || 0)));
    emit('saved');
};
const campBonusRate = count => (count === 3 ? 5 : 3) + currentGeneralPlatformLevel.value * 0.5;
const activePeachGardenTitle = computed(() =>
    hasPeachGardenTitle(team.value[camp.value].heros.map(hero => HEROS[hero.id])
        .filter(hero => hero && !hero.landGuard).map(hero => hero.name)));
const activeSimaFamilyTitle = computed(() =>
    hasSimaFamilyTitle(team.value[camp.value].heros.map(hero => HEROS[hero.id]?.name)));
const activeBannerCavalryTitle = computed(() =>
    hasBannerCavalryTitle(team.value[camp.value].heros.map(hero => HEROS[hero.id]?.name)));
const fourCampLevel = key => {
    const level = Number(team.value[camp.value].fourCampLevels?.[key] ?? 10);
    return Math.max(0, Math.min(10, Math.round(level)));
};
const setFourCampLevel = (key, value) => {
    team.value[camp.value].fourCampLevels ||= {};
    team.value[camp.value].fourCampLevels[key] = Math.max(0, Math.min(10, Math.round(Number(value) || 0)));
    emit('saved');
};
const testt = ref({
    red: {
        name: '马云潞'
    },
    blue: {
        name: '木鹿大王'
    },
})
const showHeroList = ref(false);
const editingHeroPool = ref(false);
const showLandGuards = ref(false);
const heroConfigCamp = ref(null);
const canBrowseLandGuards = computed(() =>
    editingHeroPool.value || (props.earlyGameMode && heroConfigCamp.value === 'red'));
const useEarlyGameDefaults = computed(() => props.earlyGameMode && !editingHeroPool.value);
const defaultHeroLevel = computed(() => useEarlyGameDefaults.value ? EARLY_GAME_HERO_LEVEL : DEFAULT_HERO_LEVEL);
const defaultHeroArms = hero => HEROS[hero.id].landGuard?.arms ??
    (useEarlyGameDefaults.value ? earlyGameHeroArms(hero.level, heroConfigCamp.value) : DEFAULT_HERO_ARMS);
const poolEvaluationEnabled = ref(true);
const heroSearch = ref('');
const heroSort = ref('default');
const heroSortDescending = ref(false);
const selectedHeroArmies = ref([]);
const selectedHeroCamps = ref([]);
const heroArmyOptions = [{ id: 1, name: '弓兵' }, { id: 2, name: '步兵' }, { id: 3, name: '骑兵' }];
const heroCampOptions = [{ id: 1, name: '蜀' }, { id: 2, name: '魏' }, { id: 3, name: '吴' },
    { id: 4, name: '汉' }, { id: 5, name: '群' }, { id: 6, name: '晋' }];
const visibleHeroes = computed(() => {
    const query = heroSearch.value.trim();
    const pool = canBrowseLandGuards.value && showLandGuards.value
        ? __HEROS__.filter(hero => hero.landGuard)
        : regularHeroes;
    const heroes = pool.filter(hero =>
        (!query || hero.name.includes(query)) &&
        (!selectedHeroArmies.value.length || selectedHeroArmies.value.includes(hero.army)) &&
        (!selectedHeroCamps.value.length || selectedHeroCamps.value.includes(hero.camp)));
    if (heroSort.value !== 'default') {
        const direction = heroSortDescending.value ? -1 : 1;
        heroes.sort((a, b) => direction * (a[heroSort.value] - b[heroSort.value]) || a.id - b.id);
    }
    return heroes;
});
const setHeroSort = field => {
    if (heroSort.value === field && field !== 'default') heroSortDescending.value = !heroSortDescending.value;
    else {
        heroSort.value = field;
        heroSortDescending.value = field === 'cost';
    }
};
const toggleHeroFilter = (field, id) => {
    const selection = field === 'army' ? selectedHeroArmies : selectedHeroCamps;
    selection.value = selection.value.includes(id)
        ? selection.value.filter(value => value !== id)
        : [...selection.value, id];
};
const skillSlot = ref(null);
const equippedSkill = computed(() => {
    if (!skillSlot.value) return null;
    const { camp, heroIndex, slotIndex } = skillSlot.value;
    return SKILLS[team.value[camp].heros[heroIndex].equipskill[slotIndex]];
});
const skillSelectionMessage = ref('');
const skillSearch = ref('');
const skillArmy = ref(null);
const filteredSkillGroups = computed(() => filterSkillGroups(SKILL_LIST, skillSearch.value,
    skill => skillSupportsArmy(skill, skillArmy.value)));
const showHeroInfo = ref(false);
const showTreasure = ref(false);
const treasureHero = ref(0);
const treasureDraft = ref(null);
const treasureSpec = computed(() => treasureDraft.value ? treasureSpecs[treasureDraft.value.id] : null);
const forgeOptions = computed(() => treasureSpec.value?.forgeOptions || []);
const remainingTreasurePoints = computed(() => treasureDraft.value
    ? TREASURE_BASE_POINTS * 2 + TREASURE_UPGRADE_POINTS -
        Number(treasureDraft.value[treasureSpec.value.first]) - Number(treasureDraft.value[treasureSpec.value.second])
    : TREASURE_UPGRADE_POINTS);
const openTreasure = index => {
    treasureHero.value = index;
    treasureDraft.value = team.value[camp.value].heros[index].treasure
        ? { ...team.value[camp.value].heros[index].treasure } : null;
    showTreasure.value = true;
};
const chooseTreasure = id => {
    const spec = treasureSpecs[id];
    treasureDraft.value = { id, [spec.first]: TREASURE_BASE_POINTS, [spec.second]: TREASURE_BASE_POINTS, forge: '', forgeValue: 0 };
};
const canChangeTreasurePoint = (key, delta) => {
    const draft = treasureDraft.value;
    const { first, second } = treasureSpec.value;
    const value = Number(draft[key]);
    if (delta > 0) {
        return remainingTreasurePoints.value > 0 && value < TREASURE_MAX_POINTS &&
            (key !== second || Number(draft[first]) >= TREASURE_SECOND_UNLOCK_POINTS);
    }
    const minimum = key === first && Number(draft[second]) > TREASURE_BASE_POINTS
        ? TREASURE_SECOND_UNLOCK_POINTS
        : TREASURE_BASE_POINTS;
    return value > minimum;
};
const changeTreasurePoint = (key, delta) => {
    if (canChangeTreasurePoint(key, delta)) {
        treasureDraft.value[key] = Number(treasureDraft.value[key]) + delta;
    }
};
const maxTreasurePoint = key => {
    if (!canChangeTreasurePoint(key, 1)) return;
    const draft = treasureDraft.value;
    draft[key] = Math.min(TREASURE_MAX_POINTS, Number(draft[key]) + remainingTreasurePoints.value);
};
const resetTreasurePoints = () => {
    const draft = treasureDraft.value;
    if (!draft || !treasureSpec.value) return;
    draft[treasureSpec.value.first] = TREASURE_BASE_POINTS;
    draft[treasureSpec.value.second] = TREASURE_BASE_POINTS;
};
const canSaveTreasure = computed(() => {
    const draft = treasureDraft.value;
    if (!draft?.forge || remainingTreasurePoints.value < 0) return false;
    const { first, second } = treasureSpec.value;
    return Number(draft[second]) === TREASURE_BASE_POINTS ||
        Number(draft[first]) >= TREASURE_SECOND_UNLOCK_POINTS;
});
const selectForge = option => {
    treasureDraft.value.forge = option.id;
    treasureDraft.value.forgeValue = option.min;
};
const saveTreasure = () => {
    const draft = treasureDraft.value;
    if (!canSaveTreasure.value) return;
    const option = forgeOptions.value.find(item => item.id === draft.forge);
    draft.forgeValue = Math.max(option.min, Math.min(option.max, Math.round(Number(draft.forgeValue) || option.min)));
    team.value[camp.value].heros[treasureHero.value].treasure = { ...draft };
    showTreasure.value = false;
    emit('saved');
};
const removeTreasure = () => {
    delete team.value[camp.value].heros[treasureHero.value].treasure;
    showTreasure.value = false;
    emit('saved');
};
console.log(team.value[camp.value][0]);

const heroCampclass = ['shu', 'wei', 'wu', 'han', 'qun', 'jin'];
const skilltypeclass = ['zh', 'zd', 'zj', 'bd'];
const posname = ['大营', '中军', '前锋'];

const draggedHeroIndex = ref(null);
const heroDropIndex = ref(null);
let heroDrag;
let suppressPortraitClick = false;

const startHeroDrag = (event, index) => {
    if (heroDrag || !event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    suppressPortraitClick = false;
    heroDrag = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        index,
        lineup: team.value[camp.value].heros
    };
    // 保持触屏点按的原始目标，拖动时也继续接收指针事件。
    event.target.setPointerCapture(event.pointerId);
};

const findHeroDropIndex = event => {
    if (team.value[camp.value].heros !== heroDrag.lineup) return null;
    const card = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-hero-position]');
    if (!card) return null;
    const index = Number(card.dataset.heroPosition);
    return index === heroDrag.index ? null : index;
};

const moveHeroDrag = event => {
    if (heroDrag?.pointerId !== event.pointerId) return;
    if (draggedHeroIndex.value === null && Math.hypot(event.clientX - heroDrag.x, event.clientY - heroDrag.y) < 8) return;
    draggedHeroIndex.value = heroDrag.index;
    heroDropIndex.value = findHeroDropIndex(event);
};

const clearHeroDrag = event => {
    if (heroDrag?.pointerId !== event.pointerId) return;
    suppressPortraitClick = draggedHeroIndex.value !== null;
    heroDrag = null;
    draggedHeroIndex.value = null;
    heroDropIndex.value = null;
};

const finishHeroDrag = event => {
    if (heroDrag?.pointerId !== event.pointerId) return;
    const { index, lineup } = heroDrag;
    const target = draggedHeroIndex.value === null ? null : findHeroDropIndex(event);
    clearHeroDrag(event);
    if (target === null) return;
    const heros = [...lineup];
    [heros[index], heros[target]] = [heros[target], heros[index]];
    team.value[camp.value].heros = heros;
    emit('saved');
};

const clickHeroPortrait = index => {
    if (!suppressPortraitClick) editHero(camp.value, index);
    suppressPortraitClick = false;
};

const selectSkill = (camp, heroIndex, skillIndex) => {
    const hero = team.value[camp].heros[heroIndex];
    if (skillIndex === 0 || HEROS[hero.id].landGuard) return;
    skillSlot.value = { camp, heroIndex, slotIndex: skillIndex - 1 };
    skillArmy.value = effectiveArmy(HEROS[hero.id], hero);
    skillSearch.value = '';
    skillSelectionMessage.value = '';
};

const saveSkill = id => {
    const { camp, heroIndex, slotIndex } = skillSlot.value;
    const lineup = team.value[camp];
    if (!canEquipZhenjiCuifengSkill(lineup, heroIndex, slotIndex, id)) {
        skillSelectionMessage.value = '同一队伍只能携带一个震极摧锋战法';
        return;
    }
    const hero = lineup.heros[heroIndex];
    if (conflictsWithAwakening(id, hero.equipskill[1 - slotIndex])) {
        skillSelectionMessage.value = '同一武将最多携带一个可觉醒战法（含普通版）';
        return;
    }
    hero.equipskill[slotIndex] = id;
    if (hero.skillLevels) hero.skillLevels = keepEquippedSkillLevels(hero);
    skillSlot.value = null;
    emit('saved');
};

const setSkillLevel = (hero, id, value) => {
    const level = Number(value);
    if (HEROS[hero.id].landGuard || !supportsEquippedSkillLevel(id) || !isEquippedSkillLevel(level)) return;
    hero.skillLevels = { ...hero.skillLevels, [id]: level };
    emit('saved');
};

const selectHero = (camp, hindex) => {
    editingHeroPool.value = false;
    showLandGuards.value = false;
    showHeroList.value = true;
    heroConfigCamp.value = camp;
    c_hindex = hindex;
}

const openHeroPool = () => {
    editingHeroPool.value = true;
    showLandGuards.value = false;
    showHeroList.value = true;
};

const editHero = (selectedCamp, index) => {
    editingHeroPool.value = false;
    heroConfigCamp.value = selectedCamp;
    c_hindex = index;
    const current = team.value[selectedCamp].heros[index];
    const army = effectiveArmy(HEROS[current.id], current);
    HeroConfig.value = {
        ...current,
        arms: current.arms ?? defaultHeroArms(current),
        infantryType: army === 2 ? (current.infantryType || 'basic') : 'basic',
        infantryTraits: army === 2 ? [...(current.infantryTraits || [])] : [],
        cavalryType: army === 3 ? (current.cavalryType || 'basic') : 'basic',
        cavalryTraits: army === 3 ? [...(current.cavalryTraits || [])] : [],
        bowType: army === 1 ? (current.bowType || 'basic') : 'basic',
        bowTraits: army === 1 ? [...(current.bowTraits || [])] : [],
        extraAttrsAlloc: { ...current.extraAttrsAlloc }
    };
    showHeroInfo.value = true;
};
defineExpose({ importSeasonTeams, editHero, openHeroPool, openSkillPool });

const HeroConfig = ref({})
const configuredHero = computed(() => HEROS[HeroConfig.value.id]);
const configuredGuard = computed(() => configuredHero.value?.landGuard);
const guardAttributes = computed(() => {
    if (!configuredGuard.value) return [];
    const { attrs, attrs_grow } = configuredHero.value;
    return Object.entries({ ...HERO_ATTRIBUTES, des: '攻城' }).map(([key, label]) => ({
        label,
        value: (attrs[key] + attrs_grow[key] * (HeroConfig.value.level - 1) +
            configuredGuard.value.attributeBonus + (Number(HeroConfig.value.extraAttrsAlloc[key]) || 0)).toFixed(2)
    }));
});
const availableArmyTypes = computed(() => armyTypesForHero(HEROS[HeroConfig.value.id]));
const heroArmy = computed(() => effectiveArmy(HEROS[HeroConfig.value.id], HeroConfig.value));
const selectedArmyType = computed(() => availableArmyTypes.value.find(type => type.army === heroArmy.value &&
    type.id === (HeroConfig.value[ARMY_OPTIONS[type.army].typeKey] || 'basic')));
const selectArmyType = type => {
    HeroConfig.value = withArmyChoice(HeroConfig.value, type);
};
const toggleCavalryTrait = id => {
    const traits = HeroConfig.value.cavalryTraits;
    if (traits.includes(id)) HeroConfig.value.cavalryTraits = traits.filter(value => value !== id);
    else if (traits.length < 2) HeroConfig.value.cavalryTraits = [...traits, id];
};
const toggleInfantryTrait = id => {
    const traits = HeroConfig.value.infantryTraits;
    if (traits.includes(id)) HeroConfig.value.infantryTraits = traits.filter(value => value !== id);
    else if (traits.length < 2) HeroConfig.value.infantryTraits = [...traits, id];
};
const toggleBowTrait = id => {
    const traits = HeroConfig.value.bowTraits;
    if (traits.includes(id)) HeroConfig.value.bowTraits = traits.filter(value => value !== id);
    else if (traits.length < 2) HeroConfig.value.bowTraits = [...traits, id];
};
var c_hindex;

const ConfigHeroInfo = id => {
    const hero = HEROS[id];
    const entry = editingHeroPool.value ? heroPool.value[id] : undefined;
    if (hero.landGuard) HeroConfig.value = createLandGuardConfig(hero);
    else if (entry?.config) HeroConfig.value = JSON.parse(JSON.stringify(entry.config));
    else {
        const level = defaultHeroLevel.value;
        HeroConfig.value = { ...createHeroConfig(id, defaultHeroArms({ id, level })), level };
    }
    poolEvaluationEnabled.value = entry?.enabled !== false;
    showHeroInfo.value = true;
};

const saveConfig = () =>{
    const fixedGuardTroops = configuredGuard.value?.troops;
    if (!fixedGuardTroops && heroArmy.value === 2 && HeroConfig.value.infantryType !== 'basic' &&
        HeroConfig.value.infantryTraits.length !== 2) {
        window.alert('请选择2个步兵特性');
        return;
    }
    if (!fixedGuardTroops && heroArmy.value === 1 && HeroConfig.value.bowType !== 'basic' &&
        HeroConfig.value.bowTraits.length !== 2) {
        window.alert('请选择2个弓兵特性');
        return;
    }
    if (!fixedGuardTroops && heroArmy.value === 3 && HeroConfig.value.cavalryType !== 'basic' &&
        HeroConfig.value.cavalryTraits.length !== 2) {
        window.alert('请选择2个骑兵特性');
        return;
    }
    const config = { ...HeroConfig.value };
    if (editingHeroPool.value && configuredGuard.value) return;
    if (configuredGuard.value) {
        const level = Math.floor(Number(config.level)) || configuredGuard.value.heroLevel;
        config.level = Math.max(1, Math.min(50, level));
    }
    const arms = Number(config.arms);
    config.arms = Number.isFinite(arms) ? Math.max(1, Math.floor(arms)) : defaultHeroArms(config);

    if (editingHeroPool.value) {
        try {
            saveHeroPool({ ...heroPool.value, [config.id]: { config, enabled: poolEvaluationEnabled.value } });
            heroPoolMessage.value = `已保存「${HEROS[config.id].name}」的武将配置`;
            showHeroInfo.value = false;
        } catch (error) {
            window.alert(`保存武将池失败：${error.message}`);
        }
        return;
    }

    const current = team.value[heroConfigCamp.value].heros[c_hindex];
    const equipskill = (config.equipskill ?? current.equipskill).map(id =>
        id && !skillSupportsArmy(SKILLS[id], heroArmy.value) ? 0 : id);
    const heros = [...team.value[heroConfigCamp.value].heros];
    heros[c_hindex] = { ...current, ...config, equipskill };
    if (conflictsWithAwakening(...equipskill)) {
        window.alert('同一武将最多携带一个可觉醒战法（含普通版）');
        return;
    }
    if (hasZhenjiCuifengConflict({ heros })) {
        window.alert('同一队伍只能携带一个震极摧锋战法');
        return;
    }
    Object.assign(current, config, { equipskill, animation: false });
    if (current.skillLevels) current.skillLevels = keepEquippedSkillLevels(current);
    showHeroInfo.value = false;
    showHeroList.value = false;
    emit('saved');
}

var IntervalInst = {};

const addAttrChange = (type,act) => {
    IntervalInst[type] = setInterval(() => {
        changeConfig(type,act)
    }, 50);
}

const attrnum = computed(() => {
    return heroAttributePoints(HeroConfig.value.level) - (HeroConfig.value.extraAttrsAlloc.atk + HeroConfig.value.extraAttrsAlloc.def + HeroConfig.value.extraAttrsAlloc.int + HeroConfig.value.extraAttrsAlloc.spd);
})

const clearAttrChange = (type) => {
    clearInterval(IntervalInst[type]);
}

const changeConfig = (type,act) => {
    if(type == "level"){
        const previousLevel = HeroConfig.value.level;
        if(act == 1 && HeroConfig.value.level < 50){
            HeroConfig.value.level++
        }else if(act == 2 && HeroConfig.value.level > 1){
            HeroConfig.value.level--;
        }
        if (useEarlyGameDefaults.value && !configuredGuard.value &&
            Number(HeroConfig.value.arms) === earlyGameHeroArms(previousLevel, heroConfigCamp.value)) {
            HeroConfig.value.arms = defaultHeroArms(HeroConfig.value);
        }
    }else if(type == "up"){
        if(act == 1 && HeroConfig.value.up < 5){
            HeroConfig.value.up++
        }else if(act == 2 && HeroConfig.value.up > 0){
            HeroConfig.value.up--;
        }
    }else{
        if(act == 1 && attrnum.value > 0){
            HeroConfig.value.extraAttrsAlloc[type]++
        }else if(act == 2 && HeroConfig.value.extraAttrsAlloc[type] > 0){
            HeroConfig.value.extraAttrsAlloc[type]--;
        }
    }
}
const addAllPoints = type => {
    if (attrnum.value > 0) HeroConfig.value.extraAttrsAlloc[type] += attrnum.value;
};
const resetHeroPoints = () => {
    for (const attribute of Object.keys(HERO_ATTRIBUTES)) HeroConfig.value.extraAttrsAlloc[attribute] = 0;
};
</script>

<template>
    <SkillPool v-if="skillPoolContext" :context="skillPoolContext" :groups="SKILL_LIST"
        :save-build="saveOptimizedBuild" @download="downloadJson" @close="skillPoolContext = null" />
    <BuildOptimization v-if="optimization" :context="optimization" :save-build="saveOptimizedBuild" @close="optimization = null" />
    <OpeningPointEvaluation v-if="pointEvaluation" :context="pointEvaluation"
        @apply="applyPointAllocation" @close="pointEvaluation = null" />
    <div class="team-config-warp" v-show="props.show">
        <div class="box">
            <div class="header">
                <div class="title">阵容配置</div>
                <div class="close" @click="emit('update:show', !show)"></div>
            </div>
            <div class="tabs">
                <div :class="[{ 'click': camp == 'blue' }]" @click="camp = 'blue'">攻方</div>
                <div></div>
                <div :class="[{ 'click': camp == 'red' }]" @click="camp = 'red'">守方</div>
            </div>
            <details class="my-builds">
                <summary class="my-builds-heading"><strong>我的构筑</strong><span>共 {{ presets.length }} 套 · 当前编辑：{{ camp === 'blue' ? '攻方' : '守方' }}</span></summary>
                <div class="my-builds-actions library-create">
                    <input v-model="presetName" maxlength="60" placeholder="给当前阵容取名" aria-label="新构筑名称" @keyup.enter="saveCurrentBuild">
                    <button type="button" @click="saveCurrentBuild">保存当前阵容</button>
                    <details class="library-tools"><summary>数据管理</summary>
                        <div class="library-tools-panel">
                            <button type="button" @click="importInput?.click()">导入 JSON</button>
                            <button type="button" @click="exportBuilds">导出 JSON</button>
                        </div>
                    </details>
                    <input ref="importInput" class="preset-file" type="file" accept=".json,application/json" aria-label="选择构筑 JSON" @change="importBuilds">
                </div>
                <details class="evaluation-settings">
                    <summary>测评设置 <span>{{ evaluationBattleCount }} 场 / 队 · {{ metricLabels[evaluationMetric] }} · {{ evaluationWorkerCount }} Worker</span></summary>
                    <div class="my-builds-actions">
                    <label class="evaluation-count">
                        测评场数
                        <input v-model.number="evaluationBattleCount" type="number" min="1" step="1"
                            aria-describedby="evaluation-count-hint">
                    </label>
                    <label class="evaluation-metric">
                        测评指标
                        <select v-model="evaluationMetric">
                            <option v-for="(label, key) in metricLabels" :key="key" :value="key">{{ label }}</option>
                        </select>
                    </label>
                    <label class="evaluation-worker-count">
                        Worker 数量
                        <select v-model="evaluationWorkerCount">
                            <option v-for="count in MAX_EVALUATION_WORKERS" :key="count" :value="count">{{ count }}</option>
                        </select>
                    </label>
                    <small id="evaluation-count-hint">每个方案对每支环境队伍的模拟场数建议至少 10 场。Worker 数量也用于战斗模拟。</small>
                    </div>
                </details>
                <p v-if="presetMessage" class="my-builds-message" role="status">{{ presetMessage }}</p>
                <div v-if="presets.length" class="my-builds-list">
                    <div v-for="preset in presets" :key="preset.id" class="my-build-row">
                        <div class="build-identity"><strong>{{ preset.name }}</strong><span>{{ preset.build.heros.map(hero => HEROS[hero.id]?.name || '未知武将').join(' · ') }}</span></div>
                        <button type="button" class="row-load" @click="loadBuild(preset)">载入{{ camp === 'blue' ? '攻方' : '守方' }}</button>
                        <details class="row-actions" name="library-row-actions"><summary :aria-label="`${preset.name}的更多操作`">更多</summary>
                            <div class="row-actions-panel">
                                <div class="row-actions-group"><strong>测评</strong>
                                    <button v-if="earlyGameMode" type="button" @click="scoreEnvironment(preset, 'opening')">开荒测评</button>
                                    <span v-if="earlyGameMode" class="opening-land-label">当前环境：{{ selectedLandEnvironment.label }}</span>
                                    <label>类型 <select :value="presetEvaluation[preset.id] ?? ''" :aria-label="`${preset.name}测评类型`" @change="presetEvaluation[preset.id] = $event.target.value">
                                        <option value="">环境评分</option>
                                        <option value="skill">战法测评</option>
                                        <option value="hero">武将测评</option>
                                        <option value="treasure">宝物测评</option>
                                        <option value="army">兵种测评</option>
                                    </select></label>
                                    <button type="button" @click="scoreEnvironment(preset, presetEvaluation[preset.id] || null)">开始测评</button>
                                    <button type="button" @click="startOptimization(preset)">辅助优化</button>
                                    <button v-if="!earlyGameMode" type="button" @click="startSkillPairs(preset)">武将战法研判</button>
                                </div>
                                <div class="row-actions-group"><strong>管理</strong>
                                    <label>名称 <input v-model="preset.name" maxlength="60" :aria-label="`${preset.name}名称`" @change="renameBuild(preset)"></label>
                                    <button type="button" @click="updateBuild(preset)">用当前阵容覆盖</button>
                                    <button type="button" @click="copyBuildToEnvironment(preset)">加入环境队伍</button>
                                    <button type="button" class="danger-action" @click="removeBuild(preset)">删除构筑</button>
                                </div>
                            </div>
                        </details>
                    </div>
                </div>
                <p v-else class="my-builds-empty">暂无构筑。先配置阵容，再保存为预设。</p>
            </details>
            <details class="environment-teams">
                <summary class="my-builds-heading"><strong>环境队伍</strong><span>共 {{ environmentTeams.length }} 支 · 可设置权重 1–100</span></summary>
                <div v-if="earlyGameMode" class="environment-land-tabs" role="group" aria-label="环境队伍地块等级">
                    <button v-for="{ level, label } in landEnvironments" :key="level" type="button"
                        :aria-pressed="environmentLandLevel === level" @click="environmentLandLevel = level">{{ label }}</button>
                </div>
                <div class="environment-actions library-create">
                    <input v-model="environmentName" maxlength="60" placeholder="环境队伍名称" aria-label="新环境队伍名称" @keyup.enter="addEnvironmentTeam">
                    <select v-model="environmentSource" aria-label="环境队伍来源">
                        <option value="current">当前{{ camp === 'blue' ? '攻方' : '守方' }}阵容</option>
                        <option v-for="preset in presets" :key="preset.id" :value="preset.id">我的构筑：{{ preset.name }}</option>
                    </select>
                    <label>权重 <input v-model.number="environmentWeight" type="number" min="1" max="100" step="1" aria-label="新环境队伍权重"></label>
                    <button type="button" @click="addEnvironmentTeam">添加队伍</button>
                    <details class="library-tools"><summary>数据管理</summary>
                        <div class="library-tools-panel">
                            <button type="button" @click="environmentImportInput?.click()">导入 JSON</button>
                            <button type="button" @click="exportEnvironmentTeams">导出 JSON</button>
                        </div>
                    </details>
                    <input ref="environmentImportInput" class="environment-file" type="file" accept=".json,application/json" aria-label="选择环境构筑 JSON" @change="importEnvironmentTeams">
                </div>
                <p v-if="environmentMessage" class="environment-message" role="status">{{ environmentMessage }}</p>
                <div v-if="environmentTeams.length" class="environment-list">
                    <div class="environment-selection">
                        <label>
                            <input type="checkbox" :checked="selectedEnvironmentIds.size === environmentTeams.length"
                                :indeterminate="selectedEnvironmentIds.size > 0 && selectedEnvironmentIds.size < environmentTeams.length"
                                @change="toggleAllEnvironmentTeams($event.target.checked)">
                            全选
                        </label>
                        <span aria-live="polite">已选 {{ selectedEnvironmentIds.size }} 支</span>
                        <button type="button" class="danger-action" :disabled="!selectedEnvironmentIds.size"
                            @click="removeEnvironmentTeams()">删除所选</button>
                    </div>
                    <div v-for="entry in environmentTeams" :key="entry.id" class="environment-row"
                        :class="{ selected: selectedEnvironmentIds.has(entry.id) }">
                        <label class="environment-select">
                            <input v-model="selectedEnvironmentIds" type="checkbox" :value="entry.id" :aria-label="`选择${entry.name}`">
                            <span class="build-identity">
                                <strong>{{ entry.name }}</strong>
                                <span v-if="entry.name.replaceAll(' · ', '·') !== rosterName(entry.build.heros, '·')">{{ rosterName(entry.build.heros) }}</span>
                            </span>
                        </label>
                        <label class="row-weight">权重 <input type="number" min="1" max="100" step="1" :value="entry.weight" :aria-label="`${entry.name}权重`" @change="setEnvironmentWeight(entry, $event)"></label>
                        <button type="button" class="row-load" @click="loadEnvironmentTeam(entry)">载入{{ camp === 'blue' ? '攻方' : '守方' }}</button>
                        <details class="row-actions" name="library-row-actions"><summary :aria-label="`${entry.name}的更多操作`">更多</summary>
                            <div class="row-actions-panel">
                                <div class="row-actions-group"><strong>管理</strong>
                                    <label>名称 <input v-model="entry.name" maxlength="60" :aria-label="`${entry.name}名称`" @change="renameEnvironmentTeam(entry)"></label>
                                    <button type="button" @click="updateEnvironmentTeam(entry)">用当前阵容覆盖</button>
                                    <button type="button" @click="copyEnvironmentToBuilds(entry)">加入我的构筑</button>
                                    <button type="button" class="danger-action" @click="removeEnvironmentTeams(new Set([entry.id]))">删除队伍</button>
                                </div>
                            </div>
                        </details>
                    </div>
                </div>
                <p v-else class="environment-empty">暂无环境队伍，可用当前阵容或我的构筑添加。</p>
            </details>
            <div v-if="earlyGameMode" class="my-builds point-evaluation-entry">
                <button type="button" @click="startPointEvaluation">加点研判 · 当前{{ camp === 'blue' ? '攻方' : '守方' }}阵容</button>
                <p v-if="pointEvaluationError" role="alert">{{ pointEvaluationError }}</p>
            </div>
            <div class="team-settings">
                <div class="platform-setting">
                    <label>士气
                        <input type="number" min="0" max="200" :value="team[camp].morale" aria-label="士气" @change="team[camp].morale = Math.max(0, Math.min(200, Number($event.target.value) || 0)); emit('saved')">
                    </label>
                    <label v-if="teamBonusHeroCount">点将台等级
                        <select aria-label="点将台等级" :value="currentGeneralPlatformLevel" @change="setGeneralPlatformLevel($event.target.value)">
                            <option v-for="level in generalPlatformLevels" :key="level" :value="level">{{ level }}级</option>
                        </select>
                    </label>
                    <label v-if="teamBonusHeroCount === 3" title="开启后，三名武将在计算阵营加成时视为同一阵营。合纵连横仍可取消阵营加成。">
                        <input type="checkbox" v-model="team[camp].zongheng" @change="emit('saved')">
                        纵横
                    </label>
                    <span v-if="guardTeamInfo">{{ guardTeamInfo }}</span>
                    <span v-else-if="teamBonusHeroCount === 3 && team[camp].zongheng">纵横：3人视为同阵营，阵营加成 +{{ campBonusRate(3) }}%</span>
                    <span v-else-if="teamBonusHeroCount >= 2">阵营加成：2人同阵营 +{{ campBonusRate(2) }}%<template v-if="teamBonusHeroCount === 3">，3人同阵营 +{{ campBonusRate(3) }}%</template></span>
                    <span v-if="activePeachGardenTitle">{{ peachGardenTitle.label }}</span>
                    <span v-if="activeSimaFamilyTitle">{{ simaFamilyTitle.label }}</span>
                    <span v-if="activeBannerCavalryTitle">{{ bannerCavalryTitle.label }}</span>
                </div>
                <div v-if="teamBonusHeroCount" class="four-camp-settings">
                    <label v-for="building in fourCampDefinitions" :key="building.key" :title="building.special">
                        {{ building.name }}
                        <select :aria-label="`${building.name}等级`" :value="fourCampLevel(building.key)" @change="setFourCampLevel(building.key, $event.target.value)">
                            <option v-for="level in generalPlatformLevels" :key="level" :value="level">{{ level }}级</option>
                        </select>
                        <small>{{ building.attr }}+{{ fourCampLevel(building.key) * 2 }}</small>
                    </label>
                </div>
                <small>拖动武将头像可交换位置</small>
            </div>
            <div class="h"></div>
            <div class="cards">
                <div class="card" v-for="(hero, index) in team[camp].heros" :key="index" :data-hero-position="index"
                    :class="{ 'hero-dragging': draggedHeroIndex === index, 'hero-drop-target': heroDropIndex === index }">
                    <div class="posname">{{ posname[index] }}</div>
                    <div class="name" :class="heroCampclass[HEROS[hero.id].camp - 1]">{{ HEROS[hero.id].name }}</div>
                    <div class="image" title="点击编辑武将属性，拖动交换位置"
                        @click="clickHeroPortrait(index)" @dragstart.prevent
                        @pointerdown="startHeroDrag($event, index)" @pointermove="moveHeroDrag"
                        @pointerup="finishHeroDrag" @pointercancel="clearHeroDrag" @lostpointercapture="clearHeroDrag">
                        <img :src="heroCardImage(hero.id)"
                            :class="{ 'liu-xiu-art': hero.id === 1021 }"
                            @error="$event.target.src = '/stzboptm/assets/card/02.jpg'">
                        <TroopBadge class="card-troop" :hero="HEROS[hero.id]" :config="hero" />
                        <button class="replace-hero" type="button" :aria-label="`更换${HEROS[hero.id].name}`"
                            title="更换武将" @click.stop="selectHero(camp, index)">换将</button>
                    </div>
                    <div class="skills">
                        <div class="skill" v-for="(skill, skillIndex) in [HEROS[hero.id].skill, ...hero.equipskill]"
                            @click="selectSkill(camp, index, skillIndex)">
                            <div class="skill-icon" :class="SKILLS[skill]?.level"
                                :role="skillIndex > 0 && !HEROS[hero.id].landGuard ? 'button' : undefined"
                                :tabindex="skillIndex > 0 && !HEROS[hero.id].landGuard ? 0 : undefined"
                                :aria-label="skillIndex > 0 && !HEROS[hero.id].landGuard ? `${HEROS[hero.id].name}战法槽${skillIndex} · ${SKILLS[skill]?.name || '空槽'}` : undefined"
                                @keydown.enter="selectSkill(camp, index, skillIndex)"
                                @keydown.space.prevent="selectSkill(camp, index, skillIndex)">
                                <div class="skill-type" :class="skill && skilltypeclass[SKILLS[skill].type - 1]"></div>
                            </div>
                            <div class="skill-name" v-if="skill">
                                {{ SKILLS[skill].name }}<small v-if="HEROS[hero.id].landGuard"> Lv.{{ HEROS[hero.id].landGuard.skillLevel }}</small>
                                <small v-else-if="SKILLS[skill].fixedLevel"> Lv.{{ SKILLS[skill].fixedLevel }}</small>
                            </div>

                            <select v-if="skillIndex > 0 && !HEROS[hero.id].landGuard && supportsEquippedSkillLevel(skill)"
                                class="equipped-skill-level"
                                :aria-label="`${HEROS[hero.id].name} · ${SKILLS[skill].name}等级`"
                                :value="getEquippedSkillLevel(hero, skill)"
                                @click.stop @change="setSkillLevel(hero, skill, $event.target.value)">
                                <option v-for="level in MAX_EQUIPPED_SKILL_LEVEL" :key="level" :value="level">Lv.{{ level }}</option>
                            </select>
                        </div>
                        <div class="treasure-slot" role="button" tabindex="0" :aria-label="hero.treasure ? `编辑${treasureSpecs[hero.treasure.id]?.name || '宝物'}` : '选择宝物'"
                            @click="openTreasure(index)" @keydown.enter="openTreasure(index)" @keydown.space.prevent="openTreasure(index)">
                            <template v-if="hero.treasure">
                                <img :src="treasureImageUrl(hero.treasure.id)" :alt="treasureSpecs[hero.treasure.id]?.name" class="equipped-treasure">
                                <span v-if="hero.treasure.id === 'xushibishou'" class="treasure-art-label">徐氏匕首</span>
                            </template>
                            <template v-else>
                                <div class="treasure-emblem" aria-hidden="true">+</div>
                                <div class="treasure-label">可授予</div>
                            </template>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    <div v-if="showTreasure" class="treasure-dialog" role="dialog" aria-modal="true" aria-label="选择宝物">
        <div class="treasure-panel">
            <div class="treasure-header"><span>宝物{{ treasureSpec ? ` · ${treasureSpec.name}` : '' }}</span><button type="button" @click="showTreasure = false" aria-label="关闭">×</button></div>
            <div v-if="!treasureDraft" class="treasure-choices">
                <button v-for="(spec, id) in treasureSpecs" :key="id" type="button" @click="chooseTreasure(id)">
                    <div class="treasure-art"><img :src="treasureImageUrl(id)" :alt="spec.name"><span v-if="id === 'xushibishou'" class="treasure-art-label">徐氏匕首</span></div><span>{{ spec.name }}</span>
                </button>
            </div>
            <div v-else class="treasure-body">
                <div class="treasure-card"><img :src="treasureImageUrl(treasureDraft.id)" :alt="`${treasureSpec.name}宝物卡`"><span v-if="treasureDraft.id === 'xushibishou'" class="treasure-art-label">徐氏匕首</span></div>
                <div class="treasure-settings">
                    <h3>宝物效果</h3>
                    <p>前两条共可加点 {{ TREASURE_UPGRADE_POINTS }} 次，剩余 {{ remainingTreasurePoints }} 点。第一条到 {{ TREASURE_SECOND_UNLOCK_POINTS }} 点后可加第二条。</p>
                    <div class="treasure-point"><strong>{{ treasureSpec.firstName }}</strong><span>{{ treasureDraft.id === 'zhengang' ? `攻击伤害无视目标防御 ${treasureDraft.podi}%` : treasureDraft.id === 'jingni' ? `受到攻击伤害 -${treasureDraft.buyi}%` : treasureDraft.id === 'mingshangouyue' ? `防御 +${treasureDraft.wengu * 3}` : treasureDraft.id === 'qulu' ? `攻击 +${treasureDraft.xiaorui * 2}` : treasureDraft.id === 'zhengjiaoqiang' ? `追击战法伤害 +${treasureDraft.wuwei}%` : treasureDraft.id === 'kunwu' ? `防御 +${treasureDraft.wengu * 2}` : treasureDraft.id === 'minghong' || treasureDraft.id === 'bieming' ? `防御 +${treasureDraft.wengu * 3}` : treasureDraft.id === 'qi' ? `攻击 +${treasureDraft.xiaorui * 2}` : treasureDraft.id === 'bolang' ? `控制状态下受到伤害 -${treasureDraft.anzhen}%` : treasureDraft.id === 'jingyangwanren' ? `防御 +${treasureDraft.wengu * 3}` : treasureDraft.id === 'xuanyi' ? `防御属性 +${(treasureDraft.wengu * 1.5).toFixed(1)}%` : treasureDraft.id === 'renfeng' ? `受到策略伤害 -${treasureDraft.xianzhi}%` : treasureDraft.id === 'shaofu' ? `攻击 +${treasureDraft.xiaorui * 2}` : treasureDraft.id === 'yanri' ? `防御 +${(treasureDraft.wengu * 1.5).toFixed(1)}` : treasureDraft.id === 'dajiang' ? `防御属性 +${treasureDraft.wengu}%` : treasureDraft.id === 'taie' ? `攻击 +${treasureDraft.xiaorui * 2}` : treasureDraft.id === 'dalu' ? `受到普通攻击伤害 -${treasureDraft.qiangren}%` : treasureDraft.id === 'qianjun' ? `防御 +${treasureDraft.wengu * 3}` : treasureDraft.id === 'jushu' ? `追击战法伤害 +${treasureDraft.wuwei}%` : treasureDraft.id === 'tengshe' ? `速度 +${treasureDraft.lingdong}` : treasureDraft.id === 'xiuni' ? `受到主动战法伤害 -${treasureDraft.jianren}%` : treasureDraft.id === 'shenfeng' ? `追击战法伤害 +${treasureDraft.wuwei}%` : treasureDraft.id === 'canghai' ? `防御 +${(treasureDraft.wengu * 2.5).toFixed(1)}` : treasureDraft.id === 'xinghan' ? `防御属性 +${treasureDraft.wengu}%` : treasureDraft.id === 'weizhisan_gong' ? `防御 +${treasureDraft.wengu * 3}` : treasureDraft.id === 'jinjiu' ? `攻击伤害无视目标防御 ${treasureDraft.podi}%` : treasureDraft.id === 'shanjun' ? `攻击伤害无视目标防御 ${(treasureDraft.podi * 1.5).toFixed(1)}%` : treasureDraft.id === 'yuanrong' ? `普通攻击伤害 +${treasureDraft.xianzhen}%` : treasureDraft.id === 'youpiao' ? `受到策略伤害 -${treasureDraft.xianzhi}%` : ['wuhao', 'xushibishou', 'longlin'].includes(treasureDraft.id) ? `速度 +${(treasureDraft.lingdong * 1.5).toFixed(1)}` : treasureDraft.id === 'louying' ? `受到主动战法伤害 -${treasureDraft.jianren}%` : treasureDraft.id === 'tianwen' ? `受到攻击伤害 -${treasureDraft.buyi}%` : `攻击 +${(treasureDraft.xiaorui * 2.5).toFixed(1)}` }}</span><button type="button" :disabled="!canChangeTreasurePoint(treasureSpec.first, -1)" @click="changeTreasurePoint(treasureSpec.first, -1)">−</button><span>{{ treasureDraft[treasureSpec.first] }}</span><button type="button" :disabled="!canChangeTreasurePoint(treasureSpec.first, 1)" @click="changeTreasurePoint(treasureSpec.first, 1)">+</button><button class="treasure-max-button" type="button" :disabled="!canChangeTreasurePoint(treasureSpec.first, 1)" @click="maxTreasurePoint(treasureSpec.first)">点满</button></div>
                    <div class="treasure-point"><strong>{{ treasureSpec.secondName }}</strong><span>{{ treasureDraft.id === 'zhengang' ? `攻击 +${treasureDraft.xiaorui * 3}` : treasureDraft.id === 'jingni' ? `攻击伤害无视目标防御 ${(treasureDraft.podi * 1.5).toFixed(1)}%` : treasureDraft.id === 'mingshangouyue' ? `主动、追击主战法伤害 +${treasureDraft.kangli}%` : treasureDraft.id === 'qulu' ? `追击战法伤害 +${treasureDraft.wuwei}%` : treasureDraft.id === 'zhengjiaoqiang' ? `攻击 +${treasureDraft.xiaorui * 3}` : treasureDraft.id === 'kunwu' ? `主动主战法伤害 +${treasureDraft.kangli * 2}%` : treasureDraft.id === 'minghong' ? `攻击、谋略 +${(treasureDraft.yingcai * 1.5).toFixed(1)}` : treasureDraft.id === 'bieming' ? `受到所有伤害 -${treasureDraft.buyi}%` : treasureDraft.id === 'qi' ? `防御 +${treasureDraft.wengu * 3}` : treasureDraft.id === 'bolang' ? `受到主动战法伤害 -${treasureDraft.jianren * 2}%` : treasureDraft.id === 'chengying' ? `谋略 +${(treasureDraft.tianzi * 2.5).toFixed(1)}` : treasureDraft.id === 'jingyangwanren' ? `主动战法伤害 +${treasureDraft.kangli}%` : treasureDraft.id === 'xuanyi' ? `攻击属性 +${treasureDraft.xiaorui}%` : treasureDraft.id === 'renfeng' ? `速度 +${treasureDraft.lingdong * 2}` : treasureDraft.id === 'shaofu' ? `前4回合普攻伤害 +${treasureDraft.xianzhen * 2}%` : treasureDraft.id === 'yanri' ? `主动主战法伤害 +${treasureDraft.kangli}%` : treasureDraft.id === 'dajiang' ? `受到普通攻击伤害 -${treasureDraft.qiangren * 2}%` : treasureDraft.id === 'taie' ? `谋略 +${treasureDraft.mingjing * 2}；初始统率 <3 时防御 +${(treasureDraft.mingjing * 1.5).toFixed(1)}` : treasureDraft.id === 'dalu' ? `受到主动战法伤害 -${treasureDraft.jianren}%` : treasureDraft.id === 'qianjun' ? `控制状态下受到伤害 -${treasureDraft.anzhen}%` : treasureDraft.id === 'jushu' ? `速度 +${treasureDraft.lingdong}` : treasureDraft.id === 'tengshe' ? `攻击 +${treasureDraft.xiaorui * 2}` : treasureDraft.id === 'xiuni' ? `攻击 +${treasureDraft.xiaorui * 2}` : treasureDraft.id === 'shenfeng' ? `攻击、谋略 +${(treasureDraft.yingcai * 1.5).toFixed(1)}` : treasureDraft.id === 'canghai' ? `受到主动战法伤害 -${treasureDraft.jianren}%` : treasureDraft.id === 'xinghan' ? `受到所有伤害 -${treasureDraft.buyi}%` : treasureDraft.id === 'weizhisan_gong' ? `火攻、燃烧伤害 +${treasureDraft.yanshi}%` : treasureDraft.id === 'jinjiu' ? `主动战法伤害 +${treasureDraft.kangli}%` : treasureDraft.id === 'shanjun' ? `攻击属性 +${treasureDraft.xiaorui}%` : treasureDraft.id === 'tongsu' ? `主动、追击伤害 +${treasureDraft.kangli}%` : treasureDraft.id === 'yuanrong' ? `追击伤害 +${treasureDraft.wuwei * 2}%` : treasureDraft.id === 'youpiao' ? `主动策略伤害 +${treasureDraft.miaosuan}%` : treasureDraft.id === 'wuhao' ? `主动、追击主战法伤害 +${treasureDraft.kangli * 2}%` : treasureDraft.id === 'longlin' ? `追击主战法伤害 +${treasureDraft.kangli * 2}%` : treasureDraft.id === 'xushibishou' ? `攻击伤害无视目标防御 ${(treasureDraft.podi * 1.5).toFixed(1)}%` : treasureDraft.id === 'louying' ? `攻击、谋略 +${treasureDraft.yingcai}` : treasureDraft.id === 'tianwen' ? `谋略 +${(treasureDraft.tianzi * 2.5).toFixed(1)}` : `受到所有伤害 -${treasureDraft.buyi}%` }}</span><button type="button" :disabled="!canChangeTreasurePoint(treasureSpec.second, -1)" @click="changeTreasurePoint(treasureSpec.second, -1)">−</button><span>{{ treasureDraft[treasureSpec.second] }}</span><button type="button" :disabled="!canChangeTreasurePoint(treasureSpec.second, 1)" @click="changeTreasurePoint(treasureSpec.second, 1)">+</button><button class="treasure-max-button" type="button" :disabled="!canChangeTreasurePoint(treasureSpec.second, 1)" @click="maxTreasurePoint(treasureSpec.second)">点满</button></div>
                    <div class="treasure-fixed"><strong>{{ treasureSpec.fixedName }}</strong><span>{{ treasureSpec.fixedDesc }}</span></div>
                    <h3>锻造词条（选择一条）</h3>
                    <div class="forge-options">
                        <button v-for="option in forgeOptions" :key="option.id" type="button" :class="{ selected: treasureDraft.forge === option.id }" @click="selectForge(option)">{{ option.name }}</button>
                    </div>
                    <div v-if="treasureDraft.forge" class="forge-value">
                        <span>{{ forgeOptions.find(item => item.id === treasureDraft.forge).desc }}</span>
                        <input v-model.number="treasureDraft.forgeValue" type="number" :min="forgeOptions.find(item => item.id === treasureDraft.forge).min" :max="forgeOptions.find(item => item.id === treasureDraft.forge).max" step="1">{{ forgeOptions.find(item => item.id === treasureDraft.forge).unit || '%' }}
                        <small v-if="treasureDraft.forge === 'qingyi'">可选第5回合、5–6、5–7、5–8回合（输入结束回合）</small>
                        <small v-else>可选 {{ forgeOptions.find(item => item.id === treasureDraft.forge).min }}–{{ forgeOptions.find(item => item.id === treasureDraft.forge).max }} 的整数</small>
                    </div>
                    <div class="treasure-actions"><button type="button" :disabled="treasureDraft[treasureSpec.first] === TREASURE_BASE_POINTS && treasureDraft[treasureSpec.second] === TREASURE_BASE_POINTS" @click="resetTreasurePoints">重置加点</button><button type="button" @click="treasureDraft = null">选择其他宝物</button><button type="button" @click="removeTreasure">卸下</button><button type="button" :disabled="!canSaveTreasure" @click="saveTreasure">装备{{ treasureSpec.name }}</button></div>
                </div>
            </div>
        </div>
    </div>
    <div class="herolist-warp" v-show="showHeroList">
        <div class="herolist-header">
            <div class="title">{{ editingHeroPool ? '武将池' : '武将卡' }}</div>
            <div class="close" @click="showHeroList = false"></div>
        </div>
        <div class="hero-list-controls">
            <div v-if="canBrowseLandGuards" class="hero-filter-options" role="group" aria-label="武将分类">
                <button type="button" :class="{ selected: !showLandGuards }" :aria-pressed="!showLandGuards"
                    @click="showLandGuards = false">常规武将</button>
                <button type="button" :class="{ selected: showLandGuards }" :aria-pressed="showLandGuards"
                    @click="showLandGuards = true">开荒守军</button>
            </div>
            <div v-if="editingHeroPool && !showLandGuards" class="hero-pool-actions">
                <button type="button" @click="heroPoolImportInput?.click()">导入 JSON</button>
                <button type="button" @click="exportHeroPool">导出 JSON</button>
                <input ref="heroPoolImportInput" type="file" accept=".json,application/json" hidden @change="importHeroPool">
                <span>导入会更新相同武将的配置</span>
                <p v-if="heroPoolMessage" role="status">{{ heroPoolMessage }}</p>
            </div>
            <label class="hero-search">查找武将 <input v-model="heroSearch" type="search" placeholder="输入武将姓名，如袁术、关羽"></label>
            <div class="hero-sort-options" role="group" aria-label="武将排序">
                <span>排序</span>
                <button v-for="option in [{ id: 'default', name: '默认' }, { id: 'army', name: '兵种' }, { id: 'camp', name: '阵营' }, { id: 'cost', name: '统帅' }]"
                    :key="option.id" type="button" :class="{ selected: heroSort === option.id }"
                    :aria-pressed="heroSort === option.id" @click="setHeroSort(option.id)">
                    {{ option.name }}<span v-if="heroSort === option.id && option.id !== 'default'">{{ heroSortDescending ? ' ↓' : ' ↑' }}</span>
                </button>
            </div>
            <div class="hero-filter-options" role="group" aria-label="兵种筛选">
                <span>兵种</span>
                <button type="button" :class="{ selected: !selectedHeroArmies.length }" :aria-pressed="!selectedHeroArmies.length" @click="selectedHeroArmies = []">全部</button>
                <button v-for="option in heroArmyOptions" :key="option.id" type="button"
                    :class="{ selected: selectedHeroArmies.includes(option.id) }" :aria-pressed="selectedHeroArmies.includes(option.id)"
                    @click="toggleHeroFilter('army', option.id)">{{ option.name }}</button>
            </div>
            <div class="hero-filter-options" role="group" aria-label="阵营筛选">
                <span>阵营</span>
                <button type="button" :class="{ selected: !selectedHeroCamps.length }" :aria-pressed="!selectedHeroCamps.length" @click="selectedHeroCamps = []">全部</button>
                <button v-for="option in heroCampOptions" :key="option.id" type="button"
                    :class="{ selected: selectedHeroCamps.includes(option.id) }" :aria-pressed="selectedHeroCamps.includes(option.id)"
                    @click="toggleHeroFilter('camp', option.id)">{{ option.name }}</button>
            </div>
        </div>
        <div class="herolist-box">
            <div class="card" v-for="hero in visibleHeroes" :key="hero.id" @click="ConfigHeroInfo(hero.id)">
                <img :src="heroCardImage(hero.id)" class="card-img" @error="$event.target.src = '/stzboptm/assets/card/02.jpg'">
                <img src="/assets/ui/card.png" class="card-border">
                <div class="camp">
                    <img :src="`/stzboptm/assets/ui/camp${hero.camp}.png`">
                </div>
                <div class="hero-name">
                    {{ hero.name }}
                </div>
                <div class="level">
                    Lv<span>.{{ hero.landGuard?.heroLevel ?? (editingHeroPool ? heroPool[hero.id]?.config?.level ?? defaultHeroLevel : defaultHeroLevel) }}</span>
                </div>
                <div v-if="hero.landGuard" class="pool-disabled">{{ hero.landGuard.landLevel }}级{{ hero.landGuard.city ? '城' : '地' }}守军</div>
                <div v-else-if="editingHeroPool && heroPool[hero.id]?.enabled === false" class="pool-disabled">测评禁用</div>
                <div class="juexing"></div>
                <div class="stars">
                    <div class="star up" v-for="s in hero.star"></div>
                </div>
                <div class="range">
                    <div class="army"><img :src="`https://cbg-stzb.res.netease.com/mvvm/rc6f73b651ed47551555446b20/images/bz/${hero.army}.png`"></div>
                    <span class="icon-text">{{ hero.limit }}</span>
                </div>
                <div class="cost">
                    <div class="cost-icon"></div>
                    <div>{{ hero.cost / 10 }}</div>
                </div>
            </div>
        </div>
    </div>
    <div class="heroinfo-warp" v-if="showHeroInfo">
        <div class="heroinfo-header">
            <div class="title">武将配置</div>
            <div class="close" @click="showHeroInfo = false"></div>
        </div>
        <div class="heroinfo-box">
            <div class="card" v-for="hero in [HEROS[HeroConfig.id]]">
                <img :src="heroCardImage(hero.id)" class="card-img" @error="$event.target.src = '/stzboptm/assets/card/02.jpg'">
                <img src="/assets/ui/card.png" class="card-border">
                <div class="camp">
                    <img :src="`/stzboptm/assets/ui/camp${hero.camp}.png`">
                </div>
                <div class="hero-name">
                    {{ hero.name }}
                </div>
                <div class="level">
                    Lv<span>.{{ HeroConfig.level }}</span>
                </div>
                <div class="juexing"></div>
                <div class="stars">
                    <div class="star" :class="{'up': HeroConfig.up >= (i+1)}" v-for="(s,i) in hero.star"></div>
                </div>
                <div class="range">
                    <div class="army"><img :src="`https://cbg-stzb.res.netease.com/mvvm/rc6f73b651ed47551555446b20/images/bz/${heroArmy}.png`"></div>
                    <span class="icon-text">{{ hero.limit + (HeroConfig.bowType === 'longbow' ? 1 : HeroConfig.bowType === 'deadly' ? -1 : 0) }}</span>
                </div>
                <div class="cost">
                    <div class="cost-icon"></div>
                    <div>{{ hero.cost / 10 }}</div>
                </div>
            </div>
            <section v-if="configuredGuard" class="heroinfo land-guard-details">
                <h3>{{ configuredGuard.landLevel }}级{{ configuredGuard.city ? '城' : '地' }}守军</h3>
                <p v-if="configuredGuard.city && heroArmy">
                    {{ ARMY_OPTIONS[heroArmy].types.find(type => type.id === HeroConfig[ARMY_OPTIONS[heroArmy].typeKey])?.name }}
                    · {{ ARMY_OPTIONS[heroArmy].traits.filter(trait => HeroConfig[ARMY_OPTIONS[heroArmy].traitsKey].includes(trait.id)).map(trait => trait.name).join('、') }}
                </p>
                <p><template v-if="configuredGuard.attributeBonus">全属性 +{{ configuredGuard.attributeBonus }} · </template>战法 {{ configuredGuard.skillLevel }} 级</p>
                <template v-for="(id, index) in [configuredHero.skill, ...HeroConfig.equipskill].filter(Boolean)" :key="id">
                    <p>{{ index === 0 ? '主战法' : '携带战法' }} · {{ SKILLS[id].name }} · Lv.{{ configuredGuard.skillLevel }}</p>
                    <p>{{ SKILLS[id].desc }}</p>
                </template>
                <dl class="land-guard-attributes">
                    <template v-for="attribute in guardAttributes" :key="attribute.label">
                        <dt>{{ attribute.label }}</dt>
                        <dd>{{ attribute.value }}</dd>
                    </template>
                </dl>
                <p v-if="editingHeroPool">武将 {{ HeroConfig.level }} 级 · 兵力 {{ HeroConfig.arms }}</p>
                <template v-else>
                    <label>武将等级
                        <input type="number" v-model.number="HeroConfig.level" min="1" max="50" aria-label="守军武将等级">
                    </label>
                    <label>兵力
                        <input type="number" v-model.number="HeroConfig.arms" min="1" aria-label="初始兵力">
                    </label>
                    <button class="stbtn" type="button" @click="saveConfig">保存上阵</button>
                </template>
            </section>
            <div v-else class="heroinfo">
                <div class="star-box">
                    <div class="sub-btn" @click="changeConfig('up',2)"></div>
                    <div class="stars">
                        <div class="star" :class="{'up': HeroConfig.up >= (i+1)}" v-for="(s,i) in HEROS[HeroConfig.id].star"></div>
                    </div>
                    <div class="add-btn" @click="changeConfig('up',1)"></div>
                </div>
                <div class="army-type-box">
                    <div class="left">兵种</div>
                    <div class="right infantry-choices" v-if="availableArmyTypes.length">
                        <div>
                            <button v-for="type in availableArmyTypes" :key="type.id" type="button"
                                class="infantry-option" :class="{ selected: type === selectedArmyType }"
                                :title="type.desc" :aria-pressed="type === selectedArmyType" @click="selectArmyType(type)">
                                <img v-if="type.image" :src="type.image" :alt="type.name">
                                <template v-else><span class="infantry-icon">{{ type.icon }}</span>{{ type.name }}</template>
                            </button>
                        </div>
                        <small>{{ selectedArmyType?.desc }}</small>
                    </div>
                    <div class="right" v-else>
                        <img :src="`https://cbg-stzb.res.netease.com/mvvm/rc6f73b651ed47551555446b20/images/bz/${HEROS[HeroConfig.id].army}.png`" alt="">
                        <span>{{ { 1: '弓兵', 2: '步兵', 3: '骑兵' }[HEROS[HeroConfig.id].army] }}</span>
                    </div>
                </div>
                <div class="bow-traits-box" v-if="heroArmy === 1 && HeroConfig.bowType !== 'basic'">
                    <div class="left">弓兵特性（{{ HeroConfig.bowTraits.length }}/2）</div>
                    <div class="right bow-trait-choices">
                        <button v-for="trait in BOW_TRAITS" :key="trait.id" type="button"
                            :class="{ selected: HeroConfig.bowTraits.includes(trait.id) }"
                            :disabled="HeroConfig.bowTraits.length >= 2 && !HeroConfig.bowTraits.includes(trait.id)"
                            :title="trait.desc" :aria-pressed="HeroConfig.bowTraits.includes(trait.id)"
                            @click="toggleBowTrait(trait.id)">{{ trait.name }}</button>
                    </div>
                </div>
                <div class="bow-traits-box" v-if="heroArmy === 2 && HeroConfig.infantryType !== 'basic'">
                    <div class="left">步兵特性（{{ HeroConfig.infantryTraits.length }}/2）</div>
                    <div class="right bow-trait-choices">
                        <button v-for="trait in INFANTRY_TRAITS" :key="trait.id" type="button"
                            :class="{ selected: HeroConfig.infantryTraits.includes(trait.id) }"
                            :disabled="HeroConfig.infantryTraits.length >= 2 && !HeroConfig.infantryTraits.includes(trait.id)"
                            :title="trait.desc" :aria-pressed="HeroConfig.infantryTraits.includes(trait.id)"
                            @click="toggleInfantryTrait(trait.id)">{{ trait.name }}</button>
                    </div>
                </div>
                <div class="bow-traits-box" v-if="heroArmy === 3 && HeroConfig.cavalryType !== 'basic'">
                    <div class="left">骑兵特性（{{ HeroConfig.cavalryTraits.length }}/2）</div>
                    <div class="right bow-trait-choices">
                        <button v-for="trait in CAVALRY_TRAITS" :key="trait.id" type="button"
                            :class="{ selected: HeroConfig.cavalryTraits.includes(trait.id) }"
                            :disabled="HeroConfig.cavalryTraits.length >= 2 && !HeroConfig.cavalryTraits.includes(trait.id)"
                            :title="trait.desc" :aria-pressed="HeroConfig.cavalryTraits.includes(trait.id)"
                            @click="toggleCavalryTrait(trait.id)">{{ trait.name }}</button>
                    </div>
                </div>
                <div class="level-box">
                    <div class="left">等级</div>
                    <div class="right">
                        <div class="sub-btn" @click="changeConfig('level',2)"></div>
                        <input type="text" :value="HeroConfig.level" disabled>
                        <div class="add-btn" @click="changeConfig('level',1)"></div>
                    </div>
                </div>
                <div class="level-box">
                    <div class="left">兵力</div>
                    <div class="right"><input class="troop-input" type="number" min="1" step="1" :value="HeroConfig.arms" @input="HeroConfig.arms = $event.target.value" aria-label="初始兵力"></div>
                </div>
                <div class="atk-box">
                    <div class="left"><div class="attr-icon atk"></div>攻击</div>
                    <div class="right">
                        <!-- <div class="stbtn" style="margin-right: .2vw;">MIN</div> -->
                        <div class="sub-btn" @click="changeConfig('atk',2)"></div>
                        <div class="attr-num">
                            {{ (keepTwoDecimal(HEROS[HeroConfig.id].attrs.atk + HEROS[HeroConfig.id].attrs_grow.atk * (HeroConfig.level - 1)) + (HeroConfig.bowType === 'deadly' ? 18 : 0)).toFixed(2) }} + {{ HeroConfig.extraAttrsAlloc.atk }}
                        </div>
                        <div class="add-btn" @click="changeConfig('atk',1)" title="加 1 点"></div><button class="add-all" type="button" @click="addAllPoints('atk')">全加</button>
                        <!-- <div class="stbtn" style="margin-left: .2vw;">MAX</div> -->
                    </div>
                </div>
                <div class="def-box">
                    <div class="left"><div class="attr-icon def"></div>防御</div>
                    <div class="right">
                        <!-- <div class="stbtn" style="margin-right: .2vw;">MIN</div> -->
                        <div class="sub-btn" @click="changeConfig('def',2)"></div>
                        <div class="attr-num">
                            {{ (keepTwoDecimal(HEROS[HeroConfig.id].attrs.def + HEROS[HeroConfig.id].attrs_grow.def * (HeroConfig.level - 1)) + (HeroConfig.bowType === 'deadly' ? 18 : 0)).toFixed(2) }} + {{ HeroConfig.extraAttrsAlloc.def }}
                        </div>
                        <div class="add-btn" @click="changeConfig('def',1)" title="加 1 点"></div><button class="add-all" type="button" @click="addAllPoints('def')">全加</button>
                        <!-- <div class="stbtn" style="margin-left: .2vw;">MAX</div> -->
                    </div>
                </div>
                <div class="int-box">
                    <div class="left"><div class="attr-icon int"></div>谋略</div>
                    <div class="right">
                        <!-- <div class="stbtn" style="margin-right: .2vw;">MIN</div> -->
                        <div class="sub-btn" @click="changeConfig('int',2)"></div>
                        <div class="attr-num">
                            {{ (keepTwoDecimal(HEROS[HeroConfig.id].attrs.int + HEROS[HeroConfig.id].attrs_grow.int * (HeroConfig.level - 1)) + (HeroConfig.bowType === 'deadly' ? 18 : 0)).toFixed(2) }} + {{ HeroConfig.extraAttrsAlloc.int }}
                        </div>
                        <div class="add-btn" @click="changeConfig('int',1)" title="加 1 点"></div><button class="add-all" type="button" @click="addAllPoints('int')">全加</button>
                        <!-- <div class="stbtn" style="margin-left: .2vw;">MAX</div> -->
                    </div>
                </div>
                <div class="spd-box">
                    <div class="left"><div class="attr-icon spd"></div>速度</div>
                    <div class="right">
                        <!-- <div class="stbtn" style="margin-right: .2vw;">MIN</div> -->
                        <div class="sub-btn" @click="changeConfig('spd',2)"></div>
                        <div class="attr-num">
                            {{ (keepTwoDecimal(HEROS[HeroConfig.id].attrs.spd + HEROS[HeroConfig.id].attrs_grow.spd * (HeroConfig.level - 1)) + (HeroConfig.cavalryType === 'light' ? 15 : 0)).toFixed(2) }} + {{ HeroConfig.extraAttrsAlloc.spd }}
                        </div>
                        <div class="add-btn" @click="changeConfig('spd',1)" title="加 1 点"></div><button class="add-all" type="button" @click="addAllPoints('spd')">全加</button>
                        <!-- <div class="stbtn" style="margin-left: .2vw;">MAX</div> -->
                    </div>
                </div>
                <label v-if="editingHeroPool" class="pool-evaluation">
                    <input v-model="poolEvaluationEnabled" type="checkbox">
                    {{ poolEvaluationEnabled ? '测评启用' : '测评禁用' }}（仅武将测评）
                </label>
                <div class="num-box">
                    <div class="left">剩余点数: {{ attrnum }}</div>
                    <div class="right">
                        <button class="stbtn" type="button" :disabled="!Object.values(HeroConfig.extraAttrsAlloc).some(Boolean)" @click="resetHeroPoints">重置点数</button>
                        <div class="stbtn" @click="saveConfig">{{ editingHeroPool ? '保存配置' : '保存上阵' }}</div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    <div class="skilllist-warp" v-if="skillSlot">
        <div class="skilllist-header">
            <div class="title">学习战法</div>
            <div class="close" @click="skillSlot = null"></div>
        </div>
        <div v-if="equippedSkill" class="equipped-skill-actions">
            <span>当前战法 · {{ equippedSkill.name }}</span>
            <button type="button" @click="saveSkill(0)">移除战法</button>
        </div>
        <label class="skill-search">
            战法名称
            <input v-model="skillSearch" type="search" placeholder="输入汉字、拼音或首字母"
                autocomplete="off" spellcheck="false">
        </label>
        <p v-if="skillSelectionMessage" class="skill-search-empty" role="status">{{ skillSelectionMessage }}</p>
        <div class="skilllist-box">
            <p v-if="!filteredSkillGroups.length" class="skill-search-empty" role="status">未找到匹配的战法</p>
            <div class="skill-group" v-for="group in filteredSkillGroups" :key="group.type">
                <div class="title">{{ ["","指挥","主动","追击","被动"][group.type] }}</div>
                <div class="content">
                    <div class="skill" v-for="s in group.skills" :key="s.id" @click="saveSkill(s.id)">
                        <div class="skill-container" :title="s.fixedLevel ? s.desc : s.awakened ? s.name : undefined">
                            <img :src="`/stzboptm/assets/ui/skill_${s.level === 'C' ? 'b' : s.level.toLowerCase()}.png`" alt="" class="skill-border">
                            <img :src="`/stzboptm/assets/ui/skill_${skilltypeclass[s.type - 1]}.png`" alt="" class="skill-type">
                            <div :class="`skill-name ${s.level.toLowerCase()}`">
                                <span v-if="s.awakened" class="awakened-skill-name">{{ s.name.slice(0, -1) }}</span>
                                <template v-else>{{ s.name }}</template>
                            </div>
                            <span v-if="s.awakened" class="awakening-badge">觉</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="scss" scoped>
.pool-disabled {
    position: absolute;
    z-index: 1;
    top: 5%;
    right: 5%;
    padding: 2px 5px;
    background: #3b2422;
    color: #ffe4d5;
    font-size: clamp(11px, 1vw, 16px);
}
.pool-evaluation {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 0;
    color: #ead49b;
    font-size: clamp(14px, 1vw, 18px);
}

.land-guard-details {
    box-sizing: border-box;
    color: #f0e3c4;
    padding: clamp(12px, 3vw, 36px);
    font-size: clamp(14px, 1.3vw, 20px);

    h3 { margin: 0 0 10px; }
    p { margin: 6px 0; }

    .land-guard-attributes {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 4px 18px;
        margin: 12px 0;
    }

    dd { margin: 0; }
    label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin: 4px 12px 4px 0;
    }
    input { width: 5em; }
    button { margin: 8px 0; }
}

.team-config-warp {
    display: flex;
    align-items: center;
    justify-content: center;
    position: fixed;
    width: 100vw;
    height: 100vh;
    top: 0vh;
    left: 0;
    background-color: rgba(0, 0, 0, .4);
    z-index: 2;

    &>.box {
        position: relative;
        width: 160vh;
        height: 80%;
        background-color: black;
        background-image: url(/assets/ui/bg2.png);
        background-position: right;
        background-size: cover;
        background-repeat: no-repeat;
        display: flex;
        flex-direction: column;

        &>.header {
            position: sticky;
            top: 0;
            z-index: 10;
            height: 10%;
            background-color: rgb(255, 0, 43);
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-shrink: 0;
            color: #e4dd9e;


            &>.title {
                letter-spacing: 0.1vw;
                font-family: "FZLBJW_B";
                font-size: 2.2vw;
                margin: auto;
            }

            &>.close {
                width: 5%;
                height: 100%;
                background-image: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAAA8CAYAAAA6/NlyAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAA5wSURBVGhD7VoLcFTVGb77zmazm5BsNgkkEUhIhCAihGR3qUCto2PtOFOtHUfHcWwp06FjKx2R0T6kUkXCQ6lQnaoz1qLitFLfL1B5CIGEhQRCEkJC3pvHJrvZJJvNvvt/Z+8Nm2Q3u3nQ0hm+mT/3nHNvzr3f+R/nP+csdx3XcR3XcR3/BWw3GnUvFxXN46sxQ8xfw+LFpUuT+OI1AxDFVebx3OgTiV7fVliYT1Up2mKBiL+GRYnRmCMNBNZ6Oe4Lh9tdHi+VJsdJpQsCgUDu4ydOvMY/xm1buVK96fjxAb56VbF16dK5cqXyeQnHLRGJRAWeQIALcJyFbj21sbT0jeBTkTEh4V1G43qR37+XCPItHBcQXfkXsUi0Y0Np6cb7MzOVqP+zrc3JblxdyHcbjS6+zIGwAPrOAxtPnryPr4bFhCZN1P4SLIQfF38g8MSfli3bCKIQaJq/9T8BafzeF4qLL1AxIdgyHhEJw5z5IjMD6ozJWCTFxZXs0OvPoQyzfiw3V8FuXCXs1Os38sWwUEgki3YaDO1UjAu2jAa5wni8pNcXS3y+B8SBwGq/mMYERHkRiAsCg6Jr2sq0tLxvOzo+KbNa3ehj/aJFCeUWCyvPFEr0+i0SkWgz3ikIU0aI+EkIiuWpqRnfdXZ+RWUKQVeAZ8Zhd3Excwz6U0eE81hjGIy8mPyIPoQbdLvf8QUCbyRpNGfYA4QNhw/38cVpYYfReIRixirOz1OKgNC7NTbbQ2/U1r7DVxnCmnTA738YVxqNPCLkJxG4jQJGCx2ALJAglz+oVii+7h8cfPRSd7cXZLcVF2c+M83prcRgeIuRnSRmq1QP0WVOsBZEWMKPl5fva3c4KlAmKjyd8NYQDiqZbFdafPwvULa7XNojfX3D7MYUAM1KxWKmgMnA4/d3JMrlP7wvJ2cFVTXB1shBK66kqmqt2es1kb2SozKB7fK3w4OitpdGxYNO1UT6uRUr3r9ks9kPNzVx6/LytCUrVqQHn4wNO4qLz1IcCZqxIFEgI/VA4iWSDLfPZ3+/oWGImuXBu5EJK386f/4svhwzyOxGZTxKqfTehVrtm/ffcEPGdzZbzFpGhrdLrw9Qf0v5pkmDLPTi02Vl26kIdxqJ2JHMlJEl0ssLdbrPicUVIoKBxwjSCSPa73aXPWsy3XmPVitbmZ+PKQzJw7goDrKBuDgbX530+xBPbC5X52aTaQ9VrSQtJCaSTpKJCfPQZ6tU+Vlqdf492dmPyCQSllXFCoGwgN6hoZu3VlY2UFHwj1F2Cs3yxSBiIIx/EJ7y+/2uJ06d2kJFvPcSCXIEMwkb3EgmjRGGsH9qcTjqjnd2ntlUVvabnuFhM0ZRkGigF8SFilKhQPaG+V/68sqVo3yakUWfoRINPh8nIsHV6Xb376+vxzQEcjUk1STQ7IglhU08QoDBc5D0k/SQ2I91dn6brlTmZMTHs3A/cRgbD7FEkn1rRoaBLOYTs9Ppq+zpYfn3zuLiDkpgEmIiycPh8djkIhGzOJvb3f7M2bMvUZ9dVIVGodl6kuiJRwQIjj+bZPEdmZkP352d/RNKNFhjqFmFA0VwUgNdxWJ2BZ48cUK9d80a+fDwcAf9bzD/jZEwJTvMFWhxIwbZLRUV+6jaRnKZpJfkFMk4TIawAIT4TJJsnVK5YtPSpS9QJ5FcYwQgTP7l5aTSUe+U+v0jUwZDDIQpKLXPUiiYhV3u6yvbU1PzIbsRNOPzJNBsWEyFMABXSCXJJpm7ubDwZY1CwRbmUVO/QMBDpiuJZZCAsb15fT64GMPXZvOBg21tlVT0kMCMkdLCpEeeGYtoPhwJsGAENJiO57DZfHqOWq0ljc+LlpyALF0okwlWg5fICO3tvYaGvUqJREHaTf2jyfTwJbsd4wFy0Cq0C5MWvCvsyE+VMIAOMbLYbeDOWiwtark8kKVSFaA+Eehr8EFRyQIC4SoyXbqIeoeH2/9WU/MqxY4sqiOQlpJg+sG8jqwKGBWoQjEdwqFgpKtttmpvINCbl5hoZK0zABD+xmz+4GBzcwXl6B1HOzoOUhOIgSxMGGtfkB0kASb0qZkiDGBPy9o4MDBIdtucm5S0mgWgKCYeDRe7ug7tb2r6etjvH2hzOEAQg9tK0kiCTArvjajRsZhJwngpJviWhv5+rn5goLlIp1s9HcKl3d2ff9re/pUTiUXQR+tImkmgTZAdSShiRUyRchIQ5tijDX19R357/PjtfH3KsLpc3GqtFkWQRUoKjU55h3SmCYfi6PqCgtV8eUow6HR3rZs3L+9IT8+H63Jz+dbpYSZNWgCChn+HXr+OpqmS6Xkwx2lVqsJbUlNrdldXH9uwaNHckxYLTHnKuBqEsbP4Z5lYvA3lMYRRjTodUUrmdvl8A9QHS2fpmrNSp5v/wvnzB7YbjckHW1sjJhbRMOOEQVYqFv+Or4YSRvhCwhGVMC38JSDr8noHqeyViMVpfS6X6tY5c7zPlJcfwXHLHVlZqqkQn1HCO43G16Qi0eN8lSGEMCYpEa1wrHa320xzajLfHhFEVmx3udpkHKdIjovLUkqlP1qg0Rx77syZqny1uliiUHS29ffHPCUBUUc7VrxkNO4mU/w1pY6sHs52sec15HLZUU6Uy1Nw9YnFzOknip7dTudFtVSqU8pks9w0RdGAfW9rRUVZpkajJsKT8ukZidK7DIYqkOWrDJFGEkQh56zW0n0NDTvRJnxEpBSJgl8+rXMrnbT+RZ3+/7v7c3MXcP39wlkWGUFsmDZhInuI1qYT5s9Yu0KETb6WwcG6Y93dH5f39LSctVrfZw8RJvqYHI1mzYDX2+31+63UmXN5cvIFWikI5oycPiZMy4eJ7GUisoyvMggmLYCWcy6QpcDDtFDV21u6t7b2370uF5KHxnO9veU6lUqZoVQuwv2JQH6vHfB4KkSBgIz60xQkJSWcsliO0i0YR0i4iIwpEd5eVDSPomQ9vWE2aY2RFCQUCFAuv3+YVlEaPHd5YODCq7W1n9KtDhKkipAWIt0wT6PJ1iqV88elomP6TBCLsz5qbf27jtbf2SrVXWvmzDEcam/HPha4QGZ28QCynFiMbZR41EEkEoZpLk3mNwY+a2l59536+m+oiAU6kv+LJN0k2C8bOm2xXJinVmenKBTzqX4FIf1jKMQ0IKTZ4i2VlY/Y3O6e/KSk++ar1SJTT8+x4FMzTJg0+zZdFgRr4QnTWtVL7WKFRKLCfZD9sq3tJN1Cst9EgmMcLNYFH8Ryj5FOkMsVpLmbgs2EkP5RAmHg++npd/+joWEHJe8Ny7Xap+cmJBw709uLPeiZIbxLr7/9ztmztwZEIgQoNqUAHp9vkBINti9FRD02mjeFORbE99fX7zna2QmSWNZheYfdxHBLOka6xmZrohsDeRqNnrWOGVCBMA2k4pbk5IQ3L116r3FwcF+OWr2KIy3DVwhj/OIKYiK83WD4Ob34XwGxuEAiEqVAayFCuUbwq6gskZFWqSpxeL19z54792JzP60Vg/tNcAOczoNspKiK1dZQY39/R5fT2bgsNfU2CnjBOzzoG9jPLiA0L+fPSUio+6a9/RyZdAuRxWE8rGjkJxFjEZUwyBKb1/nquPkVZGmaYEeqjDgJJQdDfygvL5FIJDYKMv0UuLAhjgCFs+KIo08AYaSL1k6n09k5NNR4c0rKbeyOgODYjiAjPv4HX7S24qQBfYMsBjMi4bHfPwrPFxWlUE57jDgs5JvCzpVk1i7SLPupg4fMetPJk7+n4jARbvb5fFjHYjsGmh117DIBVPw1N0EmW/Xs8uXstyZuyq3lMtmo32/g9INmg+any8tx8Aa3ACcMXNiUM6KGSwyGH1PQeZciQDb1MJLJhI7QoMfTS/NpW6JCkYY6ovJTp049R0W8uI3MEVuoiMow65iTAwKehQy6aVr7tqPjc71Ot4ZMOHmshuFWcokkKVkmqzpvs8GSELTCkgUiEr4zPf0uSosepCLIekmzYrzKTy+ATZIM97hcrVlxcQsRSA6bzR/9tboacyxMC+c5CE6IxEj/JoycEwCku6UU/A51dJQSMa+SYoRcJJJTWQ6yPnwPiVIuX3LUbN5Pz8MlIrpNWMI7Cgs3UOT9GZmyjr4UZkg8g2khdY66l5ZrllSlMldCZA80Nr75pdmMCIx72IbB8STIRvSlSQBnMxb4S7Xd3kUf4qTcOlMjl7OZAGSBDoejvKy7G1Mf5vbYCW9fsoRmFdleIrgYdeoQUZiRvdTXd9pksVTkJCYWxEmliU0DA6Vv1dW9UtnXh5dAswhM0Cx8NlZ/jQaEDT+RthNpf9PgYNfxrq6P2x2O+mVa7W0CYZg6zeE99I1VVIs40OFikBAwRgFkX6mt/WixVst+v0Uabt1TVfV2k8OB0wfsJJ4lgc/CnOHDMwk24MQCAfA0TfqdDXa7aYvJ9CTagVkKRS4lIOsfu+mmIr4pLEZFgF1FRYUU9R6lOTSRlmKzBny+bIvLVf12fT3MVb3DYGA7GbsqK9eah4aw/QItIk3EZjiSC2FauJoAeURqvB/ny8t/eeONDyxMTDTU2O2llKv/itowMGExyqTJVP2pCoX/s/b2U/DJQ2Zz3XmrFcnL5Xvmzl2sEIsTNptMa2nFgnUpzAZkccyBlI75OsnVBt6Bd8GK8B2O0z09rXPV6jSQXpOevrrGaj1MyoLljcPoGB8Ekn2cCgqmLaWkXkla7+12OpEeZpAgYGAgUIf/TnlTbQaAnyRBCijVzF+VlqafHR/PbTKZMMOMw1jC8GnseieyGgUKEmF3H6aEKQoH4hhZbK1gpGcqOE0XOLPGAVtaUUoKN1ujqf6gsXGcaY8ljDpmACwG4IuhPwcWMhzcQ3vovWsBUAiWrPBrWCcUgalx1ClFOJOOBOGkXtD4tQZYJyxQ+E6Qh59PmfD/E6BtYcq9VhV0HVcBHPcfMQLBUsmMS2oAAAAASUVORK5CYII=);
                background-position: center;
                background-size: contain;
                background-repeat: no-repeat;
                transform: scale(.7);
                cursor: pointer;

                &:active {
                    transform: scale(.6)
                }
            }
        }

        &>.tabs {
            position: relative;
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 1.6vw;
            width: 20%;
            height: 9%;
            /* background-color: aliceblue; */
            color: #a6a6a6;
            font-family: "FZLBJW_B";
            flex-shrink: 0;

            &>div:nth-child(1),
            &>div:nth-child(3) {
                cursor: pointer;
                width: 45%;
                flex-shrink: 0;
                text-align: center;
                height: 100%;
                display: flex;
                justify-content: center;
                align-items: center;
                overflow: hidden;

                &.click {
                    color: #fff;
                    box-shadow: inset 0px -20px 20px 0px rgba(140, 22, 22, .15)
                }
            }

            &>div:nth-child(2) {
                width: 0;
                height: 30%;
                border-left: #535353 solid .15vw;
            }
        }

        &>.h {
            border-bottom: #505050 solid 0.2vw;
        }

        &>.team-settings {
            width: 90%;
            min-height: 42px;
            flex-shrink: 0;
            margin: 0 auto 8px;
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: 8px;
            color: #e4dd9e;
            font-family: "FZLBJW_B";
            font-size: clamp(13px, 1vw, 17px);

            .platform-setting, .four-camp-settings { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 20px; }
            .four-camp-settings { flex-wrap: wrap; gap: 8px 16px; }
            label { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
            input[type="checkbox"] { accent-color: #bca36a; }
            select { padding: 5px 24px 5px 10px; color: #f3e4ad; background: #292622; border: 1px solid #bca36a; border-radius: 3px; }
            span { color: #bdb7a5; }
            small { color: #bdb7a5; font-size: .82em; }
        }

        &>.cards {
            width: 100%;
            flex: 1;
            min-height: 0;
            /* background-color: blue; */
            display: flex;
            flex-direction: column;
            justify-content: space-evenly;
            align-items: center;
            padding: 1vw 0 1vw 1vw;
            box-sizing: border-box;

            &>.card {
                position: relative;
                display: flex;
                background-color: rgba(0, 0, 0, .3);
                height: 30%;
                min-height: 0;
                width: 90%;
                font-family: "FZLBJW_B";

                &.hero-dragging > .image {
                    cursor: grabbing;
                    opacity: .6;
                }

                &.hero-drop-target {
                    outline: 2px solid #e4bc6e;
                    outline-offset: 2px;
                }

                &>.posname {
                    position: absolute;
                    color: #8f8f8f;
                    font-size: 1.4vw;
                    width: 1.4vw;
                    left: -2.1vw;
                    top: .1vw;
                    background-color: rgba(41, 43, 43);
                    padding: .2vw;
                    border-radius: 2px;
                }

                &>.name {
                    color: #e4dd9e;
                    font-size: 1.25vw;
                    background: rgba(0, 0, 0, .7);
                    width: 1.25vw;
                    background-color: rgba(41, 43, 43);
                    padding: .2vw;

                    &.shu {
                        background: linear-gradient(150deg, rgb(26, 175, 37, .4) 10%, hsla(0, 0%, 100%, 0));
                    }

                    &.wu {
                        background: linear-gradient(150deg, rgb(200, 9, 9, .4) 10%, hsla(0, 0%, 100%, 0));
                    }

                    &.wei {
                        background: linear-gradient(150deg, rgb(10, 50, 200, .4) 10%, hsla(0, 0%, 100%, 0));
                    }

                    &.han {
                        background: linear-gradient(150deg, rgb(160, 0, 200, .4) 10%, hsla(0, 0%, 100%, 0));
                    }

                    &.jin {
                        background: linear-gradient(150deg, rgb(0, 80, 90, .4) 10%, hsla(0, 0%, 100%, 0));
                    }

                    &.qun {
                        background: linear-gradient(150deg, rgb(125, 125, 125, .4) 10%, hsla(0, 0%, 100%, 0));
                    }
                }

                &>.image {
                    position: relative;
                    width: 31%;
                    cursor: grab;
                    touch-action: none;
                    user-select: none;

                    &>.card-troop {
                        position: absolute;
                        z-index: 1;
                        left: 50%;
                        bottom: 5%;
                        transform: translateX(-50%);
                    }

                    &>img {
                        position: absolute;
                        width: 100%;
                        height: 100%;
                        object-fit: cover;
                        object-position: center 28%;
                    }

                    &>img[src$=".png"] {
                        width: 125%;
                        left: -25%;
                    }

                    &>img.liu-xiu-art {
                        width: 100%;
                        left: 0;
                        object-position: center 28%;
                    }
                }

                &>.skills {
                    position: relative;
                    display: flex;
                    flex: 1;
                    min-width: 0;
                    /* background-color: aqua; */
                    justify-content: space-evenly;
                    /* align-items: center; */

                    &>:nth-child(1)>.skill-icon>.skill-type {
                        background-image: url(/assets/ui/skill_none.png);
                    }

                    &>:nth-child(2)>.skill-icon>.skill-type,
                    &>:nth-child(3)>.skill-icon>.skill-type {
                        background-image: url(/assets/ui/skill_add.png);
                    }

                    &>.skill {
                        display: flex;
                        position: relative;
                        width: 25%;
                        height: 100%;
                        /* background-image: url(/assets/ui/skill_s.png); */
                        background-repeat: no-repeat;
                        /* background-position: 10vw 10vw; */
                        background-position: center;
                        background-size: contain;
                        align-items: center;
                        /* justify-content: center; */
                        transform: scale(.92);
                        cursor: pointer;
                        flex-direction: column;
                        margin-top: -.3vw;

                        &>.skill-icon {
                            display: flex;
                            position: relative;
                            width: 100%;
                            height: 80%;
                            /* background-image: url(/assets/ui/skill_s.png); */
                            background-repeat: no-repeat;
                            /* background-position: 10vw 10vw; */
                            background-position: center;
                            background-size: contain;
                            align-items: center;
                            justify-content: center;
                            /* transform: scale(.8); */
                            cursor: pointer;

                            &>.skill-type {
                                width: 100%;
                                height: 100%;
                                background-repeat: no-repeat;
                                background-position: center;
                                background-size: 78%;
                                /* background-size: contain; */
                                /* transform: scale(.89); */

                                &.zh {
                                    background-image: url(/assets/ui/skill_zh.png);
                                }

                                &.bd {
                                    background-image: url(/assets/ui/skill_bd.png);
                                }

                                &.zj {
                                    background-image: url(/assets/ui/skill_zj.png);
                                }

                                &.zd {
                                    background-image: url(/assets/ui/skill_zd.png);
                                }
                            }

                            &.S {
                                background-image: url(/assets/ui/skill_s.png);

                                &~.skill-name {
                                    display: flex;
                                    color: #fff;
                                    background-image: url(/assets/ui/skill_s_b.png);
                                }
                            }

                            &.A {
                                background-image: url(/assets/ui/skill_a.png);

                                &~.skill-name {
                                    display: flex;
                                    color: #fff;
                                    background-image: url(/assets/ui/skill_a_b.png);
                                }
                            }

                            &.B, &.C, &.D {
                                background-image: url(/assets/ui/skill_b.png);

                                &~.skill-name {
                                    display: flex;
                                    color: #fff;
                                    background-image: url(/assets/ui/skill_b_b.png);
                                }
                            }
                        }

                        &>.skill-name {
                            width: 95%;
                            height: 20%;
                            display: none;
                            background-size: contain;
                            background-repeat: no-repeat;
                            background-position: center;
                            align-items: center;
                            justify-content: center;
                            font-size: 1.45vw;
                            /* margin-top: -.2vw; */
                        }
                    }
                }
            }
        }
    }
}

.herolist-warp {
    display: flex;
    flex-direction: column;
    align-items: center;
    position: fixed;
    width: 100vw;
    height: 100vh;
    top: 0;
    left: 0;
    background-image: url(/assets/ui/bg.png);
    background-position: right;
    background-size: cover;
    background-repeat: no-repeat;
    z-index: 100;

    &>.herolist-header {
        display: flex;
        justify-content: space-between;
        /* align-items: center; */
        position: relative;
        width: 100%;
        height: 11vh;
        /* background-color: #505050; */

        &>.title {
            display: flex;
            width: 30%;
            // height: 80%;
            font-family: "FZLBJW";
            font-size: 2.2vw;
            color: #d9c721;
            background-image: url(/assets/ui/title_bg.png);
            background-position: left;
            background-size: contain;
            background-repeat: no-repeat;
            /* justify-content: center; */
            align-items: center;
            padding-left: 5%;
            box-sizing: border-box;
            /* align-self: flex-start; */
        }

        &>.close {
            width: 5%;
            height: 80%;
            background-image: url(data:image/png;base64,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);
            background-position: center;
            background-size: contain;
            background-repeat: no-repeat;
            transform: scale(.6);
            cursor: pointer;
            margin-right: 3%;

            &:active {
                transform: scale(.55)
            }
        }
    }

    &>.hero-list-controls {
        width: 85%;
        box-sizing: border-box;
        padding: 8px 12px;
        display: flex;
        flex-direction: column;
        gap: 7px;
        background: rgba(20, 20, 22, .88);
        border: 1px solid #6e624c;
        color: #ead49b;
        font-size: clamp(14px, 1.1vw, 18px);

        .hero-search { display: flex; align-items: center; gap: 10px; }
        .hero-search input { flex: 1; min-width: 0; padding: 6px 10px; border: 1px solid #6e624c; background: #252628; color: #fff; font: inherit; }

        .hero-sort-options, .hero-filter-options, .hero-pool-actions {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;

            > button {
                min-width: 4.5em;
                padding: 5px 10px;
                border: 1px solid #5e5e5e;
                background: #3d3e40;
                color: #f1f1f1;
                font: inherit;
                cursor: pointer;
            }
            > button.selected {
                border-color: #d7bc77;
                background: #665a40;
                color: #ffe2a2;
            }
            > button:focus-visible { outline: 2px solid #ffe2a2; }
        }
        .hero-sort-options > span, .hero-filter-options > span { width: 3em; flex: none; }
        .hero-pool-actions > p { flex-basis: 100%; margin: 0; }
    }

    &>.herolist-box {
        display: flex;
        flex-wrap: wrap;
        position: relative;
        align-content: flex-start;
        width: 85%;
        flex: 1;
        min-height: 0;
        overflow-y: auto;

        &::-webkit-scrollbar{
            display: none;
        }

        .card {
            position: relative;
            width: 12vw;
            height: 17vw;
            background-color: #555;
            background-image: url(/assets/card/02.jpg);
            background-repeat: no-repeat;
            background-size: cover;
            background-position: center;
            margin: 0.9vw 1vw 1.1vw 1vw;
            cursor: pointer;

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

            .stars{
                display: flex;
                position: absolute;
                top: 3%;
                right: 10%;
                transform: scale(1.1);
                &>.star{
                    width: 1vw;
                    height: 1vw;
                    background: url(data:image/png;base64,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) no-repeat;
                    background-size: 100% 100%;

                    &.up{
                        background-image: url(data:image/png;base64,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);
                    }
                }
            }

            .range{
                display: flex;
                position: absolute;
                bottom: 1.3%;
                right: 2%;
                color: #fff;
                text-shadow: 0 .2vw .2vw #000;
                white-space: nowrap;

                &>span{
                    display: block;
                    position: absolute;
                    right: 10%;
                    bottom: 1%;
                    font-size: 1vw;
                }

                &>.army{
                    position: relative;
                    background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAApVBMVEUAAAAREREICAgVFRUTExMREREZGRkXFxcNDQ0SEhIQEBAUFBQgICAeHh4QEBAVFRUWFhYfHx8VFRUcHBwLCwsWFhYWFhYKCgoODg4UFBQdHR0RERENDQ0MDAwICAgHBwciIiIgICAfHx8eHh4hISEMDAwSEhIeHh4hISEiIiIUFBQPDw8XFxcbGxsfHx8JCQkwMDAlJSU0NDQrKys3NzcoKCg6OjoMbVbWAAAAKnRSTlMAFuaKIhzj2dAoCgb28MWqnnEt692YkmUPtoSAd29cVEpDPDX52Lx6Z2EQI/wwAAABrElEQVRYw93N6VLCMBSG4aCggiiIggsuuGu2Nl24/0vzNJPMmdKmhtM/jt9h+AHzvGF/fpOefnHw1NMnSZ/CGDwWaF7rJHns440hF4bWC4EFkk8SW7je3185TyyM0FMK1psSvC8YKNA9FEqTiId4/+69sLdvYeA9OFxpRGRhcCIEeLd64T7W57wZ4DkWCB4LNI+Fdae/QR8ukD13hcOwPxeirDxvO5uQeYmFkA/N/iPTYGHS+b7l8O0KIZ9KERxgO1tYhT3vOMGryTTnfLXrPzhvvs8bw8Ky4fNUBsDvhdNb9PGFOdVjgeixsHaBGTFwPGAxBdk2laay8liQ8Evs0ONmEgqK7LEQ70dsZ/Pogsq8bxYyFeePwEcW1O5ZP2StW9pCDdUbMPRdBUTO2bn3FfjgVkqlmVbBaecJBfRj1rlDWwj7S/ThQlboVl9k1hMK6BcsYneuUH3w0EcXwNffP0MfXfBn/SuL3qcvKG1nikyjjyponRUGKM3DLnzB+xfGqAWzzfQUPKWwNehJhWJrzLbQ02fGyAX0hH1BAT2xoN82rMe+DXpiYcP+/X4AX3AhFMcnM/MAAAAASUVORK5CYII=) no-repeat;
                    background-size: 100% 100%;
                    height: 2.8vw;
                    width: 2.8vw;

                    img{
                        width: 100%;
                        height: 100%;
                        transform: scale(.85);
                    }
                }
            }

            .cost{
                display: flex;
                position: absolute;
                bottom: 1%;
                left: 35%;
                color: #fff;
                text-shadow: 0 .2vw .2vw #000;
                white-space: nowrap;
                font-size: .8vw;
                align-items: center;

                .cost-icon{
                    background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAE4AAAAoCAMAAABn2TxoAAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAAL0UExURUdwTAAAAAAAAAAAAAAAAAAAANTJlgAAAAAAANTJlJ6PbwAAAAAAAAAAAOTkqwAAAAAAAAAAAEI8Lsy4jwAAACklHgAAALmthAAAAG9mTmZeR3VuUgAAADk2JrywhgAAAG5lTWZcSJiMawAAAOvcpoF1W4h9Xz86LbaogOLSnuPXoaSWdNzPmkZCM66he9LClKaadJyRbgAAALKjfOjco391WF5XQggEBE1GNtHEkpOIZc65kcq4jqOUc1dQPK2feca5jundpZWIaWpiSwAAAIZ4X9vSnpCDZId/X05EN6+deZSIZ7mogU5IN8zAkJeMapiOaZWPadjNmKWYc8a3izk0Kzc3KIF3WJmJa1hQPpCCZp+Ub5GEZ9fDmM/HlvzztCkkHKqjeLusgxYUDtPJlAAAAP7xsgAAAN3HnAAAC///0P36wI2AavHlr3U5ORIBE1xUStbJmYl5Z/vssVE6PBwFF+XToeTOnzArK/nqrg8LDSsKGg8ADF4gKM/Bk2YjK4lZTd/JnlpPR+LNn+7bp/DgqdPFlfbnrUo3OiUBEvPiq93SnoJ3Y1RLR/fostfNnOvYpWAxNZGHbOjVpP//1f3vsQEABhgRE+3bqP//y//+x2RWTP37vLapg3lgU0oWI1guM7GgfjkZJjkkLeroymReUGooLiIcGmMdJsOxiFUWJLypgkIVHx8NHD84NToSIDELHYmAY///4MXAm0pAO25nXh0BDnpyX/Hvtv//5f//+uDetJaKcubgtZ2Ue6F9ZoBXTFBHPlAWIXEuMlo/QT0KGUY8OEAwMaeSdJFmV5iRdrm3lff1zgsABGJMRIRjVDoxNIF6bbaxmrOtj0Q7QP//8P/5ufz61srDo///wUM/NSsmHSchJ1VPO31APlwfKGczNpZ7Zaimhmo1N5FfUdvesI2KcLu4pldUUEMfKFUhLLy7mqSfmvfzvUUnL25gU9TOrfn14+reqtrUpfLuzpdtW3tTSkULFIFBPoaAfe/gt9bVvvAUQeQAAABmdFJOUwAqBwwkGOoxNunOMhIB80AEJlj3IEQP8x2TfJEVUPMJg4LRDv2npmDe+f7I80XH8dLQOe/ssnc8keum+va7adj++KxlL4PmxJ5v7LvzWOm7sYDo2+M1M5ayor2bu/vh/natzFnVTdZYpMoAAATlSURBVEjH7ZZnVFNnGMcTkkApoSQ1kRXBgaUgUOtCBQW1de/ZvctLGM0iOwJZhAQiGEbK3nsje6PgXoiKKGi17r26v/S9YUiuPcfCp55Tfx/u89xz/vd3nve+5573YjCv+V9h6UjAvoHiA8oM0gRtRPfFX7yFYqXHCpsJ+Ui0pdsbkpIDER40GEpgamBSoNtqsslEZlvqFtBwNE/GZDJTamq0KbAyZcz6mCTOZvL453OkmsZfEABAT6TTwe37BYBuIFEUlBxsT7Ac73CUzUmtYNgB6puqhls6AC3Ji6jjXS6Juuz4oUttuiCE6JbzT6OjDW3QUYEkKnUX7VXP48gWZiNYYAlEu34W0J2LD0CITxUmD3UBAY21IKh/FgWHN3sZCzJuRIedZ2o+gum8LfhdqSX0gbOna7RarUzQVu1bLjgrkzEPCs7mSNLP+5B3fLfV/CVM52FHdJ5+Y/kaa5+aRk882gMAgwv0ubkCMFDAYICCP04zuI/8ZmOncPz+iTkjOquEBLdFpsNs3YKHukTRmaYzBWUM0ePci6CzupkLLuY21Uq46QlQ55TgtNF8OL7ILSHBZSNsVo5OZ8XhLJxjZjEElkawP5/GYCRWnes7rd9XrRMN9j3JE7Wdyx2UZIvThVC3jDP7e7OhvJnnQg5nvhW8wY++OyuhcAHuxc4Q7b9MY5SVgdpb+pam/ohn1c8vgYet9y+duPNQnK56H+qEHvjRbbQTClcTjHbWSqWyM9L5ZTHKcsRAJND2dKY1NpfnRdZpB8DdvXcq0zVQ56ryIFsawGBmTFWpFqN0Go2xjpPF5UpEF489GQTM1l6R/vkZ/YXcWpH4bkW6EupcNNu+pSJQTDCTp2o0aJ1SaawTZjH02t6A42mdbfHBsvJHvPj6mseN9wTi0lNOiE7pMuk9iMunNKhTKt9B6RQKI52t6jDQNR6/Vg5k1cka/tMHzxqSBOBmX/xtyRHX6dgpih8NKBRLKFCnUKB1sbHGOmXWCVnvQYk4IyflZGeLrrwg5UJKaV3Kra7uU1C385t3EaxjYzchuthYtC4uzljnlFUJAKgTi9Ww3PsLAAmoK+4+AdRhp6Kmk3EULMTsK17cJhvM5GlxcWgdj7fAWHeYkadjs6Oj2Wx2Vdyfumh2PRv2VXmVR6BuKGXiLOetg9NN4/HQOj5/DdFkBBLN1ulq4rGkPZDg4OA9fD4HXmEXnHxNfT1mOtmShMRwznL+OmQ6Pn8mSieXf+z89jAbdtrY8g5zcyIRQkIiD7FaD+Z0hRg4lHEE6ojuSM55oVT+GaKTy9E6qdTLe9Iwny8hL4gqqlRXVJSWZmTsL+bua9b/ln9lN0JYYXvUKrz7di+Y8/aSSj9BFiuVonRz/MfiQ/b0du1SZ2Zm7t37088HsvfdyC78/QeEy/lhRSxbwobR6CxE5++P0uE93nzBrA9pNvOjQivU0Daka87efdmgyy9uj1lLxe1YMholwo/M33+5sc7RBj8GGsmRuta1JLMbrvTK7kL1sRvc/QfCIIX57awiW4LlaJxCJGFM3Jd/tAL3ioNxzdyo0Ksdv3Z0hIef7Ll5Mvx6OOSXkhjf+eiD0RJHILzq54BEc97mG8OKQGAVlbBYoZAIVuhc24kc28h81Jk+Dg4O1tbWDuvXIwU2c1cttSH9F355XvNv+BvuEhvvx/2SeAAAAABJRU5ErkJggg==) no-repeat;
                    background-size: 100% 100%;
                    width: 2.8vw;
                    height: 1.3vw;
                    margin-bottom: 0.2vw;
                }
            }
        }
    }
}

.heroinfo-warp {
    display: flex;
    flex-direction: column;
    align-items: center;
    position: fixed;
    width: 100vw;
    height: 100vh;
    top: 0;
    left: 0;
    background-image: url(/assets/ui/bg.png);
    background-position: right;
    background-size: cover;
    background-repeat: no-repeat;
    z-index: 100;

    &>.heroinfo-header {
        display: flex;
        justify-content: space-between;
        /* align-items: center; */
        position: relative;
        width: 100%;
        height: 11vh;
        /* background-color: #505050; */

        &>.title {
            display: flex;
            width: 30%;
            // height: 80%;
            font-family: "FZLBJW";
            font-size: 2.2vw;
            color: #d9c721;
            background-image: url(/assets/ui/title_bg.png);
            background-position: left;
            background-size: contain;
            background-repeat: no-repeat;
            /* justify-content: center; */
            align-items: center;
            padding-left: 5%;
            box-sizing: border-box;
            /* align-self: flex-start; */
        }

        &>.close {
            width: 5%;
            height: 80%;
            background-image: url(data:image/png;base64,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);
            background-position: center;
            background-size: contain;
            background-repeat: no-repeat;
            transform: scale(.6);
            cursor: pointer;
            margin-right: 3%;

            &:active {
                transform: scale(.55)
            }
        }
    }

    &>.heroinfo-box {
        display: flex;
        flex-wrap: wrap;
        position: relative;
        width: 85vw;
        height: 85vh;
        justify-content: space-between;
        align-items: center;

        .card {
            position: relative;
            width: 18vw;
            height: 25.5vw;
            background-color: #555;
            background-image: url(/assets/card/02.jpg);
            background-repeat: no-repeat;
            background-size: cover;
            background-position: center;
            margin: 0.9vw 1vw 1.1vw 1vw;
            cursor: pointer;
            align-self: flex-start;
            margin-top: 3vw;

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
                font-size: 1.425vw;
            }

            &>.level {
                position: absolute;
                color: #e4dd9e;
                bottom: 2%;
                left: 4%;
                font-size: 1.3vw;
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

            .stars{
                display: flex;
                position: absolute;
                top: 3%;
                right: 10%;
                transform: scale(1.1);
                &>.star{
                    width: 1.5vw;
                    height: 1.5vw;
                    background: url(data:image/png;base64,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) no-repeat;
                    background-size: 100% 100%;

                    &.up{
                        background-image: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAMAAABg3Am1AAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAAMAUExURQAAABkLBRoMBhoMBhoMBhoMBhkLBRoMBhoMBhoMBhoMBhoMBhoMBhcLBRULBRoMBhoLBRMJBRMLBRoMBhgLBhQJBRYIBBoMBhcLBRgMBhoMBhMJBBYKBRkIBBkLBRMKBBUKBb8PAxYLBRoMBi0IAx4HAxIKBUUIBBQKBBgMBlsLA3gPBCILBiEIBDUNBs4UBA4LBpkTBIYJAykOCVIIA40QBBoMBmQPBG4RBCYDADYJAkcXB0wGAl8hDDoIBJ8NA7ENA94UBNMvDGIuHksOBEIYCKhRH9+fSkAJA7ddKtWAPqYxDKwRBE4HBOUWBYUUBUIqIHBEM6BrUc2kfVMlE+JJEmAKA3AvE4dFIHotDX8jDZMvDsc2DZBCG7svC8YiCLchCN4kCKkhCH4UBbJyS4ddStuue8yXY7xxOsZ1NpM3GdWRMMF2KdehWpU2FdZBEa02DZhKG2keDZtDHcxXF79GEf5dGfxMFP9xHv94IP+LJPxJE/97IPdFEvtUFv+IJP+EJP9iGv9XF/9sHf+AIv+XKP+pLf91H/s7EP9qHPMvDP+hLP+2Mv5UFvY3Dv5IE/9mG/c7D//YPfY/EPlPFe8YBfcrC/+TJv+cKv/NOv7sff1XF/9RFfpDEf9OFPI1DfYdB/UxDOsWBf5AEf9+IfdiGf/6dv+zLf/SOv/FOP+sKP/KZP+9NP/4Tf+8ZvEfB+0jCfQmCewcB+xAEf6QJv+kLf//vP+xMv+qOP//pvdzH/7tWPKDP/6hJf/ab/BoG+8sC/AmCvI8D/MhCeUyDPRSFv+vLf7zav+mQP/3gv/+XP/+Z/+sWfR8H/JcFv/BRP/CMN8wDPMVBerCb//+kPxiG+5ZFvnnkPNxG//0Xv/fdP/gQP/Njf/sR/+xYv/RSPhzKP+mS/6fUv+zTv//l/+4UvqIL//AOf8dBvrqsfntqv7saPWDKO/BUf7ybPK5Wuy6O//jaf+TMv/NdOOMSv+RO/+STf6ePP/wkOuqUvBaGfKrT/iUO+akSv/lTu1fGS7CN6cAAAB2dFJOUwBDDBIPGTgDAQUVKAhTYyE1a18dWXyCAk9LLG1/djxnVulcJIyEep5wRrTFg4mZ8XLWyZCp0zC9xJKeqbu1ldni+Pi1rqTg/a7q+e3fpfzNm7rZ763+wcDNxsrX99vz7uf63s7mxPny7PLa+u332vryy8Da8Op7pU6XAAAFLUlEQVRIx8VWVVRbWRRt3F2IGwR3aCkF6u7u7UjHXeNKhJAEAkmQQCF4cddCoQZ1m6m7d9xd1poXumamq2RNMz8z7+N+7X33O3efs++dNOl/+hBgKBjxL/AoNIvIggTOQMBAeJJoCjhgAhROWrkqWhCMClSAgIt+fs3KcBAaGbBA0pqPV8eQMagABQTiVZ/0vrCWGwELCkiAx459sXfgwuokPhEbiECwQLzxQu/Zsx/O4TAoT5ZAQkDh817vHThSV/JcEh/+5KPFssgxG0sGjhz6tA6QwBGe5B4SxgxNW3C3bnDwUN0XL8WSeNB/AiNQWAgcn7qtZOBYy9G6Q5c+3yCmsqBY1MRCkMggAAsLZhFBZNrcBXePtLQcPXbs0tHXprEFICKGgIZiEYi/XUSB0ZRgFhzEFJBJXPq0+SU/DTrrr7W0XBv8alMqncsX4ZggOCsYBsU+lMIS4BEMKp7NFadOS8t4592fS4adp5sbPE6n58qr2zasnRcbEs0lkQUMHgbqOwIEhcGNjkmKTcvY/Mqixd8N3W5tunHa3tBgb3B6bnzd9OWCl+dv2ZQxzgIKAgjgKfy0qZvfWLR4aOj61avfHv/h1qnTY+YGZ73zSv2ppuHLl5uO3/7198WL5r89J5RJedhqC5fc/P5W6/Xjra13Dn9TvKu52W62ezyeek+zva//8OF7TcMlw6337m8BbPGVgKHS0t/Kvjn0Y3+/uXFP0Z5Gs73PZjL3mcfsfY27xnY1P3hw6s5v93cvWcgFwXw1QIh4Tvr2kycv7mm09fQUF5u6i01ao8KkVdjG+uxmmxnY5sTukSULaQLMeDMi0HA8PX1r7ckTPTaTqdikMBqNWVm6boWiqKffptApTN0jI8b359KoLPBDL8YZ69/MO3/C1m3UKrQ6lVwmU+m0OrmxSFGjKC4a+cXwXgZNxPqrTYLQPD596rpz5y/WyOUqralIZZDJ5TJg0dXItLbPake3R3LIj4YCAmDERK1zd40CIJWuSJcF4MdVjDW63bXntqZzyETooxMehAbxY3Yc3H9wNDsrS6ZSAUu2vEZl1OkAvGZ2Cv0xvC+KIkhJO87s75LIDHq9Pi9Pn2fIzs6Sq2pHNbPX0/FwyOMJgqJEsFMnd2kkkszMnEyJRKLXS/Jksmy168xUOp6HntjiqGARLaUrD4BrNKV6SU6O3mAw5Ond+XFz45kwpL9Zw0WvUGc6yjNL3RpJqVRaKinVaCSasmci40H+5g5BwYUkOMqV0pydSrdb6pBKlWVqN8D0RtGYEH+JjRHFPutwqNVql0vtlpbnlDvKlICCOneFmOHvl1AsfNjT1dVq136vy+1Wu5Q7c8ql7kxlbmVCiN/wwBL5yU9Z8vMt+a6yMu/e9n250p1SqcOSW7l0OtVfkIN5pMjZ1fkWS67VWtjRVlDVvjdXrbR4rYXCMDLLDwEKik85WG2xWNs72yoKhEvjCjr27fV6vdaOuGS8v5CFMEOjrNWV+zqrCqqEicmxkTPi2ira2q2VhbMiSTywHxsY4smFlZ0FVcuFicvo4aT4kMiEuIKKAx2Fy1P8GQHcCiEJBw58MGtmVBiNTQXBI0Th4uTJwqqKwoqoUD9GoDDkMKEPPj2UROURIFgIBiQKpy9LFHZ+NCMGB/NLSJjhg+PgBF9gIVEAhcqmhSXOTAzx4xyCEhHO4XDxDCLlzysdoBB4VHYoh4YngicQkFgCD4cDTYGBH21kBJQAZ+IYcLQfp5FYNIGAnvBgQEFhBAIE8R8+W/4AABnMxy2KV2sAAAAASUVORK5CYII=);
                    }
                }
            }

            .range{
                display: flex;
                position: absolute;
                bottom: 1.3%;
                right: 2%;
                color: #fff;
                text-shadow: 0 .2vw .2vw #000;
                white-space: nowrap;

                &>span{
                    display: block;
                    position: absolute;
                    right: 10%;
                    bottom: 1%;
                    font-size: 1.5vw;
                }

                &>.army{
                    position: relative;
                    background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAApVBMVEUAAAAREREICAgVFRUTExMREREZGRkXFxcNDQ0SEhIQEBAUFBQgICAeHh4QEBAVFRUWFhYfHx8VFRUcHBwLCwsWFhYWFhYKCgoODg4UFBQdHR0RERENDQ0MDAwICAgHBwciIiIgICAfHx8eHh4hISEMDAwSEhIeHh4hISEiIiIUFBQPDw8XFxcbGxsfHx8JCQkwMDAlJSU0NDQrKys3NzcoKCg6OjoMbVbWAAAAKnRSTlMAFuaKIhzj2dAoCgb28MWqnnEt692YkmUPtoSAd29cVEpDPDX52Lx6Z2EQI/wwAAABrElEQVRYw93N6VLCMBSG4aCggiiIggsuuGu2Nl24/0vzNJPMmdKmhtM/jt9h+AHzvGF/fpOefnHw1NMnSZ/CGDwWaF7rJHns440hF4bWC4EFkk8SW7je3185TyyM0FMK1psSvC8YKNA9FEqTiId4/+69sLdvYeA9OFxpRGRhcCIEeLd64T7W57wZ4DkWCB4LNI+Fdae/QR8ukD13hcOwPxeirDxvO5uQeYmFkA/N/iPTYGHS+b7l8O0KIZ9KERxgO1tYhT3vOMGryTTnfLXrPzhvvs8bw8Ky4fNUBsDvhdNb9PGFOdVjgeixsHaBGTFwPGAxBdk2laay8liQ8Evs0ONmEgqK7LEQ70dsZ/Pogsq8bxYyFeePwEcW1O5ZP2StW9pCDdUbMPRdBUTO2bn3FfjgVkqlmVbBaecJBfRj1rlDWwj7S/ThQlboVl9k1hMK6BcsYneuUH3w0EcXwNffP0MfXfBn/SuL3qcvKG1nikyjjyponRUGKM3DLnzB+xfGqAWzzfQUPKWwNehJhWJrzLbQ02fGyAX0hH1BAT2xoN82rMe+DXpiYcP+/X4AX3AhFMcnM/MAAAAASUVORK5CYII=) no-repeat;
                    background-size: 100% 100%;
                    height: 4.2vw;
                    width: 4.2vw;

                    img{
                        width: 100%;
                        height: 100%;
                        transform: scale(.85);
                    }
                }
            }

            .cost{
                display: flex;
                position: absolute;
                bottom: 1%;
                left: 35%;
                color: #fff;
                text-shadow: 0 .2vw .2vw #000;
                white-space: nowrap;
                font-size: 1.2vw;
                align-items: center;

                .cost-icon{
                    background: url(data:image/png;base64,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) no-repeat;
                    background-size: 100% 100%;
                    width: 4.2vw;
                    height: 1.95vw;
                    margin-bottom: 0.2vw;
                }
            }
        }

        .heroinfo{
            display: flex;
            position: relative;
            width: 60vw;
            height: 90%;
            flex-direction: column;

            .army-type-box .right {
                gap: .5vw;

                > img {
                    width: 1.6vw;
                    height: 1.6vw;
                    object-fit: contain;
                }
            }

            .infantry-option {
                display: inline-flex;
                align-items: center;
                gap: .2vw;
                padding: .25vw .4vw;
                border: 1px solid #8b806b;
                background: #292a2a;
                color: #ddd;
                cursor: pointer;
                font-size: .8vw;
                white-space: nowrap;

                &.selected {
                    border-color: #e1bc68;
                    background: #5a4227;
                    color: #ffe4a5;
                }

                .infantry-icon {
                    font-size: 1vw;
                    font-weight: bold;
                }

                img {
                    width: 4.8vw;
                    height: 1.45vw;
                    object-fit: contain;
                }
            }

            .infantry-choices {
                flex-direction: column;
                align-items: flex-end !important;

                > div {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: flex-end;
                    gap: .25vw;
                }

                small { color: #d8cba9; font-size: .7vw; }
            }

            .bow-trait-choices {
                gap: .3vw;
                button {
                    padding: .3vw .5vw;
                    border: 1px solid #8b806b;
                    background: #292a2a;
                    color: #ddd;
                    cursor: pointer;
                    font-size: .8vw;
                    &.selected { border-color: #e1bc68; background: #5a4227; color: #ffe4a5; }
                    &:disabled { opacity: .5; cursor: default; }
                }
            }

            input{
                background-color: transparent;
                border: unset;
                outline: unset;
                color: #fff;
                font-size: 1vw;
                width: 4vw;
                height: 2vw;
                text-align: center;
                // padding: 0 3vw;
                box-sizing: border-box;
                user-select: none
            }

            &>div{
                display: flex;
                position: relative;
                width: 100%;
                background-color: rgba(0, 0, 0, .3);
                box-sizing: border-box;
                align-items: center;
                margin: .5vw 0;
                color: #fff;
                font-size: 1vw;
                justify-content: space-between;
                padding: 0.5vw 8.5vw 0.5vw 6vw;

                &>.right,&>.left{
                    display: flex;
                    align-items: center;
                }
            }

            .attr-icon{
                width: 2vw;
                height: 2vw;
                margin-right: .5vw;
                background-size: cover;
                &.atk{
                    background-image: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADgAAAA4CAYAAACohjseAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAU4SURBVGhD7ZpbbBRVGMf/W6QgIm6xZXvba6+2XZYSAhi1VVG0GuMlER+MFxJtYvTF6IuCkniBaBAfQIwvRl/EaEwvgQJWaFdJgQZaUGKIihiRRiNSo2Bvux2/78yczW673Z3pznR3G37pP3PmknZ++51z5rLFFcxlE2WL2px9sJyiZdZJvkqRcjKbKbOCeHIyWS+ZSE4mayX1yMlknaQROZmskZyOnEzGS6YiJ5OxkmbIybxJySheocQ70VSSMZW0Qk4m7ZJWysmkTdLMMZcs0x6Tc7SlUbhyrx3rfhf3rF2BqopSLLzmagz+fQn/DY2oR5jLLZS5lINizWIi3bL1kw1KeLAtJu2fblTmz8udWAGz8gbFEEYrKCqnNiEq13hznbamUllegmV+L75o70E4PK5tNY0GiqFKGhGMkWOuXbAA6x64Ccq4AvrBOC8p5b5irKgvJ8kjJBnWjjYNQ5I52jIZGykxcszxkz9pLZYbj8maWwPY9eELyM3N1Y4wlQ0UXd1VTwVZ7nW1Gculy0OoX+qDq7QAsNmgKEokthwbKsqKEfB70Lq7N22VTCY4pZykbW+vkPS4HTGCYaoix+cpxPKAD227j6ZlTCYS1NUNQqGwkAzUeuFxkSSNQTU07Wnx0naeeNr3cSUtkWSPLrE2gakEuXK6p2SWbN97FPV+n6gYwyLRFS2j7ctov0WSjZSrKJMk4wkm7Zbx4JNmyZpKJ5w0JsXMGpUx+hB4rPpr3OjoPGZVJSdJThSclpyET3oPnfzSGg/cziUxFbTRJMR43YUzKhktqHvqTYSU9Fd7RMXkmIyuJsv76UPo6Oyj4y2ZXSNjUgqaIidhyY6vuJJeFDnyIpWKluQJKVBnmSSPSSEpL/Rq/zGRkZExPP38dgR7Ton1MI3B6AzT/pXLq7Djrea4NwOPPXyb1po2wklW8GsKf4y3izWT4Mp92dWP2moXnMX5MWOSbwwY7q511U50dvcjpFX6mSeb8OJzD4o7pd8G/hLbDMKPV3xrGTMGWZL/QsofXTQsuf9AH82uLpQWFVD35K6q3drRPg7L193gJskTaH78bjy7/l7x7DA8PIrgYbUHGIDleLIURAsy1kiSTGfwhKiko8AupOnGLjIBcZxF+bi/aRVWU7fNyckRl5XR0RBa9x3RfosuYuSYiYKMZZVkyWp6xHKV0Owa1V0542JJc/wc9ZT4srL1/Rac/fUPsa6DSXJMPEHGMsmuQ98KyZLC6ydJSjlu//DzALbubBHrOogrx0wlyFgmeeCbk6j0lghJedkQklFd9u0dLfjlnK7qTSnHJBJkLJHkCaa75zs03uhH3nULI9tkJS8O/ost2z8X25OQUI5JJshYIsnXuYZVdaKiHJ42VUFg/ry5KFyyGId6v1cPjk9SOUaPIGOq5BPr1mD9I3doaypcwQsX/xFyLFrmLUKxYzGG6FLhyLfj9z8HtSMF/K40qRyjV5AxRfKhptVofvQuUSnZJX88O4BtH7TiHUq+fREqaHxCsaHMXYS1DfXi0rI/2Kf9BvH9Pt9a6sKIIJOy5Okz59F/6gwuD41gdCyE9z7qwM6P9+DcwAWx//Dx08jPW4RKH0lq7GoL0qx6npss9zI3rCbybtSK1Fa5lIOfbY7Ebrfz9hl/hW/Zq3sW3LbpKeW+O1emTU4yE99PpP0bJisl0y4nsUIyY+QkZkpmnJzEDMmMlZOkIpnxcpLpSGaNnMSIZNbJSfRIZq2cJJFk1stJ4knOGjlJWv6l2ejjUioEtSW/B3xJbV4hRYD/AcHRKZo5JSrkAAAAAElFTkSuQmCC);
                }

                &.def{
                    background-image: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADgAAAA4CAYAAACohjseAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAQaSURBVGhD3ZnbSxRRHMd/ay0uYgVmXgJ1vbwEGWw+SkTQWw8F1lP/RNBDvVSaEUGEL4FE9GIUWIoZYUVQKVpCLEZmIKx5CbqYZWoErrsznd+ZOevseHbmnJnZ6we+7OyZ3dnz2d/5zcyyUOhs0x8zRQfJYZJh+qzAQDlVzyUcKCSMciwXSQoCnhxL3ktaybHkraSIHEve9aSMHEveVNKJHEvOS7qRY8lZSS/kWHKuJ72UY8mZSqZDjiXrkumUY8maZCbkWDLek47kGoJVNLx9AslYJaXkgrUV6rkzbeq74S41/ucxDW7jGO7jvcci0pI+/VEUlLP9EFIlOHWiFdqOt0JLqEkf5ROeiED/4Bg8GBiF2fkf+qgluFwva5v2yAhaygXrKuAkkUKxUHMj+Hxy352qqhD+MAN9j8ao8Nz8or6HSzsJzscW0VlYyu3cUQJLs/f0ZxpkvlKYv4/y+tOwuvZPf8ZFqJJF+qMVQssyFosnJR5XpGJ+vwBC87ITFDoIsnXSKCmT5PcLYjs/K0FhOSQeIxPzMBLgPFNeJ1MJSskhMTIpLyMJnnS48+UJSsshcew7D+MA7rzNgo7k8BRvPkm4DR7TAVvmbxR0JMfgLTM3cQF6JHqSCbqSQ3hVcBOXYE9SSSYoe8u2Bd6Z0E08gDoxQazeFW3TGbwquIlLcEViFZN68AJJp7YpB54PzGdB3qQtE40lxdk5hoK3b1QOMQoiWElpyfX1KPxeXoPoRiwRekfClhy7Q7F4riibWV75S4/pAJRLuujz/j57RYLj+DeXEIqiQkmgGA4eaNRHtJ7EcfFsvv723RcQnpzRjyTMFjkk1f+D0pJT0wtw7GgLFPv9oJCK4BLDa5lsIp+/Q/uN+3RbgkTPmbH6A1RKcoP00Tz5wXrkUIhUgQyYJm4bxQdR0ntnO+7A0u9V7aBiJPWcGStBREpy4esSBAIBaN5XRyaMVdwUUAzbWrT9cbIkyQapugrXu/thPDytH00I7rI0YieISElOTEagvrYSaqv3UCnsLVxsKhExCuIoPuIvf4XIdvc8hYGhce0gYtjKISKCiLBkUZEPXr+ZJJJVULN3Nx0ziiVCx0lI5W71PIPewVH6WkFS9pwZUUFESJIJjIxPQdmuUmgKVicL6SFlo9e7zq5eGHoZpu8VxLLnzMgIIsKVRKm3pJ9+/lqB0P4G8Pu363s0vpB+PX+1B95/mtVHhBBalkZkBRGpnozMfYPnIx+hvKwU6msq6U3AwydjcO1mHywSeQmk5dyCH0hXnmiCNZU0vH02EV6SXiMt6SB4Qskq6ZTMuhwjHZI5I8fwUjJrPWeHF5I5VzkzbiRzXo7hRDJv5Bgykjnbc3aISOZd5cxYSea9HIMnWTByDKNk3vacHShZsHJZAOA/EM4+SAjr1JkAAAAASUVORK5CYII=);
                }

                &.int{
                    background-image: url(data:image/png;base64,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);
                }

                &.spd{
                    background-image: url(data:image/png;base64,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);
                }
            }

            .star-box{
                justify-content: space-around;
                padding: .5vw;
            }

            .level-box{
                justify-content: space-between;
                padding: .5vw 8.5vw;
            }

            .num-box{
                justify-content: space-between;
                padding: .5vw 8.5vw;
            }

            .add-btn,.sub-btn{
                width: 2vw;
                height: 2vw;
                background-size: cover !important;
                cursor: pointer;

                &:active {
                    transform: scale(.95)
                }
            }

            .attr-num{
                display: flex;
                justify-content: center;
                align-items: center;
                color:#e4dd9e;
                font-size: 1vw;
                width: 7vw;
                height: 2vw;
                text-align: center;
                box-sizing: border-box;
                user-select: none;
                white-space: nowrap;
            }

            .add-btn{
                background: url(data:image/png;base64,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) no-repeat;
            }

            .sub-btn{
                background: url(data:image/png;base64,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) no-repeat;
            }

            .stars{
                display: flex;
                transform: scale(1.2);
                &>.star{
                    width: 1.5vw;
                    height: 1.5vw;
                    background: url(data:image/png;base64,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) no-repeat;
                    background-size: 100% 100%;

                    &.up{
                        background-image: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAMAAABg3Am1AAAABGdBTUEAALGPC/xhBQAAAAFzUkdCAK7OHOkAAAMAUExURQAAABkLBRoMBhoMBhoMBhoMBhkLBRoMBhoMBhoMBhoMBhoMBhoMBhcLBRULBRoMBhoLBRMJBRMLBRoMBhgLBhQJBRYIBBoMBhcLBRgMBhoMBhMJBBYKBRkIBBkLBRMKBBUKBb8PAxYLBRoMBi0IAx4HAxIKBUUIBBQKBBgMBlsLA3gPBCILBiEIBDUNBs4UBA4LBpkTBIYJAykOCVIIA40QBBoMBmQPBG4RBCYDADYJAkcXB0wGAl8hDDoIBJ8NA7ENA94UBNMvDGIuHksOBEIYCKhRH9+fSkAJA7ddKtWAPqYxDKwRBE4HBOUWBYUUBUIqIHBEM6BrUc2kfVMlE+JJEmAKA3AvE4dFIHotDX8jDZMvDsc2DZBCG7svC8YiCLchCN4kCKkhCH4UBbJyS4ddStuue8yXY7xxOsZ1NpM3GdWRMMF2KdehWpU2FdZBEa02DZhKG2keDZtDHcxXF79GEf5dGfxMFP9xHv94IP+LJPxJE/97IPdFEvtUFv+IJP+EJP9iGv9XF/9sHf+AIv+XKP+pLf91H/s7EP9qHPMvDP+hLP+2Mv5UFvY3Dv5IE/9mG/c7D//YPfY/EPlPFe8YBfcrC/+TJv+cKv/NOv7sff1XF/9RFfpDEf9OFPI1DfYdB/UxDOsWBf5AEf9+IfdiGf/6dv+zLf/SOv/FOP+sKP/KZP+9NP/4Tf+8ZvEfB+0jCfQmCewcB+xAEf6QJv+kLf//vP+xMv+qOP//pvdzH/7tWPKDP/6hJf/ab/BoG+8sC/AmCvI8D/MhCeUyDPRSFv+vLf7zav+mQP/3gv/+XP/+Z/+sWfR8H/JcFv/BRP/CMN8wDPMVBerCb//+kPxiG+5ZFvnnkPNxG//0Xv/fdP/gQP/Njf/sR/+xYv/RSPhzKP+mS/6fUv+zTv//l/+4UvqIL//AOf8dBvrqsfntqv7saPWDKO/BUf7ybPK5Wuy6O//jaf+TMv/NdOOMSv+RO/+STf6ePP/wkOuqUvBaGfKrT/iUO+akSv/lTu1fGS7CN6cAAAB2dFJOUwBDDBIPGTgDAQUVKAhTYyE1a18dWXyCAk9LLG1/djxnVulcJIyEep5wRrTFg4mZ8XLWyZCp0zC9xJKeqbu1ldni+Pi1rqTg/a7q+e3fpfzNm7rZ763+wcDNxsrX99vz7uf63s7mxPny7PLa+u332vryy8Da8Op7pU6XAAAFLUlEQVRIx8VWVVRbWRRt3F2IGwR3aCkF6u7u7UjHXeNKhJAEAkmQQCF4cddCoQZ1m6m7d9xd1poXumamq2RNMz8z7+N+7X33O3efs++dNOl/+hBgKBjxL/AoNIvIggTOQMBAeJJoCjhgAhROWrkqWhCMClSAgIt+fs3KcBAaGbBA0pqPV8eQMagABQTiVZ/0vrCWGwELCkiAx459sXfgwuokPhEbiECwQLzxQu/Zsx/O4TAoT5ZAQkDh817vHThSV/JcEh/+5KPFssgxG0sGjhz6tA6QwBGe5B4SxgxNW3C3bnDwUN0XL8WSeNB/AiNQWAgcn7qtZOBYy9G6Q5c+3yCmsqBY1MRCkMggAAsLZhFBZNrcBXePtLQcPXbs0tHXprEFICKGgIZiEYi/XUSB0ZRgFhzEFJBJXPq0+SU/DTrrr7W0XBv8alMqncsX4ZggOCsYBsU+lMIS4BEMKp7NFadOS8t4592fS4adp5sbPE6n58qr2zasnRcbEs0lkQUMHgbqOwIEhcGNjkmKTcvY/Mqixd8N3W5tunHa3tBgb3B6bnzd9OWCl+dv2ZQxzgIKAgjgKfy0qZvfWLR4aOj61avfHv/h1qnTY+YGZ73zSv2ppuHLl5uO3/7198WL5r89J5RJedhqC5fc/P5W6/Xjra13Dn9TvKu52W62ezyeek+zva//8OF7TcMlw6337m8BbPGVgKHS0t/Kvjn0Y3+/uXFP0Z5Gs73PZjL3mcfsfY27xnY1P3hw6s5v93cvWcgFwXw1QIh4Tvr2kycv7mm09fQUF5u6i01ao8KkVdjG+uxmmxnY5sTukSULaQLMeDMi0HA8PX1r7ckTPTaTqdikMBqNWVm6boWiqKffptApTN0jI8b359KoLPBDL8YZ69/MO3/C1m3UKrQ6lVwmU+m0OrmxSFGjKC4a+cXwXgZNxPqrTYLQPD596rpz5y/WyOUqralIZZDJ5TJg0dXItLbPake3R3LIj4YCAmDERK1zd40CIJWuSJcF4MdVjDW63bXntqZzyETooxMehAbxY3Yc3H9wNDsrS6ZSAUu2vEZl1OkAvGZ2Cv0xvC+KIkhJO87s75LIDHq9Pi9Pn2fIzs6Sq2pHNbPX0/FwyOMJgqJEsFMnd2kkkszMnEyJRKLXS/Jksmy168xUOp6HntjiqGARLaUrD4BrNKV6SU6O3mAw5Ond+XFz45kwpL9Zw0WvUGc6yjNL3RpJqVRaKinVaCSasmci40H+5g5BwYUkOMqV0pydSrdb6pBKlWVqN8D0RtGYEH+JjRHFPutwqNVql0vtlpbnlDvKlICCOneFmOHvl1AsfNjT1dVq136vy+1Wu5Q7c8ql7kxlbmVCiN/wwBL5yU9Z8vMt+a6yMu/e9n250p1SqcOSW7l0OtVfkIN5pMjZ1fkWS67VWtjRVlDVvjdXrbR4rYXCMDLLDwEKik85WG2xWNs72yoKhEvjCjr27fV6vdaOuGS8v5CFMEOjrNWV+zqrCqqEicmxkTPi2ira2q2VhbMiSTywHxsY4smFlZ0FVcuFicvo4aT4kMiEuIKKAx2Fy1P8GQHcCiEJBw58MGtmVBiNTQXBI0Th4uTJwqqKwoqoUD9GoDDkMKEPPj2UROURIFgIBiQKpy9LFHZ+NCMGB/NLSJjhg+PgBF9gIVEAhcqmhSXOTAzx4xyCEhHO4XDxDCLlzysdoBB4VHYoh4YngicQkFgCD4cDTYGBH21kBJQAZ+IYcLQfp5FYNIGAnvBgQEFhBAIE8R8+W/4AABnMxy2KV2sAAAAASUVORK5CYII=);
                    }
                }
            }

            .stbtn{
                background-image: url(/assets/ui/stbtn-1.png);
                background-size: cover;
                background-repeat: no-repeat;
                background-position: top;
                font-size: 1.4vw;
                text-align: center;
                padding: 0.22vw 0.9vw;
                cursor: pointer;
                letter-spacing: 0.1vw;
                font-family: "FZLBJW_B";
                color: #000;

                &:active {
                    transform: scale(.95)
                }
            }
        }
    }
}

.skilllist-warp {
    display: flex;
    flex-direction: column;
    align-items: center;
    position: fixed;
    width: 100vw;
    height: 100vh;
    top: 0;
    left: 0;
    background-image: url(/assets/ui/bg.png);
    background-position: right;
    background-size: cover;
    background-repeat: no-repeat;
    z-index: 100;

    &>.skilllist-header {
        display: flex;
        justify-content: space-between;
        /* align-items: center; */
        position: relative;
        width: 100%;
        height: 11vh;
        /* background-color: #505050; */

        &>.title {
            display: flex;
            width: 30%;
            // height: 80%;
            font-family: "FZLBJW";
            font-size: 2.2vw;
            color: #d9c721;
            background-image: url(/assets/ui/title_bg.png);
            background-position: left;
            background-size: contain;
            background-repeat: no-repeat;
            /* justify-content: center; */
            align-items: center;
            padding-left: 5%;
            box-sizing: border-box;
            /* align-self: flex-start; */
        }

        &>.close {
            width: 5%;
            height: 80%;
            background-image: url(data:image/png;base64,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);
            background-position: center;
            background-size: contain;
            background-repeat: no-repeat;
            transform: scale(.6);
            cursor: pointer;
            margin-right: 3%;

            &:active {
                transform: scale(.55)
            }
        }
    }

    &>.equipped-skill-actions {
        display: flex;
        align-items: center;
        gap: 12px;
        align-self: stretch;
        margin: 0 7.5%;
        padding: 6px 0;
        color: #ead49b;
        font-size: clamp(14px, 1.1vw, 18px);

        button {
            min-height: 38px;
            padding: 6px 12px;
            border: 1px solid #966d60;
            background: #482c29;
            color: #fff1e7;
            font: inherit;
            cursor: pointer;
        }
    }

    &>.skill-search {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 85%;
        box-sizing: border-box;
        padding: 6px 0;
        color: #ead49b;
        font-size: clamp(14px, 1.1vw, 18px);

        input {
            flex: 1;
            min-width: 0;
            max-width: 360px;
            min-height: 38px;
            padding: 6px 10px;
            border: 1px solid #6e624c;
            background: #252628;
            color: #fff;
            color-scheme: dark;
            font: inherit;
            user-select: text;

            &:focus-visible {
                outline: 2px solid #d7b977;
                outline-offset: 2px;
            }
        }
    }

    &>.skilllist-box {
        display: flex;
        // flex-wrap: wrap;
        position: relative;
        align-content: flex-start;
        width: 85%;
        height: 80%;
        min-height: 0;
        overflow-y: auto;
        flex-direction: column;

        &>.skill-search-empty {
            color: #ead49b;
            padding: 12px 0;
        }

        &::-webkit-scrollbar{
            display: none;
        }

        &>.skill-group{
            position: relative;
            width: 100%;
            color: #fff;

            &>.title{
                position: relative;
                margin-top: .5vw;
                width: 100%;
                border-bottom: 1px solid rgba(255,255,255,.2);
            }

            &>.content{
                width: 100%;
                position: relative;
                display: flex;
                flex-wrap: wrap;

                &>.skill {
                    display: flex;
                    position: relative;
                    width: 11.5vw;
                    height: 11.5vw;
                    padding: .5vw;
                    box-sizing: border-box;
                    cursor: pointer;
                    background-color: rgba(0, 0, 0, .3);
                    margin: .3vw;

                    &>.skill-container{
                        width: 100%;
                        height: 100%;
                        transform: scale(.8);
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        position: relative;
                        top: -.6vw;

                        &>.skill-border,&>.skill-type{
                            position: absolute;
                            background-size: 100% 100%;
                            // transform: scale(.8);
                        }

                        &>.skill-border{
                            z-index: 2;
                            width: 75%;
                            height: 75%;
                        }

                        &>.skill-type{
                            // top:2%;
                            // left: 3%;
                            width: 70%;
                            height: 70%;
                        }

                        &>.awakening-badge {
                            position: absolute;
                            top: 12%;
                            right: 10%;
                            z-index: 3;
                            padding: 3px 5px;
                            border: 1px solid #e2c581;
                            border-radius: 4px;
                            background: #302519;
                            color: #ffe2a0;
                            font-size: clamp(14px, 1.35vw, 21px);
                            font-weight: 700;
                            line-height: 1;
                        }

                        &>.skill-name {
                            width: 95%;
                            height: 20%;
                            display: none;
                            background-size: contain;
                            background-repeat: no-repeat;
                            background-position: center;
                            align-items: center;
                            justify-content: center;
                            font-size: 2vw;
                            display: flex;
                            color: #fff;
                            position: absolute;
                            z-index: 3;
                            bottom: -6%;
                            font-family: "FZLBJW";

                            .awakened-skill-name {
                                white-space: nowrap;
                            }

                            &.s{
                                background-image: url(/assets/ui/skill_s_b.png);
                            }

                            &.a{
                                background-image: url(/assets/ui/skill_a_b.png);
                            }

                            &.b, &.c{
                                background-image: url(/assets/ui/skill_b_b.png);
                            }
                        }
                 
                    }
                }
            }
        }
    }
}
.team-config-warp .replace-hero, .heroinfo-warp .add-all {
    align-self: center;
    flex-shrink: 0;
    padding: 5px 8px;
    color: #f3e4ad;
    background: #493a28;
    border: 1px solid #bca36a;
    border-radius: 3px;
    cursor: pointer;
    font-size: clamp(11px, .9vw, 16px);
}
.team-config-warp .replace-hero {
    position: absolute;
    z-index: 2;
    top: 8px;
    right: 8px;
    margin: 0;
    background: rgba(34, 28, 22, .9);
    box-shadow: 0 1px 5px rgba(0, 0, 0, .5);
}
.team-config-warp .replace-hero:focus-visible { outline: 2px solid #ffe2a2; outline-offset: 2px; }
.team-config-warp .treasure-slot {
    box-sizing: border-box;
    position: relative;
    width: auto;
    height: 100%;
    aspect-ratio: .68;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border: 2px solid #17191b;
    outline: 1px solid #606266;
    outline-offset: -5px;
    background: linear-gradient(145deg, #303236, #1b1d20);
    font-family: "FZLBJW_B";
    cursor: pointer;
    overflow: hidden;
}
.team-config-warp .treasure-slot:focus-visible { outline: 2px solid #e8ce82; outline-offset: -3px; }
.team-config-warp .equipped-treasure { display: block; width: 100%; height: 100%; object-fit: fill; flex: none; }
.treasure-dialog { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; padding: 16px; background: #000b; box-sizing: border-box; color: #eee9d9; }
.treasure-panel { width: min(960px, 100%); max-height: 94dvh; overflow: auto; background: linear-gradient(145deg, #3d4045, #25272a); border: 2px solid #968562; box-shadow: 0 15px 50px #000b; }
.treasure-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; border-bottom: 1px solid #796e5c; color: #ead6a0; font-size: 24px; }
.treasure-header button { border: 0; background: none; color: inherit; font-size: 32px; cursor: pointer; }
.treasure-choices { display: flex; flex-wrap: wrap; gap: 18px; padding: 24px; }
.treasure-choices button { width: 136px; padding: 0; border: 2px solid #9f8b65; background: #252323; color: #ead6a0; cursor: pointer; font-size: 18px; }
.treasure-choices button:hover, .treasure-choices button:focus-visible { border-color: #f2d591; }
.treasure-choices img { display: block; width: 100%; height: auto; aspect-ratio: 405 / 915; object-fit: contain; }
.treasure-choices img:is([src*="xinghan"], [src*="canghai"]) { object-fit: cover; object-position: left center; }
.treasure-choices span { display: block; padding: 7px; }
.treasure-art { position: relative; }
.treasure-art-label, .treasure-choices .treasure-art-label { position: absolute; bottom: 0; left: 0; right: 0; height: 9%; display: flex; align-items: center; justify-content: center; padding: 0; background: linear-gradient(#2b1818, #261416); color: #efdc9d; font-family: "FZLBJW_B", serif; font-size: clamp(10px, 1.5vw, 22px); white-space: nowrap; pointer-events: none; }
.treasure-body { display: flex; gap: 24px; padding: 20px; }
.treasure-card { position: relative; width: 230px; max-width: 30%; align-self: flex-start; }
.treasure-card img { display: block; width: 100%; object-fit: contain; }
.treasure-card img:is([src*="xinghan"], [src*="canghai"]) { aspect-ratio: 405 / 915; object-fit: cover; object-position: left center; }
.team-config-warp .equipped-treasure:is([src*="xinghan"], [src*="canghai"]) { width: 65%; object-fit: cover; object-position: left center; background: #171819; }
.treasure-settings { flex: 1; min-width: 0; }
.treasure-settings h3 { margin: 8px 0 12px; color: #ead6a0; border-bottom: 1px solid #777; font-size: 20px; }
.treasure-settings p { margin: 8px 0; color: #60d8aa; }
.treasure-point, .treasure-fixed { display: flex; align-items: center; gap: 10px; margin: 10px 0; min-height: 34px; }
.treasure-point strong, .treasure-fixed strong { flex: none; padding: 4px 10px; color: #fff; background: #426083; }
.treasure-point > span:first-of-type { flex: 1; }
.treasure-point button, .forge-options button, .treasure-actions button { cursor: pointer; border: 1px solid #a88956; background: #4c402e; color: #f5e7ba; padding: 5px 12px; }
.treasure-point button { font-size: 20px; min-width: 34px; }
.treasure-point .treasure-max-button { min-width: 58px; font-size: 15px; white-space: nowrap; }
.treasure-point button:disabled { opacity: .45; cursor: default; }
.forge-options { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.forge-options button.selected { background: #966b31; border-color: #f6d486; }
.forge-value { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 14px; }
.forge-value input { width: 64px; padding: 5px; color: white; background: #242629; border: 1px solid #b8a16c; }
.forge-value small { width: 100%; color: #c8c4ba; }
.treasure-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 22px; }
.treasure-actions button:disabled { opacity: .5; cursor: default; }
@media (max-width: 650px) { .treasure-body { gap: 12px; padding: 12px; } .treasure-card { width: 100px; } .treasure-header { font-size: 19px; } .treasure-settings h3 { font-size: 16px; } .treasure-point, .treasure-fixed { flex-wrap: wrap; font-size: 12px; } .forge-options { grid-template-columns: repeat(2, 1fr); } }
.team-config-warp .treasure-slot::before,
.team-config-warp .treasure-slot::after {
    content: "";
    position: absolute;
    width: 10px;
    height: 10px;
    border-color: #57595c;
    border-style: solid;
    pointer-events: none;
}
.team-config-warp .treasure-slot::before { top: 3px; left: 3px; border-width: 2px 0 0 2px; }
.team-config-warp .treasure-slot::after { right: 3px; bottom: 3px; border-width: 0 2px 2px 0; }
.team-config-warp .treasure-emblem {
    width: 78%;
    aspect-ratio: 1;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 40% 30%, #393b3d, #292b2e 65%, #202225);
    box-shadow: inset 0 0 0 1px #242629;
    color: #b7aa82;
    font-family: Arial, sans-serif;
    font-size: clamp(30px, 5vw, 80px);
    line-height: 1;
    transform: rotate(-8deg);
    text-shadow: 1px 2px 2px #121313;
}
.team-config-warp .treasure-label {
    width: 100%;
    padding: 3px 0;
    text-align: center;
    color: #43dda0;
    background: #161819;
    font-size: clamp(12px, 1.4vw, 25px);
    white-space: nowrap;
    text-shadow: 0 2px 2px #000;
}
.heroinfo-warp .add-all { margin-left: 8px; }
.heroinfo-warp .num-box > .right { gap: 8px; }
.heroinfo-warp .num-box button.stbtn { border: 0; }
.heroinfo-warp .num-box button.stbtn:disabled { opacity: .5; cursor: default; }
.heroinfo-warp .troop-input {
    width: 110px !important;
    min-height: 34px;
    border: 1px solid #bca36a !important;
    border-radius: 3px;
    background: #292622 !important;
    user-select: text !important;
}
@media (max-width: 900px) {
    .team-config-warp, .herolist-warp, .heroinfo-warp, .skilllist-warp {
        width: 100%; height: 100dvh; overflow: auto;
    }
    .team-config-warp > .box {
        width: 100%; height: 100dvh; overflow: auto;
    }
    .team-config-warp > .box > .header { min-height: 54px; height: 54px; }
    .team-config-warp > .box > .header > .title { font-size: 22px; }
    .team-config-warp > .box > .header > .close,
    .herolist-warp > .herolist-header > .close,
    .heroinfo-warp > .heroinfo-header > .close,
    .skilllist-warp > .skilllist-header > .close { width: 44px; height: 44px; flex: none; transform: none; }
    .team-config-warp > .box > .tabs { width: 180px; min-height: 50px; font-size: 17px; }
    .team-config-warp > .box > .team-settings { width: calc(100% - 32px); min-height: 54px; margin-bottom: 4px; gap: 6px; font-size: 13px; }
    .team-config-warp > .box > .team-settings .platform-setting,
    .team-config-warp > .box > .team-settings .four-camp-settings { flex-wrap: wrap; gap: 4px 10px; }
    .team-config-warp > .box > .cards { height: auto; flex: none; gap: 14px; justify-content: flex-start; padding: 16px 8px 24px 24px; box-sizing: border-box; }
    .team-config-warp > .box > .cards > .card { width: 100%; height: 170px; min-height: 170px; flex: none; }
    .team-config-warp > .box > .cards > .card > .posname { font-size: 12px; width: 14px; left: -19px; }
    .team-config-warp > .box > .cards > .card > .name { font-size: 13px; width: 15px; }
    .team-config-warp > .box > .cards > .card > .image { width: 32%; }
    .team-config-warp .replace-hero { top: 4px; right: 4px; padding: 3px 5px; }
    .team-config-warp > .box > .cards > .card > .skills { flex: 1; }
    .team-config-warp > .box > .cards > .card > .skills > .skill { width: 24%; }
    .team-config-warp > .box > .cards > .card > .skills > .skill > .skill-name { font-size: 11px; text-align: center; }
    .team-config-warp .treasure-slot { width: 25%; aspect-ratio: auto; outline-offset: -3px; }
    .team-config-warp .equipped-treasure { object-fit: contain; background: #171819; }
    .team-config-warp .treasure-emblem { font-size: clamp(23px, 7vw, 46px); }
    .team-config-warp .treasure-label { font-size: clamp(9px, 2.4vw, 13px); }
    .herolist-warp > .herolist-header, .heroinfo-warp > .heroinfo-header, .skilllist-warp > .skilllist-header { height: 58px; min-height: 58px; }
    .herolist-warp > .herolist-header > .title, .heroinfo-warp > .heroinfo-header > .title, .skilllist-warp > .skilllist-header > .title { width: 70%; font-size: 22px; }
    .herolist-warp > .hero-list-controls { width: 100%; padding: 8px; font-size: 13px; }
    .herolist-warp > .hero-list-controls .hero-sort-options > span,
    .herolist-warp > .hero-list-controls .hero-filter-options > span { width: 2.5em; }
    .herolist-warp > .hero-list-controls .hero-sort-options > button,
    .herolist-warp > .hero-list-controls .hero-filter-options > button { min-width: 3.5em; padding: 5px 6px; }
    .herolist-warp > .herolist-box { width: 100%; height: auto; flex: 1; padding: 8px; box-sizing: border-box; justify-content: center; }
    .herolist-warp > .herolist-box .card { width: calc((100vw - 40px) / 3); height: auto; aspect-ratio: 12 / 17; margin: 5px; }
    .herolist-warp > .herolist-box .card .hero-name, .herolist-warp > .herolist-box .card > .level { font-size: 11px; }
    .herolist-warp > .herolist-box .card .stars > .star { width: 9px; height: 9px; }
    .herolist-warp > .herolist-box .card .range > span, .herolist-warp > .herolist-box .card .cost { font-size: 10px; }
    .heroinfo-warp > .heroinfo-box { width: 100%; height: auto; overflow-y: auto; padding: 12px; box-sizing: border-box; justify-content: center; }
    .heroinfo-warp > .heroinfo-box .card { width: 120px; height: 170px; margin: 0 auto 12px; }
    .heroinfo-warp > .heroinfo-box .card .hero-name, .heroinfo-warp > .heroinfo-box .card > .level { font-size: 12px; }
    .heroinfo-warp > .heroinfo-box .heroinfo { width: 100%; height: auto; }
    .heroinfo-warp > .heroinfo-box .heroinfo > div { min-height: 44px; padding: 6px 12px; margin: 3px 0; font-size: 14px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .army-type-box,
    .heroinfo-warp > .heroinfo-box .heroinfo .bow-traits-box { flex-direction: column; align-items: stretch; gap: 8px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .infantry-choices,
    .heroinfo-warp > .heroinfo-box .heroinfo .bow-trait-choices { width: 100%; align-items: stretch !important; }
    .heroinfo-warp > .heroinfo-box .heroinfo .infantry-choices > div {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
        gap: 8px;
    }
    .heroinfo-warp > .heroinfo-box .heroinfo .infantry-option {
        min-width: 0;
        min-height: 52px;
        justify-content: center;
        padding: 6px 8px;
        font-size: 14px;
    }
    .heroinfo-warp > .heroinfo-box .heroinfo .infantry-option img { width: 110px; max-width: 100%; height: 36px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .infantry-option .infantry-icon { font-size: 22px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .infantry-choices small { font-size: 12px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .bow-traits-box > .bow-trait-choices {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));
        gap: 8px;
    }
    .heroinfo-warp > .heroinfo-box .heroinfo .bow-trait-choices button { min-height: 44px; padding: 8px 10px; font-size: 14px; }
    .heroinfo-warp > .heroinfo-box .heroinfo input { width: 52px; height: 32px; font-size: 16px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .add-btn, .heroinfo-warp > .heroinfo-box .heroinfo .sub-btn { width: 30px; height: 30px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .attr-icon { width: 24px; height: 24px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .attr-num { width: 60px; height: 32px; font-size: 14px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .stars > .star { width: 16px; height: 16px; }
    .heroinfo-warp > .heroinfo-box .heroinfo .stbtn { font-size: 16px; padding: 7px 12px; }
    .skilllist-warp > .skill-search { width: 100%; padding: 8px 10px; }
    .skilllist-warp > .skill-search > input { max-width: none; font-size: 16px; }
    .skilllist-warp > .skilllist-box { width: 100%; height: auto; flex: 1; padding: 10px; box-sizing: border-box; }
    .skilllist-warp > .skilllist-box > .skill-group > .title { font-size: 16px; margin-top: 12px; }
    .skilllist-warp > .skilllist-box > .skill-group > .content > .skill { width: calc((100% - 24px) / 3); height: auto; aspect-ratio: 1; margin: 4px; }
    .skilllist-warp > .skilllist-box > .skill-group > .content > .skill > .skill-container > .skill-name { font-size: 12px; text-align: center; }
}
.team-config-warp > .box { height: 90%; max-height: 1100px; }
.team-config-warp > .box { overflow-y: auto; }
@media (min-width: 901px) {
    .team-config-warp > .box > .cards { flex: none; min-height: 0; height: auto; gap: clamp(16px, 2vh, 28px); justify-content: flex-start; padding: 20px 0 28px 1vw; }
    .team-config-warp > .box > .cards > .card { flex: none; height: clamp(220px, 28vh, 360px); min-height: 220px; }
}
.team-config-warp .my-builds { width: 90%; max-height: 190px; min-height: 0; overflow-y: auto; flex: none; box-sizing: border-box; margin: 2px auto 10px; padding: 10px 12px; border: 1px solid #66573d; background: rgba(14, 16, 17, .82); color: #ead6a0; font-size: 14px; }
.my-builds-actions, .my-build-row { display: flex; align-items: center; gap: 8px; }
.my-builds-heading { cursor: pointer; }
.my-builds-heading span { float: right; font-size: 13px; }
.my-builds[open] .my-builds-heading, .environment-teams[open] summary { margin-bottom: 8px; }
.my-builds summary:focus-visible, .environment-teams summary:focus-visible { outline: 2px solid #ead6a0; outline-offset: 3px; }
.my-builds-heading strong { font-size: 18px; }
.my-builds-heading span, .my-build-row span, .my-builds-empty { color: #bab9ae; }
.my-builds-actions, .my-build-row { flex-wrap: wrap; margin: 6px 0; }
.my-builds-actions input:not(.preset-file), .my-builds-actions select, .my-build-row input, .team-config-warp .team-settings input { box-sizing: border-box; min-width: 0; padding: 5px 8px; color: #f5ebd5; background: #282929; border: 1px solid #827454; border-radius: 3px; }
.my-builds-actions input:not(.preset-file) { width: 180px; }
.my-builds-actions .evaluation-count input { width: 6em; margin-inline-start: 4px; }
.my-build-row { border-top: 1px solid #4b4942; padding-top: 6px; }
.my-build-row input { width: 150px; }
.my-build-row span { flex: 1; min-width: 175px; }
.my-builds button { cursor: pointer; padding: 5px 10px; color: #f6e8bd; background: #4c402e; border: 1px solid #a88956; border-radius: 3px; }
.my-builds button:hover { background: #6a5535; }
.my-builds .preset-file { display: none; }
.my-builds-message { margin: 5px 0; color: #70dda7; }
.team-config-warp .team-settings input { width: 64px; }
.team-config-warp .environment-teams { width: 90%; max-height: 190px; min-height: 0; overflow-y: auto; flex: none; box-sizing: border-box; margin: 2px auto 10px; padding: 10px 12px; border: 1px solid #66573d; background: rgba(14, 16, 17, .82); color: #ead6a0; font-size: 14px; }
.environment-teams .my-builds-heading span { color: #bab9ae; font-weight: normal; }
.environment-actions, .environment-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
.environment-row { padding-top: 8px; border-top: 1px solid #4b4942; }
.environment-actions > input, .environment-row > input { width: 150px; }
.environment-row > span { flex: 1; min-width: 165px; color: #bab9ae; }
.environment-teams input, .environment-teams select { box-sizing: border-box; min-width: 0; padding: 5px 8px; color: #f5ebd5; background: #282929; border: 1px solid #827454; border-radius: 3px; }
.environment-teams label { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.environment-teams label input { width: 60px; }
.environment-teams button { cursor: pointer; padding: 5px 10px; color: #f6e8bd; background: #4c402e; border: 1px solid #a88956; border-radius: 3px; }
.environment-teams button:hover { background: #6a5535; }
.environment-land-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.environment-land-tabs button { background: #282929; }
.environment-land-tabs button[aria-pressed="true"] { color: #1f180e; background: #e7cd93; border-color: #e7cd93; font-weight: 600; }
.environment-land-tabs button:focus-visible { outline: 2px solid #ead6a0; outline-offset: 2px; }
.environment-teams .environment-file { display: none; }
.environment-message { margin: 5px 0; color: #78dfa4; }
.environment-empty { color: #bab9ae; }
.team-config-warp .my-builds, .team-config-warp .environment-teams { max-height: none; overflow: visible; border-radius: 8px; padding: 12px 16px; }
.my-builds-list, .environment-list { display: grid; gap: 8px; margin-top: 10px; }
.my-build-row, .environment-row { display: flex; flex-wrap: nowrap; align-items: center; gap: 10px; margin: 0; padding: 10px 12px; border: 1px solid #4d493e; border-radius: 6px; background: rgba(255, 255, 255, .035); }
.build-identity { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.build-identity strong, .build-identity span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.build-identity strong { color: #f4e7c6; font-size: 15px; font-weight: 600; }
.build-identity span { color: #aeb4b0; font-size: 12px; }
.my-build-row .row-load, .environment-row .row-load { flex: none; white-space: nowrap; border-color: #b99b64; background: #57462b; }
.my-builds-actions.library-create, .environment-actions.library-create { margin: 12px 0 8px; gap: 8px; }
.library-create > input:first-child { flex: 1; width: auto; max-width: 290px; }
.evaluation-settings { margin: 8px 0; padding: 8px 10px; border: 1px solid #4c493f; border-radius: 5px; background: rgba(255, 255, 255, .025); }
.evaluation-settings > summary { cursor: pointer; color: #e8d8ae; }
.evaluation-settings > summary span { margin-left: 8px; color: #aeb4b0; font-size: 12px; }
.evaluation-settings .my-builds-actions { margin-top: 10px; }
.row-actions, .library-tools { position: relative; flex: none; }
.library-create > button,
.my-build-row > button,
.environment-row > button,
.library-tools > summary,
.row-actions > summary {
    box-sizing: border-box;
    display: inline-flex;
    height: 32px;
    align-items: center;
    justify-content: center;
    padding: 0 12px;
    line-height: 1;
    vertical-align: middle;
}
.row-actions[open], .library-tools[open] { z-index: 30; }
.row-actions > summary, .library-tools > summary { list-style: none; cursor: pointer; white-space: nowrap; padding: 5px 10px; color: #dccca9; border: 1px solid #71664e; border-radius: 4px; background: #30312e; }
.row-actions > summary::-webkit-details-marker, .library-tools > summary::-webkit-details-marker { display: none; }
.row-actions > summary:hover, .library-tools > summary:hover { background: #494438; }
.row-actions > summary:focus-visible, .library-tools > summary:focus-visible, .evaluation-settings > summary:focus-visible { outline: 2px solid #ead6a0; outline-offset: 2px; }
.row-actions-panel, .library-tools-panel { position: absolute; top: calc(100% + 6px); right: 0; z-index: 31; box-sizing: border-box; width: min(290px, calc(100vw - 40px)); max-height: min(58vh, 360px); overflow-y: auto; padding: 10px; border: 1px solid #847253; border-radius: 6px; background: #202322; box-shadow: 0 12px 32px rgba(0, 0, 0, .48); }
.environment-row .row-actions-panel { top: auto; bottom: calc(100% + 6px); }
.row-actions-group { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.row-actions-group + .row-actions-group { margin-top: 10px; padding-top: 10px; border-top: 1px solid #4c493f; }
.row-actions-group > strong { grid-column: 1 / -1; color: #d2bb88; font-size: 12px; font-weight: 600; }
.row-actions-group > label { grid-column: 1 / -1; display: flex; align-items: center; gap: 7px; color: #b8b9af; font-size: 12px; }
.row-actions-group input, .row-actions-group select { flex: 1; width: 100%; min-width: 0; padding: 5px 8px; color: #f5ebd5; background: #282929; border: 1px solid #827454; border-radius: 3px; }
.row-actions-group > button, .library-tools-panel > button { width: 100%; text-align: left; }
.row-actions-group > .opening-land-label { align-self: center; color: #d2bb88; font-size: 12px; }
.equipped-skill-level {
    z-index: 1;
    max-width: 100%;
    min-height: 25px;
    padding: 2px 3px;
    color: #f5ebd5;
    background: #282929;
    border: 1px solid #827454;
    border-radius: 3px;
    font-size: 12px;
}
.row-actions-group > .danger-action { grid-column: 1 / -1; }
.library-tools-panel { width: 156px; display: grid; gap: 7px; }
.my-builds .danger-action, .environment-teams .danger-action { color: #efb9aa; border-color: #80554d; background: #3b2926; }
.environment-list { grid-template-columns: minmax(0, 1fr); }
.environment-selection {
    position: sticky;
    top: min(9vh, 110px);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 12px;
    background: #202322;
    border: 1px solid #4d493e;
    border-radius: 6px;
}
.environment-selection span { color: #bab9ae; font-size: 13px; }
.environment-selection button { margin-left: auto; min-height: 32px; white-space: nowrap; }
.environment-selection button:disabled { opacity: .5; cursor: not-allowed; }
.environment-selection label, .environment-row .environment-select { gap: 10px; cursor: pointer; }
.environment-row .environment-select { flex: 1; min-width: 0; }
.environment-teams input[type="checkbox"] { flex: none; width: 16px; height: 16px; margin: 0; accent-color: #e7cd93; cursor: pointer; }
.environment-row.selected { border-color: #b99b64; background: rgba(185, 155, 100, .14); }
.environment-row .row-weight { flex: none; color: #aeb4b0; font-size: 12px; }
.environment-row .row-weight input { width: 54px; }
@media (max-width: 900px) {
    .team-config-warp .my-builds { width: calc(100% - 24px); max-height: none; margin-bottom: 8px; }
    .team-config-warp .my-builds-heading strong { font-size: 16px; }
    .team-config-warp .environment-teams { width: calc(100% - 24px); max-height: none; }
    .my-build-row, .environment-row { flex-wrap: wrap; }
    .environment-selection { top: 54px; gap: 8px; }
    .my-build-row .build-identity, .environment-row .environment-select { flex-basis: 100%; }
    .environment-row .row-weight { margin-right: auto; }
    .library-create > input:first-child, .environment-actions.library-create > select { flex: 1 1 100%; width: 100%; max-width: none; }
    .row-actions-panel, .environment-row .row-actions-panel {
        position: fixed;
        top: auto;
        bottom: max(12px, env(safe-area-inset-bottom));
        left: 12px;
        right: 12px;
        width: auto;
        max-height: min(60dvh, 360px);
    }
}
</style>
