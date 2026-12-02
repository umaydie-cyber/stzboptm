import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const skill = __SKILLS__.find(item => item.name === '避锐治气');
    const logs = [];
    const manager = { Round: 1, Record: { pushRecord(_hero, message) { logs.push(message); } } };
    const makeAlly = name => ({ Name: name, Arms: 10000, Attrs: { int: 80 }, OriginAttrs: { int: 80 }, Storage: {}, hooks: {},
        addHook(event, _name, callback) { this.hooks[event] = callback; },
        revocer(amount) { this.healed = (this.healed || 0) + amount; }, Manger: manager });
    const allies = [makeAlly('甲'), makeAlly('乙')];
    const enemy = { Name: '敌军', Arms: 10000, Storage: {}, State: {}, Manger: manager,
        getDamageStateValue() { return 0; } };
    const self = { Name: '施加者', Arms: 10000, Storage: {}, Manger: manager,
        getRealSkillRate(rate) { return rate + 10; },
        getTarget(_range, count, type) { return type === 2 ? allies.slice(0, count) : [enemy]; } };
    Math.random = () => 0;
    skill.callskill(self);
    const hit = change => allies[0].hooks['受伤时'](enemy,
        { type: 1, damageModifiers: { entries: [{ name: '增伤', value: change }] } }, null, 100);
    hit(30);
    hit(80);
    assert.equal(enemy.Storage.biruiZhiqiReductions[0].stacks, 2);
    assert(allies[0].healed > 0);
    allies[0].hooks['回合结束时']();
    assert.equal(enemy.Storage.biruiZhiqiReductions[0].stacks, 3);
    const attacker = { Name: '敌军', Storage: enemy.Storage, State: {}, Manger: manager,
        getDamageStateValue() { return 0; }, BisicArm: 2 };
    const target = { Name: '目标', Storage: {}, State: {}, Manger: manager,
        getDamageStateValue() { return 0; }, BisicArm: 2 };
    const info = { type: 1 };
    getDamageAddition(attacker, target, info);
    assert(info.damageModifiers.entries.some(entry => entry.name === '避锐治气' && entry.value === -30));
    manager.Round = 5;
    allies[0].hooks['回合结束时']();
    assert.equal(enemy.Storage.biruiZhiqiReductions[0].stacks, 3);
    assert(logs.some(message => message.includes('60%')));
    console.log('避锐治气累计阈值、士气判定、回合末与减伤验证通过');
} finally {
    Math.random = random;
    await vite.close();
}
