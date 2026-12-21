import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    console.log = () => {};
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = id => __SKILLS__.find(item => item.id === id);

    function setup(count, alreadyUsed = 0, id = 1015, { fullTeams = false } = {}) {
        const records = [];
        const manager = { Round: 3, Over: false, addStat() {}, Record: {
            Records: records,
            pushRecord(_, msg) { records.push({ msg }); },
            pushActionRecord(_, __, ___, msg) { records.push({ msg }); }
        } };
        const unit = (id, camp, cavalryType = 'basic') => new BattleHero({
            id, level: 40, up: 5, arms: 10000, cavalryType, equipskill: [0, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const owner = unit(id, 'blue', 'light');
        owner.Posname = '大营';
        owner.Storage.lightCavalryHits = alreadyUsed;
        const support = unit(1008, 'blue');
        const targets = [1002, 1003, 1008].map(id => unit(id, 'red'));
        manager.BlueTeam = { hero: [owner, support] };
        if (fullTeams) manager.BlueTeam.hero.push(unit(1002, 'blue'));
        manager.RedTeam = { hero: targets };
        skill(1013).callskill(support);
        support.callHook('行动前');
        owner.getRealSkillRate = () => count === 3 ? 100 : 0;
        if (!fullTeams) owner.getTarget = (_, n) => targets.slice(0, n);
        const hits = () => records.filter(r => r.damageModifiers).map(r => r.damageModifiers.entries);
        return { owner, targets, hits };
    }

    const values = (hits, name) => hits.map(list => list.find(e => e.name === name)?.value);
    {
        // 双方满编，轻骑兵曹彰在大营，触发弓效果时应能同时命中敌方三人。
        const { owner, targets } = setup(3, 0, 1015, { fullTeams: true });
        const wubing = owner.Skills[1033];
        assert.equal(wubing.limit, 5);
        assert.equal(wubing.level, 'S');
        wubing.callskill(owner, 100);
        assert.ok(targets.every(target => target.Arms < 10000));
    }
    for (const n of [2, 3]) {
        const { owner, targets, hits } = setup(n, 3);
        const shiji = owner.getState('attackDamageAdd', 1);
        assert.ok(shiji > 0);
        owner.Storage.quanjunAttackBonus = { remaining: 2, value: 20, skill: skill(1116), source: owner };
        owner.Storage.lingwukongxuanStacks = 2;
        skill(1033).callskill(owner, 100);
        assert.equal(owner.Storage.lightCavalryHits, 4);
        assert.equal(owner.Storage.quanjunAttackBonus.remaining, 1);
        assert.equal(owner.getState('attackDamageAdd', 1), 0);
        assert.equal(owner.getState('inteDamageAdd', 1), 0);
        assert.deepEqual(values(hits(), '始计'), Array(n).fill(shiji));
        assert.deepEqual(values(hits(), '轻骑兵'), Array(n).fill(18));
        assert.deepEqual(values(hits(), '令无空悬'), Array(n).fill(60));
        targets.forEach(t => { t.Arms = 10000; });
        skill(1033).callskill(owner, 100);
        assert.equal(owner.Storage.quanjunAttackBonus, undefined);
        assert.deepEqual(values(hits(), '全军突击'), Array(2 * n).fill(20));
        for (const name of ['轻骑兵', '始计', '令无空悬'])
            assert.deepEqual(values(hits().slice(n), name), Array(n).fill(undefined));
    }
    {
        const { owner, targets, hits } = setup(3);
        targets.forEach(t => { t.Storage.evadeNextDamage = true; });
        skill(1033).callskill(owner, 100);
        assert.equal(owner.Storage.lightCavalryHits, 0);
        assert.ok(owner.getState('attackDamageAdd', 1));
        targets[0].Storage.evadeNextDamage = true;
        skill(1033).callskill(owner, 100);
        assert.equal(owner.Storage.lightCavalryHits, 1);
        assert.deepEqual(values(hits(), '轻骑兵'), [18, 18]);
        assert.ok(values(hits(), '始计').every(value => value > 0));
    }
    {
        const { owner, hits } = setup(3);
        skill(1043).callskill(owner);
        assert.equal(owner.Storage.lightCavalryHits, 2);
        assert.ok(values(hits(), '始计')[0] > 0);
        assert.equal(values(hits(), '始计')[1], undefined);
    }
    {
        const { owner, hits, targets } = setup(3, 3, 1016);
        const shiji = owner.getState('inteDamageAdd', 1);
        owner.Treasure = { id: 'chengying', forge: 'lingdong' };
        Object.assign(owner.Storage, { chengyingStrategyHits: 1, shengbingStacks: 2, shengbingPerStack: 15 });
        skill(1035).callskill(owner, 100);
        assert.deepEqual(values(hits(), '承影·机先'), [20, 20, 20]);
        assert.deepEqual(values(hits(), '胜兵求战'), [30, 30, 30]);
        assert.deepEqual(values(hits(), '始计'), [shiji, shiji, shiji]);
        assert.equal(owner.Storage.chengyingStrategyHits, 2);
        assert.equal(owner.Storage.shengbingStacks, 0);
        targets[0].beHurt(owner, { type: 2, rate: 100 }, skill(1035));
        assert.equal(hits().length, 4);
        for (const name of ['轻骑兵', '始计', '承影·机先', '胜兵求战'])
            assert.equal(values(hits(), name)[3], undefined);
    }
    log('群攻次数、独立多段、规避与逐目标战报校验通过');
} finally {
    console.log = log;
    await vite.close();
}
