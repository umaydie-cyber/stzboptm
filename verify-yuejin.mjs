import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const unit = (id, camp, cavalryType = 'basic') => new BattleHero({
        id, cavalryType, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    }, camp, manager, 100);
    const yuejin = unit(1005, 'blue');
    const ally = unit(1030, 'blue');
    const elephant = unit(1050, 'red', 'elephant');
    const enemy = unit(1009, 'red');
    manager.BlueTeam = { hero: [ally, yuejin] };
    manager.RedTeam = { hero: [enemy, elephant] };
    manager.SortSpdHeros = [enemy, yuejin, elephant, ally];
    enemy.Attrs.spd = 160;
    yuejin.Attrs.spd = elephant.Attrs.spd = 100;
    ally.Attrs.spd = 90;
    assert.equal(yuejin.Skills[yuejin.Skill].limit, 5);
    yuejin.callCommandSkill();
    const act = morale => {
        manager.Round++;
        yuejin.Morale = morale;
        const start = manager.Record.Records.length;
        yuejin.callHook('行动时');
        return manager.Record.Records.slice(start);
    };
    const rolls = records => records.filter(r => r.msg.includes('增伤判定'))
        .map(r => [r.hero2.Name, ...r.msg.match(/\d+%/g)]);
    const bonus = () => yuejin.getState('attackDamageAdd', 1);

    Math.random = () => 0.99999;
    assert.deepEqual(rolls(act(120)), [
        [enemy.Name, '30%', '33%'], [elephant.Name, '30%', '33%'], [ally.Name, '70%', '78%']
    ]);
    assert.equal(bonus(), 8);
    yuejin.basicAttack(elephant);
    assert(elephant.Arms < 10000);
    const modifiers = manager.Record.Records.flatMap(r => r.damageModifiers?.entries || []);
    assert(modifiers.some(entry => entry.name === '奋疾先登' && entry.value === 8));
    const afterBasic = elephant.Arms;

    Math.random = () => 0;
    const trigger = act(80);
    assert.deepEqual(rolls(trigger), [
        [enemy.Name, '30%', '25%'], [elephant.Name, '30%', '25%'], [ally.Name, '70%', '59%']
    ]);
    assert.equal(bonus(), 0);
    assert(trigger.some(r => r.hero1 === elephant && r.msg.includes('不受指挥战法【奋疾先登】影响')));
    assert.equal(elephant.Arms, afterBasic);
    assert.equal(elephant.Attrs.spd, 100);
    assert(enemy.Arms < 10000);
    assert.equal(enemy.Attrs.spd, 140);

    ally.Arms = 0;
    assert.equal(rolls(act(100)).length, 2);
    assert.equal(bonus(), 24);
    act(100);
    assert.equal(enemy.Attrs.spd, 120);
    assert.equal(elephant.Arms, afterBasic);
    assert.equal(elephant.Attrs.spd, 100);
    assert.equal(bonus(), 8);
    console.log('奋疾先登士气修正、增伤叠加及重置、象兵免疫与普攻增伤验证通过');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
