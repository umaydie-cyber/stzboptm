import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { teamSpeedProfile, sameRosterAndSpeed } = await vite.ssrLoadModule('/src/battle/environmentScore.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { requireTeam } = await vite.ssrLoadModule('/src/ai/teamValidator.js');
    const { treasureEvaluationVariants, treasureSpecs } = await vite.ssrLoadModule('/src/battle/treasures.js');
    const treasure = (id, first, forge, forgeValue) => {
        const t = treasureEvaluationVariants().find(t => t.id === id && t[treasureSpecs[id].first] === first && t.forge === forge);
        assert.ok(t);
        return { ...t, forgeValue };
    };
    const unit = (id, level, arms, army, type, traits, allocation, treasure = null) => {
        const config = createHeroConfig(id, arms);
        Object.assign(config.extraAttrsAlloc, allocation);
        return { ...config, level, equipskill: [0, 0], treasure, [army + 'Type']: type, [army + 'Traits']: traits };
    };
    const team = (morale, heros) => ({
        morale, heros, generalPlatformLevel: 10, zongheng: false,
        fourCampLevels: { swift: 10, iron: 10, strategy: 10, martial: 10 }
    });
    // 取本场可由普通队合法加点复现的读数。未显示的加点不强行拟合。
    const blue = team(128, [
        unit(1026, 46, 9600, 'bow', 'longbow', ['terrain', 'scatter'], { int: 52, spd: 3 }, treasure('xushibishou', 11, 'tianzi', 7)),
        unit(1009, 46, 10448, 'bow', 'deadly', ['terrain', 'volley'], { int: 80, spd: 10 }, treasure('chengying', 6, 'tianzi', 7)),
        unit(1027, 46, 10101, 'bow', 'deadly', ['volley', 'direct'], { int: 60, spd: 30 })
    ]);
    const red = team(120, [
        unit(1015, 40, 9000, 'cavalry', 'light', ['swift', 'rear'], { atk: 57 }, treasure('tongsu', 6, 'yingyong', 9)),
        unit(1050, 40, 9400, 'cavalry', 'elephant', ['swift', 'rear'], { spd: 60 }, treasure('bolang', 6, 'lingdong', 12)),
        unit(1012, 40, 9200, 'cavalry', 'heavy', ['surprise', 'guarded'], { def: 40, spd: 10 }, treasure('dajiang', 11, 'lingdong', 14))
    ]);
    requireTeam(blue);
    requireTeam(red);
    class Preparation extends BattleManger {
        startBattle() { this.Round = 0; }
    }
    const battle = withBattleRuntime(() => 0.5, null, () => new Preparation({ blue, red }, { strictErrors: true }));
    const [liu, lv, huang] = battle.BlueTeam.hero;
    const [zhang, mulu, cao] = battle.RedTeam.hero;
    const panel = hero => ['atk', 'def', 'int', 'spd'].map(key => hero.Attrs[key]);

    // 刘徽的徐氏匕首、天资均按未加成的 245.1 计算；吕蒙的承影固定 +15 不参与放大。
    assert.equal(liu.BaseAttrs.int, 245.1);
    assert.deepEqual(panel(liu), [109.69, 201.18, 300.51, 153.86]);
    assert.deepEqual(panel(lv), [226.56, 274.97, 346.82, 151.72]);
    assert.deepEqual(panel(huang), [218.36, 247.1, 250.81, 157.97]);
    assert.deepEqual(panel(zhang), [317.3, 197.04, 117.58, 235.59]);
    assert.equal(mulu.Attrs.spd, 260.86);
    assert.equal(cao.Attrs.def, 331.84);
    assert.equal(cao.Attrs.spd, 217.63);
    assert.equal(liu.OriginAttrs.spd, 143.86);

    // 只校准施法时的曹操谋略到图 4 读数，三名目标保留实际引擎面板。
    cao.Attrs.int = 240.5;
    cao.Skills[1028].callskill(cao);
    assert.deepEqual(panel(liu), [91.98, 165.79, 246.05, 132.17]);
    assert.deepEqual(panel(lv), [190.85, 232.23, 291.98, 128.8]);
    assert.deepEqual(panel(huang), [181.25, 207.73, 207.03, 133.87]);
    assert.equal(liu.BaseAttrs.int, 245.1);
    assert.equal(liu.OriginAttrs.int, 300.51);
    assert.deepEqual([zhang.Limit, mulu.Limit, cao.Limit], [3, 3, 3]);

    // 环境筛选与战斗须使用相同的精进基数和设施效果。仅谋略不同仍属于同速队。
    const traitBlue = structuredClone(blue);
    const traitRed = structuredClone(red);
    traitBlue.heros[0].heroTrait = 'jingjinInt';
    traitRed.heros[1].heroTrait = 'jingjinSpd';
    requireTeam(traitBlue);
    requireTeam(traitRed);
    const traits = withBattleRuntime(() => 0.5, null, () =>
        new Preparation({ blue: traitBlue, red: traitRed }, { strictErrors: true }));
    assert.equal(traits.BlueTeam.hero[0].Attrs.int, 312.77);
    assert.equal(traits.RedTeam.hero[1].Attrs.spd, 270.81);
    const traitCao = traits.RedTeam.hero[2];
    traitCao.Attrs.int = 240.5;
    traitCao.Skills[1028].callskill(traitCao);
    assert.deepEqual(panel(traits.BlueTeam.hero[0]), [91.98, 165.79, 258.31, 132.17]);
    assert.ok(sameRosterAndSpeed(blue, traitBlue));
    assert.ok(!sameRosterAndSpeed(red, traitRed));
    const heavy = structuredClone(blue);
    heavy.heros[2] = unit(1027, 46, 10101, 'infantry', 'heavy', [], { int: 60, spd: 30 });
    requireTeam(heavy);
    withBattleRuntime(() => assert.fail('速度预览不得消耗对战随机数'), null, () => {
        const speed = teamSpeedProfile(traitRed).find(h => h.id === 1050);
        assert.equal(speed.speed, traits.RedTeam.hero[1].OriginAttrs.spd);
        assert.equal(speed.firstRoundSpeed, traits.RedTeam.hero[1].Attrs.spd);
        const foot = teamSpeedProfile(heavy).find(h => h.id === 1027);
        assert.deepEqual([foot.speed, foot.firstRoundSpeed], [137.13, 132.13]);
    });

    // 两边同阵容，守方疾风营仅 9 级且刘徽多加 5 速。屏蔽战法及攻击，只观察排序和到期。
    class Timing extends BattleManger {
        startBattle() {
            this.speeds = [];
            for (const hero of this.BattleHeros) {
                hero.callCommandSkill = hero.callPassiveSkill = hero.callActiveSkill = hero.callAttack = () => {};
            }
            super.startBattle();
        }
        sortBattleHerosBySpd() {
            super.sortBattleHerosBySpd();
            const [first, second] = this.SortSpdHeros.filter(h => h.Id === 1026);
            this.speeds.push([this.Round, first.BattleCamp, first.Attrs.spd, second.Attrs.spd]);
            if (this.Round === 2) this.Over = true;
        }
    }
    const slowerCamp = structuredClone(blue);
    slowerCamp.fourCampLevels.swift = 9;
    slowerCamp.heros[0].extraAttrsAlloc.spd += 5;
    requireTeam(slowerCamp);
    const timing = withBattleRuntime(() => 0.5, null, () => new Timing({ blue, red: slowerCamp }, { strictErrors: true }));
    assert.deepEqual(timing.speeds, [
        [-1, 'blue', 153.86, 147.36], [0, 'blue', 153.86, 147.36],
        [1, 'blue', 153.86, 147.36], [2, 'red', 147.36, 143.86]
    ]);
    console.log('普通队准备属性、百分比基数、魏武之世和疾风营首回合前后排序验证通过');
} finally {
    await vite.close();
}
