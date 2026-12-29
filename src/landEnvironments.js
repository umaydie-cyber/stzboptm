import { EARLY_GAME_ENVIRONMENT_STORAGE_KEY, LEVEL_FOUR_ENVIRONMENT_STORAGE_KEY, LEVEL_SIX_ENVIRONMENT_STORAGE_KEY, LEVEL_SEVEN_ENVIRONMENT_STORAGE_KEY, LEVEL_EIGHT_ENVIRONMENT_STORAGE_KEY, LEVEL_SEVEN_CITY_ENVIRONMENT_STORAGE_KEY } from './buildPresets';
import { createLandGuardConfig } from './heroPool';
import { __HEROS__ } from './battle/heros';

const HEROS = Object.fromEntries(__HEROS__.map(hero => [hero.id, hero]));
const rosterName = heroes => heroes.map(({ id }) => HEROS[id].name).join('·');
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
export const landEnvironments = [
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
export const guardLineupsByKey = Object.fromEntries(landEnvironments.map(({ key, lineups }) => [key, lineups]));
export const defaultEarlyGameEnvironment = (lineups, landLevel) => lineups.map((lineup, index) => {
    const heros = lineup.map(slot => {
        const { id, equipskill } = typeof slot === 'number' ? { id: slot } : slot;
        return createLandGuardConfig(HEROS[id], equipskill);
    });
    return {
        id: `land-${landLevel}-team-${index + 1}`,
        name: rosterName(heros),
        weight: 50,
        build: {
            morale: 110,
            generalPlatformLevel: 0,
            fourCampLevels: { swift: 0, iron: 0, strategy: 0, martial: 0 },
            heros
        }
    };
});
