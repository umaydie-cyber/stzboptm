import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const originalLog = console.log;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const config = id => ({ id, level: 40, up: 0, arms: 10000, equipskill: [],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    const source = new BattleHero(config(1058), 'blue', manager, 100);
    const enemies = Array.from({ length: 3 }, () => new BattleHero(config(1003), 'red', manager, 100));
    manager.BlueTeam = { hero: [source] };
    manager.RedTeam = { hero: enemies };
    const [early, late, passive] = enemies;
    const amplifier = __SKILLS__.find(skill => skill.name === '神兵天降');
    source.Attrs.int = 150;
    early.addState('beInteDamageAdd', 30, 3, amplifier, source);
    console.log = () => {};
    source.callCommandSkill();
    late.addState('beInteDamageAdd', 30, 3, amplifier, source);
    for (const enemy of enemies) {
        assert.deepEqual(enemy.Storage.scheduledCommandDamage.map(effect => effect.info.rate), [41, 49.75, 54.5]);
        assert.deepEqual(Object.keys(enemy.State.continuousDamage), [], '持续状态在起始回合才出现');
        enemy.Storage.evadeNextDamage = true;
    }
    source.Arms = 0;
    source.Attrs.int = 0;
    const losses = (enemy) => {
        const before = enemy.Arms;
        enemy.triggerContinuousDamage();
        return before - enemy.Arms;
    };
    const ticks = (enemy) => manager.Record.Records.filter(record =>
        record.hero1 === enemy && record.msg?.startsWith('受到【匠心不竭】') && record.damageModifiers);

    manager.Round = 1;
    const earlyLoss = losses(early);
    const baseLoss = losses(late);
    assert(earlyLoss > baseLoss && baseLoss > 0, '只有先于匠心不竭的指挥增伤进入快照，施法者阵亡后照常结算');
    assert.equal(losses(passive), baseLoss);
    assert.equal(late.Storage.evadeNextDamage, true, '伤害无视且不消耗规避');
    late.delState('beInteDamageAdd', amplifier);
    early.delState('beInteDamageAdd', amplifier);
    manager.Round = 2;
    late.addState('beInteDamageSub', 90, 1, { id: 9001, name: '回合内主动减伤', type: 2 }, late);
    late.Storage.xpLuxunBirui = [{ source: late, reduction: 90 }];
    source.Storage.qiqinAllDamageSub = { round: 2, value: 9999, source: late };
    passive.addState('beInteDamageSub', 40, 1, { id: 9002, name: '回合内被动减伤', type: 4 }, passive);
    assert.equal(losses(early), earlyLoss, '指挥增伤消失后仍保留快照');
    assert.equal(losses(late), baseLoss, '主动和指挥回合内效果不改变快照');
    assert.equal(late.Storage.xpLuxunBirui.length, 1, '没有消耗未生效的避锐');
    assert(losses(passive) < baseLoss, '回合内被动减伤生效');
    assert(ticks(passive).at(-1).damageModifiers.entries.some(entry => entry.name === '回合内被动减伤'));

    for (const [round, count] of [[3, 2], [4, 2], [5, 3], [8, 3]]) {
        manager.Round = round;
        const previousTicks = ticks(late).length;
        assert(losses(late) > baseLoss);
        assert.equal(ticks(late).length - previousTicks, count);
    }

    const battle = new BattleManger({ blue: { morale: 100, heros: [config(1058)] },
        red: { morale: 100, heros: [config(1003)] } });
    assert(battle.Stats.blue['1:1140'].damage > 0, '正式战斗通过主战法入口记录伤害');
    originalLog('黄月英三段伤害、指挥阶段锁定、被动例外及战报结算验证通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
