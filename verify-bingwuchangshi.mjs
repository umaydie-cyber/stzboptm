import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { calcRecoverAtRate, clacInteDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '兵无常势');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.target_type, skill.rate, skill.study],
        ['A', 4, 1, 'self', '--', true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const recoveries = [];
    const manager = {
        Round: -1, Over: false, CollectRecords: true,
        addStat(_hero, tactic, _loss, recovery) {
            if (tactic?.id === skill.id) recoveries.push(recovery);
        }
    };
    manager.Record = new Record(manager);
    const createHero = (id, camp, equipped = 0) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [equipped, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    const self = createHero(1030, 'blue', skill.id);
    const enemy = createHero(1022, 'red');
    manager.BlueTeam = { hero: [self] };
    manager.RedTeam = { hero: [enemy] };
    self.Arms = 7500;
    self.HurtArms = 2500;
    const attributes = () => [self.Attrs.atk, self.Attrs.def, self.Attrs.int];
    const base = attributes();
    const snapshotInfo = { type: 2, rate: 120 };
    console.log = () => {};
    Math.random = () => 0.5;
    const snapshot = clacInteDamage(enemy, self, snapshotInfo, null);
    const receiveHit = (info, damage) => {
        const start = manager.Record.Records.length;
        self.beHurtByNum(enemy, info, null, damage);
        return manager.Record.Records.slice(start).flatMap(item => item.damageModifiers?.entries || [])
            .find(entry => entry.name === skill.name)?.value;
    };

    self.callPassiveSkill();
    manager.Round = 0;
    self.callHook('行动时');
    assert.deepEqual(attributes(), base);
    assert.equal(recoveries.length, 0);

    manager.Round = 1;
    Math.random = () => 0;
    self.callHook('行动前');
    self.callHook('行动时');
    assert.deepEqual(attributes(), base.map(value => value + 50));
    assert.equal(recoveries.length, 0);
    assert.equal(receiveHit({ type: 1, rate: 100 }), -40);
    assert.equal(receiveHit(snapshotInfo, snapshot), -40);

    manager.Round = 2;
    assert.equal(receiveHit({ type: 4, rate: 100 }), -40);
    self.callHook('行动前');
    assert.deepEqual(attributes(), base);
    assert.equal(receiveHit(snapshotInfo, snapshot), undefined);
    const arms = self.Arms;
    Math.random = () => 0.5;
    self.callHook('行动时');
    self.callHook('行动时');
    assert.deepEqual(recoveries, [calcRecoverAtRate(arms, 250)]);
    assert.deepEqual(attributes(), base);
    assert.equal(receiveHit({ type: 2, rate: 100 }), -40);

    manager.Round = 3;
    Math.random = () => 0.99;
    self.callHook('行动前');
    const remaining = self.Arms;
    self.callHook('行动时');
    assert.equal(recoveries.at(-1), calcRecoverAtRate(remaining, 250));
    assert.deepEqual(attributes(), base.map(value => value + 50));
    assert.equal(receiveHit({ type: 2, rate: 100 }), undefined);
    self.Attrs.atk += 10;
    manager.Round = 4;
    self.callHook('行动前');
    assert.deepEqual(attributes(), [base[0] + 10, base[1], base[2]]);
    originalLog('兵无常势三种效果组合、每回合一次、属性恢复、快照及持续伤害减免验证通过');
} finally {
    console.log = originalLog;
    Math.random = originalRandom;
    await vite.close();
}
