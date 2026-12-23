import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(s => s.name === '恃强淬锋');
    assert.deepEqual([skill.study, skill.type, skill.level, skill.limit, skill.target_type], [true, 4, 'A', 5, 'self']);
    for (const [atk, level, reduction, bonus] of [[80, 10, 30, 3.4], [180, 10, 40, 3.9], [80, 1, 15, 1.7]]) {
        const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const hero = (id, camp, equipped = 0) => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: [equipped, 0], skillLevels: { [skill.id]: level },
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const self = hero(1016, 'blue', skill.id);
        const enemy = hero(1022, 'red');
        manager.BlueTeam = { hero: [self] };
        manager.RedTeam = { hero: [enemy] };
        self.Attrs.atk = atk;
        self.callPassiveSkill();
        const hit = (source, target, type, amount = 100) => {
            const start = manager.Record.Records.length;
            target.beHurtByNum(source, { type, rate: 100 }, null, amount,
                damage => manager.Record.pushRecord(target, `损失 ${damage} 兵力`, 1));
            return manager.Record.Records.slice(start).flatMap(r => r.damageModifiers?.entries || [])
                .find(e => e.name === skill.name)?.value ?? 0;
        };
        manager.Round = 1;
        assert.equal(self.getState('attackDamageAdd', 4), 0);
        self.callHook('回合开始时');
        hit(self, enemy, 2);
        hit(self, enemy, 1, 0);
        assert.equal(hit(self, enemy, 1), bonus);
        assert.equal(hit(self, enemy, 3), bonus * 2);
        hit(enemy, self, 1);
        hit(enemy, self, 2, 0);
        for (let i = 5; i > 0; i--) assert.equal(hit(enemy, self, i % 2 ? 2 : 4), -reduction * i / 5);
        assert.equal(hit(enemy, self, 2), 0);
        manager.Round++;
        self.clearStateRounds();
        self.callHook('回合开始时');
        assert.equal(hit(self, enemy, 1), bonus * 4);
        for (let i = 0; i < 12; i++) hit(self, enemy, 1);
        assert.equal(hit(self, enemy, 1), Number((bonus * 12).toFixed(2)));
    }
    console.log('恃强淬锋验证通过');
} finally {
    await vite.close();
}
