import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const skill = __SKILLS__.find(item => item.name === '单骑救主');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.study], ['A', 1, 5, true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const config = (id, equipped = 0) => ({ id, level: 40, up: 0, arms: 10000,
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [equipped, 0] });
    const owner = new BattleHero(config(1002, skill.id), 'blue', manager, 100);
    const enemy = new BattleHero(config(1002), 'red', manager, 100);
    manager.BlueTeam = { hero: [owner] };
    manager.RedTeam = { hero: [enemy] };
    owner.Attrs.def = 180;
    owner.callCommandSkill();
    manager.Round = 1;
    const hit = (damageInfo = {}) => {
        const arms = owner.Arms;
        owner.beHurtByNum(enemy, { type: 2, troopBaseDamage: 20,
            damageModifiers: { total: 0, entries: [] }, ...damageInfo }, null, 100);
        return arms - owner.Arms;
    };
    console.log = () => {};
    manager.ActingHero = enemy;
    assert.equal(hit(), 100);
    assert.equal(enemy.getState('allDamageSub', 1), 37.5);
    assert.equal(hit(), 0);
    assert.equal(hit({ ignoreEvasion: true, isCounterattack: true }), 70);
    assert.equal(hit(), 0);
    owner.Attrs.def = 81;
    assert.equal(hit({ ignoreEvasion: true }), 70);
    assert.equal(enemy.getState('allDamageSub', 1), 37.5, '同回合再次施加不覆盖');
    assert(manager.Record.Records.some(r => /效果冲突.*单骑救主/.test(r.msg)));
    owner.Attrs.def = 180;
    assert.equal(hit({ ignoreEvasion: true }), 70);
    for (let i = 0; i < 3; i++) assert.equal(hit({ ignoreEvasion: true }), 70);
    assert.equal(hit(), 0, '第七次提供的规避仍可使用');
    assert.equal(hit(), 70, '第八次受伤不会再获得规避');
    assert.equal(owner.Storage.danqiEvasion, false);
    assert.equal(manager.Record.Records.filter(record => record.msg.includes('/7次触发')).length, 7);
    assert.equal(manager.Record.Records.filter(r => /【单骑救主】效果消失/.test(r.msg)).length, 1);
    assert(manager.Record.Records.some(record => record.damageModifiers?.entries.some(entry =>
        entry.name === '单骑救主' && entry.value === -37.5)));
    manager.ActingHero = null;
    manager.Round = 2;
    enemy.callHook('回合开始时');
    assert.equal(hit(), 70, '目标尚未开始下次行动，原减伤仍在');
    assert(!enemy.addState('allDamageSub', 50, 1, skill, owner));
    enemy.clearStateRounds();
    assert.equal(hit(), 100);

    // 当前卡池尚无赵云，用同一武将实例验证名称匹配和怯战状态入口。
    owner.Name = 'SP赵云';
    manager.Round = 0;
    const attackLimit = { rounds: 2, from: { hero: enemy, skill } };
    owner.State.attackLimit = { ...attackLimit };
    skill.callskill(owner);
    assert(!owner.isAttackLimit());
    for (const round of [1, 2, 3]) {
        manager.Round = round;
        owner.State.attackLimit = { ...attackLimit };
        assert.equal(owner.isAttackLimit(), round === 3);
    }
    withBattleRuntime(() => 0, null, () => {
        manager.Round = 0;
        const cao = new BattleHero({ ...config(1012, skill.id), cavalryType: 'heavy', skillLevels: { [skill.id]: 8 } },
            'blue', manager, 120);
        const ally = new BattleHero(config(1015), 'blue', manager, 110);
        const attacker = new BattleHero(config(1027), 'red', manager, 128);
        manager.BlueTeam.hero = [cao, ally];
        manager.RedTeam.hero = [attacker];
        cao.Attrs.def = 331.8;
        cao.Skills[skill.id].callskill(cao);
        manager.Round = 1;
        const records = manager.Record.Records;
        const start = records.length;
        const basic = { type: 1, isBasicAttack: true, rate: 100 };
        cao.beHurtByNum(attacker, basic, null, 213);
        const rescue = records.findIndex((r, i) => i >= start && r.msg.includes('第1/7次触发'));
        const counter = records.findIndex((r, i) => i >= start && /重骑兵.*反击/.test(r.msg));
        assert.ok(rescue >= start && counter > rescue, '受伤触发单骑后才反击');
        assert.equal(cao.Storage.danqiEvasion.chance, 99);
        assert.equal(attacker.getState('allDamageSub', 1), 50.2);
        const pending = cao.Storage.danqiEvasion;
        cao.Morale = 110;
        cao.beHurtByNum(attacker, { type: 4, ignoreEvasion: true }, null, 100);
        assert.equal(cao.Storage.danqiEvasion, pending, '无视规避不消耗，重复施加不刷新');
        assert.ok(records.some(r => /规避\(预备\)效果冲突.*单骑救主.*本次施加无效/.test(r.msg)));
        const before = cao.Arms;
        cao.beHurtByNum(attacker, basic, null, 213);
        assert.equal(cao.Arms, before);
        assert.equal(cao.Storage.danqiEvasion, false);
        assert.ok(records.some(r => /单骑救主.*当前生效几率为99%/.test(r.msg)));
        assert.equal(records.slice(start).filter(r => /重骑兵.*反击/.test(r.msg)).length, 1, '规避不触发反击');
        assert.equal(records.slice(start).filter(r => r.msg.includes('/7次触发')).length, 2);

        cao.getTarget = (_limit, _count, type) => [type === 2 ? ally : attacker];
        cao.callHook('实际受伤后', 1, { type: 4 }, attacker);
        assert.equal(ally.Storage.danqiEvasion.chance, 94, '后续预备重新读取挂上时的士气');
        const oldArms = ally.Arms;
        withBattleRuntime(() => 0.999, null, () => ally.beHurtByNum(attacker, basic, null, 100));
        assert.ok(ally.Arms < oldArms, '规避判定可失败');
        assert.equal(ally.Storage.danqiEvasion, false, '判定失败也耗掉一次预备');

        // 第2回合两人的预备分属降士气前后。铁壁营免疫不能跳过单骑的判定。
        cao.Morale = 120;
        cao.callHook('实际受伤后', 1, { type: 2 }, attacker);
        cao.Morale = 100;
        cao.getTarget = (_limit, _count, type) => [type === 2 ? cao : attacker];
        cao.callHook('实际受伤后', 1, { type: 1 }, attacker);
        manager.Round = 2;
        assert.equal(cao.Storage.danqiEvasion.chance, 88);
        assert.equal(ally.Storage.danqiEvasion.chance, 99);
        const beforeCao = cao.Arms;
        cao.beHurtByNum(attacker, basic, null, 100);
        assert.equal(cao.Arms, beforeCao);
        assert.equal(cao.Storage.danqiEvasion, false);

        ally.Storage.ironCampFirstDamageImmunity = true;
        const protectedArms = ally.Arms;
        const snapshot = { type: 2, ignoreEvasion: true, commandSnapshot: true, passiveReductionOnly: true,
            troopBaseDamage: 20, strategyDamageBeforeModifiers: 80, damageModifiers: { total: 0, entries: [] } };
        ally.beHurtByNum(attacker, snapshot, null, 100);
        assert.equal(ally.Arms, protectedArms - 100);
        assert.equal(ally.Storage.ironCampFirstDamageImmunity, true);
        assert.equal(ally.Storage.danqiEvasion.chance, 99);
        const offset = records.length;
        ally.beHurtByNum(attacker, basic, null, 100);
        assert.equal(ally.Arms, protectedArms - 100);
        assert.equal(ally.Storage.ironCampFirstDamageImmunity, false);
        assert.equal(ally.Storage.danqiEvasion, false);
        const messages = records.slice(offset).map(r => r.msg);
        assert.match(messages.join(' '), /铁壁营.*单骑救主.*99%.*损失 0 兵力.*规避\(设施\)效果消失.*规避\(预备\)效果消失/);
        assert.equal(messages.filter(msg => msg.includes('损失 0 兵力')).length, 1);
        ally.beHurtByNum(attacker, basic, null, 100);
        assert.ok(ally.Arms < protectedArms - 100, '第二击不再受两项规避保护');

        ally.Storage.ironCampFirstDamageImmunity = true;
        ally.Storage.danqiEvasion = { chance: 99 };
        const beforeMiss = ally.Arms;
        withBattleRuntime(() => 0.999, null, () => ally.beHurtByNum(attacker, basic, null, 100));
        assert.equal(ally.Arms, beforeMiss, '单骑未生效时仍由铁壁营规避');
        assert.equal(ally.Storage.danqiEvasion, false);
        assert.equal(ally.Storage.ironCampFirstDamageImmunity, false);
        assert.ok(records.slice(offset).some(r => /单骑救主.*规避未生效/.test(r.msg)));
    });
    originalLog('单骑救主等级、规避预备、冲突、重骑反击顺序、七次上限及赵云免怯战验证通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
