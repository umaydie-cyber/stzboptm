import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
const random = Math.random;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig, heroAttributePoints } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === '司马徽');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [5, 5, 30, 2, 2]);
    assert.deepEqual(hero.attrs, { atk: 55, def: 83, int: 93, spd: 45, des: 16 });
    assert.deepEqual(hero.attrs_grow, { atk: 0.64, def: 1.7, int: 2.25, spd: 0.6, des: 0.9 });
    assert(isPortraitCard(hero.id) && existsSync(new URL('./public/assets/card/' + hero.id + '.png', import.meta.url)));
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const squad = ids => ({ morale: 100, fourCampLevels: { iron: 0, strategy: 10, swift: 0, martial: 0 },
        heros: ids.map(id => {
            const config = createHeroConfig(id);
            if (id === hero.id) {
                config.extraAttrsAlloc.int = heroAttributePoints(40);
                config.treasure = { id: 'bieming', wengu: 5, buyi: 5, forge: 'genzhi', forgeValue: 30 };
            }
            return config;
        }) });
    console.log = () => {};
    const teams = { blue: squad([hero.id, 1040, 1009]), red: squad([1003, 1039, 1016]) };
    for (const [level, intelligence, morale, bonus] of [[10, null, 18, 12.56], [10, 80, 10, 7], [1, 80, 5, 3.5]]) {
        const battle = new Setup(teams);
        const [source, warrior, mage] = battle.BlueTeam.hero;
        const target = battle.RedTeam.hero[1];
        assert.equal(source.Attrs.int, 334.29);
        if (intelligence) source.Attrs.int = intelligence;
        const skill = { ...source.Skills[source.Skill], battleLevel: level };
        assert.equal(skill.name, '徽言龙凤');
        skill.callskill(source);
        battle.Round = 1;
        const hit = (unit, damage) => unit.callHook('造成伤害后', unit, target, { type: 1 }, null, damage);
        hit(source, 100);
        hit(mage, 0);
        for (let i = 0; i < 5; i++) hit(i % 2 ? warrior : mage, 50);
        warrior.callHook('行动时');
        assert.equal(warrior.Storage.huiyanLongfeng, undefined);
        target.beHurtByNum(warrior, { type: 1, rate: 100 }, null, 50);
        for (let i = 0; i < 6; i++) hit(mage, 10);
        assert.deepEqual(battle.BlueTeam.hero.map(h => h.Morale), [100, 100 + morale, 100 + morale]);
        const hits = [];
        for (const enemy of battle.RedTeam.hero) {
            const hurt = enemy.beHurt.bind(enemy);
            enemy.beHurt = (unit, info, from, ...args) => {
                if (from === skill) hits.push([unit.Id, info.type, info.rate]);
                return hurt(unit, info, from, ...args);
            };
        }
        mage.Attrs.int = 180;
        mage.Attrs.atk = 70;
        warrior.Attrs.atk = 300;
        Math.random = () => 0;
        battle.Round = 2;
        warrior.callHook('行动时');
        warrior.callHook('行动时');
        mage.callHook('行动时');
        assert.deepEqual(hits, [[1040, 1, level === 10 ? 150 : 75], [1009, 2, level === 10 ? 240 : 120]]);
        assert.equal(warrior.Storage.huiyanLongfeng.bonus, bonus);
        assert(battle.Record.Records.some(r => r.damageModifiers?.entries.some(e => e.name === skill.name && e.value === bonus)));
        Math.random = () => 0.999;
        battle.Round = 3;
        warrior.callHook('行动时');
        assert.equal(hits.length, 2);
        assert.equal(warrior.Storage.huiyanLongfeng.bonus, bonus * 2);
        assert.equal(mage.Storage.huiyanLongfeng.bonus, bonus);
        assert.equal(source.Storage.huiyanLongfeng, undefined);
        Math.random = random;
    }
    log('司马徽卡面、属性、别鸣艮止、友军六次伤害、士气、独立叠层、攻谋判定及战报通过');
} finally {
    console.log = log;
    Math.random = random;
    await vite.close();
}
