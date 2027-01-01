import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { conflictsWithAwakening } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    console.log = () => {};
    const team = ids => ({ morale: 100, heros: ids.map(id => createHeroConfig(id)),
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 } });
    function setup(level, hero = 1039) {
        const blue = team([hero, 1009, 1026]);
        const id = level === 15 ? 1373 : 1372;
        blue.heros[0].equipskill = [1371, id];
        blue.heros[0].skillLevels = { 1371: Math.min(level, 10), 1372: level };
        const battle = new Setup({ blue, red: team([1016, 1020, 1022]) });
        const [source] = battle.BlueTeam.hero;
        const [target, second] = battle.RedTeam.hero;
        const hits = [];
        let clears = 0;
        source.getTarget = (range, count) => {
            assert.equal(range, 5);
            return [target, second].slice(0, count);
        };
        for (const enemy of [target, second]) {
            enemy.beHurt = enemy.beHurtByNum = (_, info) => hits.push([info.type, info.rate]);
        }
        const clear = target.clearActiveBuffs.bind(target);
        target.clearActiveBuffs = () => { clears++; clear(); };
        const act = round => {
            target.LastActionRound = battle.Round = round;
            target.triggerContinuousDamage(false, true);
        };
        const cast = () => source.Skills[id].callskill(source, 100, true);
        return { source, target, second, battle, hits, cast, act, clears: () => clears };
    }
    for (const id of [1372, 1373]) {
        for (const other of [1073, 1246, 1054, 1247, 1063, 1131, 1203, 1359, 1128, 1129, 1110, 1111, 1372, 1373])
            assert.ok(conflictsWithAwakening(id, other));
        assert.ok(!conflictsWithAwakening(id, 1371));
    }
    for (const level of [1,2,3,4,5,6,7,8,9,10,15]) {
        const { source, target, second, hits, cast, act, clears } = setup(level);
        const jifeng = source.Skills[1371];
        const scale = (Math.min(level, 10) + 8) / 9;
        assert.equal(jifeng.callskill(source, 0), false);
        for (let i = 0; i < 3; i++) {
            assert.ok(jifeng.callskill(source, 100, true));
            const rate = Math.round(600 * scale) / 10 + i * 40;
            assert.deepEqual(hits.splice(0), [[1, rate], [1, rate]]);
        }
        for (const unit of [target, second]) assert.equal(unit.Morale, (1000 - 3 * Math.round(50 * scale)) / 10);
        target.addState('attackDamageAdd', 20, 3, jifeng, target);
        assert.equal(target.getState('attackDamageAdd', 2), 20);
        assert.ok(cast());
        assert.equal(clears(), 0);
        act(1); // 同一行动再次检查不能多扣一次动摇或多清除一次增益。
        for (let r = 1; r <= 4; r++) act(r);
        const dot = [3, Math.round(650 * (level + 8) / 9) / 10];
        assert.deepEqual(hits, [[1, 80 + level * 10], dot, dot, dot]);
        assert.equal(clears(), 3);
        assert.equal(target.getState('attackDamageAdd', 2), 0);
    }
    for (const acted of [false, true]) {
        const { cast, act, hits, battle, clears } = setup(15, 1266);
        cast();
        act(1);
        battle.Round = 2;
        if (acted) act(2);
        cast();
        const dot = [3, 166.1];
        assert.deepEqual(hits, [[1, 230], dot, dot, dot, [1, 230]]);
        assert.equal(clears(), 3);
        for (let r = acted ? 3 : 2; r <= 6; r++) act(r);
        assert.equal(clears(), 6);
        assert.equal(hits.length, 8);
    }
    {
        const { cast, act, hits, clears, target } = setup(10, 1021);
        cast();
        act(1);
        assert.equal(clears(), 0);
        const old = target.State.continuousDamage['2·动摇'];
        old.skill = { id: 9999, name: '其他动摇', type: 2 };
        old.damage *= 5;
        cast();
        assert.deepEqual(hits, [[1, 180], [3, 130], [1, 180]]);
        assert.equal(target.State.continuousDamage['2·动摇'], old);
    }
    {
        const { prepareSkillPairEvaluation } = await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
        const build = team([1039, 1009, 1026]);
        for (const hero of build.heros) hero.equipskill = [0, 0];
        const plan = prepareSkillPairEvaluation({ build, heroIndex: 0, skillIds: [1371, 1372, 1373, 1203],
            opponents: [{ build: team([1016, 1020, 1022]), weight: 1 }], battlesPerOpponent: 1, ownCamp: 'blue' });
        assert.equal(plan.pairCount, 3);
        plan.createPlan();
    }
    {
        const blue = team([1039, 1009, 1026]);
        blue.heros[0].equipskill = [1371, 1373];
        const battle = new Setup({ blue, red: team([1016, 1020, 1022]) });
        const [source] = battle.BlueTeam.hero;
        const enemies = battle.RedTeam.hero;
        source.Skills[1371].callskill(source, 100, true);
        assert.equal(enemies.filter(unit => unit.Morale === 90 && unit.Arms < 10000).length, 2);
        source.Skills[1373].callskill(source, 100, true);
        const victim = enemies.find(unit => unit.State.continuousDamage['2·动摇']);
        const before = victim.Arms;
        victim.LastActionRound = battle.Round;
        victim.triggerContinuousDamage(false, true);
        assert.ok(victim.Arms < before);
    }
    log('及锋而试、汜水关及觉醒版验证通过');
} finally {
    console.log = log;
    await vite.close();
}
