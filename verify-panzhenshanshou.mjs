import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
  const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
  const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
  const skill = __SKILLS__.find(item => item.name === '磐阵善守');
  assert.equal(skill.type, 1);
  assert.equal(skill.limit, 2);
  const heroes = [9000, 8000, 7000].map((Arms, index) => ({
    blocksCommandEffect() { return false; }, Name: `友军${index}`, Arms, Storage: {}, State: {},
    recordEffectConflict(label) { this.conflict = label; },
    getDamageStateValue() { return 0; }
  }));
  const manager = { Round: 0, Over: false, Record: { pushRecord() {} } };
  const self = { Name: '施术者', Manger: manager,
    getTarget(range, count, type) {
      assert.deepEqual([range, count, type], [2, 3, 2]);
      return heroes;
    },
    addHook(event, _name, callback) { assert.equal(event, '速度排序前'); this.tick = callback; return '磐阵'; },
    clearHook(event, tag) { assert.deepEqual([event, tag], ['速度排序前', '磐阵']); delete this.tick; }
  };
  skill.callskill(self);
  const originalRandom = Math.random;
  try {
    Math.random = () => 0;
    manager.Round = 1;
    self.tick();
    assert.equal(heroes[2].Storage.panzhenProtection.round, 1);
    assert.equal(heroes[0].Storage.panzhenEvasion.round, 1);
    const pending = heroes[0].Storage.panzhenEvasion;
    heroes[1].Arms = 6000;
    manager.Round = 2;
    self.tick();
    assert.equal(heroes[1].Storage.panzhenProtection.round, 2);
    assert.equal(heroes[0].Storage.panzhenEvasion, pending, '重复选中不覆盖尚未判定的规避预备');
    assert.equal(heroes[0].conflict, '规避(预备)');
    manager.Round = 5;
    self.tick();
    assert.equal(heroes[1].Storage.panzhenProtection.round, 2);
    assert.equal(self.tick, undefined);
  } finally { Math.random = originalRandom; }
  const attacker = { Name: '敌军', Storage: {}, State: {}, Manger: { Round: 2 },
    getDamageStateValue() { return 0; } };
  heroes[1].Manger = attacker.Manger;
  const info = { type: 1, panzhenReduction: 90 };
  assert.equal(getDamageAddition(attacker, heroes[1], info), 0.1);
  const run = test => withBattleRuntime(() => 0, null, () => {
    const battle = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    battle.Record = new Record(battle);
    const make = (id, camp, arms, config) => new BattleHero({
      id, level: 40, arms, up: 0, equipskill: [0, 0], ...config,
      extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, battle, 100);
    test(battle, make);
  });
  run((battle, make) => {
    const liu = make(1026, 'blue', 9463, { equipskill: [skill.id, 0] });
    const huang = make(1027, 'blue', 7962, { bowType: 'deadly', bowTraits: ['volley', 'direct'] });
    const mu = make(1050, 'red', 9170, { cavalryType: 'elephant', cavalryTraits: ['swift', 'rear'] });
    battle.BlueTeam = { hero: [liu, huang] };
    battle.RedTeam = { hero: [mu] };
    liu.getTarget = () => [liu, huang];
    mu.getTarget = () => [huang];
    skill.callskill(liu);
    __SKILLS__.find(item => item.name === '夔吼象踏').callskill(mu);
    const records = battle.Record.Records;
    const lastDamage = () => records.findLast(r => r.damageModifiers).damageModifiers;
    battle.Round = 2;
    liu.callHook('速度排序前');
    const protection = huang.Storage.panzhenProtection;
    mu.callHook('行动开始时');
    assert.ok(huang.Arms < 7962);
    assert.equal(lastDamage().total, -90);
    assert.ok(lastDamage().entries.some(e => e.name === skill.name));
    assert.ok(protection.attackUsed && protection.strategyUsed, '夔吼象踏命中，同时消耗两类减伤');
    assert.equal(records.filter(r => /磐阵善守.*伤害降低效果消失/.test(r.msg)).length, 2);
    huang.beHurt(mu, { type: 1, rate: 60, isSplitAttack: true });
    assert.equal(lastDamage().total, -30, '分兵只保留骑兵对弓兵的相克惩罚');
    assert.ok(!lastDamage().entries.some(e => e.name === skill.name), '后续分兵不能再减一次');
    liu.beHurt(mu, { type: 1, rate: 60, isSplitAttack: true });
    assert.equal(liu.Arms, 9463);
    assert.equal(liu.Storage.panzhenEvasion, null);
    assert.match(records.slice(-4).map(r => r.msg).join(' '), /磐阵善守.*100%.*损失 0 兵力.*预备.*消失/);

    battle.Round = 3;
    liu.callHook('速度排序前');
    const fresh = huang.Storage.panzhenProtection;
    assert.notEqual(fresh, protection);
    huang.beHurtByNum(mu, { type: 4 }, null, 100);
    huang.beHurtByNum(mu, { type: 2, troopBaseDamage: 0 }, null, 0);
    huang.Storage.ironCampFirstDamageImmunity = true;
    huang.beHurtByNum(mu, { type: 1 }, null, 100);
    assert.ok(!fresh.attackUsed && !fresh.strategyUsed, '持续伤害、零兵损及规避均保留首次保护');
    huang.beHurt(mu, { type: 1, rate: 100 });
    assert.ok(fresh.attackUsed && fresh.strategyUsed, '攻击伤害先命中也共用一次保护');
    assert.equal(lastDamage().total, -90);
    const armsBeforeStomp = huang.Arms;
    mu.callHook('行动开始时');
    assert.ok(huang.Arms < armsBeforeStomp, '本次象踏确实命中黄盖');
    assert.ok(!lastDamage().entries.some(e => e.name === skill.name));
    liu.beHurtByNum(mu, { type: 4, ignoreEvasion: true }, null, 100);
    assert.equal(liu.Storage.panzhenEvasion.round, 3);
    battle.Round = 4;
    const arms = liu.Arms;
    liu.beHurtByNum(mu, { type: 1 }, null, 100);
    assert.equal(liu.Arms, arms, '无视规避的伤害未消耗预备，下回合仍可规避');
    liu.beHurtByNum(mu, { type: 1 }, null, 100);
    assert.equal(liu.Arms, arms - 100, '一次规避只保护一击');
  });
  run((battle, make) => {
    // 用第3回合开场兵力单独验证规避的保留与消耗，不在这里推演其余武将行动。
    const liu = make(1026, 'blue', 4907, { equipskill: [skill.id, 0] });
    const huang = make(1027, 'blue', 5843, { bowType: 'deadly', bowTraits: ['volley', 'direct'] });
    const lu = make(1009, 'blue', 7875);
    const zhang = make(1015, 'red', 9000);
    battle.BlueTeam = { hero: [liu, lu, huang] };
    battle.RedTeam = { hero: [zhang] };
    const targets = [liu, huang, lu];
    liu.getTarget = () => targets;
    zhang.getTarget = (_range, count) => targets.slice(0, count);
    skill.callskill(liu);
    battle.Round = 3;
    withBattleRuntime(() => 0.45, null, () => liu.callHook('速度排序前'));
    const pending = huang.Storage.panzhenEvasion;
    assert.equal(pending.round, 3);
    battle.Round = 4;
    withBattleRuntime(() => 0.9, null, () => liu.callHook('速度排序前'));
    assert.equal(huang.Storage.panzhenEvasion, pending, '第4回合改选吕蒙不覆盖黄盖的预备');
    assert.equal(lu.Storage.panzhenEvasion.round, 4);
    assert.equal(liu.Storage.panzhenProtection.round, 4);
    const records = battle.Record.Records;
    const start = records.length;
    const before = targets.map(h => h.Arms);
    const wubing = __SKILLS__.find(item => item.name === '五兵之烈');
    assert.ok(wubing.callskill(zhang, 100));
    const hits = records.slice(start);
    assert.ok(liu.Arms < before[0]);
    assert.equal(hits.find(r => r.hero1 === liu && r.damageModifiers)?.damageModifiers.total, -90);
    assert.deepEqual(targets.slice(1).map(h => h.Arms), before.slice(1));
    assert.deepEqual(hits.filter(r => /磐阵善守.*生效几率为100%/.test(r.msg)).map(r => r.hero1.Name), ['黄盖', '吕蒙']);
    assert.deepEqual(hits.filter(r => /损失 0 兵力/.test(r.msg)).map(r => r.hero1.Name), ['黄盖', '吕蒙']);
    assert.equal(huang.Storage.panzhenEvasion, null);
    assert.equal(lu.Storage.panzhenEvasion, null);
    battle.Round = 5;
    liu.callHook('速度排序前');
    assert.match(records.at(-1).msg, /【磐阵善守】效果消失/);
    assert.equal(records.at(-1).hero1, liu);
    battle.Round = 6;
    liu.callHook('速度排序前');
    assert.equal(records.filter(r => /【磐阵善守】效果消失/.test(r.msg)).length, 1);
    assert.ok(targets.every(hero => !hero.Storage.panzhenEvasion));
  });
  console.log('磐阵善守首击共用减伤、跨回合预备、五兵之烈分目标判定及第5回合结束分发验证通过');
} finally {
  await vite.close();
}
