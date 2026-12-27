import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(s => s.name === '靖边*5');
    for (const cleanse of [true, false]) {
        const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const hero = (id, camp) => new BattleHero({
            id, level: 40, arms: 10000, extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: []
        }, camp, manager, 100);
        const team = [1021, 1022, 1026].map(id => hero(id, 'blue'));
        const enemy = hero(1058, 'red');
        manager.BlueTeam = { hero: team };
        manager.RedTeam = { hero: [enemy] };
        const jiangxin = __SKILLS__.find(s => s.name === '匠心不竭');
        const active = __SKILLS__.find(s => s.name === '浑水摸鱼');
        jiangxin.callskill(enemy);
        for (const ally of team) {
            ally.triggerContinuousDamage();
            assert.ok(ally.Arms < 10000);
            assert.ok(ally.applyControl('rage', 1, active, enemy));
        }
        const self = team[1];
        self.getTarget = (range, count, type) => {
            assert.equal(range, 5);
            assert.equal(type, 2);
            return team.slice(0, count);
        };
        self.getRealSkillRate = rate => {
            assert.equal(rate, 90);
            return cleanse ? 100 : 0;
        };
        assert.equal(skill.callskill(self, 100), true);
        manager.Round = 2;
        for (const ally of team) {
            assert.equal(ally.State.rage.rounds, cleanse ? 0 : 1);
            const before = ally.Arms;
            ally.triggerContinuousDamage();
            assert.ok(ally.Arms < before, '靖边不得清除已生效的匠心不竭指挥伤害');
        }
        assert.equal(self.Storage.jingbianAttackBonus, undefined);
        for (const ally of [team[0], team[2]]) {
            const bonus = ally.Storage.jingbianAttackBonus;
            assert.equal(bonus.source, self);
            assert.deepEqual([bonus.value, bonus.remaining], [64, 2]);
        }
        assert.notEqual(team[0].Storage.jingbianAttackBonus, team[2].Storage.jingbianAttackBonus);
    }
    console.log('靖边净化覆盖全队，增伤仅作用于两名友军，净化失败不影响增伤');
} finally {
    await vite.close();
}
