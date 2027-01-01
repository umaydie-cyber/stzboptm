import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' });
try {
    const load = name => vite.ssrLoadModule('/src/' + name + '.js');
    const { BattleManger } = await load('battle/battleManger');
    const { withBattleRuntime } = await load('battle/runtime');
    const { createHeroConfig } = await load('heroPool');
    const { createRandom } = await load('ai/random');
    const { requireTeam } = await load('ai/teamValidator');
    const unit = (id, arms, options = {}) => ({ ...createHeroConfig(id, arms), equipskill: [0, 0], ...options });
    const team = (morale, heros) => ({ morale, heros, generalPlatformLevel: 10, zongheng: false,
        fourCampLevels: { swift: 10, iron: 10, strategy: 10, martial: 10 } });
    // 00bM20wy3L 第二回合。只带入影响本段的加点、战法和宝物。
    const blue = team(128, [
        unit(1026, 9463, { level: 46, bowType: 'longbow' }),
        unit(1009, 10016, { level: 46, bowType: 'deadly' }),
        unit(1027, 7571, { level: 46, bowType: 'deadly' })
    ]);
    const red = team(120, [
        unit(1015, 9000, {
            cavalryType: 'light', cavalryTraits: ['swift', 'rear'], heroTrait: 'angyangAtk',
            extraAttrsAlloc: { atk: 57, def: 0, int: 0, spd: 0 }, equipskill: [1085, 1372], skillLevels: { 1085: 8 },
            treasure: { id: 'tongsu', xiaorui: 6, kangli: 6, forge: 'yingyong', forgeValue: 9 }
        }),
        unit(1050, 9170, { cavalryType: 'elephant', heroTrait: 'jingjinSpd',
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 60 }, equipskill: [1044, 0], skillLevels: { 1044: 2 },
            treasure: { id: 'bolang', anzhen: 6, jianren: 6, forge: 'lingdong', forgeValue: 12 } }),
        unit(1012, 370, { cavalryType: 'heavy' })
    ]);
    requireTeam(blue);
    requireTeam(red);
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    withBattleRuntime(() => 0, null, () => {
        const battle = new Setup({ blue, red }, { strictErrors: true });
        const [zhang, mulu] = battle.RedTeam.hero;
        const [liu, lu, huang] = battle.BlueTeam.hero;
        zhang.callPassiveSkill();
        mulu.Skills[1044].callskill(mulu);
        // 首回合消耗一次冲阵与尚武营。刘徽、吕蒙在五兵前分别已有一、二层攻其。
        battle.Round = 2;
        zhang.Storage.lightCavalryHits = 1;
        zhang.Storage.martialCampIgnoreFirstCounter = false;
        liu.Storage.ironCampFirstDamageImmunity = false;
        for (const [enemy, def, hits] of [[liu, 165.8, 1], [lu, 232.2, 2], [huang, 207.7, 0]]) {
            enemy.Attrs.def = def;
            for (let i = 0; i < hits; i++) enemy.callHook('实际受伤后', 1, { type: 1 }, mulu);
        }
        assert.equal(zhang.Attrs.atk, 317.3);
        const records = battle.Record.Records;
        withBattleRuntime(createRandom(966), null, () => {
            zhang.callHook('行动开始时');
            zhang.callHook('行动时');
            zhang.callActiveSkill();
        });
        const messages = records.map(r => r.msg);
        assert.equal(messages.filter(s => /击势.*73%.*失败/.test(s)).length, 2);
        assert(messages.some(s => /五兵之烈.*发动率为48%/.test(s)));
        assert(messages.some(s => /五兵之烈.*生效几率为67%.*成功.*目标数3/.test(s)));
        assert(messages.some(s => /汜水关.*发动率为33%/.test(s)));
        const losses = records.filter(r => r.damageModifiers && r.msg.includes('损失'));
        assert.deepEqual(losses.map(r => r.hero1.Name), ['刘徽', '黄盖', '吕蒙', '刘徽']);
        // 与战报显示的整数增伤比较。汜水关等级未知，不按本场绝对损兵量反推系数。
        assert.deepEqual(losses.map(r => Math.round(r.damageModifiers.total)), [38, 8, 49, 46]);
        const dot = liu.State.continuousDamage['2·动摇'];
        assert.equal(dot.skill.id, 1372);
        assert.equal(Math.round(dot.damageModifiers.total), 60);
        assert(dot.damageModifiers.entries.some(e => e.name === '彤素·奇袭' && e.value === 15));
        assert.equal(zhang.Storage.lightCavalryHits, 4, '五兵群攻、汜水直伤、施加动摇各用一次冲阵');
        const stacks = () => ['beAttackDamageAdd', 'beInteDamageAdd'].map(name => Math.round(liu.getDamageStateValue(name)));
        assert.deepEqual(stacks(), [42, 42], '施加动摇时不叠攻其');
        const before = liu.Arms;
        liu.triggerContinuousDamage();
        assert.equal(liu.Arms, before);
        liu.LastActionRound = battle.Round;
        liu.clearStateRounds();
        liu.triggerContinuousDamage(false, true);
        assert.equal(before - liu.Arms, dot.damage, '本人行动才按挂上时的增伤扣兵');
        assert.deepEqual(stacks(), [56, 56]);
    });

    // 额外目标判定失败仍命中两人。判定成功但只剩两人时，战报也应记录实际人数。
    for (const extra of [false, true]) withBattleRuntime(() => extra ? 0 : 0.999, null, () => {
        const battle = new Setup({ blue, red }, { strictErrors: true });
        const [zhang] = battle.RedTeam.hero;
        if (extra) battle.BlueTeam.hero[2].Arms = 0;
        battle.Round = 2;
        zhang.Skills[1033].callskill(zhang, 100);
        const log = battle.Record.Records.find(r => r.msg.includes('额外目标'));
        assert(log.msg.includes(extra ? '成功' : '失败'));
        assert(log.msg.includes('本次目标数2'));
    });
    console.log('第二回合击势、五兵选人及增伤、汜水关动摇时点与攻其不备联动验证通过');
} finally {
    await vite.close();
}
