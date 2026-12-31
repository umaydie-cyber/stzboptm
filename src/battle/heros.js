/**
 * 武将配置
 * 
 * Name: 名称
 * Camp: 阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
 * Star: 星级
 * Cost: 统率
 * army: 兵种
 * Limit: 攻击距离
 * Skill: 初始技能
 * Attrs: 初始属性
 * AttrsGrow: 属性成长率
 */

const liuBeiGuard = {
    name: '刘备', camp: 4, star: 4, cost: 20, army: 2, limit: 3, skill: 1186,
    attrs: { atk: 75, def: 81, int: 72, spd: 56, des: 15 },
    attrs_grow: { atk: 0.73, def: 0.79, int: 0.62, spd: 0.39, des: 0.97 }
};

const zhangFeiGuard = {
    name: '张飞', camp: 1, star: 4, cost: 30, army: 2, limit: 1, skill: 1179,
    attrs: { atk: 99, def: 78, int: 35, spd: 28, des: 17 },
    attrs_grow: { atk: 1.56, def: 1.02, int: 0.32, spd: 0.33, des: 1.20 }
};

const luXun = {
    name: '陆逊', camp: 3, star: 5, cost: 30, army: 2, limit: 2, skill: 1029,
    attrs: { atk: 63, def: 95, int: 95, spd: 40, des: 17 },
    attrs_grow: { atk: 1.30, def: 2.09, int: 2.09, spd: 0.46, des: 1.33 }
};

const zhugeLiang = {
    name: '诸葛亮', camp: 1, star: 5, cost: 30, army: 1, limit: 3, skill: 1137,
    attrs: { atk: 49, def: 95, int: 108, spd: 55, des: 12 },
    attrs_grow: { atk: 0.79, def: 1.52, int: 2.86, spd: 0.72, des: 1.05 }
};

const empressBu = {
    id: 1270, name: '步皇后', female: true, camp: 3, star: 5, cost: 25, army: 2, limit: 2, skill: 1321,
    attrs: { atk: 70, def: 78, int: 88, spd: 36, des: 20 },
    attrs_grow: { atk: 1.22, def: 1.26, int: 1.54, spd: 0.43, des: 1.43 }
};

const luXunGuard = {
    name: '陆逊', camp: 3, star: 4, cost: 25, army: 2, limit: 2, skill: 1239,
    attrs: { atk: 68, def: 96, int: 99, spd: 25, des: 19 },
    attrs_grow: { atk: 0.73, def: 1.03, int: 1.43, spd: 0.27, des: 1.37 }
};

const luMeng = {
    name: '吕蒙', camp: 3, star: 5, cost: 35, army: 1, limit: 4, skill: 1021,
    attrs: { atk: 86, def: 92, int: 93, spd: 54, des: 9 },
    attrs_grow: { atk: 1.66, def: 2.23, int: 1.64, spd: 0.87, des: 0.87 }
};

const daQiaoGuard = {
    name: '大乔', female: true, camp: 3, star: 4, cost: 20, army: 1, limit: 3, skill: 1153,
    attrs: { atk: 57, def: 75, int: 82, spd: 54, des: 11 },
    attrs_grow: { atk: 0.64, def: 0.84, int: 1.01, spd: 0.60, des: 0.66 }
};

const xiaoQiaoGuard = {
    name: '小乔', female: true, camp: 3, star: 4, cost: 20, army: 1, limit: 2, skill: 1187,
    attrs: { atk: 77, def: 53, int: 81, spd: 61, des: 10 },
    attrs_grow: { atk: 0.86, def: 0.59, int: 1.00, spd: 0.68, des: 0.60 }
};

const luBu = {
    name: '吕布', camp: 5, star: 5, cost: 35, army: 1, limit: 4, skill: 1090,
    attrs: { atk: 101, def: 72, int: 29, spd: 77, des: 9 },
    attrs_grow: { atk: 3.01, def: 1.87, int: 0.37, spd: 1.42, des: 0.89 }
};

const liRuGuard = {
    name: '李儒', camp: 5, star: 4, cost: 20, army: 1, limit: 3, skill: 1176,
    attrs: { atk: 53, def: 63, int: 93, spd: 54, des: 11 },
    attrs_grow: { atk: 0.47, def: 0.81, int: 1.56, spd: 0.69, des: 0.76 }
};

const zhouCangGuard = {
    name: '周仓', camp: 5, army: 2,
    attrs: { atk: 81, def: 72, int: 57, spd: 31, des: 19 },
    attrs_grow: { atk: 0.72, def: 0.64, int: 0.51, spd: 0.28, des: 1.01 }
};

const zhangManChengGuard = {
    name: '张曼成', camp: 5, army: 2, limit: 2,
    attrs: { atk: 82, def: 75, int: 60, spd: 24, des: 19 },
    attrs_grow: { atk: 1.13, def: 1.04, int: 0.57, spd: 0.30, des: 1.09 }
};

const zhangHuan = {
    name: '张奂', camp: 4, star: 4, cost: 20, army: 2, limit: 2, skill: 1197,
    attrs: { atk: 78, def: 79, int: 88, spd: 33, des: 20 },
    attrs_grow: { atk: 0.78, def: 0.79, int: 0.97, spd: 0.30, des: 1.08 }
};

const zhuJun = {
    name: '朱儁', camp: 4, star: 4, cost: 25, army: 1, limit: 4, skill: 1163,
    attrs: { atk: 89, def: 83, int: 75, spd: 48, des: 12 },
    attrs_grow: { atk: 0.96, def: 0.90, int: 0.65, spd: 0.52, des: 0.70 }
};

const yuJi = {
    name: '于吉', camp: 5, star: 4, cost: 20, army: 1, limit: 3, skill: 1181,
    attrs: { atk: 20, def: 34, int: 90, spd: 31, des: 10 },
    attrs_grow: { atk: 0.18, def: 0.30, int: 1.27, spd: 0.36, des: 0.77 }
};

const sunCeGuard = {
    name: '孙策', camp: 3, star: 4, cost: 30, army: 3, limit: 2, skill: 1209,
    attrs: { atk: 95, def: 71, int: 71, spd: 76, des: 2 },
    attrs_grow: { atk: 1.37, def: 0.93, int: 0.64, spd: 1.00, des: 0.13 }
};

const panZhangGuard = {
    name: '潘璋', camp: 3, star: 4, cost: 25, army: 2, limit: 3, skill: 1173,
    attrs: { atk: 83, def: 76, int: 68, spd: 36, des: 23 },
    attrs_grow: { atk: 1.10, def: 0.82, int: 0.57, spd: 0.39, des: 1.31 }
};

const huaManGuard = {
    name: '花鬘', female: true, camp: 5, star: 4, cost: 25, army: 1, limit: 4, skill: 1243,
    attrs: { atk: 80, def: 71, int: 60, spd: 58, des: 6 },
    attrs_grow: { atk: 1.11, def: 0.98, int: 0.75, spd: 0.97, des: 0.45 }
};

const chenDaoGuard = {
    name: '陈到', camp: 1, star: 4, cost: 25, army: 2, limit: 2, skill: 1191,
    attrs: { atk: 87, def: 80, int: 65, spd: 42, des: 20 },
    attrs_grow: { atk: 1.14, def: 1.06, int: 0.54, spd: 0.46, des: 1.29 }
};

const caoZhangGuard = {
    name: '曹彰', camp: 2, star: 4, cost: 25, army: 3, limit: 2, skill: 1211,
    attrs: { atk: 89, def: 75, int: 48, spd: 86, des: 3 },
    attrs_grow: { atk: 1.29, def: 0.90, int: 0.40, spd: 1.25, des: 0.22 }
};

const dailaiGuard = {
    name: '带来洞主', camp: 5, star: 4, cost: 25, army: 1, limit: 2, skill: 1263, portraitId: '02',
    attrs: { atk: 81, def: 73, int: 65, spd: 35, des: 10 },
    attrs_grow: { atk: 1.23, def: 1.01, int: 0.71, spd: 0.39, des: 0.66 }
};

const wenPinGuard = {
    name: '文聘', camp: 2, star: 4, cost: 30, army: 3, limit: 2, skill: 1256, portraitId: '02',
    attrs: { atk: 86, def: 85, int: 76, spd: 82, des: 2 },
    attrs_grow: { atk: 1.01, def: 1.23, int: 1.00, spd: 1.08, des: 0.13 }
};

const xuShengGuard = {
    name: '徐盛', camp: 3, star: 4, cost: 25, army: 1, limit: 4, skill: 1145,
    attrs: { atk: 83, def: 76, int: 73, spd: 57, des: 11 },
    attrs_grow: { atk: 1.10, def: 1.01, int: 0.70, spd: 0.69, des: 0.71 }
};

const xunYouGuard = {
    name: '荀攸', camp: 2, star: 4, cost: 25, army: 2, limit: 2, skill: 1223,
    attrs: { atk: 23, def: 71, int: 95, spd: 28, des: 15 },
    attrs_grow: { atk: 0.25, def: 0.68, int: 1.85, spd: 0.31, des: 1.08 }
};

const quanCongGuard = {
    name: '全琮', camp: 3, star: 4, cost: 25, army: 2, limit: 1, skill: 1233,
    attrs: { atk: 80, def: 85, int: 75, spd: 30, des: 18 },
    attrs_grow: { atk: 1.06, def: 1.13, int: 0.90, spd: 0.29, des: 0.90 }
};

const wangMeirenGuard = {
    name: '王美人', female: true, camp: 4, star: 4, cost: 15, army: 3, limit: 2, skill: 1235,
    attrs: { atk: 60, def: 78, int: 83, spd: 86, des: 3 },
    attrs_grow: { atk: 0.67, def: 0.70, int: 1.01, spd: 0.86, des: 0.15 }
};

const zhaoYunGuard = {
    name: '赵云', camp: 5, star: 4, cost: 30, army: 3, limit: 2, skill: 1183,
    attrs: { atk: 95, def: 78, int: 64, spd: 89, des: 3 },
    attrs_grow: { atk: 1.58, def: 1.30, int: 0.77, spd: 1.20, des: 0.22 }
};

const maTengGuard = {
    name: '马腾', camp: 5, star: 4, cost: 25, army: 3, limit: 3, skill: 1160,
    attrs: { atk: 91, def: 76, int: 62, spd: 93, des: 4 },
    attrs_grow: { atk: 1.13, def: 1.05, int: 0.59, spd: 1.28, des: 0.27 }
};

const xuShuGuard = {
    name: '徐庶', camp: 1, star: 4, cost: 30, army: 3, limit: 1, skill: 1188,
    attrs: { atk: 80, def: 82, int: 97, spd: 88, des: 4 },
    attrs_grow: { atk: 1.05, def: 1.08, int: 1.53, spd: 1.14, des: 0.25 }
};

const xiahouYuejiGuard = {
    name: '夏侯月姬', female: true, camp: 1, star: 4, cost: 25, army: 3, limit: 2, skill: 1261, portraitId: '02',
    attrs: { atk: 85, def: 77, int: 70, spd: 80, des: 10 },
    attrs_grow: { atk: 1.13, def: 0.93, int: 0.76, spd: 1.15, des: 0.50 }
};

const zhangRenGuard = {
    name: '张任', camp: 5, star: 4, cost: 30, army: 1, limit: 4, skill: 1249, portraitId: '02',
    attrs: { atk: 87, def: 89, int: 76, spd: 58, des: 9 },
    attrs_grow: { atk: 1.18, def: 1.34, int: 0.79, spd: 0.70, des: 0.56 }
};

const guoJiaGuard = {
    name: '郭嘉', camp: 2, star: 4, cost: 25, army: 3, limit: 3, skill: 1168,
    attrs: { atk: 50, def: 65, int: 100, spd: 85, des: 6 },
    attrs_grow: { atk: 0.48, def: 0.70, int: 1.57, spd: 1.02, des: 0.35 }
};

const guanHaiGuard = {
    name: '管亥', camp: 5, star: 4, cost: 25, army: 3, limit: 2, skill: 1257, portraitId: '02',
    attrs: { atk: 91, def: 70, int: 33, spd: 84, des: 5 },
    attrs_grow: { atk: 1.26, def: 0.97, int: 0.32, spd: 1.15, des: 0.33 }
};

const dianWeiGuard = {
    name: '典韦', camp: 2, star: 4, cost: 30, army: 2, limit: 1,
    attrs: { atk: 93, def: 92, int: 33, spd: 29, des: 18 },
    attrs_grow: { atk: 1.22, def: 1.45, int: 0.30, spd: 0.34, des: 1.27 }
};

const zhangJi = {
    id:1008,
    name: "张机", //名称
    camp: 4, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
    star: 5, //星级
    cost: 30, //统率
    army: 1, //兵种
    limit: 3, //攻击距离
    skill: 1016, //初始技能
    attrs: { //初始属性
        atk: 81.00,
        def: 90.00,
        int: 88.00,
        spd: 55.00,
        des: 12.00
    },
    attrs_grow: { //属性成长率
        atk: 1.17,
        def: 1.79,
        int: 1.63,
        spd: 0.87,
        des: 0.85
    }
};

const caoCao = {
    id:1012,
    name: "曹操", //名称
    camp: 2, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
    star: 5, //星级
    cost: 35, //统率
    army: 3, //兵种
    limit: 2, //攻击距离
    skill: 1028, //初始技能
    attrs: { //初始属性
        atk: 80.00,
        def: 107.00,
        int: 90.00,
        spd: 88.00,
        des: 6.00
    },
    attrs_grow: { //属性成长率
        atk: 1.28,
        def: 2.95,
        int: 1.59,
        spd: 1.26,
        des: 0.40
    }
};

