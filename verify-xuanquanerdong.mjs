import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    console.log = () => {};
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(s => s.name === '悬权而动');
    assert.deepEqual([skill.level, skill.type, skill.study, skill.limit, skill.target_type, skill.target, skill.armies],
        ['A', 1, true, 3, 'friend', 2, [1, 2, 3]]);

    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        morale: 100, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 },
        heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] }))
    });
    function setup(level, immune = false) {
        const blue = team(1009, 1337, 1026);
        blue.heros[1].equipskill = [skill.id, 0];
        blue.heros[1].skillLevels = { [skill.id]: level };
        const battle = new Setup({ blue, red: team(1016, 1020, 1022) });
        const [a, source, b] = battle.BlueTeam.hero;
        const enemy = battle.RedTeam.hero[1];
        if (immune) a.CommandImmune = true;
        source.callCommandSkill();
        const hit = (unit, type, damage = 1, attackGroup) =>
            enemy.beHurt(unit, { type, rate: 20, attackGroup }, null, damage);
        return { battle, source, a, b, hit };
    }
    const boosts = hero => [hero.getState('attackDamageAdd', 1), hero.getState('inteDamageAdd', 1)];
    const levels = [15, 16.7, 18.3, 20, 21.7, 23.3, 25, 26.7, 28.3, 30];
    for (const [index, bonus] of levels.entries()) {
        const { battle, source, a, b, hit } = setup(index + 1);
        battle.Round = 1;
        hit(a, 1);
        assert.equal(a.Morale, 103);
        source.Morale = 200;
        battle.Round = 3;
        source.callHook('回合开始时');
        source.callHook('行动前');
        assert.deepEqual(boosts(a), [0, 0]);
        b.Morale = 110;
        source.callHook('行动时');
        assert.deepEqual(boosts(source), [0, 0], '排除士气最高的施法者');
        assert.deepEqual(boosts(a), [0, 0]);
        assert.deepEqual(boosts(b), [bonus, bonus], '按行动时的士气选择');
        a.Morale = 180;
        source.callHook('行动时');
        for (battle.Round = 4; battle.Round <= 8; battle.Round++) {
            b.clearStateRounds();
            source.callHook('行动时');
        }
        assert.deepEqual(boosts(a), [0, 0]);
        assert.deepEqual(boosts(b), [bonus, bonus], '增伤保持至战斗结束');
    }
    {
        const { battle, source, a, b, hit } = setup();
        hit(a, 1);
        battle.Round = 1;
        hit(source, 1);
        hit(a, 1, 0);
        a.callHook('造成伤害后', a, b, {}, null, 1);
        assert.deepEqual([source.Morale, a.Morale], [100, 100]);
        const group = {};
        for (const type of [1, 2, 3, 4]) hit(a, type, 1, group);
        assert.deepEqual([a.Morale, b.Morale], [112, 100], '每段伤害只提升造成者士气');
        battle.Round = 2;
        a.Morale = 159;
        b.Morale = 160;
        hit(a, 2);
        hit(a, 1);
        hit(b, 1);
        assert.deepEqual([a.Morale, b.Morale], [162, 160]);
        battle.Round = 3;
        b.Morale = 150;
        hit(b, 2);
        assert.equal(b.Morale, 150, '第3回合施法者行动前已停止加士气');
        source.callHook('行动时');
        for (const type of [1, 2]) {
            hit(a, type, null);
            const entries = battle.Record.Records.filter(r => r.damageModifiers).at(-1).damageModifiers.entries;
            assert.deepEqual(entries.filter(e => e.name === skill.name).map(e => e.value), [30]);
        }
    }
    for (const mode of ['免疫', '阵亡', '并列']) {
        const { battle, source, a, b, hit } = setup(10, mode === '免疫');
        if (mode !== '并列') a.Morale = 150;
        battle.Round = 1;
        if (mode === '免疫') {
            hit(a, 1);
            assert.equal(a.Morale, 150);
        }
        if (mode === '阵亡') a.Arms = 0;
        battle.Round = 3;
        source.callHook('行动时');
        const selected = [a, b].filter(h => h.getState('attackDamageAdd', 1));
        assert.equal(selected.length, 1);
        if (mode !== '并列') assert.equal(selected[0], b);
        assert.deepEqual(boosts(selected[0]), [30, 30]);
    }
    {
        const { battle, source, a, b } = setup(10);
        const other = __SKILLS__.find(s => s.name === '知己知彼');
        a.addState('attackDamageAdd', 8, -1, other, b);
        a.Morale = 120;
        battle.Round = 3;
        source.callHook('行动时');
        assert.deepEqual(boosts(a), [8, 30], '物理指挥增伤冲突不影响策略增伤');
        assert.ok(battle.Record.Records.some(r => r.msg?.includes('效果冲突') &&
            r.msg.includes(skill.name) && r.msg.includes(other.name)));
    }
    log('悬权而动等级刻度、友军范围、伤害与士气门槛、选人时点、永久增伤及冲突验证通过');
} finally {
    console.log = log;
    await vite.close();
}
