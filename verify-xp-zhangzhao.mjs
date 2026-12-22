import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const hero = regularHeroes.find(h => h.name === 'XP张昭');
    assert.ok(isPortraitCard(hero.id));
    assert.deepEqual([hero.army, hero.camp, hero.limit, hero.cost], [1, 3, 3, 30]);
    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    const squad = ids => ({ heros: ids.map(id => createHeroConfig(id)), morale: 120,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 } });
    const battle = new Setup({ blue: squad([1040, hero.id, 1039]), red: squad([1016, 1020, 1022]) });
    const [high, self, low] = battle.BlueTeam.hero;
    const [enemy, other] = battle.RedTeam.hero;
    const skill = self.Skills[self.Skill];
    assert.deepEqual([skill.name, skill.type, skill.rate], ['竭忠尽智', 2, 45]);
    const act = unit => {
        battle.ActingHero = unit;
        unit.LastActionRound = battle.Round;
        unit.clearStateRounds();
        unit.callHook('行动前');
        unit.markActionControls();
    };
    const reduction = unit => unit.getState('beAttackDamageSub', 2);
    self.Attrs.int = 180;
    high.Attrs.atk = 150;
    low.Attrs.atk = 100;
    act(high);
    act(self);
    assert.equal(skill.callskill(self, 0), false);
    assert.equal(reduction(self), 0);
    assert.equal(skill.callskill(self, 100), true);
    assert.equal(reduction(enemy), 0);
    for (const unit of battle.BlueTeam.hero) {
        assert.equal(reduction(unit), 40);
        assert.equal(unit.Storage.jiezhongBonus.value, 52.5);
        assert.ok(!unit.isAttackLimit());
    }
    low.applyControl('confusion', 1, skill, self);
    act(low);
    assert.ok(low.isConfusion() && low.isAttackLimit());
    const hit = (target, type, attackGroup) => {
        const offset = battle.Record.Records.length;
        target.beHurt(high, { type, rate: 50, attackGroup }, skill);
        const record = battle.Record.Records.slice(offset).find(r => r.damageModifiers);
        return record.damageModifiers.entries.find(e => e.name === skill.name)?.value;
    };
    assert.equal(hit(enemy, 1), undefined);
    assert.equal(hit(enemy, 2), 52.5);
    const group = {};
    assert.equal(hit(enemy, 2, group), 52.5);
    assert.equal(hit(other, 2, group), 52.5);
    assert.equal(hit(enemy, 2), undefined);
    battle.Round++;
    act(high);
    assert.ok(!high.isAttackLimit());
    act(self);
    assert.ok(self.isAttackLimit());
    self.Attrs.int = 80;
    skill.callskill(self, 100);
    skill.callskill(self, 100);
    assert.equal(reduction(self), 70);
    assert.equal(high.Storage.jiezhongBonus.value, 30);
    assert.equal(low.Storage.jiezhongBonus.value, 52.5);
    act(low);
    assert.ok(!low.isConfusion() && low.isAttackLimit());
    battle.Round++;
    assert.equal(reduction(low), 70);
    act(low);
    assert.equal(reduction(low), 30);
    assert.ok(!low.isAttackLimit());
    act(self);
    assert.equal(reduction(self), 30);
    act(high);
    assert.equal(reduction(high), 70);
    high.clearActiveBuffs();
    assert.equal(reduction(high), 0);
    assert.ok(!high.Storage.jiezhongBonus);
    battle.Round++;
    act(low);
    act(self);
    assert.equal(reduction(low), 0);
    assert.equal(reduction(self), 0);
    // 先施加的持续伤害也按实际命中时的可用次数结算。
    enemy.applyContinuousDamage('燃烧', high, skill, 40, 3);
    high.Attrs.atk = 10;
    high.addState('beAttackDamageSub', 12, 1, { type: 2, name: '已有减伤' }, high);
    skill.callskill(self, 100);
    assert.equal(reduction(high), 12);
    assert.equal(high.Storage.jiezhongBonus.remaining, 2);
    assert.ok(battle.Record.Records.some(r => r.msg.includes('已有减伤') && r.msg.includes(skill.name) && r.msg.includes('冲突')));
    for (const expected of [30, 30, undefined]) {
        battle.Round++;
        act(high);
        if (battle.Round === 5) assert.ok(high.isAttackLimit());
        const offset = battle.Record.Records.length;
        enemy.triggerContinuousDamage();
        const tick = battle.Record.Records.slice(offset).find(r => r.damageModifiers);
        assert.equal(tick.damageModifiers.entries.find(e => e.name === skill.name)?.value, expected);
    }
    console.log('XP张昭与竭忠尽智验证通过');
} finally {
    await vite.close();
}
