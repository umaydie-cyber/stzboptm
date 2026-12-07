import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const skill = __SKILLS__.find(entry => entry.name === '定军山');
    assert.deepEqual([skill.id, skill.type, skill.limit, skill.target, skill.study], [1139, 1, 5, 2, true]);
    const records = [];
    const manager = { Round: 0, Over: false, Stats: { blue: {}, red: {} },
        Record: { Records: records, pushRecord(_hero, msg) { records.push({ msg }); }, pushActionRecord() {} },
        BlueTeam: { hero: [] }, RedTeam: { hero: [] }, addStat() {} };
    const config = id => ({ id, level: 40, up: 5, arms: 10000,
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [] });
    const source = new BattleHero(config(1003), 'blue', manager, 100);
    const strongest = new BattleHero(config(1002), 'blue', manager, 120);
    const other = new BattleHero(config(1004), 'blue', manager, 100);
    const camp = new BattleHero(config(1001), 'red', manager, 100);
    const target = new BattleHero(config(1005), 'red', manager, 100);
    for (const [index, hero] of [source, strongest, other, camp, target].entries()) hero.Index = index + 1;
    manager.BlueTeam.hero = [source, strongest, other];
    manager.RedTeam.hero = [camp, target];
    strongest.Attrs.atk = 300;
    Math.random = () => 0;
    console.log = () => {};
    skill.callskill(source);
    assert.equal(camp.Storage.dingjunshanFirstSkill?.pending, true);
    assert.equal(target.Storage.dingjunshanFirstSkill?.pending, true);
    const active = { id: 9001, name: '测试攻击主动', type: 2, rate: 30,
        desc: '对敌军发动一次攻击', callskill(_hero, rate) { rates.push(rate); return true; } };
    const rates = [];
    const info = () => ({ type: 1, rate: 100 });
    const first = info();
    getDamageAddition(target, source, first, active);
    assert.equal(first.damageModifiers.entries.find(entry => entry.name === '定军山')?.value, -9999);
    const secondHit = info();
    getDamageAddition(target, source, secondHit, active);
    assert.equal(secondHit.damageModifiers.entries.find(entry => entry.name === '定军山')?.value, -9999, '同一战法多段伤害均减伤');
    target.IN_READY_SKILL = [{ from: active }];
    target.callHook('战法成功发动后', active);
    assert.equal(target.Storage.dingjunshanFirstSkill.pending, true, '开始准备不消耗减伤');
    target.IN_READY_SKILL = [];
    target.callHook('战法成功发动后', active);
    assert.equal(target.Storage.dingjunshanFirstSkill.pending, false);
    const later = info();
    getDamageAddition(target, source, later, active);
    assert.equal(later.damageModifiers.entries.find(entry => entry.name === '定军山'), undefined);

    manager.Round = 3;
    source.callHook('行动时');
    assert.equal(strongest.Storage.dingjunshanRate, undefined);
    manager.Round = 4;
    source.callHook('行动时');
    assert.equal(strongest.Storage.dingjunshanRate.value, 100);
    assert.equal(strongest.Storage.dingjunshanAim.chance, 40);
    assert.equal(other.Storage.dingjunshanRate, undefined);
    const strategy = { id: 9002, name: '测试策略主动', type: 2, rate: 30,
        desc: '对敌军发动一次策略攻击', callskill(_hero, rate) { rates.push(rate); return true; } };
    strongest.Skills[9002] = strategy; strongest.Skills[9001] = active;
    strongest.SkillsOrder = [9002, 9001];
    strongest.callActiveSkill();
    assert.deepEqual(rates, [33, 146], '策略战法不消耗加成；攻击战法加100后受120士气修正');
    assert.equal(strongest.Storage.dingjunshanRate, undefined);
    assert.equal(strongest.resolveDingjunshanAim(target, '测试'), camp);
    assert.equal(strongest.Storage.dingjunshanAim, undefined, '大营判定只进行一次');
    strongest.Storage.dingjunshanAim = { chance: 100 };
    const campArms = camp.Arms;
    const targetArms = target.Arms;
    target.beHurt(strongest, { type: 1, rate: 100 }, active);
    assert(camp.Arms < campArms, '首次主动伤害实际转向大营');
    assert.equal(target.Arms, targetArms, '原目标不承受被转向的伤害');
    strongest.Storage.dingjunshanAim = { chance: 100 };
    const campBeforeBasic = camp.Arms;
    strongest.basicAttack(target);
    assert(camp.Arms < campBeforeBasic, '首次普通攻击实际转向大营');
    assert.equal(target.Arms, targetArms);
    let pursuitHits = 0;
    const pursuit = { id: 9003, name: '测试攻击追击', type: 3, rate: 30,
        desc: '普通攻击后，对目标发动一次攻击', callskill() { pursuitHits++; } };
    strongest.Skills[9003] = pursuit;
    strongest.SkillsOrder = [9003];
    strongest.Storage.dingjunshanRate = { value: 100 };
    Math.random = () => 0.99;
    strongest.callPursuitSkill(target);
    assert.equal(pursuitHits, 1, '追击战法的100%基础发动率加成受士气修正后生效');
    assert.equal(strongest.Storage.dingjunshanRate, undefined);
    Math.random = () => 0;
    source.callHook('行动时');
    assert.equal(strongest.Storage.dingjunshanAim, undefined, '第四回合增益只施加一次');
    other.Name = '黄忠';
    skill.callskill(other);
    other.callHook('行动时');
    assert.equal(strongest.Storage.dingjunshanAim.chance, 50);
    console.log = originalLog;
    console.log('定军山首次战法减伤、第四回合加成、士气修正和大营判定验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
