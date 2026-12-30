import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { skillForBattle } = await vite.ssrLoadModule('/src/battle/equippedSkillLevels.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { treasureEvaluationVariants } = await vite.ssrLoadModule('/src/battle/treasures.js');
    const hero = regularHeroes.find(h => h.name === '法正');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [1, 5, 30, 3, 2]);
    assert.deepEqual(hero.attrs, { atk: 60, def: 85, int: 99, spd: 91, des: 4 });
    assert.deepEqual(hero.attrs_grow, { atk: 0.78, def: 1.36, int: 2.18, spd: 1.46, des: 0.32 });
    assert.ok(isPortraitCard(hero.id) && existsSync(`public/assets/card/${hero.id}.png`));
    const main = __SKILLS__.find(s => s.id === hero.skill);
    const learned = __SKILLS__.find(s => s.name === '兼弱攻昧');
    const spec = s => [s.name, s.level, s.type, s.rate, s.limit, s.target_type, s.target, s.armies, s.study];
    assert.deepEqual(spec(main), ['难知如阴', 'S', 1, '--', 2, 'friend', 1, [3], false]);
    assert.deepEqual(spec(learned), ['兼弱攻昧', 'A', 2, 35, 4, 'enemy', 1, [1, 2, 3], true]);
    console.log = () => {};
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        morale: 100, heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })),
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(level = 10, first = 1016) {
        const blue = team(first, 1039, hero.id);
        blue.heros[0].equipskill = [learned.id, 0];
        blue.heros[0].skillLevels = { [learned.id]: level };
        const battle = new Setup({ blue, red: team(1009, 1020, 1022) });
        const [rear, guan, fa] = battle.BlueTeam.hero;
        fa.Skills[main.id] = skillForBattle(main, level);
        fa.callCommandSkill();
        const act = round => {
            fa.LastActionRound = battle.Round = round;
            fa.callHook('行动前');
        };
        return { battle, rear, guan, fa, act, enemies: battle.RedTeam.hero };
    }

    // 第3回合是第二次生效，两名友军均受益。其余奇数回合重新随机选一人。
    {
        const { fa, battle, act, rear, guan } = setup();
        for (let round = 1; round <= 8; round++) {
            act(round);
            const selected = battle.BlueTeam.hero.filter(h => h.getNanzhiRuyin(h.Skills[h.Skill]));
            assert.equal(selected.length, [1, 0, 2, 0, 1, 0, 1, 0][round - 1]);
            assert.ok(!fa.Storage.nanzhiRuyin);
        }
        assert.equal(battle.Record.Records.filter(r => r.predicate?.includes('难知如阴')).length, 5);
        assert.ok(!rear.getNanzhiRuyin(rear.Skills[rear.Skill]) && !guan.getNanzhiRuyin(guan.Skills[guan.Skill]));
    }
    for (const [level, speed, bonus, skipRate] of [[1, 80, 60, 30], [10, 200, 120, 78], [10, 300, 120, 93]]) {
        const { fa, rear, act, guan } = setup(level);
        fa.Attrs.spd = speed;
        act(3);
        const rates = [];
        for (const id of [rear.Skill, learned.id]) {
            rear.Skills[id] = { ...rear.Skills[id], callskill(_, rate) { rates.push(rate); return false; } };
        }
        rear.callActiveSkill();
        act(4);
        rear.callActiveSkill();
        assert.deepEqual(rates, [30 + bonus, 35, 30, 35]);
        assert.equal(guan.Storage.nanzhiRuyin.skipRate, skipRate);
        assert.ok(!guan.getNanzhiRuyin(guan.Skills[guan.Skill]));
    }
    // 不补选非主动、已行动或免疫指挥的目标。法正阵亡后停止触发。
    {
        const { fa, rear, guan, act } = setup(10, 1009);
        act(3);
        assert.ok(!rear.Storage.nanzhiRuyin);
        assert.ok(guan.Storage.nanzhiRuyin);
        fa.Arms = 0;
        rear.Arms = 0;
        act(5);
        assert.equal(guan.Storage.nanzhiRuyin.round, 3);
    }
    {
        const { rear, guan, act } = setup();
        rear.LastActionRound = 3;
        guan.CommandImmune = true;
        act(3);
        assert.ok(!rear.Storage.nanzhiRuyin && !guan.Storage.nanzhiRuyin);
        guan.CommandImmune = false;
        rear.Arms = 0;
        act(5);
        assert.equal(guan.Storage.nanzhiRuyin.round, 5);
    }
    // 只在主战法开始准备时判定。跳过和正常准备完成都只结算一次。
    for (const skip of [true, false]) {
        const { fa, guan, act, enemies, battle } = setup();
        fa.Attrs.spd = 200;
        fa.getRealSkillRate = base => {
            assert.equal(base, 78);
            return skip ? 100 : 0;
        };
        let hits = 0, casts = 0;
        for (const enemy of enemies) enemy.beHurt = () => { hits++; };
        guan.addHook('主动主战法发动后', '主战法计数', () => { casts++; }, main, fa);
        act(3);
        guan.callActiveSkill();
        assert.equal(hits, skip ? 3 : 0);
        assert.equal(casts, skip ? 1 : 0);
        if (!skip) {
            act(4);
            guan.callActiveSkill();
            assert.equal(hits, 3);
            assert.equal(casts, 1);
        }
        assert.equal(battle.Record.Records.filter(r => r.msg?.includes('【难知如阴】判定')).length, 1);
    }
    {
        const { fa, guan, rear, act, battle } = setup();
        fa.Attrs.spd = 400;
        act(2);
        let casts = 0;
        const resolve = () => { casts++; };
        guan.addReadySkill(guan.Skills[guan.Skill], 1, resolve);
        act(3);
        guan.callActiveSkill();
        assert.equal(casts, 1);
        assert.ok(!battle.Record.Records.some(r => r.msg?.includes('【难知如阴】判定')));
        guan.addReadySkill(guan.Skills[guan.Skill], 2, resolve);
        const carried = __SKILLS__.find(s => s.name === '一骑当千');
        rear.addReadySkill(carried, 1, resolve);
        assert.equal(casts, 1);
        assert.equal(guan.IN_READY_SKILL.find(Boolean).round, 1);
        assert.equal(rear.IN_READY_SKILL.find(Boolean).round, 1);
        assert.equal(battle.Record.Records.filter(r => r.msg?.includes('【难知如阴】判定')).length, 1);
    }
    // 第二次准备由掩日跳过一回合。法正只加发动率，不能再跳过张飞剩余的一回合。
    const yanri = treasureEvaluationVariants().find(t => t.id === 'yanri' && t.wengu === 6);
    assert.ok(yanri);
    for (const [id, remaining] of [[1040, 1], [1039, 0]]) {
        const { fa, rear, guan, act, battle, enemies } = setup(10, id);
        guan.Arms = 0; // 让法正每次都选中大营
        fa.Attrs.spd = 400;
        rear.Treasure = yanri;
        rear.SkillsOrder = [rear.Skill];
        for (const enemy of enemies) enemy.beHurt = () => {};
        let casts = 0;
        rear.addHook('主动主战法发动后', '主战法计数', () => { casts++; }, main, fa);
        const run = round => {
            act(round);
            rear.callActiveSkill();
            return rear.IN_READY_SKILL.find(Boolean)?.round ?? 0;
        };
        assert.equal(run(1), remaining);
        if (remaining) assert.equal(run(2), 0);
        assert.equal(casts, 1);
        const start = battle.Record.Records.length;
        assert.equal(run(3), remaining);
        assert.equal(casts, remaining ? 1 : 2);
        const messages = battle.Record.Records.slice(start).map(r => r.msg ?? '');
        const skill = rear.Skills[rear.Skill];
        const rate = rear.getRealSkillRate(skill.rate) + rear.getTreasureMainRateBonus(skill) + 120;
        assert.ok(messages.some(m => m.includes(`【${skill.name}】发动率为${rate}%`)));
        assert.equal(messages.filter(m => m.includes('效果冲突') && m.includes('掩日·谋断') && m.includes('难知如阴')).length, 1);
        assert.ok(!messages.some(m => m.includes('【难知如阴】判定')));
        if (remaining) assert.equal(run(4), 0);
        assert.equal(casts, 2);
        assert.equal(run(5), remaining);
        assert.equal(battle.Record.Records.filter(r => r.msg?.includes('【难知如阴】判定')).length, 2);
    }
    // 袁绍的递减与法正的加成共同参与判定。法正不能绕过犹豫。
    {
        const { rear, guan, act, enemies } = setup(10, 1010);
        act(3);
        let hits = 0;
        for (const enemy of enemies) enemy.beHurt = () => { hits++; };
        rear.SkillsOrder = [rear.Skill];
        rear.RATE_VAL[rear.Skill] = { value: -80, rounds: -1 };
        rear.callActiveSkill();
        assert.equal(hits, 2);
        guan.applyControl('activeLimit', 1, enemies[0].Skills[enemies[0].Skill], enemies[0]);
        guan.callActiveSkill();
        assert.equal(hits, 2);
        assert.ok(!guan.IN_READY_SKILL.some(Boolean));
    }
    // 拆解战法的两击分别在有效距离内择敌。第一击击倒目标时重选，存活时允许两击同人。
    for (const [level, intelligence, physical, strategy] of [[1, 80, 100, 79.5], [10, 230, 200, 318]]) {
        const { rear, enemies } = setup(level);
        const [far, middle, front] = enemies;
        const tactic = rear.Skills[learned.id];
        const hits = [];
        rear.Attrs.int = intelligence;
        far.Attrs.def = far.Attrs.int = 1;
        middle.Attrs.def = front.Attrs.int = 20;
        middle.Attrs.int = front.Attrs.def = 100;
        for (const e of enemies) e.beHurt = (_, info) => hits.push([e.Id, info.type, info.rate]);
        assert.equal(tactic.callskill(rear, 0), false);
        assert.equal(tactic.callskill(rear, 100, false, 2), false);
        assert.ok(tactic.callskill(rear, 100));
        assert.deepEqual(hits.splice(0), [[middle.Id, 1, physical], [front.Id, 2, strategy]]);
        middle.Attrs.int = 10;
        tactic.callskill(rear, 100);
        assert.deepEqual(hits.splice(0), [[middle.Id, 1, physical], [middle.Id, 2, strategy]]);
        middle.beHurt = () => { middle.Arms = 0; };
        tactic.callskill(rear, 100);
        // 敌军中军阵亡，原先距离5的大营进入距离4，且其谋略最低。
        assert.deepEqual(hits, [[far.Id, 2, strategy]]);
    }
    log('法正属性与画像、难知如阴选人和准备、兼弱攻昧选敌及伤害验证通过');
} finally {
    console.log = log;
    await vite.close();
}
