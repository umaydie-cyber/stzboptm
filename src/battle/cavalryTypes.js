export const ELEPHANT_CAVALRY = {
    id: 'elephant', name: '象兵', image: '/stzboptm/assets/cavalry/elephant.png', heroId: 1050,
    desc: '野性：不受敌我双方指挥战法影响，受到所有伤害降低10%'
};

export const CAVALRY_TYPES = [
    { id: 'basic', name: '骑兵', image: '/stzboptm/assets/cavalry/basic.png', desc: '基础骑兵' },
    { id: 'light', name: '轻骑兵', image: '/stzboptm/assets/cavalry/light.png?v=2', desc: '速度属性全局+15；前4次造成伤害时，伤害提高18%' },
    { id: 'heavy', name: '重骑兵', image: '/stzboptm/assets/cavalry/heavy.png?v=2', desc: '前2回合受到普通攻击后反击（伤害率75%）' },
    { id: 'archer', name: '弓骑兵', image: '/stzboptm/assets/cavalry/archer.png?v=2', desc: '自身所有战法距离+1' },
    { id: 'iron', name: '铁骑兵', image: '/stzboptm/assets/cavalry/iron.png?v=2', desc: '每有一种混乱、暴走、怯战、犹豫状态，受到所有伤害降低25%' },
    ELEPHANT_CAVALRY
];

export const cavalryTypesForHero = heroId => CAVALRY_TYPES.filter(type =>
    type.heroId == null || type.heroId === Number(heroId));
