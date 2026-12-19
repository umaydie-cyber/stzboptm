import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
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
    originalLog('单骑救主规避、降伤、七次触发上限及赵云免怯战验证通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
