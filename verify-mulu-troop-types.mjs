import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { armyTypesForHero, withArmyChoice } = await vite.ssrLoadModule('/src/battle/armys.js');
    const { armyEvaluationVariants } = await vite.ssrLoadModule('/src/battle/armyEvaluation.js');
    const { validateBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const mulu = __HEROS__.find(hero => hero.name === '木鹿大王' && !hero.landGuard);
    const ordinaryRider = __HEROS__.find(hero => hero.id === 1030);
    const skill = id => __SKILLS__.find(item => item.id === id);
    const options = armyTypesForHero(mulu);
    const elephantOption = options.find(type => type.id === 'elephant');
    const tribalOption = options.find(type => type.id === 'tribal');
    assert.deepEqual([elephantOption.army, tribalOption.army], [3, 2]);
    assert(!armyTypesForHero(ordinaryRider).some(type => ['elephant', 'tribal'].includes(type.id)));
    const variants = armyEvaluationVariants(3, { id: 'basic', traits: [] }, mulu.id);
    assert(variants.some(type => type.id === 'elephant' && type.army === 3));
    assert(variants.some(type => type.id === 'tribal' && type.army === 2));

    const { blue: build } = JSON.parse(readFileSync(new URL('./src/defaultTeams.json', import.meta.url), 'utf8'));
    const base = {
        id: mulu.id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    };
    const elephantConfig = withArmyChoice(base, elephantOption);
    const tribalConfig = withArmyChoice(elephantConfig, tribalOption);
    assert.deepEqual([tribalConfig.cavalryType, tribalConfig.infantryType], ['basic', 'tribal']);
    build.heros[0] = elephantConfig;
    assert.equal(validateBuild(build).heros[0].cavalryType, 'elephant');
    build.heros[0] = { ...elephantConfig, id: ordinaryRider.id };
    assert.throws(() => validateBuild(build), /骑兵兵种/);
    build.heros[0] = tribalConfig;
    assert.equal(validateBuild(build).heros[0].infantryType, 'tribal');
    build.heros[0] = { ...tribalConfig, id: ordinaryRider.id };
    assert.throws(() => validateBuild(build), /步兵兵种/);

    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const elephant = new BattleHero(elephantConfig, 'blue', manager, 100);
    const tribal = new BattleHero(tribalConfig, 'blue', manager, 100);
    assert.deepEqual([elephant.BisicArm, elephant.CommandImmune, tribal.BisicArm, tribal.CommandImmune], [3, true, 2, false]);
    const unit = (id, camp) => new BattleHero({ ...base, id }, camp, manager, 100);
    const ally = unit(1022, 'blue');
    const enemy = unit(1009, 'red');
    const cao = unit(1016, 'red');
    manager.BlueTeam = { hero: [ally, tribal, elephant] };
    manager.RedTeam = { hero: [enemy, cao] };
    // 百战精兵是被动战法，象兵照常获得加成，再检查指挥战法是否改变属性。
    const beforePassive = { ...elephant.Attrs };
    skill(1024).callskill(elephant);
    for (const attr of ['atk', 'def', 'int', 'spd']) {
        assert.equal(elephant.Attrs[attr], beforePassive[attr] + 32);
    }
    const attrs = { ...elephant.Attrs };
    console.log = () => {};
    Math.random = () => 0;
    for (const id of [1008, 1018, 1020, 1067, 1095, 1100]) skill(id).callskill(ally);
    skill(1028).callskill(enemy);
    skill(1021).callskill(enemy);
    skill(1023).callskill(enemy);
    skill(1044).callskill(enemy);
    assert.deepEqual(elephant.Attrs, attrs);
    assert.equal(elephant.State.attackDamageAdd.command, null);
    assert.equal(elephant.State.beAttackDamageSub.command, null);
    assert(!elephant.isActiveLimit() && !elephant.isAttackLimit());
    assert.equal(elephant.Storage.yuxi, undefined);
    assert.equal(elephant.Storage.simayanReduction, undefined);
    assert(tribal.Storage.henge);
    assert(tribal.Storage.yuxi);
    assert(!tribal.isAttackLimit(), '白衣怯战尚未结算');

    manager.Round = 1;
    tribal.callHook('行动时');
    assert(tribal.isAttackLimit());
    skill(1080).callskill(ally);
    ally.callHook('速度排序前');
    assert.equal(elephant.Storage.panzhenProtection, undefined);
    const baiyi = skill(1021);
    const active = skill(1121);
    const before = elephant.Arms;
    elephant.Storage.evadeNextDamage = true;
    elephant.beHurtByNum(enemy, { type: 2, rate: 150 }, baiyi, 1000);
    assert.equal(elephant.Arms, before);
    assert.equal(elephant.Storage.evadeNextDamage, true);
    assert.equal(elephant.applyContinuousDamage('恐慌', enemy, baiyi, 150, 2), false);
    assert.equal(elephant.applyNoRecoverUntil(3, enemy, baiyi), false);
    assert.equal(elephant.applyNoRecoverUntil(3, enemy, active), true);
    elephant.State.noRecoverUntil = 0;
    elephant.HurtArms = 1000;
    assert.equal(elephant.revocer(300, ally, '皇裔流离'), 0);
    assert.equal(elephant.revocer(300, ally, '敛众定气'), 300);

    elephant.Storage.evadeNextDamage = false;
    const receivedModifier = (type, tactic) => {
        const start = manager.Record.Records.length;
        elephant.beHurt(enemy, { type, rate: 100 }, tactic);
        return manager.Record.Records.slice(start).flatMap(record => record.damageModifiers?.entries || [])
            .find(entry => entry.name === '象兵·野性')?.value;
    };
    assert.equal(receivedModifier(1, null), -10);
    assert.equal(receivedModifier(2, active), -10);
    assert.equal(receivedModifier(4, { type: 3 }), -10);
    elephant.State.activeLimit = { rounds: 1, from: { hero: enemy, skill: active } };
    assert(elephant.isActiveLimit());

    // 象兵可以发动指挥战法并影响其他武将。
    skill(1018).callskill(elephant);
    assert(ally.State.attackDamageAdd.command);
    assert.equal(elephant.State.attackDamageAdd.command, null);
    manager.Round = -1;
    elephant.callPassiveSkill();
    tribal.callPassiveSkill();
    assert.equal(elephant.State.splitAttack.rate, 60);
    assert.equal(tribal.State.splitAttack.rate, 60);
    const campTeam = { hero: [elephant, tribal, ally] };
    tribal.SkillsOrder.push(1078);
    BattleManger.prototype.applyCampBonus.call(BattleManger.prototype, campTeam, 10);
    assert.deepEqual(campTeam.campBonus.affectedHeroes, [elephant]);

    // 冯嫽选中象兵时，敌方效果被免疫，回合末的独立恢复仍会结算。
    manager.Round = 1;
    const feng = unit(1023, 'red');
    const otherEnemy = unit(1009, 'blue');
    const enemyElephant = new BattleHero(elephantConfig, 'blue', manager, 100);
    const friendlyElephant = new BattleHero(elephantConfig, 'red', manager, 100);
    manager.BlueTeam = { hero: [enemyElephant, otherEnemy] };
    manager.RedTeam = { hero: [feng, friendlyElephant] };
    const jinche = skill(1050);
    const immunity = '因【象兵·野性】不受指挥战法【锦车持节】影响';
    const start = manager.Record.Records.length;
    const originalLimit = enemyElephant.Limit;
    feng.Arms -= 1000;
    feng.HurtArms = 1000;
    jinche.callskill(feng);
    feng.callHook('回合开始时');
    assert(manager.Record.Records.slice(start).some(record => record.hero1 === enemyElephant && record.msg === immunity));
    assert(!manager.Record.Records.slice(start).some(record => record.hero2 === enemyElephant && record.msg === '本回合陷入负面状态'));
    assert.equal(enemyElephant.State.attackDamageSub.command, null);
    assert.equal(enemyElephant.State.inteDamageSub.command, null);
    assert.equal(enemyElephant.State.rage.rounds, 0);
    assert.equal(enemyElephant.Limit, originalLimit);
    assert.equal(otherEnemy.State.attackDamageSub.command, null);
    feng.callHook('回合结束时');
    assert(feng.Arms > 9000);

    manager.Round = 2;
    friendlyElephant.Arms = 8000;
    friendlyElephant.HurtArms = 2000;
    feng.Arms = 9000;
    feng.HurtArms = 1000;
    const healStart = manager.Record.Records.length;
    feng.callHook('回合开始时');
    feng.callHook('回合结束时');
    assert.equal(friendlyElephant.Arms, 8000);
    assert.equal(feng.Arms, 9000);
    assert(manager.Record.Records.slice(healStart).some(record => record.hero1 === friendlyElephant && record.msg === immunity));

    const otherCommand = skill(1079);
    const targetStart = manager.Record.Records.length;
    assert.deepEqual(feng.getTarget(5, 1), [enemyElephant]);
    const unselectedEnemy = unit(1016, 'blue');
    manager.BlueTeam.hero.push(unselectedEnemy);
    otherCommand.callskill(feng);
    enemyElephant.callHook('行动前');
    otherEnemy.callHook('行动前');
    unselectedEnemy.callHook('行动前');
    assert(!enemyElephant.isAttackLimit());
    assert(otherEnemy.isAttackLimit());
    assert(!unselectedEnemy.isAttackLimit());
    assert(manager.Record.Records.slice(targetStart).some(record =>
        record.hero1 === enemyElephant && record.msg.includes(`不受指挥战法【${otherCommand.name}】影响`)));
    originalLog('象兵与蛮兵转换、指挥免疫、野性减伤及主战法回归校验通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
