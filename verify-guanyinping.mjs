import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const { random } = Math;
const { log } = console;
try {
    const { regularHeroes } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = regularHeroes.find(item => item.name === '关银屏');
    assert.deepEqual([hero.camp, hero.star, hero.army, hero.cost, hero.limit], [1, 5, 2, 30, 2]);
    assert.deepEqual(hero.attrs, { atk: 80, def: 84, int: 63, spd: 33, des: 15 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.52, def: 1.85, int: 0.63, spd: 0.43, des: 1.17 });
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.target, skill.rate, skill.study],
        ['巾帼战阵', 'S', 2, 4, 2, 120, false]);
    const config = id => ({ id, level: 1, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    console.log = () => {};
    Math.random = () => 0.99999;

    const manager = { Round: 1, Over: false, CollectRecords: true, addStat() {} };
    manager.Record = new Record(manager);
    const user = new BattleHero(config(hero.id), 'blue', manager, 100);
    const enemies = [1003, 1020, 1022].map(id => new BattleHero(config(id), 'red', manager, 100));
    manager.BlueTeam = { hero: [user] };
    manager.RedTeam = { hero: enemies };
    const hits = [];
    for (const enemy of enemies) {
        enemy.beHurt = (source, info, from) => hits.push({ source, info, from });
    }
    user.Morale = 70;
    user.callActiveSkill();
    user.callAttack();
    assert.equal(hits.length, 0, '士气压低发动率时既未发动战法，也无法普攻');
    user.Morale = 100;
    user.callActiveSkill();
    assert.equal(hits.length, 2);
    assert(hits.every(hit => hit.source === user && hit.from === skill && hit.info.type === 1 && hit.info.rate === 120));
    assert.equal(user.getDamageStateValue('attackDamageAdd'), 40);
    assert.equal(user.getDamageStateValue('inteDamageAdd'), 0);
    manager.Round = 2;
    user.clearStateRounds();
    assert.equal(user.getDamageStateValue('attackDamageAdd'), 0);
    user.State.activeLimit = { rounds: 1, from: { hero: enemies[0], skill: 0 } };
    user.callActiveSkill();
    user.callAttack();
    assert.equal(hits.length, 2, '犹豫阻止主动战法，禁普攻仍然生效');

    const duel = new BattleManger({ blue: { morale: 100, heros: [config(hero.id)] },
        red: { morale: 100, heros: [config(1003)] } });
    const records = duel.Record.Records;
    assert(records.some(record => record.msg.includes('发动【巾帼战阵】')));
    assert(records.some(record => record.damageModifiers?.entries.some(entry => entry.name === '巾帼战阵' && entry.value === 40)));
    assert(!records.some(record => record.hero1?.Id === hero.id && record.msg.includes('发动普通攻击')));
    log('关银屏面板、士气与犹豫、巾帼战阵及禁普攻实战验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
