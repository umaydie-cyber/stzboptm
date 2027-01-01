import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isFramedCard, getHeroPortraitId } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { skillForBattle } = await vite.ssrLoadModule('/src/battle/equippedSkillLevels.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === '蒋钦');
    assert.deepEqual([hero.id, hero.camp, hero.star, hero.cost, hero.army, hero.limit, hero.skill],
        [1342, 3, 5, 30, 1, 4, 1387]);
    assert.deepEqual(hero.attrs, { atk: 89, def: 82, int: 60, spd: 69, des: 9 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.83, def: 1.69, int: 0.96, spd: 1.11, des: 0.63 });
    assert.ok(isFramedCard(hero.id) && existsSync(`public/assets/card/${getHeroPortraitId(hero.id)}.png`));
    const main = __SKILLS__.find(s => s.id === hero.skill);
    assert.ok(main.causesAttackDamage);
    assert.deepEqual([main.name, main.level, main.type, main.rate, main.limit, main.target, main.armies, main.study],
        ['怒浪伐敌', 'A', 3, 40, 0, 1, [1], false]);

    class Setup extends BattleManger {
        startBattle() { this.Round = -1; }
        exitBattle() {}
    }
    function setup(equipskill = [], treasure = null) {
        const fourCampLevels = { iron: 0, strategy: 0, swift: 0, martial: 0 };
        const battle = new Setup({
            blue: { morale: 100, fourCampLevels, heros: [{ ...createHeroConfig(hero.id), equipskill, treasure }] },
            red: { morale: 100, fourCampLevels, heros: [createHeroConfig(1016), createHeroConfig(1039)] }
        }, { strictErrors: true });
        const [owner] = battle.BlueTeam.hero;
        const [other, target] = battle.RedTeam.hero;
        owner.callPassiveSkill();
        battle.Round = 1;
        const hits = [];
        owner.addHook('造成伤害后', '核对伤害', (_, victim, info, skill) => {
            hits.push([victim.Id, skill?.id, info.type, info.rate]);
        }, main, owner);
        // 整数概率判定先洗牌 99 次。保持原序后指定抽取位置，核实实际发动率上下界。
        function checkRate(rate) {
            for (const roll of [rate, rate - 1]) {
                let draws = 0;
                const before = hits.length;
                withBattleRuntime(() => ++draws === 100 ? (roll + 0.5) / 100 : 0.999, null,
                    () => owner.callPursuitSkill(target));
                assert.equal(hits.length - before, Number(roll < rate), `发动率 ${rate}%，抽取位置 ${roll}`);
            }
        }
        return { battle, owner, target, other, hits, checkRate };
    }

    withBattleRuntime(() => 0, null, () => {
        const { battle, owner, target, hits, checkRate } = setup([1072]);
        withBattleRuntime(() => 0.999, null, () => owner.basicAttack(target));
        owner.basicAttack(target);
        assert.deepEqual(hits, [[1039, undefined, 1, 100], [1039, undefined, 1, 100], [1039, main.id, 1, 240]]);
        const modifiers = battle.Record.Records.filter(r => r.damageModifiers).at(-1).damageModifiers.entries;
        assert.equal(modifiers.find(e => e.name === '势无虚动')?.value, 80);
        assert.equal(owner.Storage.shiwuStacks, 0);
        assert.ok(battle.Stats.blue[`${owner.Index}:${main.id}`].damage > 0);
        checkRate(50);
        owner.callHook('回合结束时');
        battle.Round++;
        owner.callHook('回合开始时');
        owner.clearStateRounds();
        checkRate(60);

        const fresh = setup();
        fresh.owner.Skills[main.id] = skillForBattle(main, 1);
        fresh.checkRate(40);
        assert.deepEqual(fresh.hits, [[1039, main.id, 1, 120]]);
        fresh.owner.Morale = 70;
        fresh.checkRate(fresh.owner.getRealSkillRate(40) + 10);
        fresh.owner.Morale = 100;
        for (const rate of [60, 70, 80, 90]) fresh.checkRate(rate);
        withBattleRuntime(() => 0.999, null, () => fresh.owner.callPursuitSkill(fresh.target));
        assert.equal(fresh.hits.length, 7, '成功六次后发动率可达100%，不受旧版三层限制');

        const missed = setup();
        missed.target.Storage.evadeNextDamage = true;
        missed.owner.callPursuitSkill(missed.target);
        assert.equal(missed.hits.length, 0);
        missed.checkRate(50); // 追击被规避仍算成功发动。

        // 固定随机值 0 让迸发选取敌方大营，首次追击分别打敌方前锋和大营。
        for (const sameTarget of [false, true]) {
            const burst = setup([], { id: 'yuanrong', xianzhen: 6, wuwei: 6, forge: 'benxi', forgeValue: 6 });
            const first = sameTarget ? burst.other : burst.target;
            burst.owner.callPursuitSkill(first);
            assert.deepEqual(burst.hits.map(h => h[0]), [first.Id, burst.other.Id]);
            assert.equal(burst.owner.RATE_VAL[main.id].value, 20, '迸发选中同人或不同人都应累计两次');
            burst.checkRate(66);
            assert.ok(burst.battle.Record.Records.some(r => /发动率为66%.*元戎·奔袭\+6%.*自身累计\+20/.test(r.msg)));
        }

        const repeat = setup([1052]);
        repeat.owner.callCommandSkill();
        for (let i = 0; i < 15; i++) repeat.target.callHook('造成伤害后', repeat.target, repeat.owner, { type: 1 }, null, 1);
        repeat.battle.Round++;
        repeat.owner.callHook('回合开始时');
        repeat.owner.callPursuitSkill(repeat.target);
        assert.equal(repeat.hits.length, 2, '正始之变会让追击再次发动');
        repeat.battle.Round++;
        repeat.checkRate(60);
    });
    assert.equal(main.rate, 40);
    console.log('五星蒋钦、怒浪伐敌的普攻追击、发动率叠加与隔离、势无虚动和元戎联动验证通过');
} finally {
    await vite.close();
}
