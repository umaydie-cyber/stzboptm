export const ELEPHANT_CAVALRY = {
    id: 'elephant', name: '象兵', image: '/stzboptm/assets/cavalry/elephant.png', heroIds: [1050, 1256, 1324],
    desc: '野性：不受敌我双方指挥战法影响，受到所有伤害降低10%'
};

export const FULONG_CAVALRY = {
    id: 'fulong', name: '伏龙军', image: '/stzboptm/assets/cavalry/fulong.png',
    desc: '勃发：每回合开始时自身谋略提高4%，最多叠加4次。奇正：发动主动或追击战法后，使敌军单体下次受到的策略伤害提高15%。',
    intelligencePerStack: 4, maxStacks: 4, strategyDamageBonus: 15
};

export const XILIANG_CAVALRY = {
    id: 'xiliang', name: '西凉铁骑', image: '/stzboptm/assets/cavalry/xiliang.png', heroIds: [1002], minLevel: 30,
    armorRounds: 3, armorReduction: 20, ignoreDefense: 10,
    desc: '克制步兵，受到步兵伤害降低30%。马铠：前3回合攻击无视兵种相克，受到普攻和追击伤害降低20%。横行：攻击时无视敌方10%防御。'
};

export const CAVALRY_TYPES = [
    { id: 'basic', name: '骑兵', image: '/stzboptm/assets/cavalry/basic.png', desc: '基础骑兵' },
    { id: 'light', name: '轻骑兵', image: '/stzboptm/assets/cavalry/light.png?v=2', desc: '速度属性全局+15；前4次造成伤害时，伤害提高18%' },
    { id: 'heavy', name: '重骑兵', image: '/stzboptm/assets/cavalry/heavy.png?v=2', desc: '前2回合受到普通攻击后反击（伤害率75%）' },
    { id: 'archer', name: '弓骑兵', image: '/stzboptm/assets/cavalry/archer.png?v=2', desc: '自身所有战法距离+1' },
    { id: 'iron', name: '铁骑兵', image: '/stzboptm/assets/cavalry/iron.png?v=2', desc: '每有一种混乱、暴走、怯战、犹豫状态，受到所有伤害降低25%' },
    FULONG_CAVALRY,
    XILIANG_CAVALRY,
    ELEPHANT_CAVALRY
];

export const cavalryTypesForHero = (heroId, level = Infinity) => CAVALRY_TYPES.filter(type =>
    (type.heroIds == null || type.heroIds.includes(Number(heroId))) &&
    (type.minLevel == null || level >= type.minLevel));