const guanPing = {
    id: 1212, name: '关平', camp: 1, star: 4, cost: 25, army: 1, limit: 2, skill: 1297, portraitId: '02',
    attrs: { atk: 88, def: 81, int: 64, spd: 41, des: 10 },
    attrs_grow: { atk: 1.17, def: 0.97, int: 0.53, spd: 0.50, des: 0.65 }
};

const cavalryLuBu = {
    id: 1216, name: '吕布', camp: 5, star: 5, cost: 40, army: 3, limit: 3, skill: 1298, portraitId: '02',
    attrs: { atk: 108, def: 92, int: 28, spd: 100, des: 3 },
    attrs_grow: { atk: 3.95, def: 2.42, int: 0.39, spd: 2.42, des: 0.33 }
};

const ladyDing = {
    id: 1217, name: '丁夫人', female: true, camp: 2, star: 4, cost: 15, army: 2, limit: 2, skill: 1300, portraitId: '02',
    attrs: { atk: 50, def: 72, int: 66, spd: 24, des: 19 },
    attrs_grow: { atk: 0.53, def: 0.76, int: 0.48, spd: 0.23, des: 1.07 }
};

const zhangJiArcher = {
    id: 1221, name: '张姬', female: true, camp: 1, star: 5, cost: 25, army: 1, limit: 3, skill: 1301,
    attrs: { atk: 94, def: 81, int: 42, spd: 53, des: 7 },
    attrs_grow: { atk: 1.77, def: 1.42, int: 0.39, spd: 0.86, des: 0.45 }
};

const huangZhong = {
    id: 1222, name: '黄忠', camp: 1, star: 5, cost: 30, army: 2, limit: 1, skill: 1302,
    attrs: { atk: 94, def: 99, int: 56, spd: 42, des: 20 },
    attrs_grow: { atk: 1.79, def: 2.32, int: 0.56, spd: 0.74, des: 1.74 }
};

const hanLuBu = {
    id: 1226, name: '吕布', camp: 4, star: 5, cost: 35, army: 3, limit: 3, skill: 1303,
    attrs: { atk: 99, def: 100, int: 30, spd: 100, des: 3 },
    attrs_grow: { atk: 2.30, def: 1.89, int: 0.30, spd: 2.02, des: 0.26 }
};

const hanDangGuard = {
    name: '韩当', camp: 3, star: 4, cost: 25, army: 1, limit: 3, skill: 1277, portraitId: '02',
    attrs: { atk: 82, def: 76, int: 73, spd: 46, des: 11 },
    attrs_grow: { atk: 0.99, def: 0.91, int: 0.79, spd: 0.50, des: 0.79 }
};

const haoZhao = {
    id: 1025, name: '郝昭', camp: 2, star: 5, cost: 30, army: 2, limit: 2, skill: 1068,
    attrs: { atk: 83, def: 92, int: 82, spd: 31, des: 15 },
    attrs_grow: { atk: 1.58, def: 2.29, int: 1.19, spd: 0.31, des: 1.17 }
};

const ladyMi = {
    id: 1230, name: '麋夫人', female: true, camp: 1, star: 4, cost: 15, army: 1, limit: 4, skill: 1305, portraitId: '02',
    attrs: { atk: 65, def: 48, int: 80, spd: 41, des: 11 },
    attrs_grow: { atk: 0.68, def: 0.51, int: 0.84, spd: 0.43, des: 0.62 }
};

const infantryJiangWei = {
    id: 1231, name: '姜维', camp: 1, star: 5, cost: 25, army: 2, limit: 2, skill: 1123, portraitId: 'sp-jiangwei',
    attrs: { atk: 92, def: 89, int: 91, spd: 29, des: 19 },
    attrs_grow: { atk: 1.61, def: 1.68, int: 1.21, spd: 0.39, des: 1.36 }
};

const guanYinping = {
    id: 1048, name: '关银屏', female: true, camp: 1, star: 5, cost: 30, army: 2, limit: 2, skill: 1114,
    attrs: { atk: 80, def: 84, int: 63, spd: 33, des: 15 },
    attrs_grow: { atk: 1.52, def: 1.85, int: 0.63, spd: 0.43, des: 1.17 }
};

const quYi = {
    id: 1235, name: '麴义', camp: 5, star: 4, cost: 30, army: 2, limit: 3, skill: 1307,
    portraitId: '02', bowConversion: 'deadly',
    attrs: { atk: 90, def: 69, int: 58, spd: 61, des: 25 },
    attrs_grow: { atk: 1.64, def: 0.93, int: 0.61, spd: 0.64, des: 1.56 }
};

const liuBiaoGuard = {
    name: '刘表', camp: 4, star: 4, cost: 25, army: 1, limit: 4, skill: 1154,
    attrs: { atk: 75, def: 70, int: 80, spd: 56, des: 9 },
    attrs_grow: { atk: 0.81, def: 0.76, int: 0.87, spd: 0.61, des: 0.47 }
};

const ganNing = {
    id: 1333, name: '甘宁', camp: 3, star: 5, cost: 30, army: 2, limit: 2, skill: 1278,
    attrs: { atk: 96, def: 87, int: 67, spd: 46, des: 14 },
    attrs_grow: { atk: 2.11, def: 1.92, int: 0.78, spd: 0.67, des: 1.35 }
};

const ganNingGuard = {
    name: '甘宁', camp: 3, star: 4, cost: 30, army: 1, limit: 3, skill: 1152,
    attrs: { atk: 96, def: 75, int: 71, spd: 47, des: 11 },
    attrs_grow: { atk: 1.26, def: 0.98, int: 0.74, spd: 0.62, des: 0.78 }
};

const zhangNing = {
    id: 1239, name: '张宁', female: true, camp: 5, star: 5, cost: 30, army: 2, limit: 2, skill: 1311, bowConversion: 'crossbow',
    attrs: { atk: 37, def: 72, int: 88, spd: 47, des: 14 },
    attrs_grow: { atk: 0.88, def: 1.70, int: 2.38, spd: 0.71, des: 1.26 }
};

const yanYanArcher = {
    id: 1240, name: '严颜', camp: 1, star: 4, cost: 25, army: 1, limit: 3, skill: 1308, portraitId: '02',
    attrs: { atk: 83, def: 73, int: 54, spd: 37, des: 12 },
    attrs_grow: { atk: 1.20, def: 0.97, int: 0.45, spd: 0.40, des: 0.69 }
};

const dengAi = {
    id: 1241, name: '邓艾', camp: 2, star: 5, cost: 30, army: 2, limit: 2, skill: 1310, portraitId: '02',
    attrs: { atk: 92, def: 87, int: 89, spd: 60, des: 24 },
    attrs_grow: { atk: 1.61, def: 1.53, int: 1.15, spd: 0.87, des: 1.88 }
};

const qiaoSisters = {
    id: 1245, name: '小乔&大乔', female: true, camp: 3, star: 5, cost: 35, army: 2, limit: 2, skill: 1312,
    attrs: { atk: 80, def: 50, int: 88, spd: 31, des: 30 },
    attrs_grow: { atk: 1.14, def: 0.88, int: 1.55, spd: 0.50, des: 2.88 }
};

const emperorXianArcher = {
    id: 1250, name: '献帝', camp: 4, star: 4, cost: 25, army: 1, limit: 3, skill: 1334, portraitId: '02',
    attrs: { atk: 35, def: 81, int: 81, spd: 41, des: 9 },
    attrs_grow: { atk: 0.38, def: 1.14, int: 0.79, spd: 0.45, des: 0.41 }
};

const caoChun = {
    id: 1018, name: '曹纯', camp: 2, star: 5, cost: 30, army: 3, limit: 3, skill: 1037,
    attrs: { atk: 96, def: 85, int: 68, spd: 88, des: 3 },
    attrs_grow: { atk: 1.97, def: 1.75, int: 0.99, spd: 1.41, des: 0.24 }
};

const zhangXiuGuard = {
    name: '张绣', camp: 5, star: 4, cost: 25, army: 3, limit: 1, skill: 1200,
    attrs: { atk: 85, def: 78, int: 62, spd: 90, des: 3 },
    attrs_grow: { atk: 1.30, def: 0.97, int: 0.59, spd: 1.24, des: 0.20 }
};

const luKang = {
    id: 1341, name: '陆抗', camp: 3, star: 5, cost: 30, army: 2, limit: 2, skill: 1386,
    attrs: { atk: 82, def: 93, int: 93, spd: 43, des: 16 },
    attrs_grow: { atk: 1.07, def: 1.77, int: 2.05, spd: 0.56, des: 1.40 }
};

const jiaXu = {
    id: 1340, name: '贾诩', camp: 5, star: 5, cost: 30, army: 2, limit: 3, skill: 1347,
    attrs: { atk: 52, def: 81, int: 98, spd: 34, des: 13 },
    attrs_grow: { atk: 0.96, def: 1.64, int: 2.48, spd: 0.45, des: 1.44 }
};

const muLuDaWang = {
    id: 1050, name: '木鹿大王', camp: 5, star: 5, cost: 30, army: 3, limit: 3, skill: 1122, infantryConversion: 'tribal',
    attrs: { atk: 82, def: 85, int: 83, spd: 75, des: 16 },
    attrs_grow: { atk: 1.80, def: 1.86, int: 1.82, spd: 1.64, des: 1.44 }
};

const empressGuo = {
    id: 1257, name: '郭皇后', female: true, camp: 2, star: 4, cost: 20, army: 1, limit: 4, skill: 1314,
    attrs: { atk: 50, def: 42, int: 85, spd: 36, des: 17 },
    attrs_grow: { atk: 0.39, def: 0.52, int: 1.13, spd: 0.40, des: 0.90 }
};

const sunCe = {
    id: 1259, name: '孙策', camp: 3, star: 5, cost: 30, army: 3, limit: 2, skill: 1315,
    attrs: { atk: 96, def: 92, int: 72, spd: 82, des: 6 },
    attrs_grow: { atk: 2.25, def: 1.75, int: 0.83, spd: 1.44, des: 0.53 }
};

const guanYu = {
    id: 1039, name: '关羽', camp: 1, star: 5, cost: 30, army: 3, limit: 2, skill: 1097,
    attrs: { atk: 102, def: 90, int: 83, spd: 95, des: 5 },
    attrs_grow: { atk: 2.54, def: 1.58, int: 1.08, spd: 1.81, des: 0.44 }
};

const maChao = {
    id: 1002, name: '马超', camp: 5, star: 5, cost: 30, army: 3, limit: 3, skill: 1003,
    attrs: { atk: 97, def: 91, int: 45, spd: 92, des: 4 },
    attrs_grow: { atk: 2.78, def: 1.84, int: 0.52, spd: 1.54, des: 0.41 }
};

const weiGuanYu = {
    id: 1266, name: '关羽', camp: 2, star: 5, cost: 30, army: 3, limit: 1, skill: 1320,
    attrs: { atk: 102, def: 86, int: 62, spd: 90, des: 3 },
    attrs_grow: { atk: 2.40, def: 1.77, int: 0.62, spd: 1.31, des: 0.27 }
};

const xiahouYuanArcher = {
    id: 1064, name: '夏侯渊', camp: 2, star: 4, cost: 30, army: 1, limit: 4, skill: 1151,
    attrs: { atk: 88, def: 81, int: 68, spd: 55, des: 7 },
    attrs_grow: { atk: 1.39, def: 1.28, int: 0.71, spd: 0.80, des: 0.50 }
};

const guoJia = {
    id: 1031, name: '郭嘉', camp: 2, star: 5, cost: 30, army: 3, limit: 2, skill: 1086,
    attrs: { atk: 40, def: 87, int: 100, spd: 78, des: 2 },
    attrs_grow: { atk: 0.76, def: 1.79, int: 2.35, spd: 1.25, des: 0.16 }
};

const wuTuGu = {
    id: 1273, name: '兀突骨', camp: 5, star: 5, cost: 35, army: 2, limit: 2, skill: 1323,
    attrs: { atk: 84, def: 128, int: 30, spd: 32, des: 15 },
    attrs_grow: { atk: 2.01, def: 1.87, int: 0.38, spd: 0.53, des: 1.49 }
};

const spZhaoYun = {
    id: 1052, name: 'SP赵云', camp: 1, star: 5, cost: 35, army: 2, limit: 3, skill: 1124,
    attrs: { atk: 101, def: 92, int: 78, spd: 65, des: 13 },
    attrs_grow: { atk: 2.27, def: 2.23, int: 1.12, spd: 1.14, des: 1.38 }
};

const zhugeJin = {
    id: 1082, name: '诸葛瑾', camp: 3, star: 4, cost: 25, army: 1, limit: 3, skill: 1178,
    attrs: { atk: 58, def: 70, int: 82, spd: 50, des: 10 },
    attrs_grow: { atk: 0.70, def: 0.84, int: 1.09, spd: 0.60, des: 0.65 }
};

const daJi = {
    id: 1343, name: '妲己', female: true, camp: 5, star: 5, cost: 30, army: 2, limit: 2, skill: 1388,
    attrs: { atk: 70, def: 76, int: 87, spd: 56, des: 15 },
    attrs_grow: { atk: 1.41, def: 1.53, int: 1.76, spd: 0.75, des: 1.35 }
};

const fiveStarJiangQin = {
    id: 1342, name: '蒋钦', camp: 3, star: 5, cost: 30, army: 1, limit: 4, skill: 1387,
    attrs: { atk: 89, def: 82, int: 60, spd: 69, des: 9 },
    attrs_grow: { atk: 1.83, def: 1.69, int: 0.96, spd: 1.11, des: 0.63 }
};

const jiangQin = {
    id: 1069, name: '蒋钦', camp: 3, star: 4, cost: 20, army: 1, limit: 3, skill: 1159,
    attrs: { atk: 82, def: 67, int: 74, spd: 42, des: 11 },
    attrs_grow: { atk: 1.10, def: 0.67, int: 0.57, spd: 0.42, des: 0.59 }
};

