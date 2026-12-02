import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '利兵谋胜');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.target, skill.rate, skill.ready, skill.study],
        ['S', 2, 3, 2, 50, true, true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
    console.log = () => {};

    const rates = [[60, 170, 125], [80, 200, 149], [150, 357.5, 231.25],
        [200, 470, 290], [250, 582.5, 348.75], [300, 695, 407.5]];
    for (const [intelligence, damageRate, recoveryRate] of rates) {
        const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const hero = (id, camp, equipped = 0) => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: [equipped, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const caster = hero(1030, 'blue', skill.id);
        const ally = hero(1022, 'blue');
        const otherAlly = hero(1045, 'blue');
        const enemies = [hero(1016, 'red'), hero(1040, 'red'), hero(1009, 'red')];
        manager.BlueTeam = { hero: [ally, caster, otherAlly] };
        manager.RedTeam = { hero: enemies };
        for (const unit of manager.BlueTeam.hero) {
            unit.Arms = 8000;
            unit.HurtArms = 2000;
        }
        const events = [];
        for (const target of enemies) {
            target.beHurt = (source, info, tactic) => {
                assert.equal(source, caster);
                assert.equal(tactic.id, skill.id);
                events.push({ target, ...info });
            };
        }
        let roll = 0;
        Math.random = () => ++roll === 100 ? 0.50 : 0.99999;
        caster.callActiveSkill();
        assert.equal(caster.IN_READY_SKILL.length, 0);
        roll = 0;
        Math.random = () => ++roll === 100 ? 0.49 : (roll < 100 ? 0.99999 : 0);
        caster.Attrs.int = 80;
        caster.callActiveSkill();
        assert.equal(caster.IN_READY_SKILL[0].round, 1);
        assert.equal(events.length, 0);
        assert.equal(caster.Arms, 8000);

        manager.Round = 2;
        caster.Attrs.int = intelligence;
        caster.callActiveSkill();
        assert(caster.canAddReadySkill(caster.Skills[skill.id]));
        assert.deepEqual(events, [enemies[2], enemies[1]].map(target => ({ target, type: 2, rate: damageRate })));
        const recovery = Math.floor(Math.round(8000 * 300 / 11500) * recoveryRate / 100);
        assert.deepEqual([caster.Arms, ally.Arms, otherAlly.Arms], [8000 + recovery, 8000 + recovery, 8000]);

        if (intelligence === 80) {
            events.length = 0;
            [ally.Arms, otherAlly.Arms] = [0, 0];
            for (const enemy of enemies) enemy.Arms = 0;
            const before = caster.Arms;
            assert.equal(caster.Skills[skill.id].callskill(caster, 0, true), true);
            assert(caster.Arms > before);
            assert.equal(events.length, 0);
            assert.equal(ally.Arms, 0);
        }
    }
    originalLog('利兵谋胜发动概率、准备时序、距离、伤害与恢复系数验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
