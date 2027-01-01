import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
try {
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const { getDamageAddition, clacAttackDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
  const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
  const { createRandom } = await vite.ssrLoadModule('/src/ai/random.js');
  const skill = __SKILLS__.find(item => item.name === '击势');
  assert.equal(skill.level, 'S');
  const hero = {
    Name: '测试武将', Arms: 1000, Attrs: { atk: 200 }, Storage: {}, BisicArm: 1,
    getRealSkillRate(rate) { return rate; },
    getDamageStateValue() { return 0; },
    addHook(event, _name, callback) { assert.equal(event, '行动开始时'); this.action = callback; },
    Manger: { Round: -1, Record: { pushRecord() {} } }
  };
  const target = { Name: '目标', Attrs: { def: 200 }, BisicArm: 1, Storage: {}, getDamageStateValue() { return 0; } };
  target.Manger = hero.Manger;
  skill.callskill(hero);
  let damageOnly = false;
  let defenseOnly = false;
  const rng = createRandom(1085);
  for (let round = 1; round <= 100 && !(damageOnly && defenseOnly); round++) {
    hero.Manger.Round = round;
    withBattleRuntime(rng, null, () => hero.action());
    const damage = hero.Storage.jishiDamageRound === round;
    const defense = hero.Storage.jishiIgnoreDefenseRound === round;
    damageOnly ||= damage && !defense;
    defenseOnly ||= defense && !damage;
  }
  assert.ok(damageOnly && defenseOnly, '两项效果应分别判定');
  hero.Manger.Round = 101;
  hero.Storage.jishiDamageRound = 101;
  const boosted = { type: 1 };
  getDamageAddition(hero, target, boosted);
  assert.equal(boosted.damageModifiers.entries.find(e => e.name === '击势').value, 50);
  hero.Manger.Round = 102;
  const expired = { type: 1 };
  getDamageAddition(hero, target, expired);
  assert.equal(expired.damageModifiers.entries.some(e => e.name === '击势'), false);
  const attack = () => withBattleRuntime(createRandom(1085), null, () => clacAttackDamage(hero, target, { type: 1, rate: 100 }, null));
  hero.Storage.jishiIgnoreDefenseRound = 102;
  const withIgnore = attack();
  hero.Storage.jishiIgnoreDefenseRound = undefined;
  const withoutIgnore = attack();
  assert.ok(withIgnore > withoutIgnore);

  // 用真实行动流程验证战报第3至5回合的判定顺序，单独设置士气和濒死兵力。
  const unit = (id, options = {}) => ({ id, level: 40, up: 0, arms: 10000, extraAttrsAlloc: {}, equipskill: [], ...options });
  const team = (morale, ...heros) => ({ morale, heros, fourCampLevels: { swift: 0, iron: 0, strategy: 0, martial: 0 } });
  let actionRandom = () => 0.999;
  class OrderCheck extends BattleManger {
    startBattle() {
      const [, huang, zhang] = this.BattleHeros;
      huang.callAttack = () => {
        if (this.Round === 3) huang.Skills[1071].callskill(huang, zhang);
      };
      zhang.addHook('行动前', '设置判定条件', () => {
        if (this.Round === 4) zhang.Morale = 110;
        if (this.Round === 5) zhang.Arms = 1;
        actionRandom = this.Round === 3 ? createRandom(1) : this.Round === 4 ? createRandom(5) : () => 0.999;
      }, zhang.Skills[1085], zhang);
      super.startBattle();
    }
  }
  const battle = withBattleRuntime(() => actionRandom(), null, () => new OrderCheck({
    blue: team(128, unit(1009), unit(1027)),
    red: team(120, unit(1015, {
      equipskill: [1085, 1372], skillLevels: { 1085: 8 },
      treasure: { id: 'tongsu', xiaorui: 6, kangli: 6, forge: 'yingyong', forgeValue: 9 }
    }))
  }, { strictErrors: true }));
  const [zhang] = battle.RedTeam.hero;
  const actions = [];
  for (const r of battle.Record.Records) {
    if (r.hero1 === zhang && r.msg === '行动开始') actions.push([]);
    else if (r.hero1 === zhang || r.hero2 === zhang) actions.at(-1)?.push((r.predicate ?? '') + r.msg);
  }
  assert.equal(actions.length, 5);
  function checkOrder(round, ...patterns) {
    const events = actions[round - 1];
    assert.equal(events.filter(message => /击势.*判定/.test(message)).length, 2);
    let last = -1;
    for (const pattern of patterns) {
      last = events.findIndex((message, i) => i > last && pattern.test(message));
      assert.ok(last >= 0, `第${round}回合缺少或顺序错误 ${pattern}\n${events.join('\n')}`);
    }
  }
  checkOrder(3, /无视防御判定.*73%.*成功.*53\.3%/, /攻击增伤判定.*73%.*成功.*44%/, /白衣渡江.*损失/,
    /五兵之烈.*48%/, /五兵之烈.*未发动/, /汜水关.*33%/, /汜水关.*未发动/);
  checkOrder(4, /无视防御判定.*69%.*失败/, /攻击增伤判定.*69%.*成功.*44%/, /烈火焚舟.*损失/,
    /五兵之烈.*46%/, /发动【五兵之烈】/, /额外目标.*63%.*成功/, /汜水关.*31%/);
  checkOrder(5, /无视防御判定.*69%.*失败/, /攻击增伤判定.*69%.*失败/, /烈火焚舟.*损失 1 兵力\(0\)/);
  assert.doesNotMatch(actions[4].join('\n'), /五兵之烈|汜水关|发动普通攻击/);
  assert.equal(zhang.Arms, 0);
  console.log('击势独立判定、单回合效果及白衣渡江、燃烧致死前的结算顺序验证通过');
} finally {
  await vite.close();
}
