import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    console.log = () => {};
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(s => s.name === '知己知彼');
    assert.equal(skill.study, true);
    assert.deepEqual(skill.armies, [1, 2, 3]);
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        morale: 100, heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })),
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(level, immune = false) {
        const blue = team(1337, 1009, 1026);
        blue.heros[0].equipskill = [skill.id, 0];
        blue.heros[0].skillLevels = { [skill.id]: level };
        const battle = new Setup({ blue, red: team(1016, 1020, 1022) });
        const [source, ally, other] = battle.BlueTeam.hero;
        const [enemy, second, outside] = battle.RedTeam.hero;
        if (immune) second.EnemyCommandImmune = true;
        source.getTarget = (range, count, side) => {
            assert.deepEqual([range, count], [5, 2]);
            return side === 2 ? [source, ally] : [enemy, second];
        };
        source.callCommandSkill();
        battle.Round = 1;
        source.getRealSkillRate = base => { assert.equal(base, 60); return 100; };
        return { battle, source, ally, other, enemy, second, outside };
    }
    const boosts = (ally, enemy) => [
        ally.getState('attackDamageAdd', 1), ally.getState('inteDamageAdd', 1),
        enemy.getState('beAttackDamageAdd', 1), enemy.getState('beInteDamageAdd', 1)
    ];
    const levels = [4, 4.4, 4.9, 5.3, 5.8, 6.2, 6.7, 7.1, 7.6, 8];
    for (const [index, perLayer] of levels.entries()) {
        const { source, enemy } = setup(index + 1);
        assert.equal(source.Skills[skill.id].battleLevel, index + 1);
        for (let i = 1; i <= 5; i++) {
            enemy.beHurt(source, { type: 1, rate: 1 }, null, 1);
            const total = Math.round(i * perLayer * 10) / 10;
            assert.deepEqual(boosts(source, enemy), [total, 0, total, 0]);
        }
    }
    {
        const { battle, source, ally, other, enemy, second, outside } = setup();
        const rolls = [100, 0, 0, 100, 100, 100];
        source.getRealSkillRate = base => { assert.equal(base, 60); return rolls.shift(); };
        enemy.beHurt(ally, { type: 1, rate: 1 }, null, 0);
        enemy.callHook('实际受伤后', 100, null, other);
        assert.equal(rolls.length, 6, '无伤害和无类型兵力损失不判定');
        const group = {};
        const hit = () => {
            enemy.beHurt(ally, { type: 1, rate: 30, attackGroup: group });
            return battle.Record.Records.filter(r => r.damageModifiers).at(-1)
                .damageModifiers.entries.filter(e => e.name === skill.name).map(e => e.value);
        };
        assert.deepEqual(hit(), [], '第一次伤害不追溯增伤');
        assert.deepEqual(boosts(ally, enemy), [8, 0, 0, 0]);
        assert.deepEqual(hit(), [8]);
        assert.deepEqual(boosts(ally, enemy), [8, 0, 8, 0]);
        assert.deepEqual(hit(), [8, 8]);
        assert.deepEqual(boosts(ally, enemy), [16, 0, 16, 0]);
        assert.equal(rolls.length, 0);
        assert.deepEqual(boosts(source, second), [0, 0, 0, 0]);
        source.getRealSkillRate = () => 100;
        second.beHurt(other, { type: 2, rate: 1 }, null, 1);
        outside.beHurt(source, { type: 2, rate: 1 }, null, 1);
        assert.deepEqual(boosts(source, second), [0, 8, 0, 8]);
        assert.deepEqual(boosts(other, outside), [0, 0, 0, 0]);
    }
    {
        const { battle, source, enemy } = setup(10);
        let checks = 0;
        source.getRealSkillRate = () => { checks++; return 100; };
        for (const type of [1, 3, 1, 1, 1, 1, 4]) enemy.beHurt(source, { type, rate: 1 }, null, 1);
        assert.deepEqual(boosts(source, enemy), [40, 8, 40, 8]);
        for (let i = 0; i < 6; i++) enemy.beHurt(source, { type: 2, rate: 1 }, null, 1);
        assert.equal(checks, 20, '每方两类各5次，满层后停止判定');
        battle.Round = 8;
        for (const hero of [source, enemy]) hero.clearStateRounds();
        assert.deepEqual(boosts(source, enemy), [40, 40, 40, 40]);
    }
    {
        const { battle, source, enemy, second } = setup(10, true);
        const existing = __SKILLS__.find(s => s.name === '大赏三军');
        source.addState('attackDamageAdd', 20, 3, existing, source);
        enemy.beHurt(source, { type: 1, rate: 1 }, null, 1);
        second.beHurt(source, { type: 2, rate: 1 }, null, 1);
        assert.deepEqual(boosts(source, enemy), [20, 8, 8, 0], '指挥冲突只拦截物理增伤');
        assert.equal(second.getState('beInteDamageAdd', 1), 0, '敌方指挥免疫');
        assert.ok(battle.Record.Records.some(r => r.msg?.includes('效果冲突') &&
            r.msg.includes(skill.name) && r.msg.includes(existing.name)));
        source.delState('attackDamageAdd', existing);
        for (let i = 0; i < 5; i++) enemy.beHurt(source, { type: 1, rate: 1 }, null, 1);
        assert.deepEqual(boosts(source, enemy), [40, 8, 40, 0], '冲突未扣层，敌军叠满不影响我军');
    }
    log('知己知彼等级刻度、逐次独立判定、分人分类型叠层、实际伤害明细、上限与冲突验证通过');
} finally {
    console.log = log;
    await vite.close();
}