const jinhuanSanjieGuard = {
    name: '金环三结', camp: 5, star: 4, cost: 25, army: 2, limit: 3, skill: 1171,
    attrs: { atk: 85, def: 70, int: 40, spd: 38, des: 12 },
    attrs_grow: { atk: 1.30, def: 1.07, int: 0.38, spd: 0.42, des: 0.89 }
};

const ladyZhuRong = {
    id: 1285, name: '祝融夫人', female: true, camp: 5, star: 5, cost: 25, army: 3, limit: 3, skill: 1332,
    infantryConversion: 'tribal',
    attrs: { atk: 88, def: 81, int: 30, spd: 73, des: 3 },
    attrs_grow: { atk: 1.91, def: 1.24, int: 0.32, spd: 1.01, des: 0.25 }
};

const taiShiCi = {
    id:1001,
    name: "太史慈",
    camp: 3,
    star: 5,
    cost: 25,
    army: 1,
    limit: 5,
    skill: 1004,
    attrs: {
        atk: 98.00,
        def: 89.00,
        int: 67.00,
        spd: 65.00,
        des: 8.00
    },
    attrs_grow: {
        atk: 1.98,
        def: 1.80,
        int: 0.62,
        spd: 1.05,
        des: 0.57
    }
};

const spGuanHai = {
    name: '管亥', camp: 5, star: 5, cost: 30, army: 3, limit: 2, skill: 1276, portraitId: '02',
    attrs: { atk: 91, def: 75, int: 43, spd: 84, des: 5 },
    attrs_grow: { atk: 1.99, def: 1.64, int: 0.80, spd: 1.55, des: 0.40 }
};
const sunQuanArcher = {
    id: 1034, name: "孙权", camp: 3, star: 5, cost: 30, army: 1, limit: 4, skill: 1091,
    attrs: { atk: 76, def: 88, int: 85, spd: 58, des: 10 },
    attrs_grow: { atk: 1.22, def: 1.28, int: 1.62, spd: 1.11, des: 1.13 }
};
const caoZhiGuard = {
    id: 1094, name: '曹植', camp: 2, star: 4, cost: 30, army: 1, limit: 4, skill: 1195,
    attrs: { atk: 77, def: 70, int: 88, spd: 61, des: 11 },
    attrs_grow: { atk: 1.01, def: 0.63, int: 1.14, spd: 0.72, des: 0.69 }
};
const zhouTaiGuard = {
    id: 1068, name: '周泰', camp: 3, star: 4, cost: 30, army: 2, limit: 1, skill: 1158,
    attrs: { atk: 87, def: 90, int: 61, spd: 28, des: 15 },
    attrs_grow: { atk: 0.91, def: 1.67, int: 0.55, spd: 0.33, des: 1.06 }
};
const levelSevenGuard = { landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7 };
const levelEightGuard = { landLevel: 8, heroLevel: 42, arms: 10000, attributeBonus: 0, skillLevel: 9 };
const levelSevenCityGuard = { city: true, landLevel: 7, heroLevel: 40, arms: 15000, attributeBonus: 0, skillLevel: 9 };

