import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    console.log = () => {};
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const hero = (id, ...equipskill) => ({ ...createHeroConfig(id), equipskill });
    const bonus = h => h.getDamageStateValue('inteDamageAdd');
    for (const first of ['久战熟谋', '不攻']) {
        const battle = new Setup({
            blue: { morale: 100, heros: [hero(1021, 1175), hero(1022, 1064), hero(1016)] },
            red: { morale: 100, fourCampLevels: { iron: 0 }, heros: [hero(1012)] }
        });
        const [liu, sima, xun] = battle.BlueTeam.hero;
        const [enemy] = battle.RedTeam.hero;
        sima.Attrs.int = 402;
        const jiuzhanFirst = first === '久战熟谋';
        for (const h of jiuzhanFirst ? [sima, liu] : [liu, sima]) h.callCommandSkill();
        assert.equal(bonus(liu), jiuzhanFirst ? 0 : 25);
        assert.equal(liu.getBasicAttackBlockingSkill().name, '不攻');
        battle.Round = 1;
        liu.callHook('行动时');
        assert(enemy.Arms < 10000, '不攻的每回合策略攻击仍然生效');
        assert.equal(bonus(liu), jiuzhanFirst ? 13 : 25);
        for (const h of [liu, xun]) {
            for (let i = 0; i < 6; i++) {
                enemy.beHurtByNum(h, { type: 2, rate: 100, isStrategySplash: true }, sima.Skills[1049], 100);
            }
        }
        assert.equal(bonus(liu), jiuzhanFirst ? 65 : 25);
        assert.equal(bonus(xun), 65, '冲突仅影响刘秀');
        assert.equal(bonus(sima), 0, '久战不作用于施加者');
        const info = { type: 2 };
        getDamageAddition(liu, enemy, info, liu.Skills[1175]);
        const boosts = info.damageModifiers.entries.filter(e => ['久战熟谋', '不攻'].includes(e.name));
        assert.deepEqual(boosts.map(e => [e.name, e.value]), [[first, jiuzhanFirst ? 65 : 25]]);
    }
    log('久战与不攻两种施加顺序、独立效果、叠层上限及战报验证通过');
} finally {
    console.log = log;
    await vite.close();
}
