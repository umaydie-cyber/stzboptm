import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, getHeroPortraitId, isPlainPortrait, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === '妲己');
    assert.deepEqual([hero.female, hero.camp, hero.star, hero.cost, hero.army, hero.limit], [true, 5, 5, 30, 2, 2]);
    assert.deepEqual(hero.attrs, { atk: 70, def: 76, int: 87, spd: 56, des: 15 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.41, def: 1.53, int: 1.76, spd: 0.75, des: 1.35 });
    assert.ok(isPlainPortrait(hero.id) && isPortraitCard(hero.id));
    assert.ok(existsSync(`public/assets/card/${getHeroPortraitId(hero.id)}.png`));
    const skill = name => __SKILLS__.find(s => s.name === name);
    const main = skill('青丘媚祸');
    assert.deepEqual([main.id, main.level, main.type, main.target_type, main.target, main.limit, main.armies, main.study],
        [hero.skill, 'A', 1, 'enemy', 1, 4, [2], false]);

    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 120, generalPlatformLevel: 0,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(red = team(1040), blue = team(1003, hero.id)) {
        const battle = new Setup({ blue, red }, { strictErrors: true });
        const owner = battle.BlueTeam.hero.find(h => h.Id === hero.id);
        const target = battle.RedTeam.hero.at(-1);
        owner.callCommandSkill();
        owner.Attrs.int = 200;
        battle.Round = 1;
        const trigger = () => owner.callHook('实际受伤后', 100, { type: 1 }, target);
        const begin = (round, unit = target) => {
            battle.ActingHero = unit;
            unit.LastActionRound = battle.Round = round;
            unit.clearStateRounds();
            unit.callHook('行动前');
            unit.callHook('行动时');
            unit.markActionControls();
        };
        return { battle, owner, target, trigger, begin, records: battle.Record.Records, ally: battle.BlueTeam.hero[0] };
    }
    const penalties = target => ['attackDamageSub', 'inteDamageSub'].map(name => target.getState(name, 1));
    const amounts = records => records.filter(r => r.damageModifiers)
        .map(r => r.damageModifiers.entries.find(e => e.name === main.name)?.value);

    withBattleRuntime(() => 0, null, () => {
        // 保持洗牌顺序，第100次随机数指定抽取位置，验证每个实测概率的成功和失败边界。
        const samples = [[140,65,33], [150,66,35], [160,67,36], [170,68,38], [180,70,39],
            [190,72,41], [200,73,42], [210,74,44], [220,76,45]];
        for (const [int, chance, reduction] of samples) {
            const { owner, target, trigger } = setup();
            owner.Attrs.int = int;
            for (const roll of [chance, chance - 1]) {
                let draws = 0;
                withBattleRuntime(() => ++draws === 100 ? (roll + 0.5) / 100 : 0.999, null, trigger);
                const value = roll < chance ? reduction : 0;
                assert.deepEqual(penalties(target), [value, value], `${int}谋略，概率${chance}%，抽取位置${roll}`);
            }
        }
        {
            const { owner, target, records, trigger } = setup();
            owner.Morale = 100;
            trigger();
            assert.ok(records.some(r => r.msg?.includes('士气修正后65%')));
            assert.deepEqual(penalties(target), [42, 42]);
            target.clearAllHarmfulEffects(skill('不动如山'));
            target.callHook('行动前');
            assert.equal(target.isRage(), false, '被动净化也能清除暴走预备');
            assert.deepEqual(penalties(target), [0, 0]);
        }
        for (const acted of [false, true]) {
            const { battle, owner, target, trigger, begin, records } = setup(team(1034, 1040));
            if (acted) begin(1);
            trigger();
            trigger();
            assert.equal(target.isRage(), false, '只预备，不改变本次行动选敌');
            assert.deepEqual(penalties(target), [84, 84]);
            const first = acted ? 2 : 1;
            begin(first);
            const control = target.State.rage;
            assert.equal(control.from.skill.id, main.id);
            assert.equal(control.rounds, 1);
            assert.ok(target.getTarget(4, Infinity).includes(battle.RedTeam.hero[0]), '暴走时友军可成为攻击目标');
            battle.Round++;
            target.callHook('回合开始时');
            trigger();
            assert.equal(target.State.rage, control);
            assert.deepEqual(penalties(target), [126, 126], '暴走冲突时仍能叠加降伤');
            assert.equal(records.filter(r => /暴走效果冲突.*青丘媚祸.*青丘媚祸.*无效/.test(r.msg)).length, 2);
            let seen;
            target.addHook('行动前', '到期检查', () => { seen = target.isRage(); }, main, owner);
            begin(first + 1);
            assert.equal(seen, false);
            assert.equal(target.isRage(), false);
            trigger();
            begin(first + 2);
            assert.equal(target.isRage(), true, '到期后可再次施加');
        }
        for (const name of ['九锡黄龙', '全军突击', '靖边*5', '敛众定气']) {
            const { battle, owner, target, trigger, begin } = setup(team(name === '九锡黄龙' ? 1034 : 1039, 1040));
            const caster = battle.RedTeam.hero[0];
            trigger();
            for (const active of [false, true]) {
                if (active) begin(1);
                target.applyControl('confusion', 1, skill('浑水摸鱼'), owner);
                assert.ok(skill(name).callskill(caster, 100));
                assert.equal(target.State.confusion.rounds, 0, name + '确实执行了净化');
                assert.equal(target.isRage(), active, name + '保留指挥暴走预备和生效中的暴走');
                assert.deepEqual(penalties(target), [42, 42]);
            }
            target.clearAllHarmfulEffects(skill('不动如山'));
            assert.equal(target.isRage(), false);
            assert.deepEqual(penalties(target), [0, 0]);
        }
        {
            const { target, owner, begin, trigger } = setup();
            target.applyControl('rage', 2, skill('妖术'), owner);
            target.applyControl('confusion', 1, skill('浑水摸鱼'), owner);
            begin(1);
            target.skipRoundByConfusion();
            trigger();
            begin(2);
            assert.equal(target.State.confusion.rounds, 0);
            assert.equal(target.State.rage.rounds, 1);
            begin(3);
            assert.equal(target.isRage(), false);
        }
        for (const type of [1, 2, 3, 4]) {
            const { owner, target, trigger, ally, records } = setup();
            trigger();
            owner.Attrs.int = 220;
            trigger();
            ally.Storage.evadeNextDamage = true;
            ally.beHurt(target, { type, rate: 100 });
            assert.deepEqual(penalties(target), [87, 87], '规避不消耗层数');
            ally.beHurt(target, { type, rate: 100 });
            assert.deepEqual(penalties(target), [0, 0]);
            ally.beHurt(target, { type: type === 1 ? 2 : 1, rate: 100 });
            assert.deepEqual(amounts(records), [-87, undefined], '一次消耗全部层数');
        }
        {
            const { target, trigger, ally, records } = setup();
            trigger();
            const snapshot = { type: 2, rate: 100, troopBaseDamage: 0, damageModifiers: { total: 0, entries: [] } };
            ally.beHurtByNum(target, snapshot, null, 0);
            assert.deepEqual(penalties(target), [42, 42], '零伤害不消耗');
            ally.beHurtByNum(target, { ...snapshot, commandSnapshot: true, passiveReductionOnly: true,
                strategyDamageBeforeModifiers: 100 }, skill('白衣渡江'), 100);
            assert.deepEqual(penalties(target), [42, 42], '白衣不消耗降伤');
            assert.equal(amounts(records).at(-1), undefined);
            const before = ally.Arms;
            ally.beHurtByNum(target, { ...snapshot, type: 4 }, null, 100);
            assert.equal(before - ally.Arms, 58, '持续伤害按实际命中时的降幅计算');
            assert.deepEqual(penalties(target), [0, 0]);
        }
        {
            const { owner, target, trigger, ally, records } = setup();
            const shiji = skill('始计');
            shiji.callskill(ally);
            ally.callHook('行动前');
            const original = penalties(target);
            trigger();
            assert.deepEqual(penalties(target), original, '已有始计时不叠加另一指挥降伤');
            assert.ok(records.some(r => /冲突.*始计.*青丘媚祸.*无效/.test(r.msg)));
            ally.beHurt(target, { type: 1, rate: 100 });
            assert.deepEqual(penalties(target), [0, 0]);
            trigger();
            ally.callHook('行动前');
            assert.deepEqual(penalties(target), [42, 42]);
            assert.ok(records.some(r => /冲突.*青丘媚祸.*始计.*无效/.test(r.msg)));
            assert.equal(owner.IsFemale, true);
        }
        {
            const { owner, target, trigger, ally, records } = setup();
            trigger();
            trigger();
            const attackGroup = {};
            owner.beHurt(target, { type: 1, rate: 100, attackGroup });
            ally.beHurt(target, { type: 1, rate: 100, attackGroup });
            assert.deepEqual(penalties(target), [42, 42], '同段群攻中新触发的层数留给下一段');
            ally.beHurt(target, { type: 2, rate: 100 });
            assert.deepEqual(amounts(records), [-84, -84, -42]);
            assert.deepEqual(penalties(target), [0, 0]);
        }
        {
            const { owner, target, trigger, ally, records } = setup();
            target.addState('attackDamageSub', 25, 3, skill('无心恋战'), owner);
            trigger();
            assert.deepEqual(penalties(target), [25, 42]);
            ally.beHurt(target, { type: 2, rate: 100 });
            assert.deepEqual(penalties(target), [25, 0]);
            assert.ok(records.some(r => /冲突.*无心恋战.*青丘媚祸.*无效/.test(r.msg)));
        }
        {
            const { owner, target, trigger, begin, records } = setup();
            owner.Storage.evadeNextDamage = true;
            owner.beHurt(target, { type: 1, rate: 100 });
            owner.beHurtByNum(target, { type: 2, rate: 100 }, null, 0);
            assert.ok(!records.some(r => r.msg?.includes('受伤判定')));
            target.CommandImmune = true;
            trigger();
            assert.deepEqual(penalties(target), [0, 0]);
            target.CommandImmune = false;
            target.Storage.strategyCampInsight = true;
            trigger();
            begin(1);
            assert.equal(target.isRage(), false);
            assert.deepEqual(penalties(target), [42, 42]);
        }
        {
            const { battle, trigger } = setup(team(1002, 1039, 1040), team(hero.id, 1003, 1008));
            const [far, mid, front] = battle.RedTeam.hero;
            withBattleRuntime(() => 0.999, null, () => {
                battle.BlueTeam.hero[0].Attrs.int = 400;
                trigger();
            });
            assert.deepEqual(penalties(far), [0, 0], '大营相距5，排除在距离4外');
            assert.deepEqual(penalties(mid), [72, 72]);
            assert.deepEqual(penalties(front), [0, 0]);
        }
        const battle = new BattleManger({ blue: team(hero.id), red: team(1002) }, { strictErrors: true });
        assert.ok(battle.Record.Records.some(r => r.msg?.includes('因【青丘媚祸】陷入暴走')));
        assert.ok(amounts(battle.Record.Records).some(v => v < 0));
    });
    console.log('妲己属性、卡面、9组实测、暴走时序、净化、降伤叠加与整场战报通过');
} finally {
    await vite.close();
}