export const __HEROS__ = [
    daJi,
    fiveStarJiangQin,
    luKang,
    jiaXu,
    {
        id: 1339, name: 'XP姜维', camp: 1, star: 5, cost: 30, army: 3, limit: 2, skill: 1385,
        attrs: { atk: 82, def: 84, int: 89, spd: 84, des: 4 },
        attrs_grow: { atk: 1.66, def: 1.45, int: 1.97, spd: 1.25, des: 0.45 }
    },
    {
        id: 1338, name: '法正', camp: 1, star: 5, cost: 30, army: 3, limit: 2, skill: 1383,
        attrs: { atk: 60, def: 85, int: 99, spd: 91, des: 4 },
        attrs_grow: { atk: 0.78, def: 1.36, int: 2.18, spd: 1.46, des: 0.32 }
    },
    {
        id: 1337, name: 'SP曹仁', camp: 2, star: 5, cost: 30, army: 2, limit: 2, skill: 1378,
        attrs: { atk: 88, def: 96, int: 74, spd: 57, des: 13 },
        attrs_grow: { atk: 1.81, def: 2.26, int: 0.74, spd: 0.83, des: 1.02 }
    },
    {
        id: 1336, name: 'XP汉荀彧', camp: 4, star: 5, cost: 35, army: 2, limit: 2, skill: 1375,
        attrs: { atk: 42, def: 85, int: 99, spd: 46, des: 17 },
        attrs_grow: { atk: 0.53, def: 1.82, int: 2.55, spd: 0.48, des: 1.48 }
    },
    {
        id: 1335, name: '沮授', camp: 5, star: 5, cost: 30, army: 2, limit: 2, skill: 1374,
        attrs: { atk: 52, def: 80, int: 95, spd: 35, des: 12 },
        attrs_grow: { atk: 1.01, def: 1.60, int: 2.33, spd: 0.44, des: 1.39 }
    },
    {
        id: 1334, name: '何太后', female: true, camp: 4, star: 5, cost: 25, army: 1, limit: 3, skill: 1377,
        infantryConversion: 'guard',
        attrs: { atk: 68, def: 77, int: 81, spd: 53, des: 10 },
        attrs_grow: { atk: 0.82, def: 1.40, int: 1.37, spd: 0.64, des: 0.72 }
    },
    ganNing,
    {
        id: 1327, name: '司马徽', camp: 5, star: 5, cost: 30, army: 2, limit: 2, skill: 1362,
        attrs: { atk: 55, def: 83, int: 93, spd: 45, des: 16 },
        attrs_grow: { atk: 0.64, def: 1.70, int: 2.25, spd: 0.60, des: 0.90 }
    },
    {
        id: 1328, name: 'XP羊祜', camp: 6, star: 5, cost: 30, army: 2, limit: 2, skill: 1363,
        attrs: { atk: 51, def: 85, int: 81, spd: 35, des: 18 },
        attrs_grow: { atk: 1.03, def: 1.86, int: 2.01, spd: 0.65, des: 1.43 }
    },
    {
        id: 1329, name: 'XP贾充', camp: 6, star: 5, cost: 25, army: 2, limit: 3, skill: 1364,
        attrs: { atk: 43, def: 81, int: 97, spd: 38, des: 16 },
        attrs_grow: { atk: 0.59, def: 1.50, int: 2.10, spd: 0.59, des: 1.17 }
    },
    {
        id: 1332, name: 'XP张昭', camp: 3, star: 5, cost: 30, army: 1, limit: 3, skill: 1369,
        attrs: { atk: 35, def: 96, int: 99, spd: 65, des: 10 },
        attrs_grow: { atk: 0.35, def: 1.83, int: 2.18, spd: 0.95, des: 0.60 }
    },
    {
        id: 1331, name: 'XP孟获', camp: 5, star: 5, cost: 30, army: 2, limit: 3, skill: 1367,
        attrs: { atk: 92, def: 93, int: 55, spd: 45, des: 15 },
        attrs_grow: { atk: 1.95, def: 1.85, int: 0.70, spd: 0.61, des: 1.30 }
    },
    {
        id: 1330, name: '特性诸葛亮', camp: 1, star: 5, cost: 30, army: 2, limit: 2, skill: 1365,
        cavalryConversion: 'fulong',
        attrs: { atk: 49, def: 95, int: 108, spd: 22, des: 21 },
        attrs_grow: { atk: 0.79, def: 1.67, int: 2.86, spd: 0.39, des: 2.01 }
    },
    {
        id: 1326, name: 'XP蒋琬', camp: 1, star: 5, cost: 30, army: 2, limit: 3, skill: 1360,
        attrs: { atk: 77, def: 92, int: 97, spd: 39, des: 15 },
        attrs_grow: { atk: 0.82, def: 1.53, int: 2.08, spd: 0.95, des: 1.52 }
    },
    {
        id: 1289, name: '甄洛', female: true, camp: 5, star: 5, cost: 20, army: 1, limit: 3, skill: 1337,
        attrs: { atk: 65, def: 75, int: 90, spd: 42, des: 10 },
        attrs_grow: { atk: 1.31, def: 1.29, int: 0.88, spd: 0.85, des: 0.94 }
    },
    {
        id: 1288, name: '蔡文姬', female: true, camp: 4, star: 5, cost: 20, army: 3, limit: 2, skill: 1336,
        attrs: { atk: 61, def: 72, int: 90, spd: 85, des: 2 },
        attrs_grow: { atk: 0.82, def: 0.80, int: 1.31, spd: 0.95, des: 0.14 }
    },
    guanPing,
    cavalryLuBu,
    ladyDing,
    zhangJiArcher,
    huangZhong,
    hanLuBu,
    ladyMi,
    infantryJiangWei,
    quYi,
    zhangNing,
    yanYanArcher,
    dengAi,
    qiaoSisters,
    emperorXianArcher,
    {
        ...emperorXianArcher, id: 1251,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1058, 1023],
            troops: { bowType: 'longbow', bowTraits: ['detour'] }
        }
    },
    {
        ...caoChun, id: 1252, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1304, 1024],
            troops: { cavalryType: 'light', cavalryTraits: ['rear'] }
        }
    },
    {
        ...dengAi, id: 1253,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1121, 1273],
            troops: { infantryType: 'pike', infantryTraits: ['defense'] }
        }
    },
    {
        ...emperorXianArcher, id: 1254, infantryConversion: 'guard',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1313, 1295],
            troops: { infantryType: 'guard', infantryTraits: ['brave'] }
        }
    },
    {
        ...zhangJi, id: 1255, portraitId: zhangJi.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1020, 1014],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...muLuDaWang, id: 1256, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1149, 1023],
            troops: { cavalryType: 'elephant', cavalryTraits: ['surprise'] }
        }
    },
    {
        ...empressGuo,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1055, 1024],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...guanYinping, id: 1258, portraitId: guanYinping.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1023, 1024],
            troops: { infantryType: 'heavy', infantryTraits: ['brave'] }
        }
    },
    sunCe,
    {
        ...sunCe, id: 1260, portraitId: sunCe.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1002, 1079],
            troops: { cavalryType: 'heavy', cavalryTraits: ['swift'] }
        }
    },
    {
        id: 1261, name: '蜀三相', camp: 1, star: 4, cost: 40, army: 2, limit: 3, skill: 1316, portraitId: '02',
        attrs: { atk: 50, def: 78, int: 90, spd: 40, des: 20 },
        attrs_grow: { atk: 0.71, def: 1.35, int: 1.85, spd: 0.57, des: 1.88 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1023, 1024],
            troops: { infantryType: 'pike', infantryTraits: ['brave'] }
        }
    },
    {
        ...guanYu, id: 1262, portraitId: guanYu.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1024, 1317],
            troops: { cavalryType: 'light', cavalryTraits: ['rear'] }
        }
    },
    {
        ...luXun, id: 1263, portraitId: 1013,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1290, 1014],
            troops: { infantryType: 'pike', infantryTraits: ['brave'] }
        }
    },
    {
        ...maChao, id: 1264, portraitId: maChao.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1260, 1006],
            troops: { cavalryType: 'light', cavalryTraits: ['surprise'] }
        }
    },
    {
        id: 1265, name: '程昱', camp: 2, star: 4, cost: 20, army: 2, limit: 2, skill: 1318, portraitId: '02',
        attrs: { atk: 62, def: 76, int: 93, spd: 25, des: 17 },
        attrs_grow: { atk: 0.69, def: 0.76, int: 1.36, spd: 0.22, des: 1.02 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1319, 1304],
            troops: { infantryType: 'pike', infantryTraits: ['brave'] }
        }
    },
    weiGuanYu,
    {
        ...weiGuanYu, id: 1267, portraitId: weiGuanYu.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1264, 1005],
            troops: { cavalryType: 'heavy', cavalryTraits: ['surprise'] }
        }
    },
    {
        ...xiahouYuanArcher, id: 1268, portraitId: xiahouYuanArcher.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1216, 1260],
            troops: { bowType: 'crossbow', bowTraits: ['volley'] }
        }
    },
    {
        ...guoJia, id: 1269, portraitId: guoJia.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1014, 1023],
            troops: { cavalryType: 'light', cavalryTraits: ['surprise'] }
        }
    },
    {
        ...empressBu,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1290, 1034],
            troops: { infantryType: 'guard', infantryTraits: ['defense'] }
        }
    },
    {
        ...ladyMi, id: 1271,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1216, 1024],
            troops: { bowType: 'crossbow', bowTraits: ['detour'] }
        }
    },
    {
        id: 1272, name: '许褚', camp: 2, star: 5, cost: 30, army: 2, limit: 2, skill: 1322, portraitId: '02',
        attrs: { atk: 97, def: 88, int: 53, spd: 51, des: 17 },
        attrs_grow: { atk: 2.20, def: 1.95, int: 0.48, spd: 0.46, des: 1.20 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1292, 1023],
            troops: { infantryType: 'pike', infantryTraits: ['sharp'] }
        }
    },
    wuTuGu,
    {
        ...wuTuGu, id: 1274, portraitId: wuTuGu.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1034, 1295],
            troops: { infantryType: 'rattan', infantryTraits: ['brave'] }
        }
    },
    {
        ...wangMeirenGuard, id: 1275, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1079, 1205],
            troops: { cavalryType: 'light', cavalryTraits: ['surprise'] }
        }
    },
    {
        ...spZhaoYun, id: 1276, name: '赵云', skill: 1324, portraitId: spZhaoYun.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1299, 1014],
            troops: { infantryType: 'guard', infantryTraits: ['brave'] }
        }
    },
    {
        id: 1277, name: '袁绍', camp: 4, star: 5, cost: 30, army: 2, limit: 2, skill: 1325, portraitId: 1010,
        attrs: { atk: 82, def: 88, int: 80, spd: 36, des: 25 },
        attrs_grow: { atk: 1.30, def: 1.63, int: 1.05, spd: 0.57, des: 1.96 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1304, 1290],
            troops: { infantryType: 'heavy', infantryTraits: ['brave'] }
        }
    },
    {
        ...zhugeJin, id: 1278, portraitId: zhugeJin.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1304, 1326],
            troops: { bowType: 'longbow', bowTraits: ['detour'] }
        }
    },
    {
        ...caoCao, id: 1279, portraitId: caoCao.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1192, 1079],
            troops: { cavalryType: 'iron', cavalryTraits: ['swift'] }
        }
    },
    {
        id: 1280, name: '卢植', camp: 4, star: 5, cost: 30, army: 3, limit: 1, skill: 1328,
        infantryConversion: 'guard', portraitId: '02',
        attrs: { atk: 108, def: 132, int: 123, spd: 89, des: 7 },
        attrs_grow: { atk: 0.75, def: 1.32, int: 0.82, spd: 1.53, des: 0.67 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1023, 1327],
            troops: { infantryType: 'guard', infantryTraits: ['brave'] }
        }
    },
    {
        id: 1281, name: '公孙瓒', camp: 4, star: 4, cost: 30, army: 3, limit: 3, skill: 1329, portraitId: '02',
        attrs: { atk: 87, def: 88, int: 71, spd: 85, des: 5 },
        attrs_grow: { atk: 1.13, def: 1.14, int: 0.57, spd: 0.90, des: 0.32 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1079, 1290],
            troops: { cavalryType: 'archer', cavalryTraits: ['rear'] }
        }
    },
    {
        id: 1282, name: '颜良&文丑', camp: 5, star: 5, cost: 40, army: 3, limit: 3, skill: 1330,
        infantryConversion: 'heavy', portraitId: '02',
        attrs: { atk: 98, def: 88, int: 39, spd: 85, des: 2 },
        attrs_grow: { atk: 2.57, def: 1.95, int: 0.54, spd: 1.18, des: 0.20 },
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1275, 1331],
            troops: { infantryType: 'heavy', infantryTraits: ['brave'] }
        }
    },
    {
        ...zhangNing, id: 1283, portraitId: zhangNing.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1295, 1013],
            troops: { infantryType: 'heavy', infantryTraits: ['formation'] }
        }
    },
    {
        ...jiangQin, id: 1284, portraitId: jiangQin.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1034, 1001],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    ladyZhuRong,
    {
        ...ladyZhuRong, id: 1286, portraitId: ladyZhuRong.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1333, 1304],
            troops: { infantryType: 'tribal', infantryTraits: ['formation'] }
        }
    },
    {
        ...zhangNing, id: 1287, portraitId: zhangNing.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1295, 1014],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    { ...wangMeirenGuard, id: 1246, portraitId: '02' },
    {
        ...wangMeirenGuard, id: 1247, portraitId: '02', infantryConversion: 'guard',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1013, 1024],
            troops: { infantryType: 'guard', infantryTraits: ['sharp'] }
        }
    },
    {
        ...qiaoSisters, id: 1248, portraitId: qiaoSisters.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1023, 1304],
            troops: { infantryType: 'pike', infantryTraits: ['defense'] }
        }
    },
    {
        ...luXun, id: 1249, portraitId: 1013,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1274, 1034],
            troops: { infantryType: 'heavy', infantryTraits: ['defense'] }
        }
    },
    {
        ...yanYanArcher, id: 1242,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1309, 1118],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...dengAi, id: 1243,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1045, 1286],
            troops: { infantryType: 'pike', infantryTraits: ['brave'] }
        }
    },
    {
        ...zhangNing, id: 1244, portraitId: zhangNing.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1149, 1295],
            troops: { bowType: 'crossbow', bowTraits: ['detour'] }
        }
    },
    {
        ...quYi, id: 1236,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1001, 1306],
            troops: { bowType: 'deadly', bowTraits: ['detour'] }
        }
    },
    {
        ...infantryJiangWei, id: 1237,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1299, 1079],
            troops: { infantryType: 'guard', infantryTraits: ['brave'] }
        }
    },
    {
        ...guanYinping, id: 1238, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1002, 1023],
            troops: { infantryType: 'heavy', infantryTraits: ['brave'] }
        }
    },
    {
        ...ladyMi, id: 1232,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1282, 1295],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...infantryJiangWei, id: 1233,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1018, 1306],
            troops: { infantryType: 'heavy', infantryTraits: ['formation'] }
        }
    },
    {
        ...guanYinping, id: 1234, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1034, 1304],
            troops: { infantryType: 'heavy', infantryTraits: ['defense'] }
        }
    },
    {
        ...hanDangGuard, id: 1227,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1014, 1013],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...hanLuBu, id: 1228, portraitId: hanLuBu.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1026, 1204],
            troops: { cavalryType: 'light', cavalryTraits: ['rear'] }
        }
    },
    {
        ...haoZhao, id: 1229, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1020, 1304],
            troops: { infantryType: 'guard', infantryTraits: ['brave'] }
        }
    },
    {
        ...panZhangGuard, id: 1223, portraitId: '02',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1023, 1024],
            troops: { infantryType: 'guard', infantryTraits: ['defense'] }
        }
    },
    {
        ...zhangJiArcher, id: 1224, portraitId: zhangJiArcher.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1026, 1034],
            troops: { bowType: 'longbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...huangZhong, id: 1225, portraitId: huangZhong.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1012, 1267],
            troops: { infantryType: 'guard', infantryTraits: ['defense'] }
        }
    },
    {
        ...cavalryLuBu, id: 1218,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1299, 1032],
            troops: { cavalryType: 'archer', cavalryTraits: ['rear'] }
        }
    },
    {
        ...zhugeLiang, id: 1219, portraitId: 1056,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1289, 1023],
            troops: { bowType: 'crossbow', bowTraits: ['terrain'] }
        }
    },
    {
        ...ladyDing, id: 1220,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1290, 1205],
            troops: { infantryType: 'pike', infantryTraits: ['brave'] }
        }
    },
    {
        ...zhangJi, id: 1213, portraitId: zhangJi.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1023, 1079],
            troops: { bowType: 'longbow', bowTraits: ['detour'] }
        }
    },
    {
        ...guanPing, id: 1214, infantryConversion: 'heavy',
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1149, 1034],
            troops: { infantryType: 'heavy', infantryTraits: ['formation'] }
        }
    },
    {
        ...caoCao, id: 1215, portraitId: caoCao.id,
        landGuard: {
            ...levelSevenCityGuard, equipskill: [1290, 1014],
            troops: { cavalryType: 'iron', cavalryTraits: ['surprise'] }
        }
    },
    {
        id: 1211, name: '于禁', camp: 2, star: 5, cost: 30, army: 2, limit: 2, skill: 1296,
        attrs: { atk: 85, def: 90, int: 62, spd: 43, des: 20 },
        attrs_grow: { atk: 2.00, def: 2.10, int: 0.80, spd: 0.58, des: 1.40 }
    },
    taiShiCi,
    maChao,
    {
        id:1003,
        name: "刘备",
        camp: 1,
        star: 5,
        cost: 35,
        army: 2,
        limit: 3,
        skill: 1007,
        attrs: {
            atk: 80.00,
            def: 81.00,
            int: 80.00,
            spd: 38.00,
            des: 18.00
        },
        attrs_grow: {
            atk: 1.54,
            def: 1.83,
            int: 1.28,
            spd: 0.92,
            des: 1.73
        }
    },
    {
        id:1004,
        name: "张辽", //名称
        camp: 2, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 35, //统率
        army: 3, //兵种
        limit: 3, //攻击距离
        skill: 1008, //初始技能
        attrs: { //初始属性
            atk: 91.00,
            def: 94.00,
            int: 83.00,
            spd: 105.00,
            des: 3.00
        },
        attrs_grow: { //属性成长率
            atk: 2.21,
            def: 2.27,
            int: 1.05,
            spd: 2.72,
            des: 0.29
        }
    },
    {
        id:1005,
        name: "乐进", //名称
        camp: 2, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 30, //统率
        army: 2, //兵种
        limit: 2, //攻击距离
        skill: 1009, //初始技能
        attrs: { //初始属性
            atk: 96.00,
            def: 87.00,
            int: 67.00,
            spd: 46.00,
            des: 14.00
        },
        attrs_grow: { //属性成长率
            atk: 2.13,
            def: 1.95,
            int: 0.73,
            spd: 0.64,
            des: 1.21
        }
    },
    {
        id:1006,
        name: "魏延", //名称
        camp: 1, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 30, //统率
        army: 2, //兵种
        limit: 2, //攻击距离
        skill: 1010, //初始技能
        attrs: { //初始属性
            atk: 93.00,
            def: 90.00,
            int: 69.00,
            spd: 50.00,
            des: 14.00
        },
        attrs_grow: { //属性成长率
            atk: 1.91,
            def: 1.71,
            int: 1.11,
            spd: 0.80,
            des: 1.10
        }
    },
    {
        id:1007,
        name: "陈到", //名称
        camp: 1, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 30, //统率
        army: 2, //兵种
        limit: 2, //攻击距离
        skill: 1011, //初始技能
        attrs: { //初始属性
            atk: 86.00,
            def: 70.00,
            int: 86.00,
            spd: 41.00,
            des: 13.00
        },
        attrs_grow: { //属性成长率
            atk: 2.36,
            def: 1.75,
            int: 1.20,
            spd: 0.74,
            des: 1.12
        }
    },
    zhangJi,
    {
        ...luMeng, id: 1009
    },
    {
        id:1010,
        name: "袁绍", //名称
        camp: 5, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 35, //统率
        army: 1, //兵种
        limit: 3, //攻击距离
        skill: 1022, //初始技能
        attrs: { //初始属性
            atk: 88.00,
            def: 79.00,
            int: 83.00,
            spd: 67.00,
            des: 11.00
        },
        attrs_grow: { //属性成长率
            atk: 1.79,
            def: 1.15,
            int: 1.53,
            spd: 1.23,
            des: 0.97
        }
    },
    {
        id:1011,
        name: "周仓", //名称
        camp: 1, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 30, //统率
        army: 2, //兵种
        limit: 2, //攻击距离
        skill: 1025, //初始技能
        attrs: { //初始属性
            atk: 89.00,
            def: 88.00,
            int: 73.00,
            spd: 48.00,
            des: 17.00
        },
        attrs_grow: { //属性成长率
            atk: 1.81,
            def: 1.80,
            int: 0.89,
            spd: 0.77,
            des: 1.32
        }
    },
    caoCao,
    {
        ...luXun, id: 1013, bowConversion: 'longbow'
    },
    {
        id:1014,
        name: "周瑜", //名称
        camp: 3, //阵营 1=蜀 2=魏 3=吴 4=汉 5=群 6=晋
        star: 5, //星级
        cost: 35, //统率
        army: 2, //兵种
        limit: 2, //攻击距离
        skill: 1030, //初始技能
        attrs: { //初始属性
            atk: 67.00,
            def: 86.00,
            int: 107.00,
            spd: 50.00,
            des: 16.00
        },
        attrs_grow: { //属性成长率
            atk: 0.98,
            def: 2.07,
            int: 2.48,
            spd: 0.44,
            des: 1.70
        }
    },
    {
        id: 1015,
        name: "曹彰",
        camp: 2,
        star: 5,
        cost: 30,
        army: 3,
        limit: 2,
        skill: 1033,
        attrs: { atk: 98, def: 91, int: 65, spd: 96, des: 6 },
        attrs_grow: { atk: 2.16, def: 1.87, int: 0.65, spd: 1.68, des: 0.42 }
    },
    {
        id: 1016, name: "荀彧", camp: 2, star: 5, cost: 30, army: 3, limit: 2, skill: 1035,
        attrs: { atk: 47, def: 89, int: 96, spd: 85, des: 5 },
        attrs_grow: { atk: 0.55, def: 1.56, int: 2.25, spd: 1.49, des: 0.44 }
    },
    {
        id: 1017, name: "陈宫", camp: 5, star: 5, cost: 30, army: 1, limit: 4, skill: 1036,
        attrs: { atk: 60, def: 82, int: 95, spd: 60, des: 9 },
        attrs_grow: { atk: 0.9, def: 1.8, int: 2.4, spd: 1.01, des: 0.72 }
    },
    caoChun,
    {
        id: 1019, name: "文鸯", camp: 6, star: 5, cost: 30, army: 3, limit: 3, skill: 1038,
        attrs: { atk: 105, def: 82, int: 23, spd: 99, des: 3 },
        attrs_grow: { atk: 2.48, def: 1.94, int: 0.35, spd: 2.00, des: 0.27 }
    },
    {
        id: 1020, name: "庞统", camp: 1, star: 5, cost: 30, army: 2, limit: 3, skill: 1040, bowConversion: 'crossbow',
        attrs: { atk: 71, def: 98, int: 91, spd: 42, des: 20 },
        attrs_grow: { atk: 1.35, def: 2.15, int: 1.83, spd: 0.61, des: 1.74 }
    },
    { 
        id: 1081, name: '献帝', camp: 4, star: 5, cost: 25, army: 3, limit: 2, skill: 1177,
        attrs: { atk: 38, def: 88, int: 80, spd: 77, des: 5 },
        attrs_grow: { atk: 0.48, def: 1.37, int: 1.33, spd: 1.27, des: 0.35 }
    },
    {
        id: 1021, name: "刘秀", camp: 4, star: 5, cost: 35, army: 3, limit: 3, skill: 1048,
        attrs: { atk: 89, def: 80, int: 95, spd: 92, des: 6 },
        attrs_grow: { atk: 1.65, def: 1.87, int: 2.35, spd: 1.38, des: 0.40 }
    },
    {
        id: 1022, name: "司马懿", camp: 6, star: 5, cost: 35, army: 2, limit: 2, skill: 1049, commandPriority: 1,
        attrs: { atk: 85, def: 92, int: 108, spd: 37, des: 17 },
        attrs_grow: { atk: 1.01, def: 1.94, int: 2.87, spd: 0.54, des: 1.42 }
    },
    {
        id: 1023, name: "冯嫽", female: true, camp: 4, star: 5, cost: 30, army: 3, limit: 2, skill: 1050,
        infantryConversion: 'guard',
        attrs: { atk: 50, def: 86, int: 82, spd: 86, des: 12 },
        attrs_grow: { atk: 0.73, def: 1.46, int: 1.72, spd: 1.52, des: 0.79 }
    },
    {
        id: 1024, name: "马谡", camp: 1, star: 5, cost: 30, army: 3, limit: 2, skill: 1065,
        attrs: { atk: 55, def: 88, int: 90, spd: 92, des: 4 },
        attrs_grow: { atk: 0.65, def: 1.19, int: 1.79, spd: 1.48, des: 0.38 }
    },
    haoZhao,
    {
        id: 1026, name: "刘徽", camp: 6, star: 5, cost: 30, army: 1, limit: 3, skill: 1070,
        attrs: { atk: 50, def: 85, int: 95, spd: 55, des: 16 },
        attrs_grow: { atk: 0.66, def: 1.65, int: 2.18, spd: 0.88, des: 0.80 }
    },
    {
        id: 1027, name: "黄盖", camp: 3, star: 5, cost: 30, army: 2, limit: 2, skill: 1071, bowConversion: 'deadly',
        attrs: { atk: 86, def: 80, int: 70, spd: 51, des: 18 },
        attrs_grow: { atk: 1.80, def: 2.16, int: 1.49, spd: 0.61, des: 1.19 }
    },
    {
        id: 1028, name: "刘禅", camp: 1, star: 5, cost: 25, army: 2, limit: 2, skill: 1074,
        attrs: { atk: 51, def: 74, int: 83, spd: 32, des: 18 },
        attrs_grow: { atk: 0.69, def: 1.51, int: 1.29, spd: 0.56, des: 1.25 }
    },
    {
        id: 1029, name: "张绣", camp: 5, star: 5, cost: 30, army: 3, limit: 1, skill: 1076,
        attrs: { atk: 90, def: 85, int: 68, spd: 85, des: 2 },
        attrs_grow: { atk: 2.13, def: 1.72, int: 0.79, spd: 1.42, des: 0.23 }
    },
    {
        id: 1030, name: "马岱", camp: 1, star: 5, cost: 30, army: 3, limit: 3, skill: 1077,
        attrs: { atk: 92, def: 86, int: 72, spd: 88, des: 6 },
        attrs_grow: { atk: 2.03, def: 1.77, int: 0.94, spd: 1.41, des: 0.47 }
    },
    guoJia,
    {
        id: 1032, name: "张春华", female: true, camp: 2, star: 5, cost: 25, army: 1, limit: 3, skill: 1087,
        attrs: { atk: 77, def: 56, int: 82, spd: 55, des: 9 },
        attrs_grow: { atk: 1.24, def: 0.75, int: 1.55, spd: 1.04, des: 1.02 }
    },
    {
        ...luBu, id: 1033
    },
    sunQuanArcher,
    {
        id: 1035, name: "程昱", camp: 2, star: 5, cost: 30, army: 1, limit: 3, skill: 1092,
        attrs: { atk: 60, def: 96, int: 95, spd: 45, des: 10 },
        attrs_grow: { atk: 0.94, def: 1.92, int: 2.21, spd: 0.83, des: 0.72 }
    },
    {
        id: 1036, name: "XP孙权", camp: 3, star: 5, cost: 35, army: 1, limit: 4, skill: 1093,
        attrs: { atk: 75, def: 86, int: 92, spd: 59, des: 3 },
        attrs_grow: { atk: 0.78, def: 1.78, int: 2.26, spd: 0.87, des: 0.70 }
    },
    {
        id: 1037, name: "马良", camp: 1, star: 5, cost: 25, army: 2, limit: 2, skill: 1094,
        attrs: { atk: 46, def: 80, int: 87, spd: 40, des: 16 },
        attrs_grow: { atk: 0.76, def: 1.70, int: 1.71, spd: 0.57, des: 1.39 }
    },
    {
        id: 1038, name: "袁术", camp: 5, star: 5, cost: 35, army: 2, limit: 2, skill: 1095,
        attrs: { atk: 68, def: 98, int: 50, spd: 38, des: 16 },
        attrs_grow: { atk: 1.35, def: 2.12, int: 0.67, spd: 0.88, des: 1.42 }
    },
    guanYu,
    {
        id: 1040, name: "张飞", camp: 1, star: 5, cost: 30, army: 3, limit: 2, skill: 1098,
        attrs: { atk: 103, def: 87, int: 45, spd: 71, des: 10 },
        attrs_grow: { atk: 2.67, def: 1.68, int: 0.50, spd: 1.13, des: 0.96 }
    },
    {
        id: 1041, name: "司马炎", camp: 6, star: 5, cost: 35, army: 2, limit: 3, skill: 1100,
        attrs: { atk: 69, def: 89, int: 88, spd: 42, des: 15 },
        attrs_grow: { atk: 1.01, def: 1.98, int: 2.12, spd: 0.86, des: 1.31 }
    },
    {
        id: 1042, name: "XP陆逊", camp: 3, star: 5, cost: 30, army: 2, limit: 4, skill: 1101,
        attrs: { atk: 85, def: 82, int: 96, spd: 55, des: 13 },
        attrs_grow: { atk: 1.13, def: 2.24, int: 2.11, spd: 0.90, des: 1.13 }
    },
    {
        id: 1043, name: "鲁肃", camp: 3, star: 5, cost: 30, army: 3, limit: 2, skill: 1103,
        attrs: { atk: 78, def: 91, int: 90, spd: 42, des: 18 },
        attrs_grow: { atk: 1.03, def: 1.76, int: 2.09, spd: 0.53, des: 1.70 }
    },
    {
        id: 1044, name: "典韦", camp: 2, star: 5, cost: 30, army: 2, limit: 1, skill: 1104,
        attrs: { atk: 102, def: 97, int: 33, spd: 35, des: 18 },
        attrs_grow: { atk: 2.50, def: 2.00, int: 0.33, spd: 0.51, des: 1.73 }
    },
    {
        id: 1045, name: '王异', female: true, camp: 2, star: 5, cost: 25, army: 1, limit: 4, skill: 1105,
        attrs: { atk: 88, def: 52, int: 90, spd: 53, des: 9 },
        attrs_grow: { atk: 1.42, def: 0.84, int: 1.70, spd: 0.86, des: 0.72 }
    },
    {
        id: 1046, name: 'XP大乔', female: true, camp: 3, star: 5, cost: 25, army: 2, limit: 3, skill: 1112,
        attrs: { atk: 44, def: 68, int: 69, spd: 46, des: 17 },
        attrs_grow: { atk: 0.59, def: 1.86, int: 2.00, spd: 0.68, des: 1.64 }
    },
    {
        id: 1047, name: '貂蝉', female: true, camp: 5, star: 5, cost: 25, army: 2, limit: 2, skill: 1113,
        attrs: { atk: 75, def: 72, int: 88, spd: 58, des: 17 },
        attrs_grow: { atk: 1.27, def: 1.33, int: 1.63, spd: 0.71, des: 1.73 }
    },
    guanYinping,
    {
        id: 1049, name: '卫瓘', camp: 6, star: 5, cost: 30, army: 2, limit: 2, skill: 1120,
        attrs: { atk: 88, def: 84, int: 85, spd: 52, des: 15 },
        attrs_grow: { atk: 1.62, def: 1.55, int: 1.57, spd: 0.78, des: 1.35 }
    },
    muLuDaWang,
    {
        id: 1051, name: 'SP姜维', camp: 1, star: 5, cost: 25, army: 1, limit: 3, skill: 1123, portraitId: 'sp-jiangwei',
        attrs: { atk: 92, def: 89, int: 91, spd: 61, des: 9 },
        attrs_grow: { atk: 1.61, def: 1.68, int: 1.21, spd: 0.82, des: 0.65 }
    },
    spZhaoYun,
    {
        id: 1053, name: '严颜', camp: 1, star: 5, cost: 30, army: 3, limit: 2, skill: 1125,
        attrs: { atk: 83, def: 97, int: 68, spd: 84, des: 5 },
        attrs_grow: { atk: 1.71, def: 2.14, int: 0.89, spd: 1.47, des: 0.39 }
    },
    {
        id: 1054, name: '司马师', camp: 6, star: 5, cost: 30, army: 3, limit: 2, skill: 1126,
        attrs: { atk: 78, def: 90, int: 94, spd: 85, des: 5 },
        attrs_grow: { atk: 1.17, def: 1.66, int: 2.22, spd: 1.42, des: 0.45 }
    },
    {
        id: 1055, name: '司马昭', camp: 6, star: 5, cost: 30, army: 3, limit: 2, skill: 1130,
        attrs: { atk: 82, def: 83, int: 91, spd: 92, des: 5 },
        attrs_grow: { atk: 1.23, def: 1.68, int: 1.99, spd: 1.54, des: 0.45 }
    },
    {
        ...zhugeLiang, id: 1056
    },
    {
        id: 1057, name: '田丰', camp: 5, star: 5, cost: 30, army: 3, limit: 2, skill: 1138,
        attrs: { atk: 59, def: 87, int: 95, spd: 92, des: 4 },
        attrs_grow: { atk: 0.68, def: 1.55, int: 2.23, spd: 1.52, des: 0.31 }
    },
    {
        id: 1058, name: '黄月英', female: true, camp: 1, star: 5, cost: 25, army: 2, limit: 2, skill: 1140,
        attrs: { atk: 33, def: 70, int: 94, spd: 29, des: 16 },
        attrs_grow: { atk: 0.53, def: 1.13, int: 1.90, spd: 0.47, des: 1.81 }
    },
    {
        id: 1059, name: '夏侯惇', camp: 2, star: 4, cost: 30, army: 3, limit: 1, skill: 1141,
        attrs: { atk: 89, def: 92, int: 76, spd: 83, des: 3 },
        attrs_grow: { atk: 1.05, def: 1.21, int: 0.69, spd: 0.98, des: 0.19 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1142, 0] }
    },
    {
        id: 1060, name: '朱桓', camp: 3, star: 4, cost: 25, army: 2, limit: 1, skill: 1143,
        attrs: { atk: 75, def: 86, int: 65, spd: 28, des: 16 },
        attrs_grow: { atk: 0.90, def: 1.35, int: 0.70, spd: 0.31, des: 0.92 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1144, 0] }
    },
    {
        ...xuShengGuard, id: 1061,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1146, 0] }
    },
    {
        ...dianWeiGuard, id: 1062, skill: 1148,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1149, 0] }
    },
    {
        id: 1063, name: '辛宪英', female: true, camp: 2, star: 4, cost: 20, army: 2, limit: 2, skill: 1150,
        attrs: { atk: 57, def: 68, int: 83, spd: 32, des: 22 },
        attrs_grow: { atk: 0.57, def: 0.68, int: 1.21, spd: 0.32, des: 1.47 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1045, 0] }
    },
    {
        ...xiahouYuanArcher,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1146, 0] }
    },
    {
        ...ganNingGuard, id: 1065,
        landGuard: {
            landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5,
            equipskill: [1146, 0], alternateEquipskill: [1205, 0]
        }
    },
    {
        ...daQiaoGuard, id: 1066,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1053, 0] }
    },
    {
        ...liuBiaoGuard, id: 1067,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1155, 0] }
    },
    {
        ...zhouTaiGuard,
        landGuard: {
            landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5,
            equipskill: [1156, 0], alternateEquipskill: [1189, 0]
        }
    },
    {
        ...jiangQin,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1146, 0] }
    },
    {
        ...maTengGuard, id: 1070,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1157, 0] }
    },
    {
        ...zhuJun, id: 1071,
        landGuard: {
            landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5,
            equipskill: [1162, 0], alternateEquipskill: [1045, 0]
        }
    },
    {
        id: 1072, name: '孙坚', camp: 3, star: 4, cost: 30, army: 3, limit: 1, skill: 1164,
        attrs: { atk: 89, def: 93, int: 67, spd: 86, des: 4 },
        attrs_grow: { atk: 1.29, def: 1.09, int: 0.61, spd: 1.13, des: 0.25 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1161, 0] }
    },
    {
        id: 1073, name: '高顺', camp: 5, star: 4, cost: 30, army: 3, limit: 2, skill: 1165,
        attrs: { atk: 88, def: 89, int: 43, spd: 91, des: 13 },
        attrs_grow: { atk: 1.46, def: 1.48, int: 0.52, spd: 1.37, des: 1.30 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1055, 0] }
    },
    {
        ...guoJiaGuard, id: 1074,
        landGuard: {
            landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5,
            equipskill: [1167, 0], alternateEquipskill: [1045, 0]
        }
    },
    {
        id: 1075, name: '马超', camp: 1, star: 4, cost: 30, army: 3, limit: 2, skill: 1169,
        attrs: { atk: 97, def: 92, int: 42, spd: 85, des: 2 },
        attrs_grow: { atk: 1.27, def: 1.33, int: 0.38, spd: 1.46, des: 0.13 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1166, 0] }
    },
    {
        id: 1076, name: '于禁', camp: 2, star: 4, cost: 25, army: 3, limit: 1, skill: 1170,
        attrs: { atk: 83, def: 81, int: 71, spd: 84, des: 4 },
        attrs_grow: { atk: 1.00, def: 0.97, int: 0.85, spd: 1.01, des: 0.20 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1089, 0] }
    },
    {
        ...jinhuanSanjieGuard, id: 1077,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1166, 0] }
    },
    {
        id: 1078, name: '马岱', camp: 1, star: 4, cost: 25, army: 3, limit: 2, skill: 1172,
        attrs: { atk: 86, def: 81, int: 72, spd: 77, des: 5 },
        attrs_grow: { atk: 1.25, def: 1.07, int: 0.69, spd: 0.83, des: 0.29 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1024, 0] }
    },
    {
        ...panZhangGuard, id: 1079,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1149, 0] }
    },
    {
        ...liRuGuard, id: 1080,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1175, 0] }
    },
    {
        ...zhugeJin,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1045, 0] }
    },
    {
        ...zhangFeiGuard, id: 1083,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1174, 0] }
    },
    {
        ...yuJi, id: 1084,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1055, 0] }
    },
    {
        id: 1085, name: '吕姬', female: true, camp: 5, star: 4, cost: 20, army: 3, limit: 2, skill: 1182,
        attrs: { atk: 86, def: 68, int: 45, spd: 86, des: 2 },
        attrs_grow: { atk: 1.33, def: 0.78, int: 0.40, spd: 1.33, des: 0.13 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1180, 0] }
    },
    {
        ...zhaoYunGuard, id: 1086,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1166, 0] }
    },
    {
        ...liuBeiGuard, id: 1087,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1024, 0] }
    },
    {
        ...xiaoQiaoGuard, id: 1088,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1058, 0] }
    },
    {
        ...xuShuGuard, id: 1089,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1185, 0] }
    },
    {
        id: 1090, name: '凌统', camp: 3, star: 4, cost: 25, army: 1, limit: 2, skill: 1190,
        attrs: { atk: 82, def: 85, int: 41, spd: 49, des: 10 },
        attrs_grow: { atk: 1.09, def: 1.13, int: 0.34, spd: 0.59, des: 0.65 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1045, 0] }
    },
    {
        ...chenDaoGuard, id: 1091,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1189, 0] }
    },
    {
        id: 1092, name: '魏延', camp: 1, star: 4, cost: 25, army: 2, limit: 1, skill: 1193,
        attrs: { atk: 93, def: 85, int: 66, spd: 32, des: 16 },
        attrs_grow: { atk: 1.12, def: 1.02, int: 0.55, spd: 0.35, des: 1.03 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1083, 0] }
    },
    {
        id: 1093, name: '鲁肃', camp: 3, star: 4, cost: 20, army: 1, limit: 2, skill: 1194,
        attrs: { atk: 51, def: 67, int: 91, spd: 48, des: 11 },
        attrs_grow: { atk: 0.45, def: 0.75, int: 1.33, spd: 0.54, des: 0.66 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1058, 0] }
    },
    {
        ...caoZhiGuard,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1192, 0] }
    },
    {
        ...zhangHuan, id: 1095,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1189, 0] }
    },
    {
        id: 1096, name: '袁姬', female: true, camp: 4, star: 4, cost: 20, army: 1, limit: 3, skill: 1198,
        attrs: { atk: 65, def: 50, int: 82, spd: 57, des: 10 },
        attrs_grow: { atk: 0.59, def: 0.45, int: 1.08, spd: 0.57, des: 0.54 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1196, 0] }
    },
    {
        ...zhangXiuGuard, id: 1097,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1199, 0] }
    },
    {
        id: 1098, name: '司马徽', camp: 4, star: 4, cost: 20, army: 2, limit: 2, skill: 1201,
        attrs: { atk: 10, def: 36, int: 92, spd: 29, des: 16 },
        attrs_grow: { atk: 0.06, def: 0.25, int: 1.02, spd: 0.26, des: 0.67 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1045, 0] }
    },
    {
        id: 1099, name: '孙桓', camp: 3, star: 4, cost: 20, army: 1, limit: 3, skill: 1202,
        attrs: { atk: 85, def: 85, int: 83, spd: 43, des: 10 },
        attrs_grow: { atk: 0.85, def: 0.95, int: 0.83, spd: 0.43, des: 0.60 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1146, 0] }
    },
    {
        id: 1100, name: '孟优', camp: 5, star: 4, cost: 25, army: 3, limit: 2, skill: 1206,
        attrs: { atk: 75, def: 84, int: 51, spd: 78, des: 3 },
        attrs_grow: { atk: 1.13, def: 1.04, int: 0.49, spd: 0.86, des: 0.20 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1204, 0] }
    },
    {
        id: 1101, name: '步度根', camp: 5, star: 4, cost: 25, army: 3, limit: 3, skill: 1208,
        attrs: { atk: 82, def: 68, int: 30, spd: 78, des: 5 },
        attrs_grow: { atk: 1.13, def: 0.94, int: 0.29, spd: 0.97, des: 0.33 },
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1207, 0] }
    },
    {
        ...sunCeGuard, id: 1102,
        landGuard: { landLevel: 5, heroLevel: 20, arms: 3600, attributeBonus: 5, skillLevel: 5, equipskill: [1089, 0] }
    },
    {
        id: 1103, name: '李肃', camp: 5, star: 3, cost: 20, army: 1, limit: 2, skill: 1210,
        attrs: { atk: 73, def: 75, int: 53, spd: 48, des: 12 },
        attrs_grow: { atk: 0.65, def: 0.66, int: 0.47, spd: 0.43, des: 0.64 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        ...caoZhangGuard, id: 1104,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1083, 0] }
    },
    {
        id: 1105, name: '刘焉', camp: 4, star: 3, cost: 20, army: 2, limit: 1, skill: 1212,
        attrs: { atk: 50, def: 74, int: 70, spd: 38, des: 7 },
        attrs_grow: { atk: 0.35, def: 0.51, int: 0.49, spd: 0.27, des: 0.29 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1189, 0] }
    },
    {
        id: 1106, name: '郭图', camp: 5, star: 3, cost: 20, army: 1, limit: 4, skill: 1213,
        attrs: { atk: 38, def: 62, int: 79, spd: 53, des: 10 },
        attrs_grow: { atk: 0.31, def: 0.50, int: 0.65, spd: 0.44, des: 0.54 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1001, 0] }
    },
    {
        id: 1107, name: '贺齐', camp: 3, star: 3, cost: 25, army: 2, limit: 2, skill: 1214,
        attrs: { atk: 90, def: 61, int: 63, spd: 25, des: 18 },
        attrs_grow: { atk: 0.69, def: 0.46, int: 0.48, spd: 0.20, des: 0.82 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        id: 1108, name: '黄盖', camp: 3, star: 4, cost: 30, army: 2, limit: 2, skill: 1215,
        attrs: { atk: 84, def: 87, int: 68, spd: 29, des: 17 },
        attrs_grow: { atk: 0.99, def: 1.49, int: 0.71, spd: 0.31, des: 1.20 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1083, 0] }
    },
    {
        id: 1109, name: '孙静', camp: 3, star: 3, cost: 20, army: 1, limit: 3, skill: 1216,
        attrs: { atk: 67, def: 75, int: 81, spd: 51, des: 10 },
        attrs_grow: { atk: 0.49, def: 0.54, int: 0.58, spd: 0.38, des: 0.46 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1218, 0] }
    },
    {
        ...zhangHuan, id: 1110, portraitId: 1095,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1218, 0] }
    },
    {
        id: 1111, name: '曹洪', camp: 2, star: 3, cost: 25, army: 3, limit: 1, skill: 1217,
        attrs: { atk: 79, def: 87, int: 67, spd: 85, des: 2 },
        attrs_grow: { atk: 0.66, def: 0.72, int: 0.56, spd: 0.71, des: 0.10 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        id: 1112, name: '刘虞', camp: 4, star: 3, cost: 15, army: 3, limit: 3, skill: 1219,
        attrs: { atk: 66, def: 54, int: 61, spd: 88, des: 2 },
        attrs_grow: { atk: 0.43, def: 0.35, int: 0.40, spd: 0.57, des: 0.08 },
        landGuard: {
            landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5,
            equipskill: [1204, 0], alternateEquipskill: [0, 0]
        }
    },
    {
        ...zhuJun, id: 1113, portraitId: 1071,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1221, 0] }
    },
    {
        id: 1114, name: '牛金', camp: 2, star: 3, cost: 25, army: 3, limit: 1, skill: 1220,
        attrs: { atk: 86, def: 72, int: 41, spd: 95, des: 3 },
        attrs_grow: { atk: 0.65, def: 0.55, int: 0.31, spd: 0.71, des: 0.18 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        id: 1115, name: '荣晦', camp: 6, star: 3, cost: 20, army: 2, limit: 3, skill: 1222,
        attrs: { atk: 73, def: 54, int: 33, spd: 24, des: 17 },
        attrs_grow: { atk: 0.52, def: 0.45, int: 0.22, spd: 0.23, des: 0.73 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        ...xunYouGuard, id: 1116,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1045, 0] }
    },
    {
        id: 1117, name: '郑泰', camp: 4, star: 3, cost: 25, army: 2, limit: 1, skill: 1224,
        attrs: { atk: 50, def: 48, int: 75, spd: 23, des: 16 },
        attrs_grow: { atk: 0.35, def: 0.33, int: 0.51, spd: 0.17, des: 0.64 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1225, 0] }
    },
    {
        id: 1118, name: '司马通', camp: 2, star: 3, cost: 20, army: 1, limit: 3, skill: 1226,
        attrs: { atk: 54, def: 53, int: 64, spd: 26, des: 10 },
        attrs_grow: { atk: 0.42, def: 0.41, int: 0.49, spd: 0.20, des: 0.46 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1058, 0] }
    },
    {
        id: 1119, name: '庞统', camp: 1, star: 4, cost: 25, army: 2, limit: 2, skill: 1227,
        attrs: { atk: 59, def: 71, int: 98, spd: 23, des: 18 },
        attrs_grow: { atk: 0.71, def: 0.85, int: 1.42, spd: 0.25, des: 1.15 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1229, 0] }
    },
    {
        id: 1120, name: '吴兰', camp: 1, star: 3, cost: 20, army: 3, limit: 1, skill: 1228,
        attrs: { atk: 65, def: 69, int: 50, spd: 96, des: 3 },
        attrs_grow: { atk: 0.50, def: 0.53, int: 0.39, spd: 0.74, des: 0.14 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        id: 1121, name: '司马孚', camp: 2, star: 3, cost: 20, army: 1, limit: 3, skill: 1230,
        attrs: { atk: 56, def: 50, int: 57, spd: 33, des: 7 },
        attrs_grow: { atk: 0.43, def: 0.39, int: 0.44, spd: 0.26, des: 0.33 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1231, 0] }
    },
    {
        ...zhangManChengGuard, id: 1122, star: 3, cost: 25, skill: 1232,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        ...quanCongGuard, id: 1123,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1024, 0] }
    },
    {
        id: 1124, name: '吕范', camp: 3, star: 3, cost: 25, army: 1, limit: 4, skill: 1234,
        attrs: { atk: 78, def: 79, int: 72, spd: 61, des: 14 },
        attrs_grow: { atk: 0.58, def: 0.60, int: 0.55, spd: 0.46, des: 0.60 },
        landGuard: {
            landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5,
            equipskill: [1229, 0], alternateEquipskill: [1244, 0]
        }
    },
    {
        ...wangMeirenGuard, id: 1125,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1055, 0] }
    },
    {
        id: 1126, name: '田续', camp: 6, star: 3, cost: 20, army: 3, limit: 2, skill: 1214,
        attrs: { atk: 85, def: 48, int: 34, spd: 88, des: 3 },
        attrs_grow: { atk: 0.75, def: 0.43, int: 0.30, spd: 0.78, des: 0.16 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        id: 1127, name: '徐晃', camp: 2, star: 4, cost: 25, army: 3, limit: 2, skill: 1236,
        attrs: { atk: 93, def: 84, int: 64, spd: 75, des: 4 },
        attrs_grow: { atk: 1.23, def: 1.11, int: 0.53, spd: 0.90, des: 0.23 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1204, 0] }
    },
    {
        id: 1128, name: '孙瑜', camp: 3, star: 3, cost: 15, army: 1, limit: 4, skill: 1231,
        attrs: { atk: 50, def: 63, int: 81, spd: 49, des: 10 },
        attrs_grow: { atk: 0.36, def: 0.45, int: 0.57, spd: 0.35, des: 0.46 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1237, 0] }
    },
    {
        ...yuJi, id: 1129, portraitId: 1084,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1055, 0] }
    },
    {
        id: 1130, name: '骆统', camp: 3, star: 3, cost: 25, army: 1, limit: 2, skill: 1229,
        attrs: { atk: 48, def: 57, int: 85, spd: 47, des: 10 },
        attrs_grow: { atk: 0.36, def: 0.44, int: 0.64, spd: 0.36, des: 0.50 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1221, 0] }
    },
    {
        id: 1131, name: '高览', camp: 5, star: 3, cost: 25, army: 2, limit: 2, skill: 1238,
        attrs: { atk: 77, def: 77, int: 67, spd: 36, des: 16 },
        attrs_grow: { atk: 0.74, def: 0.74, int: 0.64, spd: 0.35, des: 0.92 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        ...luXunGuard, id: 1132,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1242, 0] }
    },
    {
        id: 1133, name: '段珪', camp: 4, star: 3, cost: 20, army: 1, limit: 3, skill: 1240,
        attrs: { atk: 60, def: 40, int: 50, spd: 33, des: 11 },
        attrs_grow: { atk: 0.42, def: 0.28, int: 0.35, spd: 0.23, des: 0.46 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1146, 0] }
    },
    {
        id: 1134, name: '阿会喃', camp: 5, star: 3, cost: 25, army: 2, limit: 1, skill: 1241,
        attrs: { atk: 64, def: 65, int: 25, spd: 31, des: 12 },
        attrs_grow: { atk: 0.61, def: 0.62, int: 0.24, spd: 0.30, des: 0.69 },
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        ...huaManGuard, id: 1135,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [1001, 0] }
    },
    {
        ...zhouCangGuard, id: 1136, star: 3, cost: 20, limit: 1, skill: 1245,
        landGuard: { landLevel: 4, heroLevel: 15, arms: 2400, attributeBonus: 0, skillLevel: 5, equipskill: [0, 0] }
    },
    {
        ...emperorXianArcher, id: 1137, infantryConversion: 'guard', portraitId: 1081,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1335, 1023]
        }
    },
    {
        ...sunCeGuard, id: 1138, portraitId: 1102,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1026, 1248]
        }
    },
    {
        ...panZhangGuard, id: 1139, portraitId: 1079,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1069, 0]
        }
    },
    {
        ...huaManGuard, id: 1140, portraitId: 1135,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1146, 1174]
        }
    },
    {
        ...chenDaoGuard, id: 1141, portraitId: 1091,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1207, 1014]
        }
    },
    {
        ...zhangRenGuard, id: 1142, infantryConversion: 'guard',
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1156, 0]
        }
    },
    {
        id: 1143, name: '杨秋', camp: 5, star: 4, cost: 25, army: 3, limit: 2, skill: 1250, portraitId: '02',
        attrs: { atk: 74, def: 69, int: 38, spd: 83, des: 3 },
        attrs_grow: { atk: 1.02, def: 0.95, int: 0.37, spd: 1.14, des: 0.18 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1001, 1014]
        }
    },
    {
        id: 1144, name: '侯选', camp: 5, star: 4, cost: 25, army: 3, limit: 2, skill: 1251, portraitId: '02',
        attrs: { atk: 75, def: 77, int: 47, spd: 85, des: 5 },
        attrs_grow: { atk: 1.04, def: 1.06, int: 0.45, spd: 1.17, des: 0.29 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1116, 1204]
        }
    },
    {
        id: 1145, name: '张横', camp: 5, star: 4, cost: 25, army: 3, limit: 2, skill: 1252, portraitId: '02',
        attrs: { atk: 71, def: 76, int: 42, spd: 79, des: 6 },
        attrs_grow: { atk: 0.98, def: 1.05, int: 0.40, spd: 1.09, des: 0.35 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1156, 0]
        }
    },
    {
        id: 1146, name: '戏志才', camp: 2, star: 4, cost: 30, army: 2, limit: 2, skill: 1253, portraitId: '02',
        attrs: { atk: 23, def: 78, int: 89, spd: 36, des: 20 },
        attrs_grow: { atk: 0.21, def: 1.02, int: 1.29, spd: 0.43, des: 1.57 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'pike' }, equipskill: [1254, 1175]
        }
    },
    {
        ...zhangHuan, id: 1147, skill: 1255, portraitId: 1095,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1014, 1142]
        }
    },
    {
        ...wenPinGuard, id: 1148,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1156, 0]
        }
    },
    {
        ...guanHaiGuard, id: 1149,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1144, 1244]
        }
    },
    {
        ...caoZhangGuard, id: 1150, portraitId: 1104,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1001, 1002]
        }
    },
    {
        ...wenPinGuard, id: 1151,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1189, 0]
        }
    },
    {
        ...xuShengGuard, id: 1152, portraitId: 1061,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1184, 1258]
        }
    },
    {
        ...xunYouGuard, id: 1153, portraitId: 1116,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1045, 1047]
        }
    },
    {
        ...quanCongGuard, id: 1154, portraitId: 1123,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1142, 0]
        }
    },
    {
        ...wangMeirenGuard, id: 1155, portraitId: 1125,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1175, 1058]
        }
    },
    {
        id: 1156, name: '赵统&赵广', camp: 1, star: 4, cost: 40, army: 3, limit: 2, skill: 1259, portraitId: '02',
        attrs: { atk: 87, def: 81, int: 65, spd: 80, des: 8 },
        attrs_grow: { atk: 1.51, def: 1.54, int: 0.81, spd: 1.26, des: 0.52 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1116, 1166]
        }
    },
    {
        ...zhaoYunGuard, id: 1157, portraitId: 1086,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'iron' }, equipskill: [1260, 0]
        }
    },
    {
        ...maTengGuard, id: 1158, portraitId: 1070,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1026, 0]
        }
    },
    {
        ...xiahouYuejiGuard, id: 1159,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1205, 1002]
        }
    },
    {
        ...xuShuGuard, id: 1160, portraitId: 1089,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1189, 1024]
        }
    },
    {
        id: 1161, name: '张鲁', camp: 5, star: 4, cost: 25, army: 1, limit: 3, skill: 1262, portraitId: '02',
        attrs: { atk: 65, def: 75, int: 89, spd: 40, des: 11 },
        attrs_grow: { atk: 0.81, def: 0.93, int: 1.23, spd: 0.44, des: 0.82 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1335, 0]
        }
    },
    {
        ...dailaiGuard, id: 1162,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'deadly' }, equipskill: [1146, 1260]
        }
    },
    {
        ...zhangRenGuard, id: 1163,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1079, 1189]
        }
    },
    {
        ...guoJiaGuard, id: 1164, portraitId: 1074, bowConversion: 'crossbow',
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1058, 1118]
        }
    },
    {
        ...xuShengGuard, id: 1165, portraitId: 1061,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'deadly' }, equipskill: [1189, 1264]
        }
    },
    {
        id: 1166, name: '张辽', camp: 5, star: 4, cost: 30, army: 3, limit: 1, skill: 1265, portraitId: '02',
        bowConversion: 'longbow',
        attrs: { atk: 92, def: 88, int: 63, spd: 98, des: 4 },
        attrs_grow: { atk: 1.24, def: 1.33, int: 0.75, spd: 1.32, des: 0.29 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1156, 0]
        }
    },
    {
        id: 1167, name: '袁术', camp: 5, star: 4, cost: 25, army: 2, limit: 2, skill: 1266, portraitId: '02',
        attrs: { atk: 78, def: 79, int: 70, spd: 37, des: 20 },
        attrs_grow: { atk: 1.08, def: 1.09, int: 0.87, spd: 0.41, des: 1.66 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'pike' }, equipskill: [1267, 0]
        }
    },
    {
        ...caoZhangGuard, id: 1168, portraitId: 1104,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1083, 1268]
        }
    },
    {
        ...dianWeiGuard, id: 1169, skill: 1269, portraitId: 1062,
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1161, 1264]
        }
    },
    {
        id: 1170, name: '张郃', camp: 5, star: 4, cost: 25, army: 2, limit: 3, skill: 1270, portraitId: '02',
        attrs: { atk: 89, def: 80, int: 70, spd: 32, des: 18 },
        attrs_grow: { atk: 1.23, def: 1.11, int: 0.67, spd: 0.40, des: 1.18 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'pike' }, equipskill: [1005, 1260]
        }
    },
    {
        id: 1171, name: '张梁', camp: 5, star: 4, cost: 30, army: 2, limit: 2, skill: 1271, portraitId: '02',
        attrs: { atk: 81, def: 79, int: 77, spd: 32, des: 16 },
        attrs_grow: { atk: 1.22, def: 1.07, int: 0.92, spd: 0.44, des: 1.00 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1019, 0]
        }
    },
    {
        id: 1172, name: '华雄', camp: 5, star: 4, cost: 30, army: 2, limit: 2, skill: 1272, portraitId: '02',
        attrs: { atk: 82, def: 86, int: 41, spd: 32, des: 19 },
        attrs_grow: { atk: 1.24, def: 1.43, int: 0.49, spd: 0.44, des: 1.36 },
        landGuard: {
            landLevel: 6, heroLevel: 28, arms: 6600, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1149, 1161]
        }
    },
    {
        ...liuBeiGuard, id: 1173, portraitId: 1087,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1027, 0]
        }
    },
    {
        id: 1174, name: '庞统', camp: 1, star: 5, cost: 30, army: 2, limit: 3, skill: 1040, portraitId: 1020,
        attrs: { atk: 71, def: 91, int: 98, spd: 42, des: 20 },
        attrs_grow: { atk: 1.35, def: 1.83, int: 2.15, spd: 0.61, des: 1.74 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1273, 1274]
        }
    },
    {
        ...zhangFeiGuard, id: 1175, portraitId: 1083,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1156, 1023]
        }
    },
    {
        ...panZhangGuard, id: 1176, portraitId: 1079,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1275, 0]
        }
    },
    {
        ...luXun, id: 1177, portraitId: 1013,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1273, 1045]
        }
    },
    {
        ...quanCongGuard, id: 1178, portraitId: 1123,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1156, 1023]
        }
    },
    {
        ...spGuanHai, id: 1179,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1204, 1260]
        }
    },
    {
        ...zhouCangGuard, id: 1180, star: 4, cost: 30, limit: 2, skill: 1275, portraitId: 1136,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'pike' }, equipskill: [1014, 0]
        }
    },
    {
        ...zhangManChengGuard, id: 1181, star: 4, cost: 30, skill: 1264, portraitId: 1122,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1149, 1156]
        }
    },
    {
        ...hanDangGuard, id: 1182,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1014, 0]
        }
    },
    {
        ...ganNing, id: 1183, portraitId: 1065,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'pike' }, equipskill: [1026, 1279]
        }
    },
    {
        ...zhuJun, id: 1184, portraitId: 1071,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1167, 0]
        }
    },
    {
        id: 1185, name: '皇甫嵩', camp: 4, star: 5, cost: 30, army: 3, limit: 2, skill: 1280, portraitId: '02',
        attrs: { atk: 76, def: 93, int: 85, spd: 89, des: 7 },
        attrs_grow: { atk: 1.20, def: 1.60, int: 1.46, spd: 1.29, des: 0.50 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1047, 1281]
        }
    },
    {
        ...zhangHuan, id: 1186, skill: 1255, portraitId: 1095,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1282, 1079]
        }
    },
    {
        ...zhuJun, id: 1187, portraitId: 1071,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1283, 0]
        }
    },
    {
        ...daQiaoGuard, id: 1188, portraitId: 1066,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1273, 1155]
        }
    },
    {
        ...luMeng, id: 1189, portraitId: 1009,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'deadly' }, equipskill: [1225, 1189]
        }
    },
    {
        ...luBu, id: 1190, portraitId: 1033,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1012, 1146]
        }
    },
    {
        ...liRuGuard, id: 1191, portraitId: 1080,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1283, 0]
        }
    },
    {
        ...zhangRenGuard, id: 1192,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'longbow' }, equipskill: [1156, 1149]
        }
    },
    {
        ...liuBeiGuard, id: 1193, portraitId: 1087,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1023, 0]
        }
    },
    {
        ...luXunGuard, id: 1194, portraitId: 1132,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'heavy' }, equipskill: [1014, 1045]
        }
    },
    {
        id: 1195, name: '董卓', camp: 4, star: 5, cost: 30, army: 2, limit: 4, skill: 1284, portraitId: '02',
        attrs: { atk: 91, def: 100, int: 70, spd: 52, des: 22 },
        attrs_grow: { atk: 1.81, def: 2.11, int: 1.01, spd: 0.54, des: 1.73 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1069, 1275]
        }
    },
    {
        ...guoJiaGuard, id: 1196, portraitId: 1074,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1285, 1045]
        }
    },
    {
        ...zhugeLiang, id: 1197, portraitId: 1056,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1286, 1273]
        }
    },
    {
        ...wenPinGuard, id: 1198,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1161, 0]
        }
    },
    {
        id: 1199, name: '张燕', camp: 5, star: 4, cost: 30, army: 3, limit: 3, skill: 1204, portraitId: '02',
        attrs: { atk: 71, def: 42, int: 34, spd: 88, des: 2 },
        attrs_grow: { atk: 0.68, def: 0.40, int: 0.33, spd: 0.84, des: 0.12 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1023, 0]
        }
    },
    {
        id: 1200, name: '张角', camp: 5, star: 5, cost: 30, army: 3, limit: 2, skill: 1287, portraitId: '02',
        attrs: { atk: 21, def: 67, int: 93, spd: 85, des: 3 },
        attrs_grow: { atk: 0.32, def: 1.01, int: 2.36, spd: 1.72, des: 0.27 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1119, 1273]
        }
    },
    {
        ...guanHaiGuard, id: 1201,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1005, 1156]
        }
    },
    {
        id: 1202, name: '马云禄', female: true, camp: 1, star: 5, cost: 25, army: 3, limit: 3, skill: 1288, portraitId: '02',
        attrs: { atk: 89, def: 78, int: 55, spd: 88, des: 3 },
        attrs_grow: { atk: 1.56, def: 1.14, int: 0.57, spd: 1.42, des: 0.24 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'iron' }, equipskill: [1289, 0]
        }
    },
    {
        ...xiahouYuejiGuard, id: 1203,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1001, 1290]
        }
    },
    {
        ...xuShuGuard, id: 1204, portraitId: 1089,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'light' }, equipskill: [1267, 1005]
        }
    },
    {
        id: 1205, name: '灵帝', camp: 4, star: 5, cost: 35, army: 1, limit: 4, skill: 1291, portraitId: '02',
        attrs: { atk: 85, def: 91, int: 84, spd: 65, des: 13 },
        attrs_grow: { atk: 1.48, def: 1.85, int: 1.59, spd: 0.94, des: 1.12 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1283, 1292]
        }
    },
    {
        ...xiaoQiaoGuard, id: 1206, portraitId: 1088,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'crossbow' }, equipskill: [1205, 0]
        }
    },
    {
        id: 1207, name: '蒯良&蒯越', camp: 5, star: 4, cost: 35, army: 2, limit: 3, skill: 1293, portraitId: '02',
        attrs: { atk: 20, def: 78, int: 92, spd: 36, des: 20 },
        attrs_grow: { atk: 0.23, def: 1.56, int: 2.00, spd: 0.54, des: 1.99 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { infantryType: 'guard' }, equipskill: [1225, 1282]
        }
    },
    {
        id: 1208, name: '曹丕', camp: 2, star: 5, cost: 25, army: 1, limit: 4, skill: 1294, portraitId: '02',
        attrs: { atk: 83, def: 78, int: 83, spd: 45, des: 11 },
        attrs_grow: { atk: 1.45, def: 1.26, int: 1.45, spd: 0.79, des: 0.97 },
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'deadly' }, equipskill: [1289, 0]
        }
    },
    {
        ...caoZhangGuard, id: 1209, portraitId: 1104,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { cavalryType: 'heavy' }, equipskill: [1118, 1268]
        }
    },
    {
        ...dailaiGuard, id: 1210,
        landGuard: {
            landLevel: 7, heroLevel: 36, arms: 8400, attributeBonus: 0, skillLevel: 7,
            troops: { bowType: 'deadly' }, equipskill: [1156, 1295]
        }
    },
    {
        ...zhangXiuGuard, id: 1323, portraitId: 1097,
        landGuard: { ...levelSevenCityGuard, troops: { cavalryType: 'heavy' }, equipskill: [1067, 1180] }
    },
    {
        ...muLuDaWang, id: 1324, portraitId: muLuDaWang.id,
        landGuard: { ...levelSevenCityGuard, troops: { cavalryType: 'elephant' }, equipskill: [1026, 1027] }
    },
    {
        ...jiaXu, id: 1325, portraitId: jiaXu.id, bowConversion: 'deadly',
        landGuard: { ...levelSevenCityGuard, troops: { bowType: 'deadly' }, equipskill: [1149, 1358] }
    },
    {
        ...liuBiaoGuard, id: 1314, name: 'XP刘表', portraitId: 1067,
        landGuard: { ...levelSevenGuard, troops: { bowType: 'longbow' }, equipskill: [1167, 0] }
    },
    {
        ...ganNingGuard, id: 1315, portraitId: 1065,
        landGuard: { ...levelSevenGuard, troops: { bowType: 'crossbow' }, equipskill: [1005, 1002] }
    },
    {
        ...zhangNing, id: 1316, portraitId: zhangNing.id,
        landGuard: { ...levelSevenGuard, troops: { bowType: 'crossbow' }, equipskill: [1023, 1155] }
    },
    {
        ...jinhuanSanjieGuard, id: 1320, portraitId: 1077,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'tribal' }, equipskill: [1080, 1205] }
    },
    {
        ...ladyZhuRong, id: 1321, portraitId: ladyZhuRong.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'tribal' }, equipskill: [1012, 1044] }
    },
    {
        id: 1322, name: '臧霸', camp: 5, star: 5, cost: 35, army: 2, limit: 3, skill: 1357, portraitId: '02',
        attrs: { atk: 85, def: 93, int: 78, spd: 45, des: 18 },
        attrs_grow: { atk: 1.73, def: 2.24, int: 1.14, spd: 0.57, des: 1.99 },
        landGuard: { ...levelEightGuard, troops: { infantryType: 'pike' }, equipskill: [1161, 1083] }
    },
    {
        id: 1317, name: '诸葛恪', camp: 3, star: 5, cost: 30, army: 1, limit: 3, skill: 1356, portraitId: '02',
        attrs: { atk: 58, def: 88, int: 90, spd: 50, des: 10 },
        attrs_grow: { atk: 1.02, def: 1.94, int: 1.71, spd: 0.73, des: 0.87 },
        landGuard: { ...levelEightGuard, troops: { bowType: 'longbow' }, equipskill: [1167, 1343] }
    },
    {
        ...luXunGuard, id: 1318, portraitId: 1132, bowConversion: 'crossbow',
        landGuard: { ...levelEightGuard, troops: { bowType: 'crossbow' }, equipskill: [1047, 1274] }
    },
    {
        ...empressBu, id: 1319, portraitId: empressBu.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'guard' }, equipskill: [1019, 1034] }
    },
    {
        id: 1311, name: '荀彧&荀攸', camp: 2, star: 5, cost: 40, army: 2, limit: 3, skill: 1354, portraitId: '02',
        attrs: { atk: 36, def: 88, int: 105, spd: 30, des: 18 },
        attrs_grow: { atk: 0.57, def: 1.85, int: 2.59, spd: 0.53, des: 1.88 },
        landGuard: { ...levelEightGuard, troops: { infantryType: 'pike' }, equipskill: [1167, 1292] }
    },
    {
        ...xunYouGuard, id: 1312, portraitId: 1116,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'heavy' }, equipskill: [1023, 1196] }
    },
    {
        ...haoZhao, id: 1313, portraitId: haoZhao.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'heavy' }, equipskill: [1014, 1355] }
    },
    {
        id: 1308, name: 'XP李儒', camp: 5, star: 5, cost: 25, army: 1, limit: 3, skill: 1352, portraitId: '02',
        attrs: { atk: 42, def: 82, int: 94, spd: 59, des: 12 },
        attrs_grow: { atk: 0.45, def: 1.52, int: 2.19, spd: 0.91, des: 0.99 },
        landGuard: { ...levelEightGuard, troops: { bowType: 'crossbow' }, equipskill: [1167, 1175] }
    },
    {
        id: 1309, name: 'SP伏寿', female: true, camp: 4, star: 5, cost: 25, army: 1, limit: 2, skill: 1353, portraitId: '02',
        attrs: { atk: 76, def: 65, int: 88, spd: 42, des: 6 },
        attrs_grow: { atk: 1.10, def: 0.94, int: 1.49, spd: 0.56, des: 0.39 },
        landGuard: { ...levelEightGuard, troops: { bowType: 'crossbow' }, equipskill: [1273, 1014] }
    },
    {
        ...zhangFeiGuard, id: 1310, portraitId: 1083,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'guard' }, equipskill: [1313, 1156] }
    },
    {
        id: 1305, name: '孙尚香', female: true, camp: 3, star: 5, cost: 25, army: 1, limit: 4, skill: 1350, portraitId: '02',
        attrs: { atk: 90, def: 77, int: 62, spd: 59, des: 9 },
        attrs_grow: { atk: 1.70, def: 1.35, int: 0.57, spd: 0.79, des: 0.72 },
        landGuard: { ...levelEightGuard, troops: { bowType: 'longbow' }, equipskill: [1260, 1012] }
    },
    {
        id: 1306, name: '孙坚', camp: 3, star: 5, cost: 35, army: 2, limit: 3, skill: 1351, portraitId: '02',
        attrs: { atk: 90, def: 100, int: 72, spd: 36, des: 20 },
        attrs_grow: { atk: 1.89, def: 2.09, int: 0.80, spd: 0.57, des: 2.11 },
        landGuard: { ...levelEightGuard, troops: { infantryType: 'guard' }, equipskill: [1034, 1275] }
    },
    {
        ...zhouTaiGuard, id: 1307, portraitId: zhouTaiGuard.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'guard' }, equipskill: [1023, 1044] }
    },
    {
        ...jiaXu, id: 1302, portraitId: jiaXu.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'heavy' }, equipskill: [1349, 1032] }
    },
    {
        id: 1303, name: '袁术', camp: 5, star: 4, cost: 25, army: 2, limit: 2, skill: 1348, portraitId: '02',
        attrs: { atk: 78, def: 79, int: 70, spd: 37, des: 20 },
        attrs_grow: { atk: 1.08, def: 1.09, int: 0.87, spd: 0.41, des: 1.66 },
        landGuard: { ...levelEightGuard, troops: { infantryType: 'heavy' }, equipskill: [1023, 1079] }
    },
    {
        ...zhangNing, id: 1304, portraitId: zhangNing.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'heavy' }, equipskill: [1273, 1119] }
    },
    {
        ...spZhaoYun, id: 1299, portraitId: spZhaoYun.id,
        landGuard: { ...levelEightGuard, troops: { infantryType: 'guard' }, equipskill: [1031, 1333] }
    },
    {
        id: 1300, name: 'XP张郃', camp: 5, star: 5, cost: 30, army: 3, limit: 2, skill: 1345, portraitId: '02',
        attrs: { atk: 93, def: 88, int: 68, spd: 88, des: 5 },
        attrs_grow: { atk: 1.88, def: 1.78, int: 1.02, spd: 1.32, des: 0.35 },
        landGuard: { ...levelEightGuard, troops: { cavalryType: 'iron' }, equipskill: [1207, 1116] }
    },
    {
        id: 1301, name: '严氏', female: true, camp: 5, star: 4, cost: 20, army: 3, limit: 2, skill: 1346, portraitId: '02',
        attrs: { atk: 90, def: 63, int: 67, spd: 75, des: 1 },
        attrs_grow: { atk: 1.14, def: 0.81, int: 0.86, spd: 1.06, des: 0.06 },
        landGuard: { ...levelEightGuard, troops: { cavalryType: 'archer' }, equipskill: [1149, 1335] }
    },
    {
        ...sunQuanArcher, id: 1296, portraitId: sunQuanArcher.id,
        landGuard: { ...levelEightGuard, troops: { bowType: 'longbow' }, equipskill: [1339, 1304] }
    },
    {
        ...caoZhiGuard, id: 1297, portraitId: caoZhiGuard.id,
        landGuard: { ...levelEightGuard, troops: { bowType: 'deadly' }, equipskill: [1343, 1014] }
    },
    {
        id: 1298, name: '黄盖', camp: 3, star: 5, cost: 30, army: 2, limit: 2, skill: 1344, portraitId: 1027,
        attrs: { atk: 85, def: 93, int: 67, spd: 35, des: 18 },
        attrs_grow: { atk: 1.49, def: 2.33, int: 0.67, spd: 0.41, des: 2.06 },
        landGuard: { ...levelEightGuard, troops: { infantryType: 'heavy' }, equipskill: [1083, 1142] }
    },
    {
        ...taiShiCi, id: 1293, portraitId: taiShiCi.id,
        landGuard: { ...levelEightGuard, troops: { bowType: 'deadly' }, equipskill: [1289, 1002] }
    },
    {
        ...guanHaiGuard, id: 1294,
        landGuard: { ...levelEightGuard, troops: { cavalryType: 'light' }, equipskill: [1267, 1205] }
    },
    {
        id: 1295, name: '庞德', camp: 5, star: 5, cost: 30, army: 3, limit: 3, skill: 1341, portraitId: '02',
        attrs: { atk: 94, def: 86, int: 70, spd: 90, des: 3 },
        attrs_grow: { atk: 2.22, def: 2.03, int: 0.69, spd: 1.35, des: 0.24 },
        landGuard: { ...levelEightGuard, troops: { cavalryType: 'light' }, equipskill: [1342, 1268] }
    },
    {
        id: 1290, name: '华佗', camp: 4, star: 5, cost: 30, army: 2, limit: 2, skill: 1338, portraitId: '02',
        attrs: { atk: 20, def: 65, int: 87, spd: 35, des: 12 },
        attrs_grow: { atk: 0.24, def: 0.77, int: 1.61, spd: 0.56, des: 1.24 },
        landGuard: { ...levelEightGuard, troops: { infantryType: 'pike' }, equipskill: [1045, 1339] }
    },
    {
        ...spGuanHai, id: 1291,
        landGuard: { ...levelEightGuard, troops: { cavalryType: 'light' }, equipskill: [1012, 1268] }
    },
    {
        id: 1292, name: '颜良', camp: 5, star: 4, cost: 25, army: 3, limit: 1, skill: 1340, portraitId: '02',
        attrs: { atk: 92, def: 74, int: 52, spd: 95, des: 2 },
        attrs_grow: { atk: 1.53, def: 1.02, int: 0.50, spd: 1.31, des: 0.14 },
        landGuard: { ...levelEightGuard, troops: { cavalryType: 'heavy' }, equipskill: [1142, 1279] }
    }
]

