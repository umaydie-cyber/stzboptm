import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { calcRecoverAtRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const hero = regularHeroes.find(h => h.name === 'XP汉荀彧');
    assert.deepEqual([hero.camp, hero.star, hero.cost, hero.army, hero.limit], [4, 5, 35, 2, 2]);
    assert.deepEqual(hero.attrs, { atk: 42, def: 85, int: 99, spd: 46, des: 17 });
    assert.deepEqual(hero.attrs_grow, { atk: 0.53, def: 1.82, int: 2.55, spd: 0.48, des: 1.48 });
    assert.ok(isPortraitCard(hero.id) && existsSync(`public/assets/card/${hero.id}.png`));
    console.log = () => {};
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const team = ids => ({
        heros: ids.map(id => createHeroConfig(id)), morale: 100,
        fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    const lineup = () => ({ blue: team([hero.id, 1335, 1239]), red: team([1016, 1020, 1022]) });
    function setup() {
        const battle = new Setup(lineup());
        const [xun, ju, zhang] = battle.BlueTeam.hero;
        const [enemy] = battle.RedTeam.hero;
        xun.callCommandSkill();
        xun.Attrs.int = 180;
        const rolls = [];
        xun.getRealSkillRate = base => {
            assert.equal(base, 40);
            rolls.push(base);
            return 100;
        };
        return { battle, xun, ju, zhang, enemy, rolls };
    }
    const keys = ['atk', 'def', 'int', 'spd'];
    const attrs = unit => keys.map(k => unit.Attrs[k]);
    const values = { atk: 10, def: 10, int: 10, spd: 10 };
    {
        const { battle, xun, zhang, enemy, rolls } = setup();
        const skill = zhang.Skills[zhang.Skill];
        const remove = zhang.applyAttributeIncrease(skill, values);
        battle.Round = 1;
        remove();
        enemy.applyAttributeIncrease(skill, values);
        zhang.applyAttributeDelta('int', -10);
        zhang.applyAttributeIncrease(skill, { des: 20 });
        assert.equal(rolls.length, 0);
        const seen = [];
        zhang.revocer = amount => seen.push([amount, attrs(zhang)]);
        const before = attrs(zhang);
        const restore = zhang.applyAttributeIncrease(skill, values);
        assert.equal(rolls.length, 4);
        assert.equal(seen.length, 4);
        seen.forEach(([amount, snapshot], i) => {
            assert.equal(amount, calcRecoverAtRate(xun.Arms, 120));
            assert.equal(snapshot[i], before[i]);
        });
        assert.equal(zhang.applyAttributeIncrease(skill, values), undefined);
        restore();
        assert.equal(rolls.length, 4);
        battle.Round = 8;
        xun.Attrs.int = 60;
        zhang.applyAttributeIncrease(skill, { spd: 10 });
        assert.equal(seen.at(-1)[0], calcRecoverAtRate(xun.Arms, 48));
    }
    {
        const { battle, xun, ju, zhang, enemy, rolls } = setup();
        battle.Round = 1;
        const hits = [], heals = [];
        const before = attrs(enemy);
        enemy.beHurt = (source, info, skill) => {
            assert.equal(source, xun);
            assert.equal(skill.id, hero.skill);
            assert.equal(info.type, 2);
            assert.equal(info.rate, 200);
            hits.push(attrs(enemy));
        };
        zhang.getTarget = (_, count, side) => [side === 3 ? ju : enemy];
        for (const unit of [zhang, ju]) unit.revocer = amount => heals.push([unit, amount]);
        zhang.Skills[zhang.Skill].callskill(zhang, 100, true);
        assert.equal(rolls.length, 12);
        assert.equal(hits.length, 4);
        hits.forEach((snapshot, i) => assert.equal(snapshot[i], before[i]));
        for (const unit of [zhang, ju]) assert.equal(heals.filter(([u]) => u === unit).length, 4);
        battle.Round = 2;
        for (const unit of [enemy, ju, zhang]) unit.callHook('回合开始时');
        assert.equal(rolls.length, 12);
    }
    {
        const { battle, xun, ju, zhang, enemy, rolls } = setup();
        ju.getTarget = () => [enemy];
        ju.callCommandSkill();
        battle.Round = enemy.LastActionRound = 1;
        battle.ActingHero = zhang;
        const before = attrs(enemy);
        let juChecks = 0;
        ju.getRealSkillRate = () => {
            assert.equal(++juChecks, 1, '举贤决机伤害不应再次触发缓师徐持');
            return 100;
        };
        xun.Attrs.int = 80;
        const start = enemy.Arms;
        enemy.beHurtByNum(zhang, { type: 1, rate: 100 }, null, 10);
        assert.equal(juChecks, 1);
        assert.equal(rolls.length, 8);
        assert.ok(enemy.Arms < start - 10);
        assert.deepEqual(attrs(enemy), before.map(n => Math.round((n - 40) * 100) / 100));
    }
    {
        const { battle, xun, zhang } = setup();
        battle.Round = 1;
        const decisions = [0, 100, 100, 0];
        xun.getRealSkillRate = () => decisions.shift();
        zhang.Arms -= 3000;
        zhang.HurtArms = 3000;
        const start = zhang.Arms;
        zhang.applyAttributeIncrease(zhang.Skills[zhang.Skill], values);
        assert.equal(decisions.length, 0);
        assert.equal(zhang.Arms - start, calcRecoverAtRate(xun.Arms, 120) * 2);
    }
    {
        const { battle, xun, ju, enemy, rolls } = setup();
        const shared = battle.RedTeam.hero[1];
        ju.getTarget = () => [enemy, shared];
        ju.callCommandSkill();
        ju.getRealSkillRate = () => assert.fail('举贤决机的直接伤害及分摊伤害都不能再次触发沮授');
        battle.Round = 3;
        for (const unit of [enemy, shared]) {
            unit.LastActionRound = battle.Round;
            unit.Storage.maliangSharedRound = battle.Round;
        }
        const before = shared.Arms;
        enemy.applyAttributeDelta('def', -20);
        assert.ok(shared.Arms < before);
        assert.equal(rolls.length, 1);
        const rates = [];
        xun.revocer = amount => rates.push(amount);
        xun.applyAttributeIncrease(ju.Skills[ju.Skill], { int: 20, spd: 20 });
        assert.deepEqual(rates, [120, 132].map(rate => calcRecoverAtRate(xun.Arms, rate)));
    }
    const live = new BattleManger(lineup());
    assert.ok(live.BattleHeros.every(unit => Number.isFinite(unit.Arms) && attrs(unit).every(Number.isFinite)));
    log('XP汉荀彧、举贤决机、张宁与沮授联动验证通过');
} finally {
    console.log = log;
    await vite.close();
}
