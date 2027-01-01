import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const originalLog = console.log;
const originalRandom = Math.random;
try {
  const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const hero = id => ({ id, level: 40, up: 5, arms: 10000,
    extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [] });
  console.log = () => {};
  Math.random = () => 0;
  class Setup extends BattleManger {
    startBattle() { this.Round = 1; }
    exitBattle() {}
  }
  const fourCampLevels = { iron: 0, strategy: 0, swift: 0, martial: 0 };
  const battle = new Setup({
    blue: { morale: 100, fourCampLevels, heros: [hero(1027)] },
    red: { morale: 100, fourCampLevels, heros: [hero(1002), hero(1004)] }
  }, { strictErrors: true });
  const source = battle.BlueTeam.hero[0];
  const [neighbor, target] = battle.RedTeam.hero;
  const skill = source.Skills[1071];
  assert.equal(source.Name, '黄盖');
  assert.equal(skill.type, 3);
  assert.equal(skill.rate, 100);
  const checkRate = (effect, expected) => assert.ok(Math.abs(effect.rate - expected) < 1e-9,
    `伤害率应为 ${expected}%，实际 ${effect.rate}%`);
  neighbor.LastActionRound = 1;
  source.Attrs.int = 80;
  skill.callskill(source, target);
  const first = target.State.continuousDamage['烈火焚舟燃烧'];
  assert.equal(first.rate, 150);
  assert.equal(first.expiresRound, 2, '尚未行动，本回合即为第一跳');
  skill.callskill(source, target);
  assert.equal(target.State.continuousDamage['烈火焚舟燃烧'], undefined);
  const enhanced = target.State.continuousDamage['烈火焚舟焚烧'];
  const adjacent = neighbor.State.continuousDamage['烈火焚舟焚烧'];
  assert.equal(enhanced.rate, 270);
  assert.equal(enhanced.expiresRound, 1);
  assert.equal(adjacent.expiresRound, 2, '相邻敌军已行动，强化火顺延至下次行动');
  assert.equal(target.Arms, 10000 - 2 * first.damage, '立即引发两次剩余燃烧');
  assert.equal(target.Morale, 90);
  assert.equal(neighbor.Morale, 90, '相邻敌军士气降低');
  assert.equal(source.Morale, 100, '友军士气不受影响');

  target.LastActionRound = 1;
  target.triggerContinuousDamage(false, true);
  const after = 10000 - 2 * first.damage - enhanced.damage;
  assert.equal(target.Arms, after, '强化火本回合在目标行动时扣兵');
  assert.equal(target.State.continuousDamage['烈火焚舟焚烧'], undefined, '烈火末跳后立即消失');
  assert.equal(neighbor.Arms, 10000);
  battle.Round = 2;
  target.triggerContinuousDamage();
  neighbor.triggerContinuousDamage();
  assert.equal(neighbor.Arms, 10000, '回合开始时不扣兵');
  target.LastActionRound = 2;
  target.clearStateRounds();
  assert.equal(target.State.continuousDamage['烈火焚舟焚烧'], undefined);
  target.triggerContinuousDamage(false, true);
  assert.equal(target.Arms, after, '过期前后都不能多结算一跳');
  neighbor.LastActionRound = 2;
  neighbor.triggerContinuousDamage(false, true);
  assert.equal(neighbor.Arms, 10000 - adjacent.damage);
  assert.equal(neighbor.State.continuousDamage['烈火焚舟焚烧'], undefined);
  assert.ok(battle.Record.Records.some(r => r.hero1 === neighbor && r.hero2 === source &&
    r.msg.includes('【烈火焚舟】的燃烧效果消失了')));

  source.Attrs.int = 170;
  skill.callskill(source, target);
  const next = target.State.continuousDamage['烈火焚舟燃烧'];
  checkRate(next, 271.5);
  assert.equal(next.expiresRound, 4);
  battle.Round = 3;
  target.LastActionRound = 3;
  target.triggerContinuousDamage(false, true);
  assert.equal(target.Arms, after - next.damage);
  target.triggerContinuousDamage(false, true);
  assert.equal(target.Arms, after - next.damage, '同一行动重复检查不能多扣一跳');
  assert.equal(target.State.continuousDamage['烈火焚舟燃烧'], next, '普通火第一跳后仍有一次');
  skill.callskill(source, target);
  assert.equal(target.Arms, after - 2 * next.damage, '本回合的一跳已结算，只能引爆剩余的一次');
  checkRate(target.State.continuousDamage['烈火焚舟焚烧'], 473.4);

  function lineUp() {
    const team = new Setup({
      blue: { morale: 128, fourCampLevels, heros: [{ ...hero(1027), equipskill: [1072],
        treasure: { id: 'yuanrong', xianzhen: 6, wuwei: 6, forge: 'xuanfeng', forgeValue: 20 } }] },
      red: { morale: 120, fourCampLevels, heros: [hero(1015), { ...hero(1050), cavalryType: 'elephant' }, hero(1012)] }
    }, { strictErrors: true });
    const [owner] = team.BlueTeam.hero;
    const [rear, middle, front] = team.RedTeam.hero;
    return { team, owner, rear, middle, front, fire: owner.Skills[1071] };
  }

  // 行动开始时的钩子先于自然扣兵执行，进入行动并不代表本回合的火已经结算。
  {
    const { owner, front, fire } = lineUp();
    fire.callskill(owner, front);
    const old = front.State.continuousDamage['烈火焚舟燃烧'];
    front.LastActionRound = 1;
    fire.callskill(owner, front);
    assert.equal(front.Arms, 10000 - 2 * old.damage);
    front.triggerContinuousDamage(false, true);
    assert.equal(front.Arms, 10000 - 2 * old.damage, '新火顺延至下次行动');
  }

  // 普攻后的真实追击入口，低士气也应保证发动。谋略低于 80 时仍按同一公式。
  {
    const { owner, front, team } = lineUp();
    owner.Morale = 50;
    owner.Attrs.int = 60;
    owner.Storage.yuanrongBurstUsed = true;
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    withBattleRuntime(() => 0.999, null, () => owner.callPursuitSkill(front));
    checkRate(front.State.continuousDamage['烈火焚舟燃烧'], 123);
    assert.ok(team.Record.Records.some(r => r.msg.includes('【烈火焚舟】发动率为100%')));
    owner.callPursuitSkill(front);
    checkRate(front.State.continuousDamage['烈火焚舟焚烧'], 224.8);
  }

  // 两次扣兵都读同一份旧火。其间改变谋略、兵力和单骑减伤，只让新火读取最新谋略。
  {
    const { owner, front, middle, rear, fire } = lineUp();
    owner.Attrs.int = 220.8;
    fire.callskill(owner, front);
    const key = '烈火焚舟燃烧';
    const old = front.State.continuousDamage[key];
    checkRate(old, 340.08);
    const events = [];
    front.addHook('实际受伤后', '引爆旧火', damage => {
      assert.equal(front.State.continuousDamage[key], old);
      assert.equal(damage, old.damage);
      events.push('扣兵');
      if (events.length === 1) {
        owner.Attrs.int = 175.25;
        owner.Arms = 6500;
        owner.addState('allDamageSub', 50, 1, __SKILLS__.find(s => s.id === 1109), front);
        assert.equal(owner.getState('allDamageSub', 1), 50);
      }
    }, fire, owner);
    for (const unit of [middle, front]) {
      unit.addHook('被施加持续伤害时', '验证降士气与新火顺序', (_skill, _source, _damage, info) => {
        assert.equal(front.State.continuousDamage[key], undefined);
        assert.deepEqual([front.Morale, middle.Morale, rear.Morale], [110, 110, 120]);
        checkRate(info, 485.265);
        events.push('挂火');
      }, fire, owner);
    }
    fire.callskill(owner, front);
    assert.deepEqual(events, ['扣兵', '扣兵', '挂火', '挂火']);
    assert.equal(front.Arms, 10000 - old.damage * 2);
    assert.equal(front.State.continuousDamage['烈火焚舟焚烧'].expiresRound, 1);
    assert.equal(middle.State.continuousDamage['烈火焚舟焚烧'].expiresRound, 1);
  }

  // 第一回合曹操先结算末跳，木鹿在第二回合黄盖之前结算末跳。
  {
    const { team, owner, rear, middle, front, fire } = lineUp();
    owner.callPassiveSkill();
    owner.Storage.yuanrongBurstUsed = true;
    owner.Attrs.int = 260;
    middle.LastActionRound = 1;
    fire.callskill(owner, front);
    fire.callskill(owner, front);
    front.LastActionRound = 1;
    front.triggerContinuousDamage(false, true);
    team.Round = 2;
    middle.LastActionRound = 2;
    const old = middle.State.continuousDamage['烈火焚舟焚烧'];
    middle.triggerContinuousDamage(false, true);
    const middleArms = middle.Arms;
    assert.equal(middle.State.continuousDamage['烈火焚舟焚烧'], undefined);

    // 只对齐两次普攻后的实战兵力，不假定普攻或燃烧的伤害公式。
    owner.Attrs.int = 130;
    owner.Arms = 5903;
    front.Morale = middle.Morale = 100;
    front.Arms = 370;
    front.Storage.evadeNextDamage = true;
    owner.basicAttack(front);
    assert.equal(front.Arms, 370, '首记普攻被规避');
    assert.ok(front.State.continuousDamage['烈火焚舟燃烧'], '上一回合已结算的强化火不拦截新火');
    front.Arms = 157;
    owner.Arms = 5843;
    owner.registerYuanrongBasicAttack();
    owner.callPursuitSkill(front);
    assert.equal(front.Arms, 0);
    assert.equal(team.Over, false);
    assert.deepEqual(Object.keys(front.State.continuousDamage), [], '阵亡者不再挂火');
    assert.deepEqual([rear.Morale, middle.Morale, front.Morale], [120, 90, 100], '只有原相邻且存活的木鹿降士气');
    assert.deepEqual(Object.keys(rear.State.continuousDamage), [], '曹彰不能因前锋阵亡而补入');
    const spread = middle.State.continuousDamage['烈火焚舟焚烧'];
    assert.ok(spread.damage < old.damage, '旧火末跳已消失，较弱的新火仍能生效');
    assert.equal(spread.ignoreEvasion, true);
    assert.equal(spread.expiresRound, 3);
    assert.equal(middle.Arms, middleArms, '木鹿已行动，本回合不能再扣兵');
    team.Round = 3;
    middle.LastActionRound = 3;
    middle.triggerContinuousDamage(false, true);
    assert.equal(middle.Arms, middleArms - spread.damage);
  }

  for (const killRear of [false, true]) {
    const { team, owner, rear, middle, front, fire } = lineUp();
    const victim = killRear ? rear : middle;
    victim.Arms = 1;
    fire.callskill(owner, victim);
    fire.callskill(owner, victim);
    assert.equal(victim.Arms, 0);
    assert.equal(team.Over, killRear);
    const affected = [rear, middle, front].filter(h => h.State.continuousDamage['烈火焚舟焚烧']);
    assert.deepEqual(affected.map(h => h.Name), killRear ? [] : ['曹彰', '曹操'],
      '大营阵亡即终止，中军阵亡仍覆盖两侧存活者');
    assert.deepEqual([rear.Morale, middle.Morale, front.Morale], killRear ? [120, 120, 120] : [110, 120, 110]);
  }
  console.log = originalLog;
  console.log('黄盖固定追击、两段成长、旧火快照、先降士气后挂火、跨回合与阵亡扩散验证通过');
} finally {
  console.log = originalLog;
  Math.random = originalRandom;
  await vite.close();
}
