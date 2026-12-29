import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const log = console.log;
const random = Math.random;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { formatSkillLevel } = await vite.ssrLoadModule('/src/battle/equippedSkillLevels.js');
    const { LARGE_DAMAGE_REDUCTION } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { validateEvaluationBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const template = __SKILLS__.find(s => s.name === '闪击');
    assert.deepEqual([template.level, template.type, template.armies, template.limit, template.target_type,
        template.target, template.rate, template.study], ['B', 2, [2], 4, 'enemy', 2, 50, true]);

    console.log = () => {};
    Math.random = () => 0;
    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    const team = (...ids) => ({
        heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })),
        morale: 100, generalPlatformLevel: 0, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    function setup(level) {
        const blue = team(1020, 1039, 1009);
        blue.heros[0].equipskill[0] = template.id;
        if (level != null) blue.heros[0].skillLevels = { [template.id]: level };
        const battle = new Setup({ blue: validateEvaluationBuild(blue), red: team(1016, 1040, 1022) });
        const [owner, cavalry, archer] = battle.BlueTeam.hero;
        const [far, middle, front] = battle.RedTeam.hero;
        const skill = owner.Skills[template.id];
        const hits = [];
        for (const enemy of battle.RedTeam.hero) {
            enemy.addHook('实际受伤后', '记录伤害', (loss, info, actor) => {
                assert.ok(loss > 0 && actor === owner);
                hits.push([enemy.Name, info.type, info.rate]);
            }, skill, enemy, 'other');
        }
        return { battle, owner, cavalry, archer, far, middle, front, skill, hits };
    }

    const rates = [25, 27.8, 30.6, 33.3, 36.1, 38.9, 41.7, 44.4, 47.2, 50];
    for (const [i, rate] of rates.entries()) {
        const level = i + 1;
        const { owner, front, middle, far, skill, hits, battle } = setup(level);
        const percent = rate.toFixed(1) + '%';
        assert.equal(skill.battleLevel, level);
        assert.equal(skill.rate, 50);
        assert.equal(skill.effectValue(), rate);
        assert.ok(skill.describeEffect().includes(percent));
        assert.equal(formatSkillLevel(template, level), 'Lv.' + level + ' · ' + percent);
        assert.equal(skill.callskill(owner, 100), true);
        assert.deepEqual(hits, [[front.Name, 1, rate], [middle.Name, 1, rate]]);
        assert.ok(battle.Record.Records.some(r => r.msg.includes(level + '级，伤害率' + percent)));
        assert.ok(front.Storage.shanjiNextAttack?.source === owner);
        assert.ok(!middle.Storage.shanjiNextAttack && !far.Storage.shanjiNextAttack);
    }
    assert.throws(() => setup(11), /战法等级/);
    assert.throws(() => setup(0), /战法等级/);
    {
        const { owner, cavalry, archer, skill, front, middle, hits } = setup();
        assert.equal(skill.effectValue(), 50);
        assert.equal(skill.callskill(owner, 0), false);
        assert.equal(skill.callskill(cavalry, 100, true), false);
        assert.equal(skill.callskill(archer, 100, true), false);
        assert.equal(skill.callskill(owner, 100, true, 2), false);
        assert.equal(hits.length, 0);
        front.Arms = 1;
        skill.callskill(owner, 100);
        assert.equal(front.Arms, 0);
        assert.ok(!front.Storage.shanjiNextAttack && middle.Storage.shanjiNextAttack);
    }
    {
        const { owner, skill, front, middle, hits, battle } = setup();
        skill.callskill(owner, 100, true, 3);
        assert.deepEqual(hits, [[front.Name, 1, 50]]);
        const original = front.Storage.shanjiNextAttack;
        battle.Round++;
        front.clearStateRounds();
        skill.callskill(owner, 100);
        assert.equal(hits.length, 3);
        assert.ok(original && front.Storage.shanjiNextAttack === original);
        assert.ok(!middle.Storage.shanjiNextAttack);
        assert.ok(battle.Record.Records.some(r => /冲突.*【闪击】.*【闪击】本次施加无效/.test(r.msg)));
        front.clearDebuff({ name: '镇静' }, front, ['追击']);
        assert.ok(front.Storage.shanjiNextAttack === original);
        front.clearDebuff({ name: '镇静' }, front);
        assert.ok(!front.Storage.shanjiNextAttack);
        skill.callskill(owner, 100);
        assert.ok(front.Storage.shanjiNextAttack);
        front.clearActiveDebuffs({ name: '净化' });
        assert.ok(!front.Storage.shanjiNextAttack);
    }
    {
        // 与同类主动降伤互斥，保留独立的两次伤害和不同来源类型的效果。
        const { owner, skill, front, hits, battle } = setup();
        const active = owner.Skills[owner.Skill];
        const command = __SKILLS__.find(s => s.name === '无心恋战');
        front.addState('attackDamageSub', 30, 2, active, owner);
        skill.callskill(owner, 100);
        assert.equal(hits.length, 2);
        assert.ok(!front.Storage.shanjiNextAttack);
        assert.ok(battle.Record.Records.some(r => /冲突.*【密谋定蜀】.*【闪击】本次施加无效/.test(r.msg)));
        front.clearActiveDebuffs({ name: '净化' });
        front.addState('attackDamageSub', 30, 3, command, owner);
        skill.callskill(owner, 100);
        assert.ok(front.Storage.shanjiNextAttack);
        assert.equal(front.getState('attackDamageSub', 1), 30);
        assert.equal(front.addState('attackDamageSub', 30, 2, active, owner), undefined);
        assert.ok(battle.Record.Records.some(r => /冲突.*【闪击】.*【密谋定蜀】本次施加无效/.test(r.msg)));
    }
    {
        const { owner, cavalry, archer, front, skill, battle } = setup();
        skill.callskill(owner, 100);
        const debuff = front.Storage.shanjiNextAttack;
        const modifiers = () => battle.Record.Records.filter(r => r.damageModifiers).at(-1).damageModifiers;
        const penalty = () => modifiers().entries.find(e => e.name === skill.name)?.value;
        for (const type of [2, 3]) {
            owner.beHurt(front, { type, rate: 100 }, front.Skills[front.Skill]);
            assert.equal(penalty(), undefined);
            assert.ok(front.Storage.shanjiNextAttack === debuff);
        }
        owner.Storage.evadeNextDamage = true;
        owner.beHurt(front, { type: 1, rate: 100, isBasicAttack: true });
        assert.ok(front.Storage.shanjiNextAttack === debuff);
        // 同一段打中两人只消耗一次，下一段独立攻击恢复正常。
        const attackGroup = {};
        for (const target of [owner, cavalry]) {
            target.beHurt(front, { type: 1, rate: 100, attackGroup }, skill);
            assert.equal(penalty(), -LARGE_DAMAGE_REDUCTION);
            assert.equal(modifiers().total, -90);
            assert.ok(!front.Storage.shanjiNextAttack);
        }
        assert.equal(battle.Record.Records.filter(r => /【闪击】.*已消耗/.test(r.msg)).length, 1);
        archer.beHurt(front, { type: 1, rate: 100, isBasicAttack: true });
        assert.equal(penalty(), undefined);
        skill.callskill(owner, 100);
        archer.beHurt(front, { type: 1, rate: 100, isBasicAttack: true });
        assert.equal(penalty(), -LARGE_DAMAGE_REDUCTION);
        assert.ok(!front.Storage.shanjiNextAttack);
    }
    log('闪击 1–10 级伤害、兵种、目标、发动、冲突、净化、规避和群攻次数验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
