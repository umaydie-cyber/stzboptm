import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__, skillSupportsArmy } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    console.log = () => {};

    for (const [name, level, rate, awakened, cases] of [
        ['鼎足江东', 'A', 35, false, [[80, 166, 17], [180, 333, 34]]],
        ['鼎足江东觉', 'A', 40, true, [[80, 212, 21.7], [130, 319, 32.55], [180, 425, 43.4]]]
    ]) {
        const skill = __SKILLS__.find(item => item.name === name);
        assert.deepEqual([skill.level, skill.type, skill.limit, skill.target, skill.rate, skill.study, skill.awakened],
            [level, 2, 2, 2, rate, true, awakened]);
        assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
        assert.ok([1, 2, 3].every(army => skillSupportsArmy(skill, army)));

        for (const [intelligence, healing, damageBonus] of cases) {
            for (const sameArmy of [false, true]) {
                const camp = sameArmy ? 'red' : 'blue';
                const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
                manager.Record = new Record(manager);
                const unit = (id, config = {}) => {
                    const hero = new BattleHero({ ...createHeroConfig(id), arms: 12000, equipskill: [0, 0], ...config },
                        camp, manager, 100);
                    hero.Arms = 10000;
                    hero.HurtArms = 2000;
                    return hero;
                };
                const caster = unit(1034, { equipskill: [skill.id, 0] });
                const ally = unit(1008);
                const third = sameArmy ? unit(1027, { bowType: 'deadly' }) : unit(1003);
                const team = { hero: camp === 'blue' ? [caster, ally, third] : [third, ally, caster] };
                manager.BlueTeam = camp === 'blue' ? team : { hero: [] };
                manager.RedTeam = camp === 'red' ? team : { hero: [] };
                caster.Attrs.int = intelligence;
                caster.SkillsOrder = [skill.id];

                Math.random = () => 0.99999;
                caster.callActiveSkill();
                assert.ok(team.hero.every(hero => hero.Arms === 10000));

                Math.random = () => 0;
                caster.callActiveSkill();
                for (const target of [caster, ally]) {
                    assert.equal(target.Arms, 10000 + healing * (sameArmy ? 2 : 1));
                    for (const state of ['attackDamageAdd', 'inteDamageAdd']) {
                        const effect = target.getState(state, 2, true);
                        assert.equal(effect.value, damageBonus);
                        assert.equal(effect.rounds, 2);
                        assert.equal(effect.from.id, skill.id);
                    }
                    target.callHook('回合开始时');
                    assert.equal(target.Arms, 10000 + healing * (sameArmy ? 2 : 1));
                }
                assert.equal(third.Arms, 10000);
                assert.equal(third.getState('attackDamageAdd', 2), 0);

                // Rest recovers once using the amount calculated when the tactic was cast.
                caster.Attrs.int = 80 + intelligence;
                for (const round of [2, 3, 4]) {
                    manager.Round = round;
                    for (const target of [caster, ally]) {
                        target.callHook('回合开始时');
                        target.clearStateRounds();
                        assert.equal(target.Arms, 10000 + healing * 2);
                        for (const state of ['attackDamageAdd', 'inteDamageAdd']) {
                            const effect = target.getState(state, 2, true);
                            if (round < 4) {
                                assert.equal(effect.rounds, 3 - round);
                                assert.equal(effect.value, damageBonus);
                            } else {
                                assert.equal(effect, 0);
                            }
                        }
                    }
                }
            }
        }
    }
    const activeSkills = __SKILLS__.filter(item => item.type === 2 && item.study)
        .sort((a, b) => ({ S: 1, A: 2, B: 3, C: 4 })[a.level] - ({ S: 1, A: 2, B: 3, C: 4 })[b.level]);
    const originalIndex = activeSkills.findIndex(item => item.name === '鼎足江东');
    assert.equal(activeSkills[originalIndex + 1].name, '鼎足江东觉', '两个版本应在学习战法列表中相邻');
    originalLog('鼎足江东双版本、谋略翻倍、两种恢复方式和增伤持续时间验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
