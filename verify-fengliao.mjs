import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const logs = [];
    const manager = {
        Round: 0, Over: false,
        addStat() {},
        Record: { pushRecord: (...x) => logs.push(x), pushActionRecord: (...x) => logs.push(x) },
        BlueTeam: { hero: [] }, RedTeam: { hero: [] }
    };
    const make = (id, camp) => new BattleHero({ id, level: 50, up: 0, extraAttrsAlloc: {}, equipskill: [] }, camp, manager, 100);
    const feng = make(1023, 'blue');
    const ally = make(1021, 'blue');
    const enemy = make(1016, 'red');
    manager.BlueTeam.hero.push(feng, ally);
    manager.RedTeam.hero.push(enemy);
    assert.equal(feng.Skills[1050].name, '锦车持节');
    feng.Skills[1050].callskill(feng);
    ally.Arms -= 500;
    ally.HurtArms = 500;
    manager.Round = 1;
    feng.Attrs.int = 280;
    let checkedBaseRate = null;
    const getRealSkillRate = feng.getRealSkillRate.bind(feng);
    feng.getRealSkillRate = rate => {
        checkedBaseRate = rate;
        return getRealSkillRate(rate);
    };
    Math.random = () => 0; // 判定成功，选择降伤
    feng.callHook('回合开始时');
    assert.equal(checkedBaseRate, 100);
    feng.getRealSkillRate = getRealSkillRate;
    assert.equal(enemy.getDamageStateValue('attackDamageSub'), 9999);
    assert.equal(enemy.getDamageStateValue('inteDamageSub'), 9999);
    const { clacInteDamage, clacAttackDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const strategy = { type: 2, rate: 100 };
    const attack = { type: 1, rate: 100 };
    clacInteDamage(enemy, feng, strategy, enemy.Skills[1035]);
    clacAttackDamage(enemy, feng, attack, enemy.Skills[1035]);
    assert.equal(strategy.damageModifiers.total, -90);
    assert.equal(attack.damageModifiers.total, -90);
    feng.callHook('回合结束时');
    enemy.callHook('回合结束时');
    assert.ok(ally.Arms > 9500);
    assert.equal(enemy.getDamageStateValue('attackDamageSub'), 0);
    const healed = ally.Arms;
    manager.Round = 2;
    let draws = 0;
    Math.random = () => (++draws === 201 ? 0.5 : 0); // 首次判定成功，第二次选择暴走/减距
    feng.callHook('回合开始时');
    assert.equal(enemy.Limit, 0);
    assert.equal(enemy.Skills[1035].limit, 3);
    assert.ok(enemy.isRage());
    feng.callHook('回合结束时');
    enemy.callHook('回合结束时');
    assert.equal(enemy.Limit, 2);
    assert.equal(enemy.Skills[1035].limit, 5);
    assert.equal(enemy.isRage(), false);
    assert.ok(ally.Arms >= healed);
    // 军机营洞察免疫暴走，但减距仍使大营陈到无法选中敌军。
    manager.Round = 1;
    const chen = make(1007, 'red');
    chen.Storage.strategyCampInsight = true;
    manager.RedTeam.hero = [chen, make(1026, 'red'), make(1022, 'red')];
    draws = 0;
    Math.random = () => (++draws === 101 ? 0.99 : draws === 201 ? 0.5 : 0);
    feng.callHook('回合开始时');
    assert.equal(chen.isRage(), false);
    assert.equal(chen.Skills[1011].limit, 2);
    const before = logs.length;
    assert.equal(chen.Skills[1011].callskill(chen, 100), false);
    assert.equal(logs.length, before);
    chen.callHook('回合结束时');
    assert.equal(chen.Skills[1011].limit, 4);
    const hits = [];
    feng.beHurt = (_, info) => hits.push(info.rate);
    assert.equal(chen.Skills[1011].callskill(chen, 100), true);
    assert.deepEqual(hits, [280]);
    assert.equal(feng.State.activeLimit.rounds, 1);
    feng.callHook("受伤时", enemy, { type: 1 }, null, 100);
    assert.deepEqual(hits, [280, 80]);
    console.log('Verified Feng Liao round-start effects, expiry and round-end recovery');
} finally {
    Math.random = random;
    await vite.close();
}
