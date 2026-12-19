import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { armyTypesForHero, withArmyChoice } = await vite.ssrLoadModule('/src/battle/armys.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { validateBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const { calcRecoverAtRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const hero = regularHeroes.find(h => h.name === '特性诸葛亮');
    assert.deepEqual([hero.id, hero.army, hero.limit, hero.cost, hero.star, hero.camp], [1330, 2, 2, 30, 5, 1]);
    assert(isPortraitCard(hero.id) && existsSync(new URL('./public/assets/card/1330.png', import.meta.url)));
    const conversions = armyTypesForHero(hero).filter(t => t.army === 3);
    assert.deepEqual(conversions.map(t => t.id), ['fulong']);
    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    const team = ids => ({ morale: 100, generalPlatformLevel: 0,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 },
        heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })) });
    const blue = team([1330, 1328, 1329]);
    const red = team([1003, 1039, 1016]);
    console.log = () => {};
    const battle = new Setup({ blue, red });
    const [zhuge, ally, cleared] = battle.BlueTeam.hero;
    const skill = zhuge.Skills[zhuge.Skill];
    assert.deepEqual([skill.name, skill.type, skill.rate, skill.limit], ['诸葛锦囊', 2, 40, 2]);
    const round = n => {
        battle.Round = n;
        for (const h of battle.BlueTeam.hero) h.callHook('速度排序前');
        battle.sortBattleHerosBySpd();
        return battle.SortSpdHeros[0];
    };
    zhuge.Attrs.spd = 1;
    zhuge.Attrs.int = 80;
    for (const h of battle.BlueTeam.hero) { h.Arms = 7000; h.HurtArms = 3000; }
    assert.equal(skill.callskill(zhuge, 0), false);
    assert.notEqual(round(1), zhuge);
    assert(skill.callskill(zhuge, 100));
    assert.notEqual(battle.SortSpdHeros[0], zhuge);
    const buffs = h => ['beAttackDamageSub', 'beInteDamageSub', 'attackDamageAdd', 'inteDamageAdd']
        .map(name => h.getState(name, 2));
    for (const h of battle.BlueTeam.hero) {
        assert.deepEqual(buffs(h), [35, 35, 14, 14]);
        assert.equal(h.Arms, 7000);
    }
    for (const h of battle.BlueTeam.hero) h.clearStateRounds();
    assert.equal(round(2), zhuge);
    cleared.clearActiveBuffs();
    zhuge.Attrs.int = 383;
    assert(skill.callskill(zhuge, 100));
    assert.equal(cleared.Arms, 7000);
    for (const h of [zhuge, ally]) assert.equal(h.Arms, 7000 + calcRecoverAtRate(7000, 150));
    for (const h of battle.BlueTeam.hero) h.clearStateRounds();
    assert.equal(round(3), zhuge);
    for (const h of [zhuge, ally]) {
        assert.deepEqual(buffs(h), [35, 35, 14, 14], '重复发动不能覆盖原数值');
        h.clearStateRounds();
        assert.deepEqual(buffs(h), [0, 0, 0, 0], '保持原到期时间');
    }
    assert.equal(battle.Record.Records.filter(r => /效果冲突.*诸葛锦囊/.test(r.msg)).length, 8);
    cleared.clearStateRounds();
    assert.deepEqual(buffs(cleared), [111, 111, 44, 44], '已净化者可以获得新效果');
    assert.equal(round(4), zhuge);
    cleared.clearStateRounds();
    assert.deepEqual(buffs(cleared), [0, 0, 0, 0]);
    assert.deepEqual(buffs(ally), [0, 0, 0, 0]);
    assert.notEqual(round(5), zhuge);
    blue.heros[0] = withArmyChoice(blue.heros[0], { ...conversions[0], traits: ['break', 'rear'] });
    const mounted = new Setup({ blue: validateBuild(blue), red });
    const rider = mounted.BlueTeam.hero[0];
    assert.deepEqual([rider.BisicArm, rider.CavalryType, rider.Skill], [3, 'fulong', 1365]);
    const initial = rider.Attrs.int;
    rider.callHook('速度排序前');
    assert(rider.Attrs.int > initial);
    rider.RATE_VAL[rider.Skill] = { value: 100 };
    rider.callActiveSkill();
    assert.equal(mounted.RedTeam.hero.filter(h => h.Storage.fulongQizheng?.source === rider).length, 1);
    log('特性诸葛亮、锦囊增减伤与恢复、先手时序、伏龙军联动校验通过');
} finally {
    console.log = log;
    await vite.close();
}
