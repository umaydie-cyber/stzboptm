import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
  const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
  const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
  const treasure = { id: 'yuanrong', xianzhen: 6, wuwei: 6, forge: 'xurui', forgeValue: 10 };
  const manager = { Round: 1, Over: false, Record: { pushRecord() {}, pushActionRecord() {} },
    BlueTeam: { hero: [] }, RedTeam: { hero: [] } };
  const config = (id, item = null) => ({ id, level: 40, up: 5, arms: 10000,
    extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [], treasure: item });
  const make = (id, camp, item = null) => new BattleHero(config(id, item), camp, manager, 100);
  const hero = make(1019, 'blue', treasure);
  const target = make(1002, 'red');
  const plain = make(1019, 'blue');
  const tianzi = make(1019, 'blue', { ...treasure, forge: 'tianzi', forgeValue: 10 });
  assert.equal(tianzi.Attrs.int, Number((plain.Attrs.int * 1.1).toFixed(2)));
  hero.Index = 3; target.Index = 4;
  manager.BlueTeam.hero = [hero]; manager.RedTeam.hero = [target];
  const value = (info, skill = null) => {
    getDamageAddition(hero, target, info, skill);
    return info.damageModifiers.entries;
  };
  assert.equal(value({ type: 1, isBasicAttack: true, isSplitAttack: true })
    .find(entry => entry.name === '元戎·陷阵')?.value, 6);
  assert.equal(value({ type: 1 })
    .find(entry => entry.name === '元戎·陷阵'), undefined);
  hero.Storage.yuanrongXuruiStacks = 2;
  const pursuit = value({ type: 1 }, { type: 3 });
  assert.equal(pursuit.find(entry => entry.name === '元戎·无畏')?.value, 12);
  assert.equal(pursuit.find(entry => entry.name === '元戎·蓄锐')?.value, 20);
  hero.Storage.yuanrongBasicAttacks = 0;
  hero.Storage.yuanrongXuruiStacks = 0;
  hero.registerYuanrongBasicAttack();
  target.beHurt = () => {};
  hero.State.splitAttack = { rate: 60, skill: null };
  hero.performSplitAttack([target]);
  assert.equal(hero.Storage.yuanrongXuruiStacks, 1, '分兵应计入蓄锐的两次普通攻击');
  hero.State.splitAttack = null;
  hero.Treasure = { ...treasure, forge: 'xuanfeng', forgeValue: 20 };
  hero.registerYuanrongBasicAttack();
  hero.registerYuanrongBasicAttack();
  assert.equal(hero.Storage.yuanrongXuanfengReady, true, '选锋不可叠加');
  assert.equal(value({ type: 2 }).find(entry => entry.name === '元戎·选锋')?.value, 20);

  hero.Treasure = { ...treasure, forge: 'jianyi', forgeValue: 2 };
  hero.State.confusion = { rounds: 1 };
  assert.equal(hero.State.confusion.rounds, 0);
  hero.State.rage = { rounds: 1 };
  assert.equal(hero.State.rage.rounds, 0);
  manager.Round = 3;
  hero.State.confusion = { rounds: 1 };
  assert.equal(hero.State.confusion.rounds, 1);

  class Setup extends BattleManger {
    startBattle() { this.Round = 1; }
  }
  function firstAttack(bowType, roll, frontDown = false) {
    const battle = new Setup({
      blue: { morale: 100, heros: [config(1016), config(1019), { ...config(1027, treasure), bowType }] },
      red: { morale: 100, heros: [config(1015), config(1004), config(1002)] }
    }, { strictErrors: true });
    const owner = battle.BlueTeam.hero[2];
    const [rear, middle, front] = battle.RedTeam.hero;
    if (frontDown) front.Arms = 0;
    const victim = frontDown ? middle : front;
    const burns = [];
    owner.addHook('造成伤害后', '核对燃烧', (_, enemy, info) => {
      if (info.kind === '烈火焚舟燃烧') burns.push(enemy.Id);
    }, owner.Skills[owner.Skill], owner);
    const attack = () => withBattleRuntime(() => roll, null, () => owner.basicAttack(victim));
    attack();
    return { owner, front, middle, rear, burns, attack, records: battle.Record.Records };
  }

  const single = firstAttack('deadly', 0);
  assert.equal(single.owner.Limit, 1);
  assert.deepEqual(single.burns, [single.front.Id, single.front.Id], '死士黄盖首次普攻即引爆同一目标的两次燃烧');
  assert.deepEqual([single.front.Morale, single.middle.Morale, single.rear.Morale], [90, 90, 100]);
  assert.ok(single.front.State.continuousDamage['烈火焚舟焚烧']);
  single.attack();
  assert.equal(single.records.filter(r => r.msg.includes('元戎·迸发')).length, 1, '第二次普攻不再迸发');
  assert.equal(single.front.State.continuousDamage['烈火焚舟燃烧'], undefined);
  assert.ok(single.front.State.continuousDamage['烈火焚舟焚烧'], '第三次追击再次引爆并重挂强化火');
  assert.deepEqual([single.front.Morale, single.middle.Morale, single.rear.Morale], [80, 80, 100]);

  const same = firstAttack('basic', 0.999);
  assert.deepEqual(same.burns, [same.front.Id, same.front.Id], '有多个目标时也可以选回原目标');
  const other = firstAttack('basic', 0);
  assert.ok(other.front.State.continuousDamage['烈火焚舟燃烧']);
  assert.ok(other.middle.State.continuousDamage['烈火焚舟燃烧'], '迸发可选取另一名敌军');
  const shifted = firstAttack('basic', 0, true);
  assert.ok(shifted.rear.State.continuousDamage['烈火焚舟燃烧'], '敌前锋阵亡后，敌大营进入距离 2');

  // 实战两次普攻带出三次烈火。用一次确定规避隔离单骑的选人和几率判定。
  withBattleRuntime(() => 0, null, () => {
    const fourCampLevels = { iron: 0, strategy: 0, swift: 0, martial: 0 };
    const weapon = { ...treasure, forge: 'xuanfeng', forgeValue: 20 };
    const battle = new Setup({
      blue: { morale: 128, fourCampLevels, heros: [config(1026), config(1009),
        { ...config(1027, weapon), bowType: 'deadly', equipskill: [1072] }] },
      red: { morale: 120, fourCampLevels, heros: [config(1015),
        { ...config(1050), cavalryType: 'elephant' }, config(1012)] }
    }, { strictErrors: true });
    const owner = battle.BlueTeam.hero[2];
    const [rear, middle, front] = battle.RedTeam.hero;
    owner.callPassiveSkill();
    middle.LastActionRound = 1;
    const snapshots = [], hits = [];
    for (const victim of [middle, front]) {
      victim.addHook('被施加持续伤害时', '记录烈火快照', (skill, source, damage, info) => {
        if (skill.id !== 1071) return;
        const bonus = name => info.damageModifiers.entries.find(e => e.name === name)?.value ?? 0;
        assert.equal(info.ignoreEvasion, true);
        snapshots.push([victim.Id, bonus('势无虚动'), bonus('元戎·选锋'), damage]);
      }, owner.Skills[1071], owner);
      victim.addHook('实际受伤后', '核对扣兵和规避', (damage, info) => {
        if (info.isBasicAttack) victim.Storage.evadeNextDamage = true;
        if (info.type === 4) hits.push({ victim, damage, info });
      }, owner.Skills[1071], owner);
    }

    owner.basicAttack(front);
    assert.equal(front.Storage.evadeNextDamage, true, '两次旧火均无视规避，规避留给第二次普攻');
    assert.deepEqual(hits.map(h => h.damage), [snapshots[0][3], snapshots[0][3]]);
    assert.deepEqual([front.Morale, middle.Morale, rear.Morale], [110, 110, 120]);
    const old = middle.State.continuousDamage['烈火焚舟焚烧'];
    owner.basicAttack(front);
    assert.equal(front.Storage.evadeNextDamage, false, '第二次普攻被规避，仍能触发追击和选锋');
    assert.deepEqual([front.Morale, middle.Morale, rear.Morale], [100, 100, 120]);
    const refreshed = middle.State.continuousDamage['烈火焚舟焚烧'];
    assert.notEqual(refreshed, old, '相邻目标的强化火被刷新');
    assert.deepEqual(refreshed.damageModifiers.entries.filter(e => e.name === '象兵·野性').map(e => e.value), [-10]);
    const bonusesFor = unit => snapshots.filter(([id]) => id === unit.Id).map(s => s.slice(1, 3));
    assert.deepEqual(bonusesFor(front), [[40, 20], [40, 0], [40, 20]]);
    assert.deepEqual(bonusesFor(middle), [[40, 0], [40, 20]]);
    assert.deepEqual([owner.Storage.yuanrongXuanfengReady, owner.Storage.shiwuIgnoreNextDamage,
      owner.Storage.shiwuStacks, owner.Storage.shiwuPursuitBonus], [false, false, 0, 0]);
    const records = battle.Record.Records;
    assert.equal(records.filter(r => r.msg.includes('追击增伤累计40%')).length, 3);
    assert.equal(records.filter(r => r.msg.includes('【烈火焚舟】发动率为100%')).length, 2, '迸发不另掷发动率');
    assert.ok(records.some(r => r.hero1 === middle && r.msg.includes('烈火焚舟焚烧效果已刷新')));
    assert.equal(hits.length, 3);
    front.Storage.evadeNextDamage = true;
    front.LastActionRound = 1;
    front.triggerContinuousDamage(false, true);
    const [first, second, third] = snapshots.filter(([id]) => id === front.Id).map(s => s[3]);
    assert.deepEqual(hits.map(h => h.damage), [first, first, second, third], '曹操的四次燃烧均按原快照扣兵');
    assert.equal(front.Storage.evadeNextDamage, true, '按行动结算仍无视规避');
    assert.equal(middle.Arms, 10000);
    battle.Round = 2;
    middle.LastActionRound = 2;
    middle.triggerContinuousDamage(false, true);
    assert.equal(hits.length, 5);
    const last = hits.at(-1);
    assert.equal(last.victim, middle);
    assert.deepEqual(last.info.damageModifiers.entries.filter(e => e.name === '象兵·野性').map(e => e.value), [-10]);
    assert.equal(last.info.damageModifiers.total, refreshed.damageModifiers.total, '野性只在挂火时计算一次');
    assert.equal(last.damage, refreshed.damage, '按行动扣兵不再追加野性减伤');
  });

  withBattleRuntime(() => 0, null, () => {
    for (const [forge, forgeValue] of [['xiaorui', 10], ['tianzi', 10], ['benxi', 6],
      ['jianyi', 4], ['xuanfeng', 20], ['xurui', 10]]) {
      new BattleManger({ blue: { morale: 100, heros: [config(1019, { ...treasure, forge, forgeValue })] },
        red: { morale: 100, heros: [config(1002)] } }, { records: false });
    }
  });
  console.log('元戎分兵、追击、免疫、黄盖迸发同目标与不同目标、阵亡后距离及六种锻造验证通过');
} finally {
  await vite.close();
}
