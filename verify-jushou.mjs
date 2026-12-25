import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
const random = Math.random;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === '沮授');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [5, 5, 30, 2, 2]);
    assert.deepEqual(hero.attrs, { atk: 52, def: 80, int: 95, spd: 35, des: 12 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.01, def: 1.60, int: 2.33, spd: 0.44, des: 1.39 });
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
    const battle = new Setup({ blue: team([hero.id, 1009, 1026]), red: team([1016, 1020, 1022]) });
    const [source] = battle.BlueTeam.hero;
    const skill = source.Skills[hero.skill];
    assert.deepEqual([skill.name, skill.type, skill.limit, skill.target], ['缓师徐持', 1, 5, 2]);
    source.callCommandSkill();
    const selected = battle.RedTeam.hero.filter(unit =>
        Object.values(unit.HOOKS.AFTER_HURT).some(hook => hook.skill === skill));
    assert.equal(selected.length, 2);
    const [target, second] = selected;
    const original = { ...target.Attrs };
    function check(amount) {
        for (const k of ['atk', 'def', 'int', 'spd']) {
            assert.equal(target.Attrs[k], Math.round((original[k] - amount) * 100) / 100);
        }
        assert.equal(target.Attrs.des, original.des);
    }
    function event(...rolls) {
        let index = 0;
        Math.random = () => rolls[index++];
        try {
            target.callHook('实际受伤后', 1, null, source);
            assert.equal(index, rolls.length);
        } finally { Math.random = random; }
    }
    source.Attrs.int = 180;
    battle.Round = 1;
    event();
    target.LastActionRound = 1;
    battle.ActingHero = target;
    event();
    battle.ActingHero = source;
    target.callHook('实际受伤后', 0, null, source);
    check(0);
    event(0.625, 0.9);
    check(0);
    event(0.624, 0.8);
    check(20);
    event(0.7, 0.5);
    check(40);
    event(0.1, 0.2);
    check(80);
    battle.Round = 2;
    event();
    check(80);
    target.LastActionRound = 2;
    source.Morale = 50;
    event(0.37, 0.38); // 62.5% × 0.6
    check(100);
    source.Morale = 100;
    source.Attrs.int = 60;
    event(0.474, 0.476);
    check(120);
    source.Attrs.int = 480;
    second.LastActionRound = 2;
    const secondBefore = second.Attrs.atk;
    for (const type of [1, 2, 3, 4]) second.beHurtByNum(source, { type, rate: 100 }, null, 10);
    assert.equal(second.Attrs.atk, Math.round((secondBefore - 160) * 100) / 100);
    check(120);
    assert.equal(battle.Record.Records.filter(r => r.predicate?.includes('缓师徐持')).length, 20);
    log('沮授、缓师徐持验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
