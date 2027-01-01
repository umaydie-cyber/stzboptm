import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const unit = (id, equipskill = [], extra = {}) => ({
        id, equipskill, level: 40, up: 0, arms: 10000, extraAttrsAlloc: {}, ...extra
    });
    const team = (...heros) => ({ heros, morale: 100, fourCampLevels: { swift: 0, strategy: 0, martial: 0, iron: 0 } });
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
    }
    withBattleRuntime(() => 0, null, () => {
        const battle = new Setup({
            blue: team(unit(1009, [1023])),
            red: team(unit(1015, [1085]), unit(1050, [], { cavalryType: 'elephant' }), unit(1012))
        }, { strictErrors: true });
        const [lu, zhang, mulu, cao] = battle.BattleHeros;
        const log = battle.Record.Records;
        zhang.Storage.strategyCampInsight = true;
        zhang.callPassiveSkill();
        // 白衣选曹彰和木鹿，反计选曹操和木鹿。象兵免疫占用名额。
        withBattleRuntime(() => 0.99, null, () => lu.Skills[1021].callskill(lu));
        lu.Skills[1023].callskill(lu);
        assert.deepEqual(log.filter(r => r.msg.includes('怯战(预备)')).map(r => r.hero1.Name), ['曹彰']);
        assert.deepEqual(log.filter(r => r.msg.includes('犹豫(预备)')).map(r => r.hero1.Name), ['曹操']);
        assert.ok([zhang, mulu, cao].every(t => !t.isAttackLimit() && !t.isActiveLimit()));
        assert.equal(cao.getState('activeDamageSub', 1), 9999);
        assert.equal(mulu.getState('activeDamageSub', 1), 0);
        assert.equal(log.filter(r => r.hero1 === mulu && r.msg.includes('不受指挥战法【白衣渡江】')).length, 2);

        battle.Round = 1;
        zhang.callHook('行动开始时');
        zhang.callHook('行动时');
        const jishi = log.findIndex(r => /击势.*无视防御判定/.test(r.msg));
        assert.ok(jishi >= 0 && log.findIndex(r => /洞察免疫控制.*怯战/.test(r.msg)) > jishi);
        assert.ok(!zhang.isAttackLimit());
        cao.callHook('行动开始时');
        cao.callHook('行动时');
        assert.ok(cao.isActiveLimit() && !cao.isAttackLimit(), '曹操犹豫时仍能普攻');
        cao.markActionControls();
        battle.Round = 2;
        delete zhang.Storage.strategyCampInsight;
        zhang.clearStateRounds();
        zhang.callHook('行动开始时');
        zhang.callHook('行动时');
        assert.equal(zhang.State.attackLimit.rounds, 1, '军机营仅免疫首回合，白衣仍有第二回合怯战');
        assert.equal(zhang.State.attackLimit.from.skill.id, 1021);
        assert.ok(!zhang.isActiveLimit());
        zhang.markActionControls();
        cao.clearStateRounds();
        assert.ok(!cao.isActiveLimit());
        assert.equal(cao.getState('activeDamageSub', 1), 9999);
        battle.Round = 3;
        zhang.clearStateRounds();
        assert.ok(!zhang.isAttackLimit(), '白衣第三回合不再怯战');
        for (const target of [zhang, mulu, cao]) {
            const before = target.Arms;
            target.callHook('行动开始时');
            target.callHook('行动时');
            assert.equal(target.Arms < before, target !== mulu, '白衣伤害独立覆盖所有非免疫武将');
        }
    });

    for (const roll of [0, 0.999]) withBattleRuntime(() => roll, null, () => {
        const battle = new Setup({
            blue: team(unit(1009, [1023], { skillLevels: { 1023: 1 } })),
            red: team(unit(1012), unit(1015))
        }, { strictErrors: true });
        const [lu, cao, zhang] = battle.BattleHeros;
        lu.callCommandSkill();
        battle.Round = 1;
        cao.clearAllHarmfulEffects({ type: 2, name: '九锡黄龙' });
        zhang.clearAllHarmfulEffects({ type: 4, name: '不动如山' });
        for (const target of [cao, zhang]) {
            target.callHook('行动开始时');
            target.callHook('行动时');
            target.markActionControls();
        }
        assert.equal(cao.isActiveLimit(), roll === 0, '低级反计犹豫独立判定');
        assert.equal(cao.getState('activeDamageSub', 1), 9999, '犹豫未生效不影响主动减伤');
        assert.equal(cao.State.attackLimit.rounds, 2);
        assert.ok(!zhang.isAttackLimit() && !zhang.isActiveLimit(), '不动如山可清除指挥预备');
        for (const round of [2, 3]) {
            battle.Round = round;
            cao.clearStateRounds();
            assert.equal(cao.State.attackLimit.rounds, 3 - round);
        }
    });

    // 走真实行动入口，确认反计判定先于本次行动的燃烧扣兵。
    class BurnCheck extends BattleManger {
        startBattle() {
            const [, cao] = this.BattleHeros;
            const settleDamage = cao.triggerContinuousDamage.bind(cao);
            cao.triggerContinuousDamage = (pursuit, actionStart) => {
                if (actionStart && this.Round === 1) this.hesitatingAtBurn = cao.isActiveLimit();
                return settleDamage(pursuit, actionStart);
            };
            super.startBattle();
        }
    }
    withBattleRuntime(() => 0, null, () => {
        const result = new BurnCheck({ blue: team(unit(1009, [1023])), red: team(unit(1012)) }, { strictErrors: true });
        assert.equal(result.hesitatingAtBurn, true);
    });
    console.log('白衣与反计选人、预备、洞察、免疫、净化、到期及行动结算顺序验证通过');
} finally {
    await vite.close();
}
