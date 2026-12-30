import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })),
        morale: 100, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup() {
        const blue = team(1041, 1008, 1020);
        blue.heros[2].equipskill = [1020, 1089];
        const battle = new Setup({ blue, red: team(1022) });
        const [sima, zhang, front] = battle.BlueTeam.hero;
        const enemy = battle.RedTeam.hero[0];
        sima.Attrs.int = front.Attrs.int = 260;
        zhang.Attrs.int = 80;
        const cast = {
            谋议宏图: () => sima.callCommandSkill(),
            金匮要略: () => zhang.callCommandSkill(),
            避其锋芒: () => front.Skills[1020].callskill(front),
            一夫当关: () => front.Skills[1089].callskill(front)
        };
        const conflicts = target => battle.Record.Records.filter(r =>
            r.hero1 === target && r.msg.includes('效果冲突')).map(r => r.msg);
        function reductions(target, type, commandSnapshot = false) {
            const info = { type, rate: 100, commandSnapshot };
            getDamageAddition(enemy, target, info, null);
            return info.damageModifiers.entries.filter(e => e.name in cast).map(e => [e.name, e.value]);
        }
        return { battle, sima, zhang, front, enemy, cast, conflicts, reductions };
    }

    // 固定选中大营和中军，前锋只受全体效果。逐项检查来源，避免增减伤下限掩盖重复结算。
    withBattleRuntime(() => 0, () => {}, () => {
        const amounts = { 谋议宏图: -60, 金匮要略: -20, 避其锋芒: -57 };
        for (const first of Object.keys(amounts)) for (const second of Object.keys(amounts)) {
            if (first === second) continue;
            const { battle, sima, zhang, front, enemy, cast, conflicts, reductions } = setup();
            cast[first]();
            cast[second]();
            battle.Round = 1;
            const other = first === '避其锋芒' ? second : first;
            for (const type of [1, 2, 3, 4]) {
                assert.deepEqual(reductions(sima, type), [[first, amounts[first]]]);
                assert.deepEqual(reductions(zhang, type), [[first, amounts[first]]]);
                assert.deepEqual(reductions(front, type), [[other, amounts[other]]]);
            }
            const logs = conflicts(sima);
            for (const label of ['受到攻击伤害降低', '受到策略攻击伤害降低']) {
                assert.ok(logs.some(msg => msg.includes(label) &&
                    msg.includes('【' + first + '】') && msg.includes('【' + second + '】本次施加无效')), logs.join('\n'));
            }
            if ([first, second].includes('避其锋芒')) assert.equal(conflicts(front).length, 0);
            if ([first, second].includes('谋议宏图')) {
                sima.callHook('回合开始时');
                assert.equal(sima.Morale, 108);
            }
            if ([first, second].includes('金匮要略')) {
                sima.Arms = 8000;
                sima.HurtArms = 2000;
                sima.callHook('受伤时', enemy, { type: 1 }, null, 100);
                assert.ok(sima.Arms > 8000, '急救应独立生效');
            }
            for (const round of [1, 2, 3]) {
                battle.Round = round;
                sima.clearStateRounds();
            }
            battle.Round = 4;
            const remaining = first === '谋议宏图' ? [[first, -37.5]] : [];
            assert.deepEqual(reductions(sima, 1), first === '谋议宏图' ? remaining : [[first, amounts[first]]]);
            sima.clearStateRounds();
            assert.deepEqual(reductions(sima, 1), remaining, '被拦截的减伤不会在旧效果到期后补上');
        }
        {
            const { battle, front, enemy, sima, cast, reductions, conflicts } = setup();
            cast.一夫当关();
            cast.谋议宏图();
            battle.Round = 1;
            assert.equal(enemy.resolveBasicAttackGuard(sima), front);
            assert.match(conflicts(front)[0], /受到攻击伤害降低效果冲突.*一夫当关.*谋议宏图/);
            for (const type of [1, 3]) assert.deepEqual(reductions(front, type).map(e => e[0]), ['一夫当关']);
            for (const type of [2, 4]) assert.deepEqual(reductions(front, type), [['谋议宏图', -60]]);
            assert.deepEqual(reductions(front, 4, true), [['谋议宏图', -60]]);
            battle.Round = 3;
            assert.equal(reductions(front, 1)[0][0], '一夫当关');
            front.clearStateRounds();
            assert.deepEqual(reductions(front, 1), []);
            assert.deepEqual(reductions(front, 2), [['谋议宏图', -45]]);
            // 攻击减伤到期后可重新施加，策略项仍归司马炎。
            cast.金匮要略();
            assert.deepEqual(reductions(front, 1), [['金匮要略', -20]]);
            assert.deepEqual(reductions(front, 2), [['谋议宏图', -45]]);
        }
        {
            const { battle, front, sima, enemy, cast, reductions } = setup();
            cast.谋议宏图();
            cast.一夫当关();
            battle.Round = 1;
            assert.deepEqual(reductions(front, 1), [['谋议宏图', -60]]);
            assert.equal(enemy.resolveBasicAttackGuard(sima), front, '指挥减伤冲突保留援护');
            for (const type of [2, 4]) {
                assert.ok(front.addState('beAttackDamageSub', 6, 1, { name: '其他来源', type }, front));
            }
            const hit = { type: 1 };
            getDamageAddition(enemy, front, hit);
            assert.equal(hit.damageModifiers.entries.filter(e => e.name === '其他来源').length, 2);
        }
        {
            const { battle, front, cast, conflicts, reductions } = setup();
            const original = { name: '已有策略减伤', type: 1 };
            front.addState('beInteDamageSub', 12, 1, original, front);
            cast.谋议宏图();
            battle.Round = 1;
            assert.match(conflicts(front)[0], /受到策略攻击伤害降低效果冲突.*已有策略减伤.*谋议宏图/);
            assert.deepEqual(reductions(front, 3), [['谋议宏图', -60]]);
            assert.deepEqual(reductions(front, 4), []);
            front.clearStateRounds();
            battle.Round = 2;
            cast.金匮要略();
            assert.equal(front.getState('beInteDamageSub', 1), 12);
            front.clearStateRounds();
            assert.equal(front.getState('beInteDamageSub', 1), 0);
            assert.deepEqual(reductions(front, 2), []);
            assert.deepEqual(reductions(front, 1), [['谋议宏图', -52.5]]);
        }
    });
    console.log('司马炎、张机、避其锋芒六种顺序及单项冲突、持续伤害、时限、士气、急救和援护验证通过');
} finally {
    await vite.close();
}
