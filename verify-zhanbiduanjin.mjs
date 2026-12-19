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
      const before = seenRates.length;
      t.callHook('回合开始时');
      assert.equal(seenRates.length, before, '回合开始时不提前判定');
      assert.equal(t.State.attackLimit.rounds, Number(round > 1));
      t.clearStateRounds();
      assert.equal(t.State.attackLimit.rounds, 0, '先移除上次行动的怯战');
      t.callHook('行动前');
      assert.equal(t.isAttackLimit(), round <= 3, '前三回合可以连续怯战，第四回合恢复普攻');
      t.markActionControls();
    }
  }
  assert.deepEqual(seenRates, Array(6).fill(90));
  assert.equal(logs.filter(msg => /怯战效果冲突.*战必断金.*战必断金/.test(msg)).length, 0);

  const other = unit(1040, 'red');
  self.getTarget = () => [other];
  manager.Round = 0;
  skill.callskill(self);
  const existing = other.applyControl('attackLimit', 2, { name: '其他战法', type: 2 }, self);
  for (const round of [1, 2, 3]) {
    manager.Round = round;
    other.clearStateRounds();
    other.callHook('行动前');
    other.markActionControls();
    if (round <= 2) assert.equal(other.State.attackLimit, existing);
    else assert.equal(other.State.attackLimit.from.skill, skill);
  }
  assert.equal(logs.filter(msg => /怯战效果冲突.*其他战法.*战必断金/.test(msg)).length, 2);
  console.log('Verified two targets, morale-adjusted rolls, and first-three-round limit');
} finally {
  await vite.close();
}
