import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard, isFramedCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { clacInte2Damage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const hero = regularHeroes.find(h => h.name === '贾诩' && h.camp === 5);
    assert.deepEqual([hero.star, hero.cost, hero.army, hero.limit], [5, 30, 2, 3]);
    assert.deepEqual(hero.attrs, { atk: 52, def: 81, int: 98, spd: 34, des: 13 });
    assert.deepEqual(hero.attrs_grow, { atk: 0.96, def: 1.64, int: 2.48, spd: 0.45, des: 1.44 });
    assert.ok(isPortraitCard(hero.id) && !isFramedCard(hero.id) && existsSync(`public/assets/card/${hero.id}.png`));
    console.log = () => {};
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = ids => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 100,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(int = 160) {
        const blue = team([hero.id, 1336, 1239]);
        blue.heros[0].equipskill = [1376]; // 袭屯夺气
        const red = team([1016, 1020, 1022]);
        red.heros[0].equipskill = [1121]; // 道行险阻
        red.heros[1].equipskill = [1015]; // 垒实迎击
        const battle = new Setup({ blue, red });
        const [jia, xun] = battle.BlueTeam.hero;
        const [far, middle, front] = battle.RedTeam.hero;
        battle.Round = 1;
        jia.Attrs.int = int;
        const skill = jia.Skills[jia.Skill];
        const cast = (range = skill.limit) => skill.callskill(jia, 100, false, range);
        return { battle, jia, xun, far, middle, front, skill, cast };
    }
    const curse = target => target.State.continuousDamage['妖术'];
    const attempt = target => target.callHook('尝试发动战法前', target.Skills[target.Skill]);
    const attrs = target => [target.Attrs.atk, target.Attrs.int].map(n => Number(n.toFixed(2)));
    {
        const { skill, jia, cast, battle } = setup();
        assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.rate, skill.target, skill.study, skill.armies],
            ['算无遗策', 'A', 2, 5, 35, 2, false, [2]]);
        assert.equal(skill.callskill(jia, 0), false);
        assert.equal(cast(2), false);
        assert.ok(cast());
        assert.equal(battle.RedTeam.hero.filter(curse).length, 2);
        assert.equal(battle.BlueTeam.hero.filter(curse).length, 0);
    }
    for (const [int, loss, rate] of [[40, 15.4, 98], [80, 22, 140], [160, 34, 250], [200, 40, 305]]) {
        const { jia, far, middle, front, skill, cast } = setup(int);
        const before = attrs(middle);
        assert.ok(cast(4));
        assert.equal(curse(far), undefined);
        assert.equal(curse(front).rate, rate);
        assert.equal(curse(middle).rate, rate);
        assert.deepEqual(attrs(middle), before.map(value => Number((value - loss).toFixed(2))));
        const expected = clacInte2Damage(jia, middle, { type: 4, rate, kind: '妖术' }, skill);
        const arms = middle.Arms;
        attempt(middle);
        assert.equal(arms - middle.Arms, expected);
    }
    {
        const { battle, jia, far, skill, cast } = setup();
        jia.getTarget = () => [far];
        cast();
        const arms = far.Arms;
        const damage = curse(far).damage;
        far.callHook('尝试发动战法前', { type: 3 });
        far.triggerContinuousDamage();
        far.triggerContinuousDamage(false, true);
        assert.equal(far.Arms, arms);
        // 第一个主动战法发动失败，第二个成功。每次判定前各结算一次。
        far.getRealSkillRate = rate => rate === 30 ? 0 : 100;
        far.callActiveSkill();
        const messages = battle.Record.Records.map(r => r.msg);
        assert.ok(messages.some(msg => msg.includes('【驱虎吞狼】未发动')));
        assert.ok(messages.includes('发动【道行险阻】'));
        assert.equal(messages.filter(msg => msg.includes('触发【算无遗策】妖术诅咒')).length, 2);
        assert.equal(arms - far.Arms, 2 * damage);
        assert.equal(battle.Stats.blue[`${jia.Index}:${skill.id}`].damage, 2 * damage);
        far.applyControl('activeLimit', 1, skill, jia);
        far.callActiveSkill();
        assert.equal(arms - far.Arms, 2 * damage);
    }
    for (const acted of [false, true]) {
        const { battle, jia, middle, cast } = setup();
        const before = attrs(middle);
        if (acted) middle.LastActionRound = 1;
        cast(4);
        const original = curse(middle);
        const arms = middle.Arms;
        const first = acted ? 2 : 1;
        for (let round = first; round < first + 2; round++) {
            battle.Round = middle.LastActionRound = round;
            middle.clearStateRounds();
            middle.triggerContinuousDamage(false, true);
            attempt(middle);
        }
        battle.Round = first + 2;
        middle.triggerContinuousDamage();
        assert.equal(arms - middle.Arms, 2 * original.damage);
        jia.Attrs.int = 80;
        cast(4);
        assert.equal(curse(middle), original);
        assert.notDeepEqual(attrs(middle), before);
        middle.LastActionRound = battle.Round;
        middle.clearStateRounds();
        assert.equal(curse(middle), undefined);
        assert.deepEqual(attrs(middle), before);
        attempt(middle);
        assert.equal(arms - middle.Arms, 2 * original.damage);
        cast(4);
        assert.equal(curse(middle).rate, 140);
        jia.Attrs.int = 200;
        cast(4);
        const stronger = curse(middle);
        assert.equal(stronger.rate, 305);
        const currentArms = middle.Arms;
        attempt(middle);
        assert.equal(currentArms - middle.Arms, stronger.damage);
        middle.clearActiveDebuffs({ name: '净化' });
        assert.deepEqual(attrs(middle), before);
        assert.equal(curse(middle), undefined);
        attempt(middle);
        assert.equal(currentArms - middle.Arms, stronger.damage);
    }
    {
        const { jia, middle, cast } = setup();
        middle.callPassiveSkill();
        middle.getRealSkillRate = () => 100;
        const before = attrs(middle);
        cast(4);
        middle.beHurt(jia, { type: 1, rate: 100, isBasicAttack: true });
        assert.deepEqual(attrs(middle), before);
        assert.equal(curse(middle), undefined);
        assert.equal(middle.Storage.suanwuYice, undefined);
        cast(4);
        assert.equal(curse(middle).rate, 250);
    }
    {
        const { battle, xun, jia, middle, front, cast } = setup();
        battle.Round = 0;
        xun.callCommandSkill();
        battle.Round = 1;
        let rolls = 0;
        xun.getRealSkillRate = base => { assert.equal(base, 40); rolls++; return 100; };
        jia.Skills[1376].callskill(jia, 100, true);
        const events = [];
        middle.addHook('实际受伤后', '联动顺序', (_, info) => events.push(info.type), xun.Skills[xun.Skill], xun);
        cast(4);
        assert.equal(rolls, 4);
        assert.deepEqual(events, [2, 4, 2, 4]);
        for (const target of [middle, front]) {
            assert.deepEqual(target.State.continuousDamage['恐慌'].attributeRemaining, { atk: 3, def: 4, int: 3, spd: 4 });
            target.clearActiveDebuffs({ name: '净化' });
        }
        assert.equal(rolls, 4);
    }
    log('群贾诩与算无遗策的属性、倍率、主动尝试、行动边界、覆盖、净化及汉荀彧、袭屯夺气联动验证通过');
} finally {
    console.log = log;
    await vite.close();
}
