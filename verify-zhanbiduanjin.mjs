import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const skill = __SKILLS__.find(item => item.name === '战必断金');
  assert.equal(skill.type, 1);
  assert.equal(skill.limit, 4);
  assert.equal(skill.target, 2);
  const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
  const logs = [];
  const manager = { Round: 0, Over: false, Record: { pushRecord: (_, msg) => logs.push(msg), pushActionRecord() {} } };
  const unit = (id, camp) => new BattleHero({id, level: 40, extraAttrsAlloc: {}, equipskill: []}, camp, manager, 100);
  const targets = [unit(1040, 'red'), unit(1016, 'red')];
  const seenRates = [];
  const self = Object.assign(unit(1009, 'blue'), {
    getTarget(range, count) { assert.equal(range, 4); assert.equal(count, 2); return targets; },
    getRealSkillRate(rate) { seenRates.push(rate); return 100; }
  });
  skill.callskill(self);
  for (const round of [1, 2, 3, 4]) {
    manager.Round = round;
    for (const t of targets) {
      t.callHook('回合开始时');
      assert.equal(t.State.attackLimit.rounds, 1, '先前的怯战持续到下一次行动前');
      t.clearStateRounds();
      assert.equal(t.State.attackLimit.rounds, round % 2);
    }
  }
  assert.deepEqual(seenRates, Array(6).fill(90));
  assert.equal(logs.filter(msg => /怯战效果冲突.*战必断金.*战必断金/.test(msg)).length, 2);
  console.log('Verified two targets, morale-adjusted rolls, and first-three-round limit');
} finally {
  await vite.close();
}
