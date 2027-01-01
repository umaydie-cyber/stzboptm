import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const cao = 1012, zhuge = 1056;
    const team = ids => ({
        morale: 100, heros: ids.map(id => createHeroConfig(id)),
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });

    // 按真实速度排序和准备回合施加指挥，只隔离会影响观察的普攻、主动。
    class Commands extends BattleManger {
        startBattle() {
            this.rounds = [];
            this.hesitation = [];
            for (const hero of this.BattleHeros) {
                hero.callAttack = () => {};
                hero.callActiveSkill = () => {
                    if (hero.isActiveLimit()) this.hesitation.push(this.Round);
                };
                if (hero.Id === cao) hero.Attrs.int = 80; // 魏武降幅固定 15%
            }
            this.RedTeam.hero.forEach((target, i) => {
                // 此用例单测降谋冲突，统一设置无额外加成的基础属性与当前面板。
                const attrs = { atk: 100, def: 120, spd: 60, int: 200 + i * 50 };
                Object.assign(target.BaseAttrs, attrs);
                Object.assign(target.Attrs, attrs);
            });
            super.startBattle();
        }
        sortBattleHerosBySpd() {
            super.sortBattleHerosBySpd();
            // 记录每回合排序前的降谋结果，避免仅凭战报判断。
            if (this.Round >= 1) this.rounds.push(this.RedTeam.hero.map(h => h.Attrs.int));
        }
    }

    function check(order) {
        const blue = team([zhuge, cao].filter(id => order.includes(id)));
        if (order[0] === zhuge) blue.heros[0].extraAttrsAlloc.spd = 90;
        const battle = new Commands({ blue, red: team([1016, 1039, 1040]) }, { strictErrors: true });
        const records = battle.Record.Records;
        const casts = records.filter(r => /发动【(魏武之世|明其虚实)】/.test(r.msg));
        assert.deepEqual(casts.map(r => r.hero1.Id), order);
        const targets = battle.RedTeam.hero;
        const weiwu = order.includes(cao);
        const mingqi = order.includes(zhuge);
        for (const [i, values] of battle.rounds.entries()) {
            const expected = order[0] === cao ? [170, 212.5, 255]
                : [200 - 12 * (i + 1), 250 - 15 * (i + 1), 300 - 18 * (i + 1)];
            assert.deepEqual(values, expected, `${order} 第${i + 1}回合降谋`);
        }
        assert.equal(battle.rounds.length, 8);
        for (const { Attrs: a } of targets) {
            assert.deepEqual([a.atk, a.def, a.spd], weiwu ? [85, 102, 51] : [100, 120, 60]);
        }
        for (const ally of battle.BlueTeam.hero) assert.equal(ally.Limit, ally.BasicLimit + Number(weiwu));
        assert.deepEqual(battle.hesitation, mingqi ? [1, 1, 2, 2] : [], '犹豫保留两人两回合');
        const conflicts = records.filter(r => r.msg?.includes('谋略') && r.msg.includes('冲突'));
        assert.equal(conflicts.length, weiwu && mingqi ? targets.length : 0);
        if (!weiwu || !mingqi) return;
        for (const target of targets) {
            const message = conflicts.find(r => r.hero1 === target)?.msg;
            assert.match(message, order[0] === cao ? /魏武之世.*明其虚实.*无效/ : /明其虚实.*魏武之世.*无效/);
        }
    }

    withBattleRuntime(() => 0.5, null, () => {
        check([cao]);
        check([zhuge]);
        check([cao, zhuge]);
        check([zhuge, cao]);
    });
    console.log('魏武之世与明其虚实单用、双向降谋冲突、逐目标和跨局隔离、独立效果与战报验证通过');
} finally {
    await vite.close();
}
