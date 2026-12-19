import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { getRandomBool } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    console.log = () => {};

    for (const [name, rate, bonus, awakened] of [['当阳桥', 40, 10, false], ['当阳桥觉', 48.3, 12.8, true]]) {
        const skill = __SKILLS__.find(item => item.name === name);
        assert.deepEqual([skill.level, skill.type, skill.limit, skill.rate, skill.awakened, skill.ready, skill.study],
            ['S', 2, 4, rate, awakened, true, true]);
        const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const unit = (id, camp, equipskill = [0, 0]) => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill, extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const caster = unit(1040, 'blue', [skill.id, 0]);
        const normalCaster = unit(1054, 'blue', [skill.id, 0]);
        const clean = unit(1052, 'red');
        const slow = unit(1053, 'red');
        const fast = unit(1016, 'red');
        manager.BlueTeam = { hero: [caster, normalCaster] };
        manager.RedTeam = { hero: [clean, slow, fast] };
        caster.SkillsOrder = [skill.id];
        assert.equal(caster.getRealSkillRate(rate), rate);

        Math.random = () => 0;
        caster.callActiveSkill();
        assert.equal(caster.IN_READY_SKILL[0].round, 1);
        assert.equal(caster.getState('activeDamageAdd', 2), 0);
        manager.Round = 2;
        fast.LastActionRound = 2;
        manager.ActingHero = caster;
        const rolls = [0, 0.99, 0, 0];
        Math.random = () => rolls.shift();
        caster.callActiveSkill();
        assert.equal(fast.State.confusion.rounds, 2);
        assert.equal(caster.getState('activeDamageAdd', 2), bonus);
        assert.equal(normalCaster.getState('activeDamageAdd', 2), 0);
        assert.equal(slow.State.activeLimit.rounds, 0);
        assert.equal(slow.State.attackLimit.rounds, 0);
        assert.equal(clean.Storage.dangyangPending, undefined);
        assert.equal(slow.clearActiveDebuffs({ name: '敛众定气' }), 2);
        manager.ActingHero = null;
        // 普通版验证施法者阵亡后预备效果依旧生效，觉醒版验证增伤自然到期。
        if (!awakened) caster.Arms = 0;

        manager.Round = 3;
        if (awakened) caster.clearStateRounds();
        for (const target of [slow, fast]) {
            target.clearStateRounds();
            target.callHook('行动前');
        }
        assert.equal(slow.State.activeLimit.rounds, 0);
        assert.equal(fast.State.activeLimit.rounds, 0);
        manager.Round = 4;
        if (awakened) caster.clearStateRounds();
        fast.clearStateRounds();
        fast.callHook('行动前');
        assert.equal(fast.State.activeLimit.rounds, 1);
        assert.equal(fast.State.attackLimit.rounds, 0);
        assert.equal(caster.getState('activeDamageAdd', 2), bonus);
        manager.Round = 5;
        fast.clearStateRounds();
        fast.callHook('行动前');
        assert.equal(fast.State.attackLimit.rounds, 1);
        if (!awakened) continue;
        caster.callHook('回合开始时');
        assert.equal(caster.getState('activeDamageAdd', 2), bonus);
        caster.clearStateRounds();
        assert.equal(caster.getState('activeDamageAdd', 2), 0);
    }
    Math.random = () => 0.4829;
    assert.equal(getRandomBool(48.3), true);
    Math.random = () => 0.4831;
    assert.equal(getRandomBool(48.3), false);
    originalLog('当阳桥与当阳桥觉的准备、三段控制、净化、张飞加成及小数发动率验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
