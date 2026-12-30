import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { treasureEvaluationVariants } = await vite.ssrLoadModule('/src/battle/treasures.js');
    const record = {
        Records: [],
        pushRecord(_, msg) { this.Records.push({ msg }); },
        pushActionRecord(_, __, ___, msg) { this.Records.push({ msg }); }
    };
    const manager = { Round: 1, Over: false, Record: record, addStat() {},
        BlueTeam: { hero: [] }, RedTeam: { hero: [] } };
    const hero = (id, camp) => new BattleHero({
        id, level: 40, up: 5, arms: 10000, equipskill: [1031, 1102],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);

    const xpLuxun = hero(1042, 'blue');
    const ally = hero(1001, 'blue');
    const target = hero(1002, 'red');
    manager.BlueTeam.hero = [xpLuxun, ally];
    manager.RedTeam.hero = [target];
    const shengbing = __SKILLS__.find(skill => skill.id === 1031);
    const carried = xpLuxun.Skills[1102];

    shengbing.callskill(xpLuxun);
    xpLuxun.getRealSkillRate = () => assert.fail('携带战法不得判定胜兵');
    let xpCasts = 0;
    xpLuxun.addReadySkill(carried, 1, () => xpCasts++);
    assert.equal(xpCasts, 0);
    xpLuxun.subReadySkillRound(carried);
    assert.equal(xpCasts, 1);
    ally.callHook('战法成功发动后', carried);
    assert.equal(xpLuxun.Storage.shengbingStacks, undefined);

    const owner = hero(1001, 'blue');
    const main = { ...carried, id: 9001, name: '测试主战法' };
    owner.Skill = main.id;
    owner.Skills[main.id] = main;
    manager.BlueTeam.hero = [owner, ally];
    shengbing.callskill(owner);

    let rate = 100;
    owner.getRealSkillRate = base => {
        assert.equal(base, 80);
        return rate;
    };
    let casts = 0;
    owner.addReadySkill(main, 1, () => casts++);
    assert.equal(casts, 1);
    assert.equal(owner.READY_VAL[main.id], undefined);
    rate = 0;
    owner.addReadySkill(main, 1, () => casts++);
    assert.equal(casts, 1);
    owner.subReadySkillRound(main);
    assert.equal(casts, 2);

    owner.callHook('战法成功发动后', carried);
    ally.callHook('战法成功发动后', { type: 3 });
    assert.equal(owner.Storage.shengbingStacks, undefined);
    for (let i = 0; i < 4; i++) ally.callHook('战法成功发动后', carried);
    assert.equal(owner.Storage.shengbingStacks, 3);

    console.log = () => {};
    const hit = (skill, info = { type: 2, rate: 100 }, num = null) => {
        target.Arms = 10000;
        const start = record.Records.length;
        target.beHurt(owner, info, skill, num);
        return record.Records.slice(start).find(entry => entry.damageModifiers)?.damageModifiers.entries
            .find(entry => entry.name === '胜兵求战')?.value;
    };
    assert.equal(hit(carried), undefined);
    assert.equal(owner.Storage.shengbingStacks, 3);
    assert.equal(hit(main), 45);
    assert.equal(owner.Storage.shengbingStacks, 0);
    assert.equal(hit(main), undefined);

    target.applyContinuousDamage('燃烧', owner, main, 100, 2);
    const { damage, damageModifiers, troopBaseDamage } = target.State.continuousDamage['燃烧'];
    ally.callHook('战法成功发动后', carried);
    const snapshot = { type: 4, rate: 100, damageModifiers, troopBaseDamage };
    assert.equal(hit(main, snapshot, damage), 15);
    assert.equal(owner.Storage.shengbingStacks, 0);
    assert.equal(hit(main, snapshot, damage), undefined);

    // 张飞的两回合准备能区分“只跳过一回合”和“错误地直接发动”。
    const yanri = treasureEvaluationVariants().find(t => t.id === 'yanri' && t.wengu === 6);
    assert.ok(yanri);
    for (const { treasure, fazheng, rate, blocked } of [
        { treasure: yanri, rate: 100, blocked: ['掩日·谋断'] },
        { fazheng: true, rate: 100, blocked: ['难知如阴'] },
        { treasure: yanri, fazheng: true, rate: 100, blocked: ['掩日·谋断', '难知如阴'] },
        { treasure: yanri, fazheng: true, rate: 0, blocked: ['难知如阴'] },
        { fazheng: true, rate: 0, blocked: [] }
    ]) {
        const zhang = hero(1040, 'blue');
        const skill = zhang.Skills[zhang.Skill];
        const friend = hero(1016, 'blue');
        manager.BlueTeam.hero = [zhang, friend];
        zhang.Treasure = treasure;
        shengbing.callskill(zhang);
        zhang.getRealSkillRate = () => 100;
        let count = 0;
        const prepare = () => zhang.addReadySkill(skill, 2, () => count++);
        manager.Round = 1;
        prepare();
        manager.Round = 2;
        zhang.subReadySkillRound(skill);
        assert.equal(count, 1);

        manager.Round = 3;
        zhang.getRealSkillRate = () => rate;
        if (fazheng) zhang.Storage.nanzhiRuyin = { round: 3, bonus: 120, skipRate: 100 };
        friend.callHook('战法成功发动后', friend.Skills[friend.Skill]);
        const start = record.Records.length;
        prepare();
        assert.equal(count, 1);
        assert.equal(zhang.IN_READY_SKILL.find(Boolean).round, 1);
        assert.equal(zhang.Storage.shengbingStacks, 1);
        const messages = record.Records.slice(start).map(r => r.msg);
        const conflicts = messages.filter(m => m.includes('跳过准备效果冲突'));
        assert.equal(conflicts.length, blocked.length);
        const source = rate ? '胜兵求战' : '掩日·谋断';
        for (const name of blocked) {
            assert.ok(conflicts.some(m => m.includes(source) && m.includes(name) && m.includes('无效')));
        }
        assert.equal(messages.some(m => m.includes('【难知如阴】判定')), !!fazheng && !rate && !treasure);
        manager.Round = 4;
        zhang.subReadySkillRound(skill);
        assert.equal(count, 2);
        manager.Round = 5;
        zhang.getRealSkillRate = () => 0;
        prepare();
        assert.equal(zhang.IN_READY_SKILL.find(Boolean).round, 2, '冲突的跳过效果不能顺延');
    }
    originalLog('胜兵求战主战法限制、跳过准备冲突、增伤叠层及消耗校验通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
