import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard, getHeroPortraitId } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === '甘宁');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [3, 5, 30, 2, 2]);
    assert.ok(isPortraitCard(hero.id));
    assert.ok(existsSync(`public/assets/card/${getHeroPortraitId(hero.id)}.png`));

    class Setup extends BattleManger {
        startBattle() { this.Round = -1; }
        exitBattle() {}
    }
    const squad = ids => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 100,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    console.log = () => {};
    const blue = squad([1009, 1026, hero.id]);
    blue.heros[2].equipskill = [1026, 1056];
    const battle = new Setup({ blue, red: squad([1016, 1020, 1022]) });
    const gan = battle.BlueTeam.hero[2];
    const enemy = battle.RedTeam.hero[2];
    gan.callPassiveSkill();
    assert.equal(gan.Skills[gan.Skill].name, '侵掠如火');
    gan.Attrs.spd = 1;
    for (const round of [1, 4, 8]) {
        battle.Round = round;
        battle.sortBattleHerosBySpd();
        assert.equal(battle.SortSpdHeros[0], gan);
    }
    const rates = [];
    for (const id of [1026, 1056]) {
        gan.Skills[id] = { ...gan.Skills[id], callskill: (_, rate) => { rates.push(rate); return false; } };
    }
    gan.callActiveSkill();
    assert.deepEqual(rates, [50, 45], '一骑当千增加20个百分点，溃堤降低攻击属性但不属于攻击类');

    // 固定判定结果，核对只有物理伤害会请求30%判定，且增伤仅作用于当次。
    const chances = [];
    let success = true;
    gan.getRealSkillRate = rate => { chances.push(rate); return success ? 100 : 0; };
    const hit = (type, skill) => {
        const start = battle.Record.Records.length;
        enemy.beHurt(gan, { type, rate: 50, isBasicAttack: !skill }, skill);
        const record = battle.Record.Records.slice(start).find(r => r.damageModifiers);
        return record.damageModifiers.entries.find(e => e.name === '侵掠如火')?.value;
    };
    assert.equal(hit(1, null), 50);
    assert.equal(hit(1, gan.Skills[1026]), 50);
    assert.equal(hit(2, gan.Skills[1056]), undefined);
    success = false;
    assert.equal(hit(1, null), undefined);
    assert.deepEqual(chances, [30, 30, 30]);
    log('五星甘宁、全程先手、攻击类主动发动率与单次物理增伤验证通过');
} finally {
    console.log = log;
    await vite.close();
}
