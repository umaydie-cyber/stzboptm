import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const tianfeng = __HEROS__.find(hero => hero.name === '田丰');
    const command = __SKILLS__.find(skill => skill.id === tianfeng.skill);
    assert.deepEqual([tianfeng.camp, tianfeng.army, tianfeng.limit, tianfeng.cost], [5, 3, 2, 30]);
    assert.equal(command.name, '尽言直谏');

    const records = [];
    const manager = { Round: 0, Over: false, Stats: { blue: {}, red: {} },
        Record: { pushRecord(_hero, msg) { records.push(msg); }, pushActionRecord() {} },
        BlueTeam: { hero: [] }, RedTeam: { hero: [] }, addStat() {} };
    const config = id => ({ id, level: 40, up: 5, arms: 10000,
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [] });
    const source = new BattleHero(config(1057), 'blue', manager, 100);
    const first = new BattleHero(config(1002), 'blue', manager, 120);
    const second = new BattleHero(config(1004), 'blue', manager, 100);
    const enemy = new BattleHero(config(1001), 'red', manager, 100);
    [source, first, second, enemy].forEach((hero, index) => { hero.Index = index + 1; });
    manager.BlueTeam.hero = [source, first, second];
    manager.RedTeam.hero = [enemy];
    const seenRates = [];
    const active = id => ({ id, name: `测试主动${id}`, type: 2, rate: 50,
        callskill(_hero, rate) { seenRates.push([id, rate]); return true; } });
    const skills = [active(9001), active(9002), active(9003)];
    first.Skills[9001] = skills[0]; first.Skills[9002] = skills[1];
    second.Skills[9003] = skills[2];
    first.SkillsOrder = [9001, 9002]; second.SkillsOrder = [9003];
    Math.random = () => 0;
    console.log = () => {};
    command.callskill(source);
    manager.Round = 1;
    source.callHook('行动时');
    assert.equal((first.Storage.tianfengPending || []).length + (second.Storage.tianfengPending || []).length, 2);
    assert.equal((source.Storage.tianfengPending || []).length, 0, '田丰自身不受加成');
    first.callHook('行动时');
    assert.equal(first.getTianfengBonus(skills[0])?.skillId, 9001);
    const buffed = { type: 2, rate: 100 };
    getDamageAddition(first, enemy, buffed, skills[0]);
    assert.equal(buffed.damageModifiers.entries.find(entry => entry.name === '尽言直谏')?.value, 30);
    const plain = { type: 2, rate: 100 };
    getDamageAddition(first, enemy, plain, skills[2]);
    assert.equal(plain.damageModifiers.entries.find(entry => entry.name === '尽言直谏'), undefined);
    first.callActiveSkill();
    assert.deepEqual(seenRates, [[9001, 67], [9002, 67]], '基础50%加10%后按120士气修正');
    assert.equal(source.Storage.tianfengNextPick, true, '受益战法发动使下次选择3个');
    manager.Round = 2;
    source.callHook('行动时');
    assert.equal((first.Storage.tianfengPending || []).length + (second.Storage.tianfengPending || []).length, 3);
    first.callHook('行动时');
    assert.equal(first.Storage.tianfengActive.length, 3 - (second.Storage.tianfengPending || []).length);
    assert.equal((first.Storage.tianfengPending || []).length, 0, '加成只持续至目标下次行动');
    console.log = originalLog;
    console.log('田丰战法的随机选择、士气发动率、技能增伤和下回合增选验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
