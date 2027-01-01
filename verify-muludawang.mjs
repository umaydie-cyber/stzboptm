import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = __HEROS__.find(item => item.name === '木鹿大王' && !item.landGuard);
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([hero.camp, hero.army, hero.star, hero.cost, hero.limit], [5, 3, 5, 30, 3]);
    assert.deepEqual(hero.attrs, { atk: 82, def: 85, int: 83, spd: 75, des: 16 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.8, def: 1.86, int: 1.82, spd: 1.64, des: 1.44 });
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.study], ['夔吼象踏', 'S', 4, 4, false]);
    assert.equal(__HEROS__.filter(item => item.id === hero.id).length, 1);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    const self = unit(hero.id, 'blue');
    const rear = unit(1016, 'red');
    const middle = unit(1020, 'red');
    const front = unit(1022, 'red');
    manager.BlueTeam = { hero: [self, unit(1030, 'blue'), unit(1009, 'blue')] };
    manager.RedTeam = { hero: [rear, middle, front] };
    const hits = [];
    for (const enemy of manager.RedTeam.hero) {
        enemy.beHurt = (source, info, tactic) => {
            assert.equal(source, self);
            hits.push({ enemy, info, tactic });
        };
    }
    Math.random = () => 0.99;
    self.callPassiveSkill();
    assert.equal(self.State.splitAttack.rate, 60);
    assert.equal(self.State.splitAttack.skill.id, skill.id);
    assert.equal(self.applySplitAttack(70, 1, { type: 2 }, self), false);
    self.clearActiveBuffs();
    assert.equal(self.State.splitAttack.rate, 60);
    manager.Round = 0;
    self.callHook('行动开始时');
    assert.equal(hits.length, 0);

    for (const [index, [int, expected]] of [[80, 70.2], [150, 118.5], [200, 153], [250, 187.5], [300, 222]].entries()) {
        manager.Round = index + 1;
        self.Attrs.int = int;
        self.State.activeLimit.rounds = 1;
        self.State.attackLimit.rounds = 1;
        self.callHook('行动开始时');
        assert.equal(hits.length, index + 1);
        const hit = hits.at(-1);
        assert.equal(hit.enemy, middle);
        assert.equal(hit.info.type, 2);
        assert(Math.abs(hit.info.rate - expected) < 1e-9);
        assert.equal(hit.tactic.id, skill.id);
        self.finishRound();
        assert.equal(self.State.splitAttack.rate, 60);
    }
    manager.Round = 8;
    self.State.activeLimit.rounds = 0;
    self.State.attackLimit.rounds = 0;
    self.basicAttack(middle);
    assert.deepEqual(hits.slice(-3).map(hit => [hit.enemy, hit.info.rate, !!hit.info.isSplitAttack]),
        [[middle, 100, false], [front, 60, true], [rear, 60, true]]);
    self.finishRound();
    assert.equal(self.State.splitAttack.rate, 60);
    console.log('木鹿大王属性、夔吼象踏五档谋略、策略范围和全战斗分兵验证通过');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
