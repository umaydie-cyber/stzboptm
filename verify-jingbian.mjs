import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const skill = __SKILLS__.find(s => s.name === '靖边*5');
    for (const cleanse of [true, false]) {
        const manager = { Round: 1, Record: { pushRecord() {} } };
        const team = [1040, 1016, 1009].map(id => {
            const hero = new BattleHero({ id, level: 40, extraAttrsAlloc: {}, equipskill: [] }, 'blue', manager, 100);
            hero.cleansed = false;
            hero.clearAllHarmfulEffects = () => { hero.cleansed = true; };
            return hero;
        });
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
        assert.deepEqual(team.map(h => h.cleansed), [cleanse, cleanse, cleanse]);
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
