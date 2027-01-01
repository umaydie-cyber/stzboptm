import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const hero = __HEROS__.find(item => item.name === '孙权');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    const confusion = __SKILLS__.find(item => item.name === '浑水摸鱼');
    const burning = __SKILLS__.find(item => item.name === '烈火焚舟');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [3, 5, 30, 1, 4]);
    assert.deepEqual([skill.name, skill.type, skill.limit, skill.rate], ['九锡黄龙', 2, 3, 35]);

    const messages = [];
    const manager = { Round: 1, Over: false, addStat() {}, Record: { Records: [],
        pushRecord(_hero, message) { messages.push(message); }, pushActionRecord() {} } };
    const config = { id: hero.id, level: 40, up: 5, arms: 10000,
        equipskill: [0, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } };
    const allies = Array.from({ length: 3 }, () => new BattleHero(config, 'blue', manager, 100));
    const enemy = new BattleHero(config, 'red', manager, 100);
    manager.BlueTeam = { hero: allies };
    manager.RedTeam = { hero: [enemy] };
    for (const ally of allies) {
        ally.applyControl('confusion', 2, confusion, enemy);
        ally.State.continuousDamage.burn = { rounds: 2, skill: burning };
    }
    assert.equal(skill.callskill(allies[0], 100), true);
    for (const ally of allies) {
        assert.equal(ally.State.confusion.rounds, 0);
        assert.deepEqual(ally.State.continuousDamage, {});
        assert.equal(ally.Storage.jiuxiHuanglongEvades, 2);
        const arms = ally.Arms;
        ally.beHurt(enemy, { type: 1, rate: 100 }, null);
        ally.beHurt(enemy, { type: 2, rate: 100 }, null);
        assert.equal(ally.Arms, arms);
        assert.equal(ally.Storage.jiuxiHuanglongEvades, 0);
    }
    assert.equal(messages.filter(message => message.includes('【九锡黄龙】规避了本次伤害')).length, 6);
    console.log('Verified Sun Quan data, team cleanse, and two damage evades per ally');

    const leishi = __SKILLS__.find(item => item.name === '垒实迎击');
    const bearer = allies[2];
    bearer.Posname = '前锋';
    leishi.callskill(bearer);
    const hit = (info = {}) => {
        const before = bearer.Arms;
        bearer.beHurtByNum(enemy, { type: 2, rate: 100, ...info }, null, 100);
        return before - bearer.Arms;
    };
    const basic = { type: 1, isBasicAttack: true };
    const random = Math.random;
    const log = console.log;
    try {
        console.log = () => {};
        Math.random = () => 0;
        hit(basic);
        bearer.applyControl('confusion', 1, confusion, enemy);
        assert.equal(skill.callskill(allies[0], 100), true);
        assert.equal(bearer.State.confusion.rounds, 0, '规避冲突不影响九锡净化');
        assert.deepEqual(allies.map(h => h.Storage.jiuxiHuanglongEvades), [2, 2, 0]);
        assert.ok(messages.some(m => /规避效果冲突.*垒实迎击.*九锡黄龙.*本次施加无效/.test(m)));
        assert.equal(hit(), 0, '保留垒实的一次规避');
        assert.ok(hit() > 0, '垒实耗尽后没有额外的九锡规避');

        assert.equal(skill.callskill(bearer, 100), true);
        assert.equal(bearer.Storage.jiuxiHuanglongEvades, 2, '垒实耗尽后可获得九锡规避');
        assert.equal(hit(), 0);
        bearer.applyControl('confusion', 1, confusion, enemy);
        hit({ ...basic, ignoreEvasion: true });
        assert.equal(bearer.State.confusion.rounds, 0, '规避冲突不影响垒实镇静');
        assert.equal(bearer.HurtArms, 0, '规避冲突不影响垒实恢复');
        assert.equal(bearer.Storage.jiuxiHuanglongEvades, 1);
        assert.ok(messages.some(m => /规避效果冲突.*九锡黄龙.*垒实迎击.*本次施加无效/.test(m)));
        assert.equal(hit(), 0);
        assert.ok(hit() > 0, '九锡耗尽后没有额外的垒实规避');
        hit(basic);
        assert.equal(hit(), 0, '九锡耗尽后可重新获得垒实规避');
    } finally {
        Math.random = random;
        console.log = log;
    }
    console.log('九锡黄龙与垒实迎击的双向规避冲突及消耗后重施验证通过');

    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    withBattleRuntime(() => 0, null, () => {
        manager.Round = 0;
        const unit = (id, camp) => new BattleHero({ ...config, id }, camp, manager, 100);
        const team = manager.BlueTeam.hero = [1015, 1032, 1034].map(id => unit(id, 'blue'));
        const [lu, yue] = manager.RedTeam.hero = [1009, 1058].map(id => unit(id, 'red'));
        lu.callCommandSkill();
        yue.callCommandSkill();
        const baiyi = lu.Skills[lu.Skill];
        assert.ok(team.every(ally => !ally.isAttackLimit()), '预备期间不立即怯战');
        const named = name => __SKILLS__.find(s => s.name === name);
        manager.Round = 1;
        for (const ally of team) {
            ally.triggerContinuousDamage();
            ally.callHook('行动时');
            ally.addState('beInteDamageAdd', 30, 3, named('神兵天降'), lu);
            if (ally !== team[2]) ally.applyControl('activeLimit', 1, named('反计之策').id, lu);
            ally.applyControl('rage', 1, named('妖术'), lu);
            ally.applyNoRecoverUntil(3, lu, named('合纵连横'));
            ally.applyNoRecoverUntil(5, lu, named('驱虎吞狼'));
        }
        const disarmed = team.filter(ally => ally.State.attackLimit.from.skill === baiyi);
        assert.equal(disarmed.length, 2);
        assert.ok(skill.callskill(team[2], 100));
        for (const ally of team) {
            assert.equal(ally.State.rage.rounds, 0);
            if (ally !== team[2]) assert.equal(ally.State.activeLimit.rounds, 1, '以战法编号保存的指挥控制也应保留');
            assert.equal(ally.State.noRecoverUntil, 3);
            assert.equal(ally.getState('beInteDamageAdd', 1), 30);
            assert.ok(ally.State.continuousDamage['指挥·恐慌']);
        }
        team[0].clearAllHarmfulEffects(skill);
        team[1].clearDebuff(skill, team[2]);
        assert.ok(disarmed.every(ally => ally.State.attackLimit.from.skill === baiyi && ally.State.attackLimit.rounds === 2), '主动净化的各入口均须保护指挥怯战');
        manager.Round = 3;
        for (const ally of team) {
            const before = ally.Arms;
            ally.callHook('行动时');
            assert.ok(ally.Arms < before, '九锡不能移除白衣渡江的延迟指挥伤害');
            const after = ally.Arms;
            ally.callHook('行动时');
            assert.equal(ally.Arms, after, '每个目标只结算一次');
            assert.equal(ally.Storage.jiuxiHuanglongEvades, 2, '白衣无视且不消耗九锡规避');
        }
    });
    console.log('九锡净化保留指挥控制、围困、易伤、匠心和白衣延迟伤害');
} finally {
    await vite.close();
}
