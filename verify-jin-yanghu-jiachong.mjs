import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { regularHeroes, isPortraitCard } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { calcRecoverAtRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    for (const [id, cost, range, main] of [[1328, 30, 2, 1363], [1329, 25, 3, 1364]]) {
        const h = regularHeroes.find(hero => hero.id === id);
        assert.deepEqual([h.camp, h.star, h.army, h.cost, h.limit, h.skill], [6, 5, 2, cost, range, main]);
        assert(isPortraitCard(id) && existsSync(new URL('./public/assets/card/' + id + '.png', import.meta.url)));
    }
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const squad = ids => ({ morale: 100, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 },
        heros: ids.map(id => createHeroConfig(id)) });
    console.log = () => {};
    const setup = (blue = [1040, 1328, 1329], red = [1003, 1039, 1016]) => {
        Math.random = () => 0;
        const battle = new Setup({ blue: squad(blue), red: squad(red) });
        const team = battle.BlueTeam.hero;
        const enemies = battle.RedTeam.hero;
        for (const hero of [...team, ...enemies]) {
            hero.Attrs.int = 300;
            if (hero.Skill === 1363) hero.callCommandSkill();
            if (hero.Skill === 1364) hero.callPassiveSkill();
        }
        battle.Round = 1;
        return { battle, team, enemies };
    };
    const main = h => h.Skills[h.Skill];
    const wound = h => { h.Arms -= 3000; h.HurtArms = 3000; };
    const capture = targets => {
        const hits = [];
        for (const target of targets) target.beHurt = (source, info) => hits.push([target.Posname, info.type, info.rate]);
        return hits;
    };
    {
        const { battle, team: [, yang], enemies } = setup();
        const def = yang.Attrs.def;
        const received = [];
        const recover = yang.revocer.bind(yang);
        yang.revocer = (amount, ...args) => {
            received.push(yang.Attrs.int);
            assert.equal(amount, calcRecoverAtRate(yang.Arms, 276 + 12 * (received.length - 1)));
            return recover(amount, ...args);
        };
        assert.equal(main(yang).recoveryRate(yang), 276);
        for (const type of [1, 2, 1, 2]) yang.beHurt(enemies[0], { type, rate: 100 }, null, 300);
        assert.deepEqual(received, [300, 315, 330, 345]);
        assert.equal(yang.Attrs.def, def + 60);
        assert.equal(yang.Attrs.int, 360);
        assert.equal(main(yang).recoveryRate(yang), 324);
        const hits = capture(enemies);
        battle.Round = 4;
        yang.callHook('行动时');
        assert.equal(hits.length, 0);
        battle.Round = 5;
        yang.beHurt(enemies[0], { type: 1, rate: 100 }, null, 300);
        assert.equal(yang.Attrs.int, 360);
        assert.equal(received.length, 4);
        enemies[0].Attrs.int = 360;
        enemies[1].Attrs.int = 361;
        yang.callHook('行动时');
        assert.deepEqual(hits, [['前锋', 2, 532]]);
    }
    {
        const { battle, team: [yang], enemies } = setup([1328, 1009, 1040]);
        yang.callHook('实际受伤后', 100, { type: 1 }, enemies[0]);
        assert.equal(yang.Attrs.int, 300);
        battle.Round = 5;
        enemies[0].Attrs.int = 80;
        const hits = capture(enemies);
        yang.callHook('行动时');
        assert.deepEqual(hits, []);
    }
    {
        const { battle, team: [, , yang], enemies } = setup([1040, 1009, 1328]);
        Math.random = () => 0.999;
        yang.callHook('实际受伤后', 100, { type: 2 }, enemies[0]);
        assert.equal(yang.Attrs.int, 300);
        battle.Round = 8;
        const hits = capture(enemies);
        for (const e of enemies) e.Attrs.int = 299;
        // 让引擎使用小数概率分支，逐个检查临界点和独立判定。
        yang.getRealSkillRate = rate => { assert.equal(rate, 60); return rate + 0.01; };
        const rolls = [0.59, 0.61, 0.59];
        Math.random = () => rolls.shift();
        yang.callHook('行动时');
        assert.equal(rolls.length, 0);
        assert.deepEqual(hits.map(hit => hit[2]), [448, 448]);
        yang.Attrs.int = 40;
        assert.equal(main(yang).recoveryRate(yang), 70);
    }
    {
        const { team: [ally, yang, jia], enemies } = setup();
        assert.equal(main(jia).recoveryRate(jia), 136.5);
        wound(ally);
        wound(yang);
        ally.Storage.shoujingQuedi = { stacks: 0, perStack: 10 };
        assert.equal(jia.revocer(100, ally, '治疗'), 0);
        assert.equal(ally.Storage.shoujingQuedi.stacks, 0);
        wound(jia);
        const before = jia.Arms;
        const initial = ally.Arms;
        jia.getRealSkillRate = rate => { assert.equal(rate, 75); return rate + 0.01; };
        const rolls = [0.74, 0.76, 0.74];
        Math.random = () => rolls.shift();
        for (let i = 0; i < 3; i++) jia.revocer(100, ally, '治疗');
        assert.equal(rolls.length, 0);
        assert.equal(jia.Arms, before + 300);
        assert.equal(ally.Storage.shoujingQuedi.stacks, 2);
        assert.equal(ally.Arms, initial + calcRecoverAtRate(before + 100, 136.5) + calcRecoverAtRate(before + 300, 136.5));
        assert.equal(yang.HurtArms, ally.HurtArms);
        Math.random = () => 0;
        const hits = capture(enemies);
        jia.beHurt(enemies[0], { type: 1, rate: 100 }, null, 100);
        assert.deepEqual(hits, []);
        jia.beHurt(enemies[1], { type: 2, rate: 100 }, null, 100);
        assert.deepEqual(hits, [['中军', 2, 510]]);
        Math.random = () => 0.99;
        jia.callHook('实际受伤后', 100, { type: 2 }, enemies[0]);
        Math.random = () => 0;
        enemies[1].Arms = 0;
        jia.callHook('实际受伤后', 100, { type: 2 }, enemies[1]);
        assert.equal(hits.length, 1);
    }
    {
        const { team: [ally, , jia], enemies: [, , other] } = setup(undefined, [1003, 1039, 1329]);
        wound(ally);
        wound(jia);
        let echoes = 0;
        ally.addHook('受到恢复后', '联动', () => {
            assert(++echoes <= 2);
            jia.revocer(1, ally, '联动');
        }, main(jia), ally);
        for (let i = 0; i < 2; i++) jia.revocer(1, ally, '治疗');
        assert.equal(echoes, 2);
        let counters = 0;
        for (const h of [jia, other]) {
            const hurt = h.beHurt.bind(h);
            h.beHurt = (source, info, skill) => {
                assert(++counters <= 4);
                hurt(source, info, skill, 20);
            };
        }
        for (let i = 0; i < 2; i++) jia.callHook('实际受伤后', 100, { type: 2 }, other);
        assert.equal(counters, 4);
    }
    {
        const { team: [, yang, jia], enemies } = setup();
        const hits = capture(enemies);
        const short = { ...main(jia), limit: 1 };
        short.callskill(jia);
        jia.callHook('实际受伤后', 100, { type: 2 }, enemies[0]);
        assert.equal(hits.length, 0);
        jia.Attrs.int = 80;
        jia.callHook('实际受伤后', 100, { type: 4 }, enemies[2]);
        assert.deepEqual(hits, [['前锋', 2, 180]]);
        yang.Attrs.int = 80;
        for (const h of [yang, jia]) {
            const skill = { ...main(h), battleLevel: 1 };
            assert.equal(skill.recoveryRate(h), h === yang ? 50 : 32.5);
        }
        yang.State.noRecoverUntil = 2;
        yang.callHook('实际受伤后', 100, { type: 2 }, enemies[0]);
        assert.equal(yang.Attrs.int, 95);
    }
    {
        let seed = 1;
        Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
        const actual = new BattleManger({ blue: squad([1326, 1329, 1328]), red: squad([1040, 1329, 1326]) });
        for (const name of ['潜谋远计', '赏顺伐逆']) {
            assert(actual.Record.Records.some(r => r.predicate?.includes(name) && r.msg.includes('策略伤害')), name);
        }
    }
    log('晋步羊祜、贾充倍率、站位、事件、概率、递归及联动测试通过');
} finally {
    console.log = log;
    Math.random = random;
    await vite.close();
}
