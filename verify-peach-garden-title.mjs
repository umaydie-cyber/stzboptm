import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    console.log = () => {};
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { peachGardenTitle } = await vite.ssrLoadModule('/src/battle/teamTitles.js');
    const squad = (ids, equip = false) => ({ morale: 100,
        fourCampLevels: { swift: 0, iron: 0, strategy: 0, martial: 0 },
        heros: ids.map((id, index) => ({
        id, level: 40, up: 0, arms: 10000, equipskill: [equip && !index ? 1203 : 0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    })) });
    const trio = [1040, 1003, 1039];
    const others = [1003, 1039, 1009];
    for (const blue of [true, false]) {
        const battle = new BattleManger({
            blue: squad(blue ? trio : others, !blue), red: squad(blue ? others : trio, blue)
        });
        assert.equal(battle.BlueTeam.peachGardenTitle, blue);
        assert.equal(battle.RedTeam.peachGardenTitle, !blue);
        assert.equal(battle.Record.Records.filter(item => item.msg === peachGardenTitle.label).length, 1);
    }

    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
        applyPeachGardenTitle(team) {
            const before = team.hero.map(hero => hero.Attrs.def);
            super.applyPeachGardenTitle(team);
            team.hero.forEach((hero, i) => {
                assert.equal(hero.Attrs.def, Number((before[i] + (team.peachGardenTitle ? 40 : 0)).toFixed(2)));
                assert.equal(hero.OriginAttrs.def, hero.Attrs.def);
            });
        }
    }
    const battle = new Setup({ blue: squad(trio, true), red: squad(others) });
    const [source, target, ally] = battle.BlueTeam.hero;
    const enemy = battle.RedTeam.hero[2];
    const skill = source.Skills[1203];
    assert.equal(skill.name, '桃园结义');
    skill.callskill(source);
    source.callHook('回合开始时');
    assert.equal(source.Storage.peachGardenStacks, 0);
    target.Arms -= 3000;
    target.HurtArms = 3000;
    source.callHook('回合开始时');
    assert.equal(target.Storage.peachGardenStacks, 1);
    target.State.noRecoverUntil = 2;
    target.revocer(1, source, skill.name);
    assert.equal(target.Storage.peachGardenStacks, 1);
    battle.Round = 2;
    target.revocer(1, source, skill.name);
    assert.deepEqual([source, target, ally].map(hero => hero.Storage.peachGardenStacks), [0, 2, 0]);
    for (const type of [1, 2, 3, 4]) {
        const before = target.Arms;
        target.beHurtByNum(enemy, { type, rate: 100, troopBaseDamage: 100,
            commandSnapshot: type === 4, strategyDamageBeforeModifiers: 900,
            damageModifiers: { total: 0, entries: [] } }, null, 1000);
        assert.equal(before - target.Arms, 910);
    }
    for (let i = 0; i < 25; i++) target.revocer(1, target, '自愈');
    assert.equal(target.Storage.peachGardenStacks, 20);
    assert.equal(enemy.Storage.peachGardenStacks, undefined);
    log('桃园结义称号双侧激活、同名战法共存、恢复叠层、伤害减免及上限校验通过');
} finally {
    console.log = log;
    await vite.close();
}
