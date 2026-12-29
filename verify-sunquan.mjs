import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const hero = __HEROS__.find(item => item.name === '孙权');
    const skill = __SKILLS__.find(item => item.id === hero.skill);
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
        ally.State.confusion = { rounds: 2, from: { hero: null, skill: 0 } };
        ally.State.continuousDamage.burn = { rounds: 2 };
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
        bearer.State.confusion = { rounds: 1, from: { hero: enemy, skill: 0 } };
        assert.equal(skill.callskill(allies[0], 100), true);
        assert.equal(bearer.State.confusion.rounds, 0, '规避冲突不影响九锡净化');
        assert.deepEqual(allies.map(h => h.Storage.jiuxiHuanglongEvades), [2, 2, 0]);
        assert.ok(messages.some(m => /规避效果冲突.*垒实迎击.*九锡黄龙.*本次施加无效/.test(m)));
        assert.equal(hit(), 0, '保留垒实的一次规避');
        assert.ok(hit() > 0, '垒实耗尽后没有额外的九锡规避');

        assert.equal(skill.callskill(bearer, 100), true);
        assert.equal(bearer.Storage.jiuxiHuanglongEvades, 2, '垒实耗尽后可获得九锡规避');
        assert.equal(hit(), 0);
        bearer.State.confusion = { rounds: 1, from: { hero: enemy, skill: 0 } };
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
} finally {
    await vite.close();
}
