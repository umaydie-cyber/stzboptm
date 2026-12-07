import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
const log = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(entry => entry.name === '天子诏令');
    const hero = __HEROS__.find(entry => entry.id === 1081);
    assert.deepEqual([hero.skill, hero.camp, hero.star, hero.army, hero.limit, hero.cost], [skill.id, 4, 5, 3, 2, 25]);
    const manager = {
        Round: 0, Over: false, Stats: { blue: {}, red: {} },
        Record: { Records: [], pushRecord() { this.Records.push({}); }, pushActionRecord() { this.Records.push({}); } },
        BlueTeam: { hero: [] }, RedTeam: { hero: [] }, addStat() {}
    };
    const create = (id, camp) => new BattleHero({
        id, level: 1, up: 0, arms: 10000, extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: []
    }, camp, manager, 100);
    const emperor = create(1081, 'blue');
    const ally = create(1002, 'blue');
    const allyWithoutTarget = create(1004, 'blue');
    const marked = create(1005, 'red');
    const original = create(1001, 'red');
    manager.BlueTeam.hero = [allyWithoutTarget, ally, emperor];
    manager.RedTeam.hero = [original, marked];
    emperor.Attrs.int = 100;
    allyWithoutTarget.Limit = 1;
    Math.random = () => 0;
    console.log = () => {};
    skill.callskill(emperor);
    assert.equal(marked.Storage.tianzizhaolingDamageTaken, undefined);

    manager.Round = 1;
    emperor.callHook('回合结算前');
    assert.equal(marked.Storage.tianzizhaolingDamageTaken, 17.6);
    assert.equal(allyWithoutTarget.getAttackTarget(), false);
    const originalArms = original.Arms;
    const markedArms = marked.Arms;
    const before = { ...marked.Attrs };
    const active = { id: 9991, name: '测试主动', type: 2 };
    original.beHurt(ally, { type: 2, rate: 100 }, active, 100);
    assert.equal(marked.Arms, markedArms - 118);
    assert.equal(original.Arms, originalArms);
    original.beHurt(ally, { type: 2, rate: 100 }, active, 100);
    assert.equal(original.Arms, originalArms - 100);
    allyWithoutTarget.callAttack();
    assert(marked.Arms < markedArms - 118);
    marked.beHurt(emperor, { type: 1, rate: 100 }, null, 100);
    marked.callHook('回合结束时');
    assert.equal(marked.Storage.tianzizhaolingDamageTaken, 35.2);
    for (const attribute of Object.keys(before)) {
        assert(Math.abs(marked.Attrs[attribute] - (before[attribute] - 13.2)) < 0.00001);
    }

    manager.Round = 2;
    emperor.callHook('回合结算前');
    assert.equal(marked.Storage.tianzizhaolingDamageTaken, 52.8);
    marked.beHurt(emperor, { type: 1, rate: 100 }, null, 100);
    marked.callHook('回合结束时');
    assert.equal(marked.Storage.tianzizhaolingDamageTaken, 52.8);
    manager.Round = 3;
    assert.equal(ally.getTianzizhaolingTarget('首次普通攻击'), null);

    const levelOne = { ...skill, battleLevel: 1 };
    emperor.Attrs.int = 80;
    levelOne.callskill(emperor);
    manager.Round = 4;
    emperor.callHook('回合结算前');
    assert.equal(marked.Storage.tianzizhaolingDamageTaken, 60.8);
    assert.equal(ally.Storage.tianzizhaolingAim.chance, 50);
    Math.random = () => 0.99;
    assert.equal(ally.getTianzizhaolingTarget('首次普通攻击'), null);
    assert.equal(ally.Storage.tianzizhaolingAim, undefined);
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
console.log('献帝属性、天子诏令集火、命中计数、谋略成长与回合持续效果验证通过');
