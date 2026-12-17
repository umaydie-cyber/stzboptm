import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const zhang = __HEROS__.find(hero => hero.id === 1040);
    const skill = __SKILLS__.find(item => item.id === zhang.skill);
    assert.deepEqual([zhang.camp, zhang.star, zhang.cost, zhang.army, zhang.limit], [1, 5, 30, 3, 2]);
    assert.deepEqual([zhang.attrs.atk, zhang.attrs.def, zhang.attrs.int, zhang.attrs.spd, zhang.attrs.des], [103, 87, 45, 71, 10]);
    assert.deepEqual([skill.name, skill.type, skill.ready, skill.rate, skill.limit], ['长坂之吼', 2, true, 75, 4]);

    const records = [];
    const manager = { Round: 1, Over: false, Record: { Records: records,
        pushRecord(_hero, message) { records.push({ message }); },
        pushActionRecord(_source, _target, _prefix, message) { records.push({ message }); }
    }, addStat() {} };
    const config = id => ({ id, level: 1, up: 0, arms: 10000,
        equipskill: [0, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    const self = new BattleHero(config(zhang.id), 'blue', manager, 100);
    const enemies = [1001, 1003, 1009].map(id => new BattleHero(config(id), 'red', manager, 100));
    manager.BlueTeam = { hero: [self] };
    manager.RedTeam = { hero: enemies };
    const hits = [];
    for (const enemy of enemies) enemy.beHurt = (_source, info) => hits.push({ enemy, info });

    assert.equal(skill.callskill(self, 100), true);
    assert.equal(self.IN_READY_SKILL[0].round, 2);
    manager.Round = 2;
    self.subReadySkillRound(skill);
    assert.equal(hits.length, 0);
    manager.Round = 3;
    self.subReadySkillRound(skill);
    assert.ok(hits.length >= 2 && hits.length <= 3);
    assert.equal(new Set(hits.map(hit => hit.enemy)).size, hits.length);
    assert.ok(hits.every(hit => hit.info.type === 1 && hit.info.rate === 450 && hit.info.ignoreTroopCounter));
    assert.ok(hits.every(hit => !hit.info.ignoreEvasion));

    function check(level, hesitant, expectedRate, enhanced) {
        hits.length = 0;
        const cast = { ...skill, battleLevel: level };
        assert.equal(cast.callskill(self, 100), true);
        self.subReadySkillRound(cast);
        enemies.forEach((enemy, i) => { enemy.State.activeLimit.rounds = i < hesitant ? 1 : 0; });
        self.subReadySkillRound(cast);
        assert.ok(hits.length >= 2 && hits.length <= 3);
        assert.ok(hits.every(({ info }) => info.rate === expectedRate &&
            info.ignoreEvasion === enhanced && info.ignoreTroopCounter));
    }
    self.getTarget = () => enemies.slice(0, 2);
    check(10, 3, 550, true);
    check(10, 2, 450, false);
    check(1, 3, 275, true);
    check(1, 2, 225, false);
    enemies[2].Arms = 0;
    check(10, 3, 450, false);
    manager.RedTeam.hero = enemies.slice(0, 2);
    check(10, 2, 450, false);
    console.log('张飞准备、目标、犹豫强化、无视规避与兵种相克校验通过');
} finally {
    await vite.close();
}
