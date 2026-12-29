import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
  const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const messages = [];
  const manager = { Round: 1, Over: false, addStat() {}, Record: {
    Records: messages,
    pushRecord: (...v) => messages.push(v), pushActionRecord: (...v) => messages.push(v)
  }, BlueTeam: { hero: [] }, RedTeam: { hero: [] } };
  const make = camp => new BattleHero({id: 1001, level: 50, up: 0, extraAttrsAlloc: {}, equipskill: []}, camp, manager, 100);
  manager.BlueTeam.hero = Array.from({length: 3}, () => make('blue'));
  manager.RedTeam.hero = Array.from({length: 3}, () => make('red'));
  const [self, friend] = manager.BlueTeam.hero;
  const [rear, middle, front] = manager.RedTeam.hero;
  const command = __SKILLS__.find(s => s.id === 1041);
  const passive = __SKILLS__.find(s => s.id === 1042);
  const pursuit = __SKILLS__.find(s => s.id === 1043);
  assert.equal(self.applySplitAttack(60, 2, command, self), true);
  assert.equal(self.applySplitAttack(70, 1, passive, self), false);
  assert.equal(self.State.splitAttack.rate, 60);
  self.finishRound();
  assert.ok(self.State.splitAttack);
  manager.Round = 2;
  self.finishRound();
  assert.equal(self.State.splitAttack, null);
  self.applySplitAttack(70, 1, passive, self);
  assert.deepEqual(self.getSplitAttackTargets(middle), [front, rear]);
  self.State.rage.rounds = 1;
  assert.ok(self.getSplitAttackTargets(friend).includes(self));
  self.State.rage.rounds = 0;
  Math.random = () => 0;
  const lei = __SKILLS__.find(s => s.id === 1015);
  lei.callskill(middle);
  // 只结算普攻和分兵，避免太史慈的追击额外消耗规避。
  const skills = self.SkillsOrder;
  self.SkillsOrder = [];
  console.log = () => {};
  let checks = 0;
  const getRate = middle.getRealSkillRate;
  middle.getRealSkillRate = rate => {
    checks++;
    return getRate.call(middle, rate);
  };
  const confuse = () => middle.applyControl('confusion', 1, self.Skills[self.Skill], self);
  const frontArms = front.Arms;
  const middleArms = middle.Arms;
  front.Storage.evadeNextDamage = true;
  confuse();
  self.basicAttack(front);
  assert.equal(front.Arms, frontArms, '普攻主目标规避');
  assert.ok(middle.Arms < middleArms, '主目标规避不影响相邻目标受到分兵伤害');
  assert.equal(checks, 3, '分兵命中只判定一轮垒实的恢复、镇静、规避');
  assert.equal(middle.HurtArms, 0, '垒实恢复伤兵');
  assert.equal(middle.State.confusion.rounds, 0, '垒实移除混乱');
  assert.ok(middle.Storage.evadeNextDamage, '垒实产生一次规避');

  const afterSplit = middle.Arms;
  confuse();
  self.basicAttack(front);
  assert.ok(front.Arms < frontArms, '本次普攻主目标受伤');
  assert.equal(middle.Arms, afterSplit, '相邻目标用垒实规避分兵');
  assert.equal(middle.Storage.evadeNextDamage, false, '消耗后没有再次获得规避');
  assert.equal(middle.State.confusion.rounds, 1, '规避分兵不触发镇静');
  assert.equal(checks, 3, '规避分兵不触发任何垒实判定');

  middle.Storage.jiuxiHuanglongEvades = 2;
  self.basicAttack(middle);
  assert.equal(middle.Storage.jiuxiHuanglongEvades, 1);
  assert.equal(checks, 3, '九锡黄龙规避普攻不触发垒实');
  self.basicAttack(front);
  assert.equal(middle.Storage.jiuxiHuanglongEvades, 0);
  assert.equal(middle.Arms, afterSplit);
  assert.equal(checks, 3, '九锡黄龙规避分兵不触发垒实');
  self.basicAttack(middle);
  assert.equal(checks, 6, '规避用尽后普攻命中，重新判定一轮垒实');
  middle.getRealSkillRate = getRate;
  self.SkillsOrder = skills;
  console.log = originalLog;
  console.log('垒实迎击验证通过：分兵命中触发，规避普攻或分兵均不触发');

  const hits = [];
  let rolls = 0;
  Math.random = () => rolls++ === 0 ? 0 : 0.999;
  let picks = 0;
  self.getTarget = () => [picks++ === 0 ? middle : rear];
  middle.beHurt = (_, info) => hits.push(['middle', info.rate]);
  rear.beHurt = (_, info) => hits.push(['rear', info.rate]);
  pursuit.callskill(self);
  assert.deepEqual(hits, [['middle', 80], ['rear', 140]]);
  Math.random = () => 0;
  self.State.splitAttack = null;
  self.getTarget = () => [self];
  command.callskill(self);
  manager.Round = 3;
  self.callHook('回合开始时');
  assert.equal(self.State.splitAttack.rate, 60);
  passive.callskill(self);
  self.callHook('行动时');
  assert.equal(self.State.splitAttack.rate, 60);
  self.finishRound();
  manager.Round = 4;
  self.callHook('回合开始时');
  assert.equal(self.State.splitAttack, null);
  self.callHook('行动时');
  assert.equal(self.State.splitAttack.rate, 70);
  assert.ok(messages.some(r => r.some(v => String(v).includes('分兵效果冲突'))));
  console.log('Verified split conflict, round-end expiration, adjacency, rage self-hit, 垒实 and independent pursuit targets');
} finally {
  console.log = originalLog;
  Math.random = originalRandom;
  await vite.close();
}

