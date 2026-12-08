import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const normal = __SKILLS__.find(skill => skill.id === 1054);
    const awakened = __SKILLS__.find(skill => skill.id === 1247);
    assert.equal(normal.rate, 35);
    assert.equal(awakened.rate, 40.56);
    assert.equal(awakened.awakened, true);

    const cases = [
        [[1045, 'hit', 189.11], [1058, 'hit', 267.06]],
        [[1055, 'hit', 198.06], [1059, 'hit', 210.83]],
        [[1056, 'hit', 101.97], [1060, 'hit', 95.83], [1060, '燃烧', 95.83, 1]],
        [[1057, 'hit', 114.49], [1061, '恐慌', 108.61, 2]]
    ];
    for (const [index, expected] of cases.entries()) {
        const damage = [];
        const manager = { Round: 1, Over: false, Record: { pushRecord() {}, pushActionRecord() {} } };
        const target = {
            Arms: 10000, Attrs: { atk: 200, int: 200 }, Manger: manager, Storage: {}, State: {}, StateFlag: {},
            isConfusion: () => false, isRage: () => false, addHook() {},
            beHurt(caster, info, skill) {
                assert.equal(caster.getDamageSourceSkill(skill), awakened);
                damage.push([skill.id, 'hit', info.rate]);
            },
            applyContinuousDamage(kind, caster, skill, rate, rounds) {
                assert.equal(caster.getDamageSourceSkill(skill), awakened);
                damage.push([skill.id, kind, rate, rounds]);
            }
        };
        const caster = Object.assign(Object.create(BattleHero.prototype), {
            Arms: 10000, Attrs: { int: 80 }, Morale: 100, Manger: manager, Storage: {},
            getTarget(range) {
                assert.equal(range, 4);
                return [target];
            }
        });
        Math.random = () => 0.41;
        assert.equal(awakened.callskill(caster, caster.getRealSkillRate(awakened.rate)), false);
        const rolls = [0.40, index / 4, index / 4];
        Math.random = () => rolls.shift();
        assert.equal(awakened.callskill(caster, caster.getRealSkillRate(awakened.rate)), true);
        assert.deepEqual(damage, expected);
        assert.equal(caster.Storage.activeSubSkill, undefined);
        if (index === 0) assert.deepEqual([target.Attrs.atk, target.Attrs.int], [155, 155]);
        if (index === 2) assert.equal(target.Attrs.atk, 190);
    }
    console.log('河内世泽觉发动率、8个子战法的直接或持续伤害、距离和准备规则通过');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
