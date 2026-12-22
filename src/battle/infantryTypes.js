export const WHITE_CLOAK_INFANTRY = {
    id: 'white-cloak', name: '白衣死士', image: '/stzboptm/assets/infantry/white-cloak.png', heroId: 1022,
    firstActionRounds: 2,
    raidReduction: { name: '白衣死士·奇袭', value: -15 },
    ambushReduction: { name: '白衣死士·蛰伏', value: -9999 },
    desc: '奇袭：前2回合优先行动，受到所有伤害降低15%。蛰伏：首次受到的伤害大幅降低。'
};

export const RATTAN_INFANTRY = {
    id: 'rattan', name: '藤甲兵', icon: '藤', heroIds: [1273, 1274, 1331],
    reduction: 30, fireRageRounds: 2,
    desc: '藤甲：受到火攻和燃烧以外的伤害降低30%。惧火：受到火攻或燃烧时陷入暴走，持续2回合。'
};

export const ZHONGYUAN_INFANTRY = {
    id: 'zhongyuan', name: '重垣军', image: '/stzboptm/assets/infantry/zhongyuan.png',
    defenseReduction: { name: '重垣军·固守', value: -15 },
    evasionRounds: 3, evasionChance: 15,
    desc: '固守：作为防守方时，受到所有伤害降低15%。止戈：前3回合每次受到伤害时，有15%概率规避该次伤害。'
};

export const INFANTRY_TYPES = [
    { id: 'basic', name: '步兵', image: '/stzboptm/assets/infantry/basic.png', desc: '基础步兵' },
    { id: 'heavy', name: '重步兵', image: '/stzboptm/assets/infantry/heavy.png?v=2', desc: '速度-15；受到主动战法伤害-12%，每次行动前再降低8%' },
    { id: 'pike', name: '长枪兵', image: '/stzboptm/assets/infantry/pike.png', desc: '克制骑兵，被弓兵克制；造成所有伤害+8%' },
    { id: 'guard', name: '禁卫', image: '/stzboptm/assets/infantry/guard.png?v=2', desc: '受到所有伤害-6%；受到追击战法伤害-20%' },
    { id: 'tribal', name: '蛮兵', image: '/stzboptm/assets/infantry/tribal.png?v=2', desc: '造成所有伤害+18%' },
    ZHONGYUAN_INFANTRY,
    WHITE_CLOAK_INFANTRY,
    RATTAN_INFANTRY
];

export const infantryTypesForHero = heroId => INFANTRY_TYPES.filter(type =>
    Number(heroId) === 1013 ? ['basic', 'pike'].includes(type.id) :
    type.heroIds ? type.heroIds.includes(Number(heroId)) : type.heroId == null || type.heroId === Number(heroId));
