import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const tactic = __SKILLS__.find(s => s.name === '袭屯夺气');
    assert.deepEqual([tactic.level, tactic.type, tactic.limit, tactic.rate, tactic.target, tactic.study, tactic.armies],
        ['A', 2, 4, 35, 2, true, [1, 2, 3]]);
    console.log = () => {};
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = ids => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 100,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    const keys = ['atk', 'def', 'int', 'spd'];
    const panic = unit => unit.State.continuousDamage['恐慌'];
    function setup(level = 10, intelligence = 80) {
        const blue = team([1336, 1335, 1239]);
        blue.heros[0].equipskill = [tactic.id, 0];
        blue.heros[0].skillLevels = { [tactic.id]: level };
        const battle = new Setup({ blue, red: team([1016, 1020, 1022]) });
        const [xun, ju, zhang] = battle.BlueTeam.hero;
        const [far, middle, front] = battle.RedTeam.hero;
        const skill = xun.Skills[tactic.id];
        xun.Attrs.int = intelligence;
        battle.Round = 1;
        return { battle, xun, ju, zhang, far, middle, front, skill, cast: () => skill.callskill(xun, 100, true) };
    }
    for (const [level, int, rate, panicRate] of [
        [1, 80, 80, 43.5], [10, 80, 160, 87], [10, 180, 310, 177], [10, 60, 130, 69]
    ]) {
        const { xun, far, middle, front, skill, cast } = setup(level, int);
        assert.equal(skill.callskill(xun, 0), false);
        const hits = [];
        for (const unit of [middle, front]) {
            unit.beHurt = (source, info) => {
                assert.equal(panic(unit), undefined);
                hits.push([info.type, info.rate]);
            };
        }
        assert.ok(cast());
        assert.deepEqual(hits, [[2, rate], [2, rate]]);
        assert.equal(panic(far), undefined);
        assert.equal(panic(middle).rate, panicRate);
        assert.equal(panic(front).rate, panicRate);
    }
    {
        const { battle, xun, middle, front, cast } = setup();
        cast();
        const frozen = panic(middle).damage;
        const start = middle.Arms;
        battle.Round = 2;
        middle.triggerContinuousDamage();
        middle.triggerContinuousDamage(false, true);
        middle.triggerContinuousDamage(true);
        middle.applyAttributeDelta('atk', 10);
        middle.applyAttributeDelta('des', -1);
        middle.applyAttributeDelta('def', 0);
        assert.equal(middle.Arms, start);
        xun.Attrs.int = 400;
        xun.Arms = 500;
        middle.Attrs.int = 30;
        for (const [index, attr] of keys.entries()) {
            for (let n = 0; n < 5; n++) middle.applyAttributeDelta(attr, -2);
            assert.equal(start - middle.Arms, frozen * 4 * (index + 1));
        }
        assert.equal(panic(middle), undefined);
        assert.equal(panic(front).attributeRemaining.atk, 4);
        const before = front.Arms;
        front.clearActiveDebuffs({ type: 2, name: '净化' });
        front.applyAttributeDelta('atk', -1);
        assert.equal(front.Arms, before);
        assert.equal(panic(front), undefined);
    }
    {
        const { middle, skill, cast, xun, battle } = setup();
        skill.maxTriggersPerAttribute = 1;
        cast();
        const old = panic(middle);
        middle.applyAttributeDelta('def', -3);
        assert.equal(old.attributeRemaining.def, 0);
        cast();
        assert.equal(panic(middle), old);
        assert.equal(old.attributeRemaining.def, 0);
        const other = { type: 2, name: '其他恐慌' };
        assert.equal(middle.applyContinuousDamage('恐慌', xun, other, 1, 2), false);
        assert.equal(middle.applyContinuousDamage('恐慌', xun, other, 500, 2), true);
        const start = middle.Arms;
        middle.applyAttributeDelta('atk', -5);
        assert.equal(middle.Arms, start);
        battle.Round++;
        middle.triggerContinuousDamage();
        assert.ok(middle.Arms < start);
    }
    {
        const { battle, xun, ju, zhang, middle, front, cast } = setup();
        battle.Round = 0;
        xun.callCommandSkill();
        ju.getTarget = () => [middle, front];
        ju.callCommandSkill();
        battle.Round = middle.LastActionRound = 1;
        battle.ActingHero = xun;
        let juChecks = 0, xunChecks = 0;
        ju.getRealSkillRate = () => {
            assert.ok(++juChecks <= 2, '降属性触发的伤害不应回触沮授');
            return 100;
        };
        xun.getRealSkillRate = () => { xunChecks++; return 100; };
        cast();
        assert.equal(juChecks, 1);
        assert.equal(xunChecks, 8);
        const events = [];
        middle.addHook('实际受伤后', '记录联动', (_, info) => {
            if (info?.skipHuanshiXuchi) events.push(info.type);
        }, xun.Skills[xun.Skill], xun, 'other');
        middle.beHurtByNum(zhang, { type: 1, rate: 100 }, null, 5);
        assert.equal(juChecks, 2);
        assert.equal(xunChecks, 16);
        assert.deepEqual(events, Array(8).fill([2, 4]).flat());
        assert.deepEqual(panic(middle).attributeRemaining, { atk: 2, def: 2, int: 2, spd: 2 });
        zhang.getTarget = (_, count, side) => [side === 3 ? ju : front];
        zhang.Skills[zhang.Skill].callskill(zhang, 100, true);
        assert.deepEqual(panic(front).attributeRemaining, { atk: 3, def: 3, int: 3, spd: 3 });
        battle.Round++;
        front.callHook('回合开始时');
        assert.equal(panic(front).attributeRemaining.int, 3);
    }
    log('袭屯夺气的等级、伤害快照、四维计数、冲突净化及沮授、汉荀彧、张宁联动验证通过');
} finally {
    console.log = log;
    await vite.close();
}
