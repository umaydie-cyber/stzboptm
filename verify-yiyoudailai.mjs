import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__, skillSupportsArmy } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { calcRecoverAtRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const skill = __SKILLS__.find(item => item.name === '以诱待来');
    assert.deepEqual([skill.type, skill.level, skill.limit, skill.study], [4, 'A', 5, true]);
    assert([1, 2, 3].every(army => skillSupportsArmy(skill, army)));

    const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp, index, equipskill = [0, 0]) => {
        const hero = new BattleHero({ id, level: 40, up: 0, arms: 10000, equipskill,
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } }, camp, manager, 100);
        hero.Index = index;
        return hero;
    };
    const carrier = unit(1054, 'blue', 1, [skill.id, 0]);
    const front = unit(1052, 'blue', 2);
    const attacker = unit(1016, 'red', 3);
    manager.BlueTeam = { hero: [carrier, front] };
    manager.RedTeam = { hero: [attacker] };
    console.log = () => {};
    carrier.callPassiveSkill();
    manager.Round = 1;
    attacker.Limit = 1;
    const attackTargets = [];
    attacker.basicAttack = target => attackTargets.push(target);
    const hit = (type = 2) => carrier.beHurt(attacker, { type, rate: 100 }, null, 100);
    const roll = result => {
        let count = 0;
        Math.random = () => count++ < 99 ? 0.99999 : result;
    };

    attacker.clearStateRounds();
    carrier.Storage.evadeNextDamage = true;
    roll(0.49);
    hit();
    assert.equal(attacker.State.taunt.rounds, 0);
    roll(0.50);
    hit();
    assert.equal(attacker.State.taunt.rounds, 0);
    roll(0.49);
    hit();
    assert.equal(carrier.Arms, 9800);
    assert.equal(attacker.State.taunt.rounds, 1);
    attacker.callAttack();
    assert.deepEqual(attackTargets, [front]);

    manager.Round++;
    attacker.clearStateRounds();
    attacker.callAttack();
    assert.deepEqual(attackTargets, [front, carrier]);
    carrier.HurtArms = 1000;
    roll(0.50);
    hit(4);
    assert.equal(carrier.Arms, 9700 + calcRecoverAtRate(9700, 150));
    assert.equal(attacker.State.taunt.rounds, 1);
    attacker.clearActiveDebuffs({ name: '敛众定气' });
    assert.equal(attacker.State.taunt.rounds, 1);
    manager.Round++;
    attacker.clearStateRounds();
    attacker.callAttack();
    assert.deepEqual(attackTargets, [front, carrier, front]);

    attacker.Storage.xiaoxiongInsightRound = manager.Round;
    roll(0.49);
    hit();
    assert.equal(attacker.State.taunt.rounds, 0);
    originalLog('以诱待来验证通过：概率边界、规避、下次行动、普攻距离、恢复、到期及控制免疫');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
