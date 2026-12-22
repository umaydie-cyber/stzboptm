import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
try {
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = regularHeroes.find(item => item.name === 'XP孟获');
    assert.ok(isPortraitCard(hero.id));
    for (const [troops, defense, reduction] of [
        [{ infantryType: 'rattan' }, 80, 30],
        [{ infantryType: 'tribal' }, 90, 31],
        [{ cavalryType: 'elephant' }, 200, 42]
    ]) {
        const manager = { Round: -1, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const unit = (id, config = {}, camp = 'blue') => new BattleHero({
            id, level: 40, up: 0, arms: 10000, equipskill: [0, 0], ...config,
            extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
        }, camp, manager, 100);
        const self = unit(hero.id, { infantryType: 'rattan' });
        assert.equal(self.InfantryType, 'rattan');
        const special = unit(troops.cavalryType ? 1050 : 1273, troops);
        const normal = unit(1009);
        manager.BlueTeam = { hero: [normal, special, self] };
        const enemies = [1016, 1020, 1022].map(id => unit(id, {}, 'red'));
        manager.RedTeam = { hero: enemies };
        self.Attrs.def = defense;
        special.Attrs.atk = 300;
        normal.Attrs.atk = 100;
        self.callPassiveSkill();
        assert.equal(self.Storage.manwangReduction.value, -reduction);
        assert.equal(special.Storage.manwangReduction.value, -reduction / 2);
        assert.equal(normal.Storage.manwangReduction, undefined);
        const [enemy] = enemies;
        const hits = [];
        for (const target of enemies) target.beHurt = (source, info) => hits.push([source.Id, info.rate]);
        const hit = () => self.callHook('实际受伤后', 100, { type: 1 }, enemy);
        manager.Round = 2;
        assert.equal(enemy.resolveBasicAttackGuard(normal), self);
        Math.random = () => 0.99;
        for (let i = 0; i < 4; i++) hit();
        assert.equal(hits.length, 0);
        manager.Round = 3;
        assert.equal(enemy.resolveBasicAttackGuard(normal), normal);
        hit();
        assert.deepEqual(hits, [[special.Id, 240], [special.Id, 240]]);
        normal.Attrs.atk = 400;
        for (let i = 0; i < 5; i++) hit();
        assert.equal(hits.length, 2);
        Math.random = () => 0.01;
        for (let i = 0; i < 5; i++) hit();
        assert.deepEqual(hits.slice(2), [[normal.Id, 120], [normal.Id, 120]]);
        manager.Round = 4;
        assert.equal(special.Storage.manwangReduction.value, -reduction / 2);
        special.clearStateRounds();
        assert.equal(special.Storage.manwangReduction, undefined);
        assert.equal(enemy.resolveBasicAttackGuard(special), self);
        manager.Round = 5;
        assert.equal(enemy.resolveBasicAttackGuard(special), special);
    }
    console.log('XP孟获验证通过');
} finally {
    Math.random = random;
    await vite.close();
}
