import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { __SKILLS__, skillSupportsArmy } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '全军突击');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.rate, skill.study], ['A', 2, 4, 35, true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
    assert.deepEqual([1, 2, 3].map(army => skillSupportsArmy(skill, army)), [false, true, true]);
    const manager = { Round: 2, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const hero = (id, camp, choice = {}) => new BattleHero({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, ...choice
    }, camp, manager, 100);
    const caster = hero(1030, 'blue', { equipskill: [skill.id, 0] });
    const infantry = hero(1022, 'blue');
    const archer = hero(1026, 'blue');
    const enemies = [hero(1045, 'red'), hero(1016, 'red'), hero(1040, 'red')];
    const [farEnemy, , target] = enemies;
    manager.BlueTeam = { hero: [caster, infantry, archer] };
    manager.RedTeam = { hero: enemies };
    const activeSource = { type: 2 };
    for (const ally of manager.BlueTeam.hero) {
        ally.State.attackLimit = { rounds: 1, from: { hero: farEnemy, skill: activeSource } };
    }
    Math.random = () => 0.99;
    assert.equal(skill.callskill(caster, 35), false);
    assert.equal(caster.State.attackLimit.rounds, 1);
    Math.random = () => 0;
    assert.equal(skill.callskill(archer, 35), false);
    const originalHurt = target.beHurt.bind(target);
    let firstDamage;
    target.beHurt = (source, info, tactic) => {
        assert.equal(caster.State.attackLimit.rounds, 0);
        assert.equal(infantry.State.attackLimit.rounds, 0);
        assert.equal(archer.State.attackLimit.rounds, 0, '全军突击在攻击前也应净化弓兵刘徽');
        assert.equal(caster.Storage.quanjunAttackBonus, undefined);
        assert.deepEqual([source, info.type, info.rate, tactic], [caster, 1, 145, skill]);
        originalHurt(source, info, tactic);
        firstDamage = 10000 - target.Arms;
    };
    caster.Attrs.int = 80;
    assert.equal(skill.callskill(caster, 35), true);
    assert.ok(firstDamage > 0);
    assert.equal(farEnemy.Arms, 10000);
    assert.equal(archer.Storage.quanjunAttackBonus, undefined);
    target.beHurt = originalHurt;

    caster.Attrs.int = 300;
    assert.equal(skill.callskill(caster, 35), true);
    assert.equal(caster.Storage.quanjunAttackBonus.remaining, 1, '本次伤害消耗一次，不能刷新次数');
    assert.equal(infantry.Storage.quanjunAttackBonus.value, 28, '不能覆盖旧倍率');
    for (const [int, bonus] of [[80, 28], [150, 36.4], [170, 38.8], [200, 42.4], [250, 48.4], [300, 54.4]]) {
        for (const ally of [caster, infantry]) ally.clearActiveBuffs();
        caster.Attrs.int = int;
        target.Arms = 10000;
        assert.equal(skill.callskill(caster, 35), true);
        assert.equal(caster.Storage.quanjunAttackBonus.value, bonus);
        assert.equal(infantry.Storage.quanjunAttackBonus.value, bonus);
    }

    const hit = info => {
        target.Arms = 10000;
        const start = manager.Record.Records.length;
        target.beHurt(infantry, info);
        return manager.Record.Records.slice(start).flatMap(record => record.damageModifiers?.entries || [])
            .find(entry => entry.name === skill.name)?.value;
    };
    assert.equal(hit({ type: 2, rate: 100 }), undefined);
    assert.equal(infantry.Storage.quanjunAttackBonus.remaining, 2);
    assert.equal(hit({ type: 1, rate: 100, isBasicAttack: true }), 54.4);
    manager.Round++;
    assert.equal(hit({ type: 1, rate: 100 }), 54.4);
    assert.equal(hit({ type: 1, rate: 100 }), undefined);
    assert.equal(caster.Storage.quanjunAttackBonus.remaining, 2);
    caster.clearActiveBuffs();
    assert.equal(caster.Storage.quanjunAttackBonus, undefined);

    const baiyi = __SKILLS__.find(item => item.name === '白衣渡江');
    const quhu = __SKILLS__.find(item => item.name === '驱虎吞狼');
    const hezong = __SKILLS__.find(item => item.name === '合纵连横');
    const wenfa = __SKILLS__.find(item => item.name === '文伐');
    for (const purify of [skill, ...['敛众定气', '靖边*5'].map(name => __SKILLS__.find(item => item.name === name))]) {
        manager.Round = 1;
        // 每轮使用新武将，避免敛众定气的围困免疫等效果传到下一组。
        const [caster, infantry, archer] = manager.BlueTeam.hero = [1030, 1022, 1026].map(id => hero(id, 'blue'));
        const [lvMeng, xunYu] = manager.RedTeam.hero = [1009, 1016].map(id => hero(id, 'red'));
        baiyi.callskill(lvMeng);
        for (const ally of manager.BlueTeam.hero) ally.callHook('行动时');
        const disarmed = manager.BlueTeam.hero.filter(ally => ally.State.attackLimit.from.skill === baiyi);
        assert.equal(disarmed.length, 2);
        quhu.callskill(xunYu, 30);
        wenfa.callskill(xunYu, caster);
        caster.addState('attackDamageSub', 15, 2, { id: 9001, name: '被动减伤', type: 4 }, lvMeng);
        assert.equal(caster.State.noRecoverUntil, 3);
        assert.equal(infantry.State.noRecoverUntil, 3);
        assert.equal(archer.State.noRecoverUntil, 3);
        assert(infantry.applyNoRecoverUntil(2, lvMeng, hezong));
        assert.equal(caster.State.wenfaSource, xunYu);
        assert.equal(purify.callskill(caster, purify.rate), true);
        assert.equal(caster.State.noRecoverUntil, 0);
        assert.equal(infantry.State.noRecoverUntil, 2);
        assert.equal(caster.State.wenfaSource, null);
        assert.ok(disarmed.every(ally => ally.State.attackLimit.rounds === 2), '主动净化保留两名目标的白衣怯战');
        assert.equal(caster.State.attackDamageSub.passive.value, 15);
        assert.equal(archer.State.noRecoverUntil, 0);
        manager.Round = 3;
        const before = caster.Arms;
        caster.callHook('行动时');
        assert(caster.Arms < before, '白衣渡江的指挥伤害仍须结算');
    }
    console.log('全军突击发动、净化顺序、兵种限制、六档谋略和逐将消耗验证通过');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
