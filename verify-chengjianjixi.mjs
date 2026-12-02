import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const { random } = Math;
const { log } = console;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '乘间击隙');
    assert.deepEqual([skill.type, skill.level, skill.limit, skill.target_type, skill.study], [1, 'A', 4, 'self', true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
    Math.random = () => 0.99999;
    console.log = () => {};

    function setup(heroId, replay = false) {
        const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const create = (id, camp, equipped = 0) => new BattleHero({ id, level: 40, up: 0, arms: 10000,
            equipskill: [equipped, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } }, camp, manager, 100);
        const owner = create(heroId, 'blue', skill.id);
        const enemies = [1003, 1020, 1022].map(id => create(id, 'red'));
        manager.BlueTeam = { hero: [owner] };
        manager.RedTeam = { hero: enemies };
        owner.callCommandSkill();
        if (replay) {
            const liushan = create(1028, 'blue');
            liushan.Attrs.int = 1000;
            manager.BlueTeam.hero.push(liushan);
            liushan.callCommandSkill();
        }
        const hits = [];
        for (const enemy of enemies) enemy.beHurt = (attacker, info, from) => {
            getDamageAddition(attacker, enemy, info, from);
            const bonus = info.damageModifiers.entries.find(entry => entry.name === skill.name)?.value || 0;
            hits.push({ id: from.id, rate: info.rate, bonus });
        };
        const runRound = round => {
            manager.Round = round;
            owner.clearStateRounds();
            owner.callActiveSkill();
        };
        return { owner, hits, runRound };
    }

    const { owner, hits, runRound } = setup(1048);
    owner.notifyMainActiveSkillActivated(__SKILLS__.find(item => item.type === 2 && item.id !== owner.Skill));
    assert.equal(owner.Storage.chengjianStacks, undefined);
    for (let round = 1; round <= 4; round++) runRound(round);
    assert.deepEqual(hits.filter(hit => hit.id === owner.Skill).map(hit => hit.bonus), [0, 0, 15, 15, 30, 30, 0, 0]);
    assert.deepEqual(hits.filter(hit => hit.id === skill.id), [
        { id: skill.id, rate: 240, bonus: 45 }, { id: skill.id, rate: 240, bonus: 45 }
    ]);
    assert.equal(owner.Storage.chengjianStacks, 1);

    const prepared = setup(1039);
    let rolls = 0;
    Math.random = () => ++rolls === 100 ? 0 : 0.99999;
    prepared.runRound(1);
    assert.equal(prepared.owner.Storage.chengjianStacks, undefined);
    assert.equal(prepared.hits.length, 0);
    prepared.runRound(2);
    assert.equal(prepared.owner.Storage.chengjianStacks, 1);
    assert(prepared.hits.length > 0);

    Math.random = () => 0.99999;
    const repeated = setup(1048, true);
    repeated.runRound(1);
    assert.equal(repeated.owner.Storage.chengjianStacks, 2);
    repeated.runRound(2);
    assert.equal(repeated.hits.filter(hit => hit.id === skill.id && hit.bonus === 45).length, 2);
    assert.equal(repeated.owner.Storage.chengjianStacks, 1);
    log('乘间击隙仅叠主动主战法、准备结算、满层追加攻击和刘禅再次发动验证通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
