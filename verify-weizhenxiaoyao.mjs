import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
const originalRandom = Math.random;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const config = id => ({ id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    console.log = () => {};
    Math.random = () => 0.99999;
    for (const [name, rate, bonus, sourceId] of [
        ['威震逍遥', 125, 24, 1030], ['威震逍遥觉', 159.7, 30.7, 1004]
    ]) {
        const skill = __SKILLS__.find(item => item.name === name);
        assert.deepEqual([skill.level, skill.type, skill.limit, skill.target, skill.rate, skill.study], ['A', 2, 4, 2, 30, true]);
        assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
        const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const source = new BattleHero(config(sourceId), 'blue', manager, 100);
        const enemies = [1003, 1020, 1022].map(id => new BattleHero(config(id), 'red', manager, 100));
        manager.BlueTeam = { hero: [source] };
        manager.RedTeam = { hero: enemies };
        source.Attrs.spd = 480;
        assert.equal(skill.callskill(source, skill.rate), false);
        assert(skill.callskill(source, 100));
        const marked = enemies.filter(enemy => enemy.Storage.weizhenShaken);
        assert.equal(marked.length, 2);
        const [first, second] = marked;
        const modifiers = (target, type) => {
            const info = { type };
            getDamageAddition(source, target, info);
            return info.damageModifiers.entries;
        };
        const effect = first.Storage.weizhenShaken;
        assert.equal(effect.info.rate, rate);
        assert(!effect.info.damageModifiers.entries.some(entry => entry.name === name));
        first.clearAllHarmfulEffects({ name: '测试净化' });
        assert(modifiers(first, 1).some(entry => entry.name === name && entry.value === bonus * 2));
        assert(!modifiers(first, 2).some(entry => entry.name === name));

        first.Storage.evadeNextDamage = true;
        const arms = first.Arms;
        source.triggerWeizhenShaken(first);
        assert.equal(first.Arms < arms, sourceId === 1004);
        assert.equal(first.Storage.evadeNextDamage, sourceId === 1004);
        assert.equal(effect.remaining, 1);
        first.Storage.evadeNextDamage = false;
        first.basicAttack(source);
        assert.equal(effect.remaining, 0);
        source.basicAttack(first);
        assert.equal(effect.remaining, 0);
        second.clearStateRounds();
        manager.Round = 2;
        second.clearStateRounds();
        source.basicAttack(second);
        assert.equal(second.Storage.weizhenShaken.remaining, 1);
        manager.Round = 3;
        source.basicAttack(second);
        assert.equal(second.Storage.weizhenShaken.remaining, 1);
        assert(modifiers(second, 1).some(entry => entry.name === name));
        second.clearStateRounds();
        assert(!modifiers(second, 1).some(entry => entry.name === name));
    }
    originalLog('威震逍遥双版本、速度翻倍、普攻触发、净化与张辽无视规避验证通过');
} finally {
    console.log = originalLog;
    Math.random = originalRandom;
    await vite.close();
}
