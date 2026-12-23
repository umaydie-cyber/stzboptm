import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { regularHeroes } = await vite.ssrLoadModule('/src/battle/heros.js');
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const hero = regularHeroes.find(h => h.id === 1030);
  const skill = __SKILLS__.find(s => s.id === hero.skill);
  assert.equal(hero.star, 5);
  assert.equal(hero.limit, 3);
  const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
  const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
  class Setup extends BattleManger {
    startBattle() { this.Round = -1; }
    exitBattle() {}
  }
  const team = ids => ({ heros: ids.map(id => createHeroConfig(id)), morale: 100 });
  const blue = team([1030, 1024, 1029]);
  blue.heros[0].equipskill = [1082, 0];
  const battle = new Setup({ blue, red: team([1018, 1004, 1019]) });
  const [self, middle, front] = battle.BlueTeam.hero;
  const target = battle.RedTeam.hero[2];
  self.callPassiveSkill();
  battle.Round = 1;
  Object.assign(self.Attrs, { atk: 85, def: 88 });
  const stacks = () => [self.Storage.madaiAttackStacks ?? 0, self.Storage.madaiDefenseStacks ?? 0];
  self.callHook('普通攻击后', target);
  for (const type of [2, 3]) self.callHook('战法成功发动后', { type });
  assert.deepEqual(stacks(), [0, 0], '马岱自身普攻、主动、追击均不叠层');
  middle.callHook('战法成功发动后', { type: 2 });
  front.callHook('普通攻击后', target);
  front.callHook('战法成功发动后', { type: 3 });
  assert.deepEqual(stacks(), [3, 3]);
  for (let i = 0; i < 3; i++) middle.callHook('普通攻击后', target);
  assert.deepEqual(stacks(), [5, 5]);
  const bonus = info => info.damageModifiers.entries.find(e => e.name === skill.name)?.value ?? 0;
  const incoming = { type: 2 };
  getDamageAddition(target, self, incoming);
  assert.equal(bonus(incoming), -105);

  const hits = [];
  for (const enemy of battle.RedTeam.hero) {
    enemy.beHurt = (source, info, from) => {
      getDamageAddition(source, enemy, info, from);
      hits.push([info.isSplitAttack ? '分兵' : info.isBasicAttack ? '普攻' : '额外攻击', bonus(info)]);
    };
  }
  const random = Math.random;
  try {
    Math.random = () => 0;
    self.callHook('行动时');
    self.callAttack();
  } finally {
    Math.random = random;
  }
  assert.deepEqual(hits, [['额外攻击', 0], ['普攻', 180], ['分兵', 0], ['普攻', 0], ['分兵', 0]]);
  assert.deepEqual(stacks(), [0, 5], '首刀消耗全部增伤，减伤独立保留');
  front.callHook('普通攻击后', target);
  assert.deepEqual(stacks(), [1, 5]);
  console.log('奉令护蜀友军叠层、属性成长、连击与分兵验证通过');
} finally {
  await vite.close();
}
