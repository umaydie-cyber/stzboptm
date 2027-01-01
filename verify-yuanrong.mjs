import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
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
  assert.equal(single.records.filter(r => r.msg.includes('元戎·迸发')).length, 1);
  assert.ok(single.front.State.continuousDamage['烈火焚舟燃烧'], '第二次普攻不再迸发');

  const same = firstAttack('basic', 0.999);
  assert.deepEqual(same.burns, [same.front.Id, same.front.Id], '有多个目标时也可以选回原目标');
  const other = firstAttack('basic', 0);
  assert.ok(other.front.State.continuousDamage['烈火焚舟燃烧']);
  assert.ok(other.middle.State.continuousDamage['烈火焚舟燃烧'], '迸发可选取另一名敌军');
  const shifted = firstAttack('basic', 0, true);
  assert.ok(shifted.rear.State.continuousDamage['烈火焚舟燃烧'], '敌前锋阵亡后，敌大营进入距离 2');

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
