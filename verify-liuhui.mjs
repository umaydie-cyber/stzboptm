import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' });
try {
  const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
  const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
  const calc = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  withBattleRuntime(() => 0, null, () => verify(BattleManger, calc, withBattleRuntime));
  console.log('刘徽属性、指挥快照、逐轮增伤与波动区间、两名友军战报通过');
} finally {
  await vite.close();
}

function verify(BattleManger, calc, withBattleRuntime) {
  const { getDamageAddition, clacInteDamage, clacSkillAdditionRate, getLianweiWave, getLianweiRange, getLianweiBonus } = calc;
  const hero = id => ({ id, level: 40, up: 5, arms: 10000,
    extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [] });
  class Setup extends BattleManger {
    startBattle() { this.Round = 0; }
    exitBattle() {}
  }
  const battle = new Setup({
    blue: { morale: 100, heros: [hero(1026), hero(1009)] },
    red: { morale: 100, heros: [hero(1002), hero(1004)] }
  });
  const [hui, lumeng] = battle.BlueTeam.hero;
  const target = battle.RedTeam.hero[0];
  assert.equal(hui.Name, '刘徽');
  assert.equal(hui.Skill, 1070);
  assert.equal(clacSkillAdditionRate(30, 0.15, 334.6), 68);
  hui.Attrs.int = 334.6;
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
  withBattleRuntime(() => assert.fail('收敛后不应再抽取波动'), null,
    () => clacInteDamage(lumeng, target, { ...info }, lumeng.Skills[1021]));
  assert(battle.Record.Records.slice(start).some(r => r.msg?.includes('固定为153%（不再波动）')));
  assert.equal(hui.Storage.lianweiQiongji, undefined);
  hui.Attrs.int = 258.3;
  battle.Round = 0;
  delete lumeng.Storage.lianweiQiongji;
  hui.Skills[1070].callskill(hui);
  const effect = lumeng.Storage.lianweiQiongji;
  assert.equal(effect.bonus, 71);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(round => getLianweiRange(effect, round)),
    [[80, 177], [80, 177], [91, 168], [103, 160], [114, 153], [126, 145], [142, 142], [142, 142]]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(round => Math.floor(getLianweiBonus(effect, round))),
    [71, 71, 59, 47, 35, 23, 11, 0]);
  for (const [round, bonus] of [[4, 35.5], [5, 71 / 3]]) {
    battle.Round = round;
    for (const type of [2, 4]) {
      const hit = { type };
      getDamageAddition(lumeng, target, hit, null);
      assert.equal(hit.damageModifiers.entries.find(e => e.name === '敛微穷极').value, bonus, '结算保留小数');
    }
  }
  for (const other of [{ max: 188, finalMax: 153 }, { max: 150, finalMax: 115 }]) {
    let [low, high] = getLianweiRange(other, 1);
    for (let round = 2; round <= 6; round++) {
      const [nextLow, nextHigh] = getLianweiRange(other, round);
      assert(low <= nextLow && nextLow <= other.finalMax && other.finalMax <= nextHigh && nextHigh <= high);
      [low, high] = [nextLow, nextHigh];
    }
  }
  let draws = 0;
  const rolls = [0.29, 0.58, 0.11, 0.999, 0.825];
  withBattleRuntime(() => rolls[draws++], null, () => {
    for (const [round, wave] of [1.08, 1.36, 0.99, 1.60, 1.47].entries()) {
      battle.Round = round;
      for (let i = 0; i < 5; i++) assert.equal(getLianweiWave(lumeng), wave);
    }
  });
  assert.equal(draws, rolls.length);
  class Report extends BattleManger {
    startBattle() {
      this.BlueTeam.hero[0].Attrs.int = 258.3;
      super.startBattle();
    }
  }
  const replay = new Report({
    blue: { morale: 100, heros: [hero(1026), hero(1009), hero(1027)] },
    red: { morale: 100, heros: [hero(1002), hero(1004)] }
  }, { strictErrors: true });
  for (const ally of replay.BlueTeam.hero.slice(1)) {
    const reports = replay.Record.Records.filter(r => r.hero1 === ally && r.msg?.includes('【敛微穷极】'))
      .map(r => r.msg.split('】')[1]).filter(msg => msg.startsWith('波动范围') || msg.startsWith('策略伤害加成'));
    assert.deepEqual(reports.slice(0, 8), [
      '策略伤害加成降至59%', '波动范围收敛至91%～168%',
      '策略伤害加成降至47%', '波动范围收敛至103%～160%',
      '策略伤害加成降至35%', '波动范围收敛至114%～153%',
      '策略伤害加成降至23%', '波动范围收敛至126%～145%'
    ], ally.Name);
  }
  for (const huiFirst of [true, false]) {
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
    assert.equal(liu.Storage.lianweiQiongji, undefined);
    assert.equal(modifier(missed, 2), missed === liu ? 1 : 1.85);
    for (const unit of covered) {
      assert.equal(modifier(unit, 1), 1.3);
      assert.equal(modifier(unit, 2), huiFirst && unit !== liu ? 1.85 : 1.3);
      assert.equal(modifier(unit, 4), huiFirst && unit !== liu ? 1.85 : 1.3);
      if (unit !== liu) assert.equal(unit.Storage.lianweiQiongji.finalMax, 153);
    }
    const conflicts = match.Record.Records.filter(r => r.msg?.includes('效果冲突') &&
      r.msg.includes('大赏三军') && r.msg.includes('敛微穷极') && r.msg.includes('本次施加无效'));
    assert.equal(conflicts.length, covered.filter(h => h !== liu).length);
    for (match.Round = 1; match.Round <= 4; match.Round++) {
      for (const unit of covered) unit.clearStateRounds();
    }
    match.Round = 4;
    for (const unit of covered) {
      assert.equal(modifier(unit, 1), 1);
      assert.equal(modifier(unit, 2), huiFirst && unit !== liu ? 1.425 : 1, '被拦截的增伤不会在大赏到期后补发');
    }
  }
}
