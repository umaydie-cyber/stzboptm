import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const make = (index, camp, treasure = null) => ({
    Index: index, BattleCamp: camp, Name: `${camp}-${index}`, Treasure: treasure,
    State: {}, Storage: {}, getDamageStateValue: () => 0
  });
  const blue = [1, 2, 3].map(index => make(index, 'blue'));
  const red = [6, 5, 4].map(index => make(index, 'red'));
  const manager = { Round: 1, BlueTeam: { hero: blue }, RedTeam: { hero: red } };
  for (const hero of [...blue, ...red]) hero.Manger = manager;
  blue[0].Treasure = { id: 'tongsu', xiaorui: 6, kangli: 6 };
  blue[0].Skill = 1071;
  for (const [skill, expected] of [[{ id: 1071, type: 3 }, 6], [{ id: 1372, type: 2 }, 0]]) {
    const damage = { type: 1 };
    getDamageAddition(blue[0], red[2], damage, skill);
    assert.equal(damage.damageModifiers.entries.find(entry => entry.name === '彤素·亢厉')?.value ?? 0, expected);
  }
  for (const [target, expected] of [[red[2], 9], [red[1], 12], [red[0], 15]]) {
    const info = { type: 1 };
    getDamageAddition(blue[0], target, info, null);
    assert.equal(info.damageModifiers.entries.find(entry => entry.name === '彤素·奇袭')?.value, expected);
  }
  red[0].Treasure = { id: 'tongsu', xiaorui: 6, kangli: 6 };
  const info = { type: 1 };
  getDamageAddition(red[0], blue[0], info, null);
  assert.equal(info.damageModifiers.entries.find(entry => entry.name === '彤素·奇袭')?.value, 15);
  manager.BattleHeros = [...blue, ...red];
  red[2].Arms = 0;
  const dot = { type: 3 };
  getDamageAddition(red[0], blue[0], dot, { id: 1372, type: 2 });
  assert.equal(dot.damageModifiers.entries.find(entry => entry.name === '彤素·奇袭')?.value, 12);
  blue[2].BowTraits = ['direct'];
  const fire = { type: 4 };
  getDamageAddition(blue[2], red[1], fire, { id: 1071, type: 3 });
  assert.equal(fire.damageModifiers.entries.find(entry => entry.name === '弓兵·直射')?.value, 10);
  console.log('Verified 彤素·奇袭 distance bonuses: 9%, 12%, 15% and reverse 15%');
} finally {
  await vite.close();
}
