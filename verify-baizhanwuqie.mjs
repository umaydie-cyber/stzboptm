import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
const originalRandom = Math.random;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { clacInteDamage, calcRecoverAtRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '百战无怯');
    assert.deepEqual([skill.level, skill.type, skill.target_type, skill.limit, skill.rate, skill.study],
        ['S', 4, 'self', 1, '--', true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);

    const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const hero = (id, camp, pos, equipped = 0) => {
        const config = {
            id, level: 40, up: 0, arms: 10000, equipskill: [equipped, 0],
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        };
        return Object.assign(new BattleHero(config, camp, manager, 100), { Posname: pos });
    };
    const main = hero(1030, 'blue', '大营', skill.id);
    const middle = hero(1016, 'blue', '中军', skill.id);
    const front = hero(1045, 'blue', '前锋', skill.id);
    const opponent = hero(1022, 'red', '前锋');
    manager.BlueTeam = { hero: [main, middle, front] };
    manager.RedTeam = { hero: [opponent] };
    for (const unit of [main, middle, front]) unit.callPassiveSkill();
    const stacks = unit => unit.Storage.baizhanWuqie?.stacks;
    assert.deepEqual([stacks(main), stacks(middle), stacks(front)], [undefined, 3, 3]);
    Math.random = () => 0.5;
    console.log = () => {};

    const info = { type: 2, rate: 215 };
    const snapshot = clacInteDamage(opponent, middle, info, null);
    const hit = (target, source, damageInfo, cachedDamage) => {
        const start = manager.Record.Records.length;
        let loss;
        target.beHurtByNum(source, damageInfo, null, cachedDamage, damage => {
            loss = damage;
            manager.Record.pushRecord(target, `损失 ${damage} 兵力`, 1);
        });
        const modifier = manager.Record.Records.slice(start).flatMap(item => item.damageModifiers?.entries || [])
            .find(entry => entry.name === skill.name)?.value;
        return { loss, modifier };
    };

    manager.Round = 1;
    middle.Arms = 8000;
    middle.HurtArms = 1000;
    middle.callHook('回合开始时');
    assert.equal(stacks(middle), 2);
    assert.equal(middle.Arms, 8000 + calcRecoverAtRate(8000, 200));
    const before = middle.Arms;
    const cachedHit = hit(middle, opponent, info, snapshot);
    assert.equal(cachedHit.modifier, -40);
    assert(cachedHit.loss < snapshot);
    assert.equal(stacks(middle), 1);
    assert.equal(middle.Arms, before - cachedHit.loss + calcRecoverAtRate(before - cachedHit.loss, 200));

    assert.equal(hit(middle, opponent, { type: 4, rate: 100 }).modifier, -20);
    assert.equal(stacks(middle), 1);
    middle.Storage.jiuxiHuanglongEvades = 1;
    assert.equal(hit(middle, opponent, { type: 1, rate: 100 }).loss, undefined);
    assert.equal(stacks(middle), 1);
    assert.equal(hit(middle, opponent, { type: 1, rate: 100 }).modifier, -20);
    assert.equal(stacks(middle), 0);
    assert.equal(hit(middle, opponent, { type: 2, rate: 100 }).modifier, undefined);

    for (const [index, type] of [4, 1, 2, 1].entries()) {
        assert(hit(opponent, middle, { type, rate: 50 }).loss > 0);
        assert.equal(stacks(middle), Math.min(3, index + 1));
    }
    assert.equal(hit(front, opponent, { type: 1, rate: 100 }).modifier, -60);
    assert.equal(stacks(front), 2);
    originalLog('百战无怯站位、减伤快照、回合及受击恢复、规避和叠层上限验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
