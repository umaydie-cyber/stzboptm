import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { armyTypesForHero, withArmyChoice } = await vite.ssrLoadModule('/src/battle/armys.js');
    const { armyEvaluationVariants } = await vite.ssrLoadModule('/src/battle/armyEvaluation.js');
    const { validateBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const hero = regularHeroes.find(h => h.name === '何太后');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [4, 5, 25, 1, 3]);
    assert.ok(isPortraitCard(hero.id) && existsSync(`public/assets/card/${hero.id}.png`));
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    console.log = () => {};
    const team = ids => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 100,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    const options = armyTypesForHero(hero);
    assert.deepEqual(options.filter(t => t.army === 2).map(t => t.id), ['guard']);
    const guard = armyEvaluationVariants(hero.army, { id: 'basic', traits: [] }, hero.id)
        .find(t => t.army === 2 && t.id === 'guard' && t.traits.includes('defense') && t.traits.includes('brave'));
    assert.ok(guard);
    const blue = team([hero.id, 1009, 1026]);
    const bow = options.find(t => t.army === 1 && t.id === 'longbow');
    blue.heros[0] = withArmyChoice(withArmyChoice(blue.heros[0], { ...bow, traits: ['detour'] }), guard);
    const build = validateBuild({ ...blue, generalPlatformLevel: 0,
        heros: blue.heros.map(h => ({ ...h, equipskill: [0, 0] })) });
    const converted = new Setup({ blue: build, red: team([1016, 1020, 1022]) });
    const [empress] = converted.BlueTeam.hero;
    assert.deepEqual([empress.BisicArm, empress.InfantryType, empress.InfantryTraits, empress.BowTraits, empress.BasicLimit],
        [2, 'guard', guard.traits, [], 3]);
    empress.callCommandSkill();
    assert.ok(empress.Storage.muyiEvasion);
    const restored = withArmyChoice(build.heros[0], bow);
    assert.deepEqual([restored.bowType, restored.infantryType, restored.infantryTraits], ['longbow', 'basic', []]);
    function setup(int, before = () => {}) {
        const battle = new Setup({ blue: team([hero.id, 1009, 1026]), red: team([1016, 1020, 1022]) });
        const [he, middle, front] = battle.BlueTeam.hero;
        const [enemy, second] = battle.RedTeam.hero;
        he.Attrs.int = int;
        before(enemy, middle);
        he.callCommandSkill();
        battle.Round = 1;
        return { battle, he, middle, front, enemy, second };
    }
    for (const [index, value] of [44, 54, 64, 74, 84, 94, 104, 114, 124].entries()) {
        const { battle } = setup(100 + index * 50);
        for (const enemy of battle.RedTeam.hero) {
            assert.equal(enemy.getState('attackDamageSub', 1), value);
            assert.equal(enemy.getState('inteDamageSub', 1), value);
        }
    }
    const { battle, he, middle, front, enemy, second } = setup(200);
    function hit(target, type, extra = {}) {
        const start = battle.Record.Records.length;
        const arms = target.Arms;
        target.beHurt(enemy, { type, rate: 100, ...extra });
        const rec = battle.Record.Records.slice(start).find(r => r.damageModifiers);
        return [arms - target.Arms, rec?.damageModifiers.entries.find(e => e.name === '母仪浮梦')?.value];
    }
    assert.equal(hit(he, 1)[0], 0);
    assert.equal(hit(middle, 2)[0], 0);
    assert.ok(hit(front, 1, { ignoreEvasion: true })[0] > 0);
    assert.ok(!front.Storage.muyiEvasion);
    let success = true;
    he.getRealSkillRate = rate => {
        assert.equal(rate, 60);
        return success ? 100 : 0;
    };
    const attackGroup = {};
    const [reduced, amount] = hit(he, 1, { attackGroup });
    assert.equal(amount, -64);
    success = false;
    assert.equal(hit(middle, 1, { attackGroup })[1], -64);
    const [normal, absent] = hit(he, 1);
    assert.ok(normal > reduced && reduced > 0);
    assert.equal(absent, undefined);
    success = true;
    assert.equal(hit(middle, 2)[1], -64);
    const other = { name: '无心恋战', type: 1 };
    for (battle.Round = 1; battle.Round <= 4; battle.Round++) {
        enemy.clearStateRounds();
        second.clearStateRounds();
    }
    assert.equal(hit(he, 1)[1], -64);
    assert.equal(enemy.addState('attackDamageSub', 90, 3, other, he), undefined);
    enemy.clearStateRounds();
    assert.equal(hit(he, 1)[1], undefined);
    assert.ok(enemy.addState('attackDamageSub', 90, 3, other, he));
    assert.equal(second.getState('inteDamageSub', 1), 64);
    const prior = setup(100, (unit, ally) => {
        unit.addState('attackDamageSub', 25, 3, other, ally);
        ally.Storage.ironCampFirstDamageImmunity = true;
    });
    assert.equal(prior.enemy.getState('attackDamageSub', 1), 25);
    assert.equal(prior.enemy.getState('inteDamageSub', 1), 44);
    assert.ok(!prior.middle.Storage.muyiEvasion && prior.front.Storage.muyiEvasion);
    assert.ok(prior.battle.Record.Records.some(r => r.msg.includes('无心恋战') &&
        r.msg.includes('母仪浮梦') && r.msg.includes('本次施加无效')));
    log('何太后禁卫转换、母仪浮梦的九档谋略、首次规避、概率减伤、冲突及行动到期验证通过');
} finally {
    console.log = log;
    await vite.close();
}
