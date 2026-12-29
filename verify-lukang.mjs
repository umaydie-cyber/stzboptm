import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const log = console.log;
const random = Math.random;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPlainPortrait, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { calcRecoverAtRate, clacAttackDamage, clacInteDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const lu = regularHeroes.find(h => h.name === '陆抗');
    assert.deepEqual([lu.star, lu.camp, lu.cost, lu.army, lu.limit], [5, 3, 30, 2, 2]);
    assert.deepEqual(lu.attrs, { atk: 82, def: 93, int: 93, spd: 43, des: 16 });
    assert.deepEqual(lu.attrs_grow, { atk: 1.07, def: 1.77, int: 2.05, spd: 0.56, des: 1.40 });
    assert.ok(isPlainPortrait(lu.id) && isPortraitCard(lu.id) && existsSync(`public/assets/card/${lu.id}.png`));
    const skill = __SKILLS__.find(s => s.id === lu.skill);
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.target_type, skill.armies, skill.study],
        ['西陵克晋', 'S', 1, 4, 'self', [2], false]);
    assert.equal(skill.roundRate, 50);
    assert.equal(skill.recoveryRate, 100);
    assert.match(skill.desc, /待验证/);

    console.log = () => {};
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 100,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(level = 10) {
        const battle = new Setup({ blue: team(lu.id, 1039, 1009), red: team(1016, 1020, 1022) });
        const [owner, warrior, scholar] = battle.BlueTeam.hero;
        const [far, middle, front] = battle.RedTeam.hero;
        owner.Skills[lu.skill] = { ...skill, battleLevel: level };
        // 准备回合陆抗双项最高，实际执行前更换属性顺序。
        Object.assign(owner.Attrs, { atk: 400, int: 400 });
        owner.callCommandSkill();
        Object.assign(owner.Attrs, { atk: 90, int: 100 });
        Object.assign(warrior.Attrs, { atk: 260, int: 70 });
        Object.assign(scholar.Attrs, { atk: 80, int: 200 });
        const start = (round, trigger = true) => {
            battle.Round = round;
            Math.random = () => trigger ? 0 : 0.99999;
            owner.callHook('回合开始时');
        };
        const hits = [];
        for (const target of battle.RedTeam.hero) {
            target.addHook('实际受伤后', '记录执行者', (loss, info, actor) => {
                hits.push([actor.Name, target.Name, info.type, info.rate, loss]);
            }, skill, target, 'other');
        }
        return { battle, owner, warrior, scholar, far, middle, front, start, hits };
    }

    {
        const { battle, owner, warrior, scholar, front, start, hits } = setup();
        start(0);
        start(1, false);
        start(1);
        assert.equal(hits.length, 0);
        assert.equal(battle.Record.Records.filter(r => r.msg.includes('判定（50%）')).length, 1);
        Object.assign(warrior, { Arms: 6200, HurtArms: 1800 });
        Object.assign(scholar, { Arms: 4100, HurtArms: 3000 });
        warrior.addState('attackDamageAdd', 35, -1, skill, warrior);
        scholar.addState('inteDamageSub', 15, -1, skill, scholar);
        battle.Round = 2;
        const attack = clacAttackDamage(warrior, front, { type: 1, rate: 180 }, skill);
        const strategy = clacInteDamage(scholar, front, { type: 2, rate: 330 }, skill);
        start(2);
        assert.deepEqual(hits, [
            [warrior.Name, front.Name, 1, 180, attack], [scholar.Name, front.Name, 2, 330, strategy]
        ]);
        for (const [actor, arms, damage] of [[warrior, 6200, attack], [scholar, 4100, strategy]]) {
            const recovery = calcRecoverAtRate(arms, 100);
            assert.equal(actor.Arms, arms + recovery);
            assert.deepEqual(battle.Stats.blue[`${actor.Index}:${lu.skill}`],
                { hero: actor.Name, skill: skill.name, damage, recovery });
        }
        assert.equal(Object.keys(battle.Stats.blue).length, 2);
        start(2);
        assert.equal(hits.length, 2);
        // 同一人两项最高时，两击都用恢复前的兵力，之后只恢复一次。
        Object.assign(owner.Attrs, { atk: 301, int: 240 });
        Object.assign(owner, { Arms: 5000, HurtArms: 5000 });
        start(3);
        assert.deepEqual(hits.slice(2).map(h => h.slice(0, 4)), [
            [owner.Name, front.Name, 1, 180], [owner.Name, front.Name, 2, 380]
        ]);
        assert.equal(owner.Arms, 5000 + calcRecoverAtRate(5000, 100));
        owner.Arms = 0;
        start(4);
        assert.equal(hits.length, 4);
    }
    {
        const { start, hits, warrior, scholar, middle, front } = setup();
        // 两段各自按执行者位置取距离4内的敌军，第一击击倒前锋后再次选敌。
        for (const actor of [warrior, scholar]) {
            const getTarget = actor.getTarget.bind(actor);
            actor.getTarget = (range, count, side) => {
                assert.equal(range, 4);
                return getTarget(range, count, side);
            };
        }
        front.Arms = 1;
        warrior.Arms = scholar.Arms = 6000;
        warrior.HurtArms = scholar.HurtArms = 4000;
        warrior.State.noRecoverUntil = 2;
        start(1);
        assert.deepEqual(hits.map(h => h.slice(0, 2)), [[warrior.Name, front.Name], [scholar.Name, middle.Name]]);
        assert.equal(warrior.Arms, 6000);
        assert.equal(scholar.Arms, 6000 + calcRecoverAtRate(6000, 100));
    }
    for (const [level, int, physical, strategy] of [[1, 80, 90, 90], [10, 60, 180, 155], [10, 184.4, 180, 310.5]]) {
        const { warrior, scholar, owner, start, hits } = setup(level);
        warrior.Arms = 0;
        owner.Attrs.int = 50;
        scholar.Attrs.int = int;
        start(1);
        assert.deepEqual(hits.map(h => [h[0], h[3]]), [[owner.Name, physical], [scholar.Name, strategy]]);
    }
    log('陆抗与西陵克晋的动态选人、双段伤害、射程、恢复、禁疗、回合判定和统计验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
