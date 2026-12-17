import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
const random = Math.random;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const hero = regularHeroes.find(item => item.name === 'XP蒋琬');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [1, 5, 30, 2, 3]);
    assert.deepEqual(hero.attrs, { atk: 77, def: 92, int: 97, spd: 39, des: 15 });
    assert.deepEqual(hero.attrs_grow, { atk: 0.82, def: 1.53, int: 2.08, spd: 0.95, des: 1.52 });
    assert(isPortraitCard(hero.id) && existsSync(new URL('./public/assets/card/' + hero.id + '.png', import.meta.url)));
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const squad = ids => ({ morale: 100, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 },
        heros: ids.map(id => ({ id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } })) });
    const setup = { blue: squad([hero.id, 1003, 1039]), red: squad([1009, 1016, 1040]) };
    console.log = () => {};
    for (const [level, int, recovery, rate, perStack] of [
        [1, 80, 7.5, 75, 5], [10, 80, 15, 150, 10], [10, 280, 30, 300, 20]
    ]) {
        const battle = new Setup(setup);
        const team = battle.BlueTeam.hero;
        const [source, ally, other] = team;
        const enemies = battle.RedTeam.hero;
        for (const member of team) member.Attrs.int = int;
        other.Attrs.int = 80;
        const skill = { ...source.Skills[source.Skill], battleLevel: level };
        assert.equal(skill.name, '守静却敌');
        skill.callskill(source);
        for (const member of team) assert.equal(member.Storage.recoveryBonuses[skill.id].value, recovery);
        assert.equal(ally.revocer(100, source, '恢复'), 0);
        ally.Arms -= 2000;
        ally.HurtArms = 2000;
        ally.State.noRecoverUntil = 1;
        assert.equal(ally.revocer(100, source, '恢复'), 0);
        battle.Round = 1;
        assert.equal(ally.revocer(100, source, '恢复'), Math.floor(100 + recovery));
        assert.equal(ally.Storage.shoujingQuedi.stacks, 1);
        for (let i = 0; i < 18; i++) ally.revocer(1, ally, '自愈');
        assert.deepEqual(team.map(m => m.Storage.shoujingQuedi.stacks), [0, 15, 0]);
        const hits = [];
        for (const enemy of enemies) enemy.beHurt = (attacker, info, effect) => {
            assert.equal(effect, skill);
            assert.equal(info.type, 2);
            assert.equal(info.rate, attacker === other ? (level === 1 ? 75 : 150) : rate);
            const bonus = attacker === ally ? 15 * perStack : 0;
            assert.equal(info.shoujingBonus, bonus);
            const normal = getDamageAddition(attacker, enemy, { type: 2, rate: info.rate }, skill);
            const enhanced = getDamageAddition(attacker, enemy, info, skill);
            assert.ok(Math.abs(enhanced - normal - bonus / 100) < 1e-8);
            hits.push(enemy.Id);
        };
        let cursor = 0;
        Math.random = () => [0.1, 0.5, 0.9][cursor++ % 3];
        for (battle.Round = 1; battle.Round <= 8; battle.Round++) {
            hits.length = 0;
            for (const member of team) member.callHook('回合开始时');
            assert.deepEqual(hits, battle.Round % 2 ? [] : enemies.map(enemy => enemy.Id));
        }
        Math.random = random;
    }
    const actual = new BattleManger({ blue: setup.red, red: setup.blue });
    assert(actual.Record.Records.some(entry => entry.predicate?.includes('守静却敌') && entry.msg.includes('策略伤害')));
    log('XP蒋琬属性、卡面、谋略成长、治疗、个人叠层、独立选敌、四轮伤害及完整战报验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
