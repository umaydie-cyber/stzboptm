import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
const originalRandom = Math.random;
try {
  const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
  const { getDamageAddition, clacInteDamage, clacSkillAdditionRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const hero = id => ({ id, level: 40, up: 5, arms: 10000,
    extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [] });
  console.log = () => {};
  const battle = new BattleManger({
    blue: { morale: 100, heros: [hero(1026), hero(1009)] },
    red: { morale: 100, heros: [hero(1002), hero(1004)] }
  });
  const [hui, lumeng] = battle.BlueTeam.hero;
  const target = battle.RedTeam.hero[0];
  battle.Over = false;
  assert.equal(hui.Name, '刘徽');
  assert.equal(hui.Skill, 1070);
  assert.equal(clacSkillAdditionRate(30, 0.15, 334.6), 68);
  hui.Attrs.int = 334.6;
  lumeng.Storage.lianweiQiongji = undefined;
  battle.Round = 0;
  Math.random = () => 0;
  const info = { type: 2, rate: 200 };
  const before = clacInteDamage(lumeng, target, { ...info }, lumeng.Skills[1021]);
  hui.Skills[1070].callskill(hui);
  assert.deepEqual([lumeng.Storage.lianweiQiongji.bonus, lumeng.Storage.lianweiQiongji.max,
    lumeng.Storage.lianweiQiongji.finalMax], [85, 188, 153]);
  const after = clacInteDamage(lumeng, target, { ...info }, lumeng.Skills[1021]);
  assert(after > before, '先施加的增伤进入白衣渡江快照');
  assert.equal(getDamageAddition(lumeng, target, info, lumeng.Skills[1021]), 1.85);
  const snapshot = before;
  assert.equal(snapshot, before, '后施加的效果不会修改既有快照数值');
  battle.Round = 7;
  assert.equal(getDamageAddition(lumeng, target, info, lumeng.Skills[1021]), 1);
  battle.Round = 6;
  const start = battle.Record.Records.length;
  Math.random = () => { throw new Error('收敛后不应再抽取波动'); };
  clacInteDamage(lumeng, target, { ...info }, lumeng.Skills[1021]);
  assert(battle.Record.Records.slice(start).some(r => r.msg?.includes('固定为153%（不再波动）')));
  class Setup extends BattleManger {
    startBattle() { this.Round = 0; }
    exitBattle() {}
  }
  for (const huiFirst of [true, false]) {
    Math.random = () => 0;
    const match = new Setup({
      blue: { morale: 100, heros: [hero(1026), { ...hero(1009), equipskill: [1018] }, hero(1016)] },
      red: { morale: 100, heros: [hero(1002), hero(1004)] }
    });
    const [liu, owner, third] = match.BlueTeam.hero;
    liu.Attrs.int = 334.6;
    owner.Attrs.int = 80;
    const castLiu = () => liu.Skills[1070].callskill(liu);
    const castDashang = () => owner.Skills[1018].callskill(owner);
    for (const cast of huiFirst ? [castLiu, castDashang] : [castDashang, castLiu]) cast();
    const covered = [liu, owner, third].filter(h => h.getState('attackDamageAdd', 1));
    assert.equal(covered.length, 2);
    const enemy = match.RedTeam.hero[0];
    const modifier = (h, type) => getDamageAddition(h, enemy, { type }, null);
    const missed = [liu, owner, third].find(h => !covered.includes(h));
    assert.equal(modifier(missed, 2), 1.85);
    for (const unit of covered) {
      assert.equal(modifier(unit, 1), 1.3);
      assert.equal(modifier(unit, 2), huiFirst ? 1.85 : 1.3);
      assert.equal(modifier(unit, 4), huiFirst ? 1.85 : 1.3);
      assert.equal(unit.Storage.lianweiQiongji.finalMax, 153);
    }
    const conflicts = match.Record.Records.filter(r => r.msg?.includes('效果冲突') &&
      r.msg.includes('大赏三军') && r.msg.includes('敛微穷极') && r.msg.includes('本次施加无效'));
    assert.equal(conflicts.length, 2);
    for (match.Round = 1; match.Round <= 4; match.Round++) {
      for (const unit of covered) unit.clearStateRounds();
    }
    match.Round = 4;
    for (const unit of covered) {
      assert.equal(modifier(unit, 1), 1);
      assert.equal(modifier(unit, 2), huiFirst ? 1.425 : 1, '被拦截的增伤不会在大赏到期后补发');
    }
  }
  console.log = originalLog;
  console.log('刘徽属性、隐藏系数、指挥快照与第六回合收敛通过');
} finally {
  console.log = originalLog;
  Math.random = originalRandom;
  await vite.close();
}
