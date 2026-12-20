import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
  const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
  const skill = __SKILLS__.find(item => item.name === '合纵连横');
  assert.equal(skill.type, 1);
  assert.equal(skill.study, true);
  const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
  const makeHero = (name, camp) => Object.assign(new BattleHero({
    id: 1033, level: 41, up: 5, arms: 10000, equipskill: [], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
  }, 'blue', { Round: 0 }, 100), { Name: name, Camp: camp, Skills: { 1: { id: 1, type: 2, limit: 3 } } });
  const owner = makeHero('施术者', 1);
  const ally = makeHero('友军', 2);
  const sameCampTarget = makeHero('同阵营敌军', 2);
  const otherCampTarget = makeHero('异阵营敌军', 3);
  const manager = { Round: 2, Over: false, BlueTeam: { hero: [owner, ally] },
    Record: { pushRecord() {}, pushActionRecord() {} } };
  for (const hero of [owner, ally, sameCampTarget, otherCampTarget]) hero.Manger = manager;
  skill.callskill(owner);
  assert.equal(ally.Skills[1].limit, 4);
  assert.equal(owner.Skills[1].limit, 4);
  const damage = { type: 1 };
  getDamageAddition(ally, otherCampTarget, damage);
  assert.equal(damage.damageModifiers.entries.find(entry => entry.name === skill.name).value, 10);
  const sameDamage = { type: 2 };
  getDamageAddition(ally, sameCampTarget, sameDamage);
  assert.equal(sameDamage.damageModifiers.entries.some(entry => entry.name === skill.name), false);
  const random = Math.random;
  try {
    Math.random = () => 0;
    ally.callHook('普通攻击后', otherCampTarget);
  } finally { Math.random = random; }
  assert.equal(otherCampTarget.State.noRecoverUntil, 3);
  ally.callHook('普通攻击后', sameCampTarget);
  assert.equal(sameCampTarget.State.noRecoverUntil, undefined);
  const sameCampAllies = [makeHero('同阵营甲', 1), makeHero('同阵营乙', 1), makeHero('同阵营丙', 1)];
  manager.BlueTeam.hero = sameCampAllies;
  for (const hero of sameCampAllies) hero.Manger = manager;
  skill.callskill(sameCampAllies[0]);
  for (const hero of sameCampAllies) {
    assert.equal(hero.getState('attackDamageAdd', 1), 10);
    assert.equal(hero.Skills[1].limit, 4);
  }
  for (const first of [1078, 1018]) {
    const logs = [];
    const m = { Round: 0, Over: false, Record: { pushRecord: (_, msg) => logs.push(msg), pushActionRecord() {} } };
    const unit = (id, side, equipskill = []) => new BattleHero({
      id, level: 41, up: 5, arms: 10000, equipskill, extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, side, m, 100);
    const lu = unit(1033, 'blue');
    const ma = unit(1024, 'blue', first === 1078 ? [1078, 1018] : [1018, 1078]);
    const same = unit(1033, 'red'), other = unit(1039, 'red');
    m.BlueTeam = { hero: [lu, ma] };
    m.RedTeam = { hero: [same, other] };
    ma.Attrs.int = 300;
    ma.callCommandSkill();
    m.Round = 1;
    assert.equal(lu.Skills[1090].limit, 6);
    assert.equal(logs.filter(s => s.includes('效果冲突') && s.includes('合纵连横') && s.includes('大赏三军')).length, 4);
    for (const type of [1, 2, 3, 4]) {
      for (const target of [same, other]) {
        const info = { type, rate: 100, ignoreTroopCounter: true };
        const expected = first === 1018 ? 63 : target === same ? 0 : 10;
        assert.equal(getDamageAddition(lu, target, info, null), 1 + expected / 100);
        assert.deepEqual(info.damageModifiers.entries.map(e => e.value), expected ? [expected] : []);
      }
    }
    for (let round = 1; round <= 4; round++) {
      m.Round = round;
      lu.clearStateRounds();
    }
    assert.equal(lu.getState('attackDamageAdd', 1), first === 1078 ? 10 : 0);
  }
  console.log('合纵连横距离、阵营、围困、指挥增伤冲突及到期验证通过');
} finally {
  await vite.close();
}