export const regularHeroes = __HEROS__.filter(hero =>
    !hero.landGuard && hero.star !== 4 && hero.id !== cavalryLuBu.id && hero.id !== dengAi.id);

const portraitAliases = new Map(__HEROS__.filter(hero => hero.portraitId).map(hero => [hero.id, hero.portraitId]));

export const getHeroPortraitId = id => portraitAliases.get(Number(id)) ?? id;
const plainPortraitIds = new Set([jiaXu.id, luKang.id, daJi.id]);
const additionalPortraitIds = new Set([
    zhangJiArcher.id, huangZhong.id, hanLuBu.id, zhangNing.id, qiaoSisters.id, empressGuo.id, sunCe.id, weiGuanYu.id,
    1270, wuTuGu.id, ladyZhuRong.id, 1288, 1289, 1326, 1327, 1328, 1329, 1330, 1331, 1332, ganNing.id,
    1334, 1335, 1336, 1337, 1338, 1339, fiveStarJiangQin.id, ...plainPortraitIds
]);

export const isPortraitCard = id => {
    const portraitId = Number(getHeroPortraitId(id));
    return (portraitId >= 1015 && portraitId <= 1139) || additionalPortraitIds.has(portraitId);
};

// 带侧栏的旧卡图需要偏移裁切，纯画像沿用吕蒙的居中布局。
export const isPlainPortrait = id => plainPortraitIds.has(Number(getHeroPortraitId(id)));
export const isFramedCard = id => isPortraitCard(id) && !isPlainPortrait(id);
