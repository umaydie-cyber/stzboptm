import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const { log } = console;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__, BIRUI_ZHIQI_ID } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { skillForBattle } = await vite.ssrLoadModule('/src/battle/equippedSkillLevels.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === 'XP姜维');
    const skill = id => __SKILLS__.find(s => s.id === id);
    const main = skill(hero.skill);
    assert.deepEqual([hero.star, hero.camp, hero.army, hero.cost, hero.limit], [5, 1, 3, 30, 2]);
    assert.deepEqual(hero.attrs, { atk: 82, def: 84, int: 89, spd: 84, des: 4 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.66, def: 1.45, int: 1.97, spd: 1.25, des: 0.45 });
    assert.ok(isPortraitCard(hero.id) && existsSync(`public/assets/card/${hero.id}.png`));
    assert.deepEqual([main.name, main.level, main.type, main.limit, main.rate, main.target_type, main.target, main.armies, main.study],
        ['九伐中原', 'A', 4, 5, '--', 'enemy', 2, [1, 2, 3], false]);
    assert.ok(main.causesAttackDamage && main.causesStrategyDamage);
    assert.equal(skill(BIRUI_ZHIQI_ID).name, '避锐治气');
    assert.equal(__SKILLS__.filter(s => s.id === main.id).length, 1);

    console.log = () => {};
    class Setup extends BattleManger {
        startBattle() { this.Round = -1; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        morale: 100, heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })),
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(equipped = [1333, 0], level = 10) {
        const blue = team(hero.id, 1028, 1009);
        blue.heros[0].equipskill = equipped;
        const battle = new Setup({ blue, red: team(1016, 1039, 1040) });
        const [owner, ally] = battle.BlueTeam.hero;
        const enemies = battle.RedTeam.hero;
        const hits = [];
        for (const enemy of enemies) {
            enemy.beHurt = (source, info, from) => {
                if (from.id === main.id) hits.push({ enemy, ...info });
            };
        }
        owner.Skills[main.id] = skillForBattle(main, level);
        owner.callPassiveSkill();
        const start = (round, intelligence) => {
            battle.Round = round;
            owner.Attrs.int = intelligence;
            owner.callHook('回合开始时');
        };
        const cast = () => owner.callHook('战法成功发动后', skill(1333));
        return { battle, owner, ally, enemies, hits, start, cast };
    }

    // 两段各自共用一次群攻效果，目标相同。谋略低于80也按给定线性公式。
    for (const [level, int, attack, strategy, bonus] of [
        [1, 80, 45, 45, 2.5], [10, 60, 90, 71, 4.5], [10, 80, 90, 90, 5],
        [10, 200, 90, 204, 8], [10, 235.68, 90, 237.9, 8.89]
    ]) {
        const { owner, start, cast, hits } = setup([1333, 0], level);
        start(1, int);
        cast();
        assert.equal(owner.Storage.jiufaZhongyuanBonus, bonus);
        assert.deepEqual(hits.map(h => [h.type, h.rate]), [[1, attack], [1, attack], [2, strategy], [2, strategy]]);
        assert.notEqual(hits[0].enemy, hits[1].enemy);
        assert.equal(hits[0].enemy, hits[2].enemy);
        assert.equal(hits[1].enemy, hits[3].enemy);
        assert.equal(hits[0].attackGroup, hits[1].attackGroup);
        assert.equal(hits[2].attackGroup, hits[3].attackGroup);
        assert.notEqual(hits[0].attackGroup, hits[2].attackGroup);
    }

    // 旧层不随谋略变化；追加攻击按触发时谋略。九次限制不影响后续叠层。
    {
        const { owner, ally, enemies, hits, start, cast, battle } = setup();
        start(0, 80);
        assert.equal(owner.Storage.jiufaZhongyuanBonus, undefined);
        start(1, 80);
        start(1, 200);
        assert.equal(owner.Storage.jiufaZhongyuanBonus, 5);
        for (const id of [BIRUI_ZHIQI_ID, 1043, main.id]) owner.callHook('战法成功发动后', skill(id));
        ally.callHook('战法成功发动后', skill(1333));
        assert.equal(hits.length, 0);
        cast();
        assert.equal(hits[2].rate, 204);
        start(2, 200);
        assert.equal(owner.Storage.jiufaZhongyuanBonus, 13);
        for (let n = 0; n < 10; n++) cast();
        start(3, 120);
        cast();
        assert.equal(hits.length, 9 * 4);
        assert.equal(battle.Record.Records.filter(r => r.msg?.includes('触发【九伐中原】')).length, 9);
        assert.equal(owner.Storage.jiufaZhongyuanBonus, 19);
        for (const type of [1, 2, 3, 4]) {
            const info = { type };
            getDamageAddition(owner, enemies[0], info, main);
            assert.equal(info.damageModifiers.total, 19);
        }
    }

    // 独立的所有伤害加成与同为被动的深谋远虑加算，指挥快照在结算时也只能算一次。
    {
        const { owner, enemies: [target], start } = setup([1032, 1333]);
        start(1, 200);
        const strategy = { type: 2 };
        getDamageAddition(owner, target, strategy, main);
        assert.equal(strategy.damageModifiers.total, 8 + 22);
        const info = { type: 4, commandSnapshot: true, troopBaseDamage: 0, strategyDamageBeforeModifiers: 100 };
        getDamageAddition(owner, target, info, skill(1001));
        assert.equal(info.damageModifiers.total, 0);
        start(2, 80);
        const result = target.resolveCommandDamageSnapshot(owner, info, []);
        assert.equal(result.damage, 100 + 33 + 13);
        assert.equal(result.damageModifiers.entries.filter(e => e.name === main.name).length, 1);
    }

    // 主动发动失败、开始准备均不触发。完成准备后只触发一次。
    {
        const { owner, hits, start } = setup([1026, 0]);
        start(1, 80);
        owner.getRealSkillRate = () => 0;
        owner.callActiveSkill();
        assert.equal(hits.length, 0);
        owner.getRealSkillRate = () => 100;
        start(2, 80);
        owner.callActiveSkill();
        assert.equal(hits.length, 0);
        start(3, 80);
        owner.callActiveSkill();
        assert.equal(hits.length, 4);
    }
    // 刘禅让第一个主动再次发动，两项携带战法共计三次，不能递归复制。
    {
        const { owner, ally, hits, start } = setup([1333, 1121]);
        ally.getRealSkillRate = owner.getRealSkillRate = () => 100;
        ally.callCommandSkill();
        start(1, 80);
        owner.callActiveSkill();
        assert.equal(hits.length, 12);
    }
    {
        const { owner, enemies, start, cast, hits } = setup();
        start(1, 80);
        enemies[0].Arms = enemies[1].Arms = 0;
        cast();
        assert.deepEqual(hits.map(h => h.type), [1, 2]);
        enemies[2].beHurt = (_, info) => { hits.push(info); enemies[2].Arms = 0; };
        cast();
        assert.equal(hits.length, 3);
        owner.Arms = 0;
        enemies[2].Arms = 1000;
        start(2, 200);
        cast();
        assert.equal(owner.Storage.jiufaZhongyuanBonus, 5);
        assert.equal(hits.length, 3);
    }
    log('XP姜维与九伐中原的属性、群攻、谋略倍率、逐层加算、准备和再次发动、独立九次上限验证通过');
} finally {
    console.log = log;
    await vite.close();
}
