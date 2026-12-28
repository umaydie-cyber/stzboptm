import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { validateBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { prepareBuildEvaluation } = await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
    const { getDamageAddition, clacAttackDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const config = (id, level = 40) => ({ ...createHeroConfig(id), level, equipskill: [0, 0] });
    const build = first => ({
        morale: 100, generalPlatformLevel: 10, fourCampLevels: { swift: 10, iron: 10, strategy: 10, martial: 10 },
        heros: [first, config(1003), config(1009)]
    });
    const rider = (level, id = 1002) => ({ ...config(id, level), cavalryType: 'xiliang' });
    const manager = { Round: 1, Over: false, Record: { pushRecord() {} } };
    const mounted = cfg => new BattleHero(cfg, 'blue', manager, 100);
    for (const cfg of [rider(29), rider(40, 1004)]) {
        assert.throws(() => validateBuild(build(cfg)), /骑兵兵种/);
        assert.equal(mounted(cfg).CavalryType, 'basic');
    }
    const chosen = { ...rider(30), cavalryTraits: ['swift', 'guarded'] };
    assert.deepEqual(validateBuild(build(chosen)).heros[0].cavalryTraits, chosen.cavalryTraits);
    for (const level of [29, 30]) {
        const plan = prepareBuildEvaluation({ evaluation: 'army', build: build(config(1002, level)),
            opponents: [{ build: build(config(1004)) }], battlesPerOpponent: 1 });
        const variants = Array.from({ length: plan.jobCount }, (_, i) => plan.getBuild(i).heros[0]);
        assert.equal(variants.filter(hero => hero.cavalryType === 'xiliang').length, level === 30 ? 10 : 0);
    }

    const ma = mounted(rider(30));
    const enemy = cfg => new BattleHero(cfg, 'red', manager, 100);
    const bow = enemy(config(1009));
    const foot = enemy(config(1003));
    const pike = enemy({ ...config(1003), infantryType: 'pike' });
    const horse = enemy(config(1004));
    const hit = (from, to, type = 1, skill = null) =>
        getDamageAddition(from, to, { type, isBasicAttack: type === 1 && !skill }, skill);
    for (const round of [1, 2, 3]) {
        manager.Round = round;
        assert.equal(hit(ma, bow), 1);
        assert.equal(hit(ma, pike, 1, { type: 3 }), 1);
        assert.equal(hit(ma, bow, 2), .7);
        assert.equal(hit(foot, ma, 2), .7);
        assert.equal(hit(foot, ma), .5);
        assert.equal(hit(horse, ma), .8);
        assert.equal(hit(horse, ma, 2, { type: 3 }), .8);
        assert.equal(hit(horse, ma, 1, { type: 2 }), 1);
        assert.equal(hit(horse, ma, 3), 1);
    }
    assert.equal(hit(horse, mounted(chosen)), .55);
    manager.Round = 4;
    ma.LastActionRound = 3;
    assert.equal(hit(horse, ma), .8);
    ma.LastActionRound = 4;
    assert.equal(hit(horse, ma), 1);
    assert.equal(hit(ma, bow), .7);
    assert.equal(hit(ma, pike), .7);
    assert.equal(hit(foot, ma), .7);

    // 固定随机项，对比普通骑兵攻击等效防御的目标，确认横行没有修改目标面板。
    const ordinary = mounted(config(1002, 30));
    const random = Math.random;
    try {
        Math.random = () => .5;
        const damage = source => clacAttackDamage(source, horse, { type: 1, rate: 100 }, null);
        horse.Attrs.def = 200;
        const actual = damage(ma);
        assert.equal(horse.Attrs.def, 200);
        assert(actual > damage(ordinary));
        horse.Attrs.def = 180;
        assert.equal(actual, damage(ordinary));
    } finally {
        Math.random = random;
    }
    console.log('西凉铁骑转兵、测评、马铠和横行验证通过');
} finally {
    await vite.close();
}
