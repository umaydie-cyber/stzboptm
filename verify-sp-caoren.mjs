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
    const hero = regularHeroes.find(h => h.name === 'SP曹仁');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [2, 5, 30, 2, 2]);
    assert.deepEqual(hero.attrs, { atk: 88, def: 96, int: 74, spd: 57, des: 13 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.81, def: 2.26, int: 0.74, spd: 0.83, des: 1.02 });
    assert.ok(isPortraitCard(hero.id) && existsSync(`public/assets/card/${hero.id}.png`));
    const skill = __SKILLS__.find(s => s.id === hero.skill);
    assert.deepEqual([skill.name, skill.level, skill.type, skill.rate, skill.limit, skill.target, skill.armies, skill.study],
        ['平壑拒吴', 'A', 2, 40, 4, 2, [2], false]);
    assert.ok(skill.causesAttackDamage && !skill.ready);

    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    console.log = () => {};
    const team = ids => ({ morale: 100, heros: ids.map(id => createHeroConfig(id)),
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 } });
    function setup() {
        const battle = new Setup({ blue: team([hero.id, 1009, 1026]), red: team([1016, 1020, 1022]) });
        const [cao] = battle.BlueTeam.hero;
        const [rear, middle, front] = battle.RedTeam.hero;
        // 站大营时距离4只覆盖敌方中军、前锋，敌方大营两项均最低也不能选。
        rear.Attrs.def = rear.Arms = 1;
        middle.Attrs.def = 100;
        front.Attrs.def = 200;
        front.Arms = 5000;
        return { battle, cao, rear, middle, front };
    }

    for (let level = 1; level <= 10; level++) {
        const { battle, cao, rear, middle, front } = setup();
        const hits = [];
        for (const target of [rear, middle, front]) {
            target.beHurt = (source, info, tactic) => {
                assert.equal(source, cao);
                assert.equal(tactic.id, skill.id);
                hits.push([target.Id, info.type, info.rate]);
            };
        }
        const tactic = skillForBattle(skill, level);
        assert.equal(tactic.callskill(cao, 0), false);
        assert.equal(tactic.callskill(cao, 100, false, 2), false);
        assert.ok(tactic.callskill(cao, 100));
        const rate = Math.round(1050 * (level + 8) / 9) / 10;
        assert.deepEqual(hits, [[middle.Id, 1, rate], [front.Id, 1, rate]]);
        assert.deepEqual([rear, middle, front].map(t => t.State.attackLimit.rounds), [0, 2, 2]);
        const controls = battle.Record.Records.filter(r => r.predicate?.includes(skill.name) && r.msg.includes('陷入怯战'));
        assert.equal(controls.length, 2);
    }

    for (const acted of [false, true]) {
        const { battle, cao, middle, front } = setup();
        const act = round => {
            front.LastActionRound = battle.Round = round;
            front.clearStateRounds();
        };
        if (acted) act(1);
        const hits = [];
        middle.beHurt = () => { hits.push(middle.Id); middle.Arms = 4000; };
        front.beHurt = () => hits.push(front.Id);
        const cast = () => skill.callskill(cao, 0, true);
        cast();
        assert.deepEqual(hits, [middle.Id, middle.Id]);
        assert.equal(front.State.attackLimit.rounds, 2);
        front.applyControl('confusion', 1, __SKILLS__.find(s => s.id === 1014), cao);
        const first = acted ? 2 : 1;
        act(first);
        assert.ok(front.isAttackLimit());
        act(first + 1);
        assert.equal(front.State.confusion.rounds, 0);
        battle.Round = first + 2;
        cast();
        assert.equal(front.State.attackLimit.rounds, 1);
        assert.ok(battle.Record.Records.some(r => r.msg.includes('怯战效果冲突') && r.msg.includes('平壑拒吴')));
        act(first + 2);
        assert.ok(!front.isAttackLimit());
        cast();
        assert.equal(front.State.attackLimit.rounds, 2);
    }

    // 中军阵亡后大营进入射程。第二击若击败大营，战斗结束，不再施加怯战。
    for (const rearArms of [1, 10000]) {
        const { battle, cao, rear, middle, front } = setup();
        middle.Arms = 1;
        rear.Arms = rearArms;
        assert.ok(skill.callskill(cao, 100));
        assert.equal(middle.Arms, 0);
        if (rearArms === 1) {
            assert.ok(battle.Over && rear.Arms === 0);
            assert.equal(front.Arms, 5000);
            assert.ok(!front.isAttackLimit());
        } else {
            assert.ok(front.Arms < 5000 && front.isAttackLimit() && rear.isAttackLimit());
        }
    }
    log('SP曹仁与平壑拒吴的属性、画像、等级刻度、选敌、两段伤害与怯战冲突和到期验证通过');
} finally {
    console.log = log;
    await vite.close();
}
