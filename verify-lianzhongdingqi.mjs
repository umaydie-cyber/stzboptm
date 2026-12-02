import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;
try {
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const skill = __SKILLS__.find(item => item.name === '敛众定气');
    const quhu = __SKILLS__.find(item => item.name === '驱虎吞狼');
    assert.deepEqual([skill.level, skill.type, skill.limit, skill.rate, skill.study], ['A', 2, 3, 40, true]);
    assert.equal(__SKILLS__.filter(item => item.id === skill.id).length, 1);
    const config = (id, equipped = 0) => ({ id, level: 40, up: 0, arms: 10000,
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }, equipskill: [equipped, 0] });
    console.log = () => {};

    for (const [int, recoveryRate] of [[80, 0.85], [180, 1.70]]) {
        const manager = { Round: 3, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const self = new BattleHero(config(1003, skill.id), 'blue', manager, 100);
        const allies = [self, ...[1020, 1022].map(id => new BattleHero(config(id), 'blue', manager, 100))];
        const enemy = new BattleHero(config(1045), 'red', manager, 100);
        manager.BlueTeam = { hero: allies };
        manager.RedTeam = { hero: [enemy] };
        self.Attrs.int = int;
        for (const ally of allies) {
            ally.Arms = 8000;
            ally.HurtArms = 2000;
            ally.State.confusion = { rounds: 1, from: { hero: enemy, skill: quhu } };
            assert(ally.applyNoRecoverUntil(6, enemy, quhu));
        }
        let roll = 0;
        Math.random = () => ++roll === 100 ? 0.40 : 0.99999;
        assert.equal(skill.callskill(self, 40), false);
        assert(allies.every(ally => ally.Arms === 8000 && ally.State.noRecoverUntil === 6));

        // 保持概率表顺序，100为发动判定，203起为逐将免疫判定。
        roll = 0;
        Math.random = () => ({ 100: 0.39, 203: 0.49, 303: 0.50, 403: 0.50 }[++roll] ?? 0.99999);
        self.State.confusion.rounds = 0;
        self.callActiveSkill();
        const expected = Math.floor(Math.round(8000 * 300 / 11500) * recoveryRate);
        assert(allies.every(ally => ally.Arms === 8000 + expected &&
            ally.State.noRecoverUntil === 0 && ally.State.confusion.rounds === 0));
        assert.equal(enemy.Arms, 10000);
        const protectedAllies = allies.filter(ally => ally.Storage.lianzhongSiegeImmunityUntil === 5);
        assert.equal(protectedAllies.length, 1);
        const [protectedAlly] = protectedAllies;
        assert(allies.find(ally => ally !== protectedAlly).applyNoRecoverUntil(6, enemy));
        assert.equal(protectedAlly.applyNoRecoverUntil(6, enemy), false);
        manager.Round = 4;
        assert.equal(protectedAlly.applyNoRecoverUntil(6, enemy), false);
        manager.Round = 5;
        assert(protectedAlly.applyNoRecoverUntil(6, enemy));
    }
    originalLog('敛众定气发动率、全队先净化后恢复、谋略翻倍门槛及逐将围困免疫验证通过');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
