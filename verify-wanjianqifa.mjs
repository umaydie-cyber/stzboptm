import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    for (const [level, atk, damage, reduction] of [
        [1, 80, 75, 25], [1, 380, 75, 50], [7, 80, 125, 41.7],
        [10, 80, 150, 50], [10, 230, 150, 75], [10, 300, 150, 86.7], [10, 380, 150, 100]
    ]) {
        const manager = { Round: 1, Over: false, Record: { pushRecord() {}, pushActionRecord() {} } };
        const unit = (id, side) => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: side === 'blue' ? [1184, 0] : [0, 0],
            skillLevels: { 1184: level }, extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, side, manager, 100);
        const caster = unit(1009, 'blue');
        caster.Attrs.atk = atk;
        const skill = caster.Skills[1184];
        assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.target, skill.rate, skill.armies],
            ['万箭齐发', 'A', 2, 5, 2, 35, [1]]);
        const enemies = [1003, 1039, 1040].map(id => unit(id, 'red'));
        manager.BlueTeam = { hero: [caster] };
        manager.RedTeam = { hero: enemies };
        const hits = [];
        for (const enemy of enemies) enemy.beHurt = (_, info) => {
            assert.deepEqual([info.type, info.rate], [1, damage]);
            hits.push(enemy);
        };
        assert.equal(skill.callskill(enemies[0], 100), false);
        assert.equal(skill.callskill(caster, 0), false);
        assert.equal(skill.callskill(caster, 100), true);
        assert.equal(new Set(hits).size, 2);
        for (const enemy of enemies) {
            const expected = hits.includes(enemy) ? reduction : 0;
            assert.equal(enemy.getState('inteDamageSub', 2), expected);
            enemy.clearStateRounds();
            const factor = type => getDamageAddition(enemy, caster, { type, ignoreTroopCounter: true }, null);
            assert.equal(factor(1), 1);
            assert.ok(Math.abs(factor(2) - Math.max(0.1, 1 - expected / 100)) < 1e-8);
            enemy.clearStateRounds();
            assert.equal(factor(2), 1);
        }
    }
    console.log('万箭齐发等级、兵种、目标、攻击成长、策略减伤及持续时间验证通过');
} finally {
    await vite.close();
}
