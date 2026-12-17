import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = id => __SKILLS__.find(item => item.id === id);
    Math.random = () => 0;

    function setup() {
        const attempts = [];
        const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const unit = (id, camp) => {
            const hero = new BattleHero({ id, level: 40, arms: 10000, equipskill: [], extraAttrsAlloc: {} }, camp, manager, 100);
            const recover = hero.revocer.bind(hero);
            hero.revocer = (...args) => {
                attempts.push(hero);
                return recover(...args);
            };
            return hero;
        };
        const caster = unit(1021, 'blue');
        const middle = unit(1020, 'blue');
        const front = unit(1022, 'blue');
        manager.BlueTeam = { hero: [caster, middle, front] };
        manager.RedTeam = { hero: [unit(1009, 'red')] };
        return { caster, middle, front, manager, attempts };
    }

    {
        const { caster, middle, front, attempts, manager } = setup();
        let prepared;
        caster.addReadySkill = (_skill, _rounds, effect) => { prepared = effect; return true; };
        assert(skill(1027).callskill(caster, 100));
        front.HurtArms = 1;
        front.State.noRecoverUntil = 2;
        prepared();
        assert.deepEqual(attempts, [front, front, front, front]);
        assert.equal(front.HurtArms, 1);
        assert.equal(manager.Record.Records.filter(entry => entry.hero1 === front && entry.msg.includes('被禁疗阻止')).length, 4);

        attempts.length = 0;
        front.State.noRecoverUntil = 0;
        middle.HurtArms = 1;
        prepared();
        assert.deepEqual(attempts, [middle, front, caster, caster]);
        assert.equal(front.HurtArms, 0);
        assert.equal(middle.HurtArms, 0);
    }

    for (const id of [1063, 1131, 1112]) {
        const { caster, front, attempts } = setup();
        front.HurtArms = 10;
        front.State.noRecoverUntil = 2;
        assert(skill(id).callskill(caster, 100));
        assert.deepEqual(attempts, [front, caster]);
        assert.equal(front.HurtArms, 10);
    }

    {
        const { caster, middle, front, attempts } = setup();
        caster.Arms = 1000;
        middle.Arms = 8000;
        front.Arms = 9000;
        middle.HurtArms = front.HurtArms = 1;
        caster.Skills[1045] = { id: 1045, callskill: () => true };
        assert(skill(1048).callskill(caster, 100));
        assert.deepEqual(attempts, [middle, front]);
    }

    {
        const { caster, middle, front, attempts } = setup();
        front.HurtArms = 1;
        front.State.noRecoverUntil = 2;
        front.Storage.siegeBySourceType = { 2: 2 };
        assert(skill(1108).callskill(caster, 100));
        assert.deepEqual(attempts, [front, caster, middle]);
        assert.equal(front.State.noRecoverUntil, 0);
        assert.equal(front.HurtArms, 0);
    }

    console.log('急救优先选择有伤兵的武将、围困目标保留及逐次重新选人验证通过');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
