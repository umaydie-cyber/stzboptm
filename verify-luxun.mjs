import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { armyTypesForHero, withArmyChoice } = await vite.ssrLoadModule('/src/battle/armys.js');
    const choices = armyTypesForHero(__HEROS__.find(hero => hero.id === 1013));
    assert.deepEqual(choices.map(type => type.id).sort(), ['basic', 'longbow', 'pike']);
    const manager = { Round: 2, Over: false, Record: { Records: [], pushRecord() {}, pushActionRecord() {} }, addStat() {} };
    const unit = (id, camp = 'red', type = 'basic') => new BattleHero(withArmyChoice({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, choices.find(choice => choice.id === type)), camp, manager, 100);
    const source = unit(1013, 'blue', 'longbow');
    assert.deepEqual([source.BisicArm, source.BasicLimit, source.State.firstAction.rounds], [1, 3, 2]);
    assert.equal(unit(1013, 'blue', 'pike').InfantryType, 'pike');
    manager.BlueTeam = { hero: [source] };
    const skill = source.Skills[source.Skill];
    assert.equal(skill.rate, 45);

    function check(level, intelligence, burn, expected, fire) {
        const enemies = [unit(1009), unit(1016)];
        manager.RedTeam = { hero: enemies };
        if (typeof burn === 'function') burn(enemies);
        source.Attrs.int = intelligence;
        let resolve;
        source.addReadySkill = (_, rounds, callback) => {
            assert.equal(rounds, 1);
            resolve = callback;
        };
        const hits = [];
        for (const enemy of enemies) {
            enemy.beHurt = (_, info) => {
                hits.push(info.rate);
                enemies[0].State.continuousDamage = {};
            };
            enemy.beHurtByNum = (_, info) => hits.push(info.rate);
        }
        const cast = { ...skill, battleLevel: level };
        assert.equal(cast.callskill(source, 100), true);
        if (typeof burn === 'string') enemies[0].State.continuousDamage[burn] = { expiresRound: 3 };
        resolve();
        assert.deepEqual(hits, [expected, expected]);
        const hooks = enemies[0].HOOKS.ON_HURT;
        Object.values(hooks)[0].call();
        assert.deepEqual(hits, [expected, expected, fire]);
        assert.equal(Object.keys(hooks).length, 0);
    }
    check(10, 80, null, 111, 221);
    check(10, 80, '燃烧', 169, 221);
    check(10, 180, '疲兵沮意燃烧', 264, 466);
    check(1, 80, '恐慌', 55.5, 110.5);
    check(1, 80, '指挥·燃烧', 84.5, 110.5);

    // 烈火焚舟引爆后仅剩强化焚烧，末跳结算后不再为火势风威提供增伤。
    const huanggai = unit(1027, 'blue');
    huanggai.Attrs.int = 80;
    manager.BlueTeam = { hero: [source, huanggai] };
    for (const stage of ['强化', '末跳后', '清理后']) {
        manager.Round = 2;
        check(10, 80, enemies => {
            const fire = huanggai.Skills[huanggai.Skill];
            fire.callskill(huanggai, enemies[0]);
            fire.callskill(huanggai, enemies[0]);
            for (const enemy of enemies) {
                assert.deepEqual(Object.keys(enemy.State.continuousDamage), ['烈火焚舟焚烧']);
                if (stage === '强化') continue;
                enemy.LastActionRound = 2;
                enemy.triggerContinuousDamage(false, true);
                assert.equal(enemy.State.continuousDamage['烈火焚舟焚烧'], undefined);
            }
            if (stage === '强化') return;
            manager.Round = 3;
            for (const enemy of enemies) {
                enemy.triggerContinuousDamage();
                if (stage !== '清理后') continue;
                enemy.LastActionRound = 3;
                enemy.clearStateRounds();
            }
        }, stage === '强化' ? 169 : 111, 221);
    }
    manager.Round = 2;

    // 火势风威先结算全体直伤，再逐目标施加燃烧。引爆时不应重复判定。
    const chengyu = unit(1035, 'blue');
    const enemies = [unit(1009), unit(1016)];
    manager.BlueTeam = { hero: [source, chengyu] };
    manager.RedTeam = { hero: enemies };
    chengyu.Skills[chengyu.Skill].callskill(chengyu);
    let rolls = 0, heals = 0, hits = 0, burns = 0;
    chengyu.getRealSkillRate = rate => {
        assert.equal(rate, 50);
        assert.equal(hits, 2);
        return ++rolls === 1 ? 100 : 0;
    };
    chengyu.getRecoveryTargets = () => [source];
    source.revocer = () => heals++;
    source.getTarget = () => enemies;
    for (const enemy of enemies) {
        enemy.beHurt = () => hits++;
        enemy.beHurtByNum = () => burns++;
    }
    let release;
    source.addReadySkill = (_, rounds, callback) => { release = callback; };
    skill.callskill(source, 100);
    assert.equal(rolls, 0);
    release();
    assert.deepEqual([rolls, heals], [2, 1]);
    assert.equal(enemies[0].Storage.chengyuDamageTaken.round, manager.Round);
    assert.equal(enemies[1].Storage.chengyuDamageTaken, undefined);
    for (const enemy of enemies) Object.values(enemy.HOOKS.ON_HURT)[0].call();
    assert.deepEqual([rolls, heals, burns], [2, 1, 2]);
    console.log('陆逊兵种、火势风威伤害和燃烧校验通过');
} finally {
    await vite.close();
}
