import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(s => s.name === '诱敌深入');
    assert.deepEqual([skill.type, skill.level, skill.limit, skill.armies, skill.study], [1, 'A', 5, [1, 2, 3], true]);
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    console.log = () => {};
    function setup(level = 10, mirror = false) {
        Math.random = () => 0;
        const squad = equip => {
            const heros = [1040, 1039, 1016].map(id => createHeroConfig(id));
            if (equip) {
                heros[0].equipskill = [skill.id, 0];
                heros[0].skillLevels = { [skill.id]: level };
            }
            return { heros, morale: 120, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 } };
        };
        const battle = new Setup({ blue: squad(true), red: squad(mirror) });
        const team = battle.BlueTeam.hero;
        const enemies = battle.RedTeam.hero;
        const carrier = team[0];
        carrier.Attrs.int = 80;
        carrier.callCommandSkill();
        const hits = [];
        if (mirror) enemies[0].callCommandSkill();
        else for (const enemy of enemies) {
            enemy.beHurt = (from, info, cause) => {
                assert.equal(from, carrier);
                assert.equal(cause.id, skill.id);
                assert.equal(info.type, 2);
                hits.push([enemy.Posname, info.rate]);
            };
        }
        battle.Round = 3;
        return { battle, team, carrier, enemies, hits };
    }
    {
        const { battle, team, enemies, hits } = setup();
        for (let round = 1; round <= 8; round++) {
            battle.Round = round;
            for (const [i, hero] of team.entries()) {
                hero.beHurt(enemies[i], { type: [1, 2, 4][i], rate: 100 }, null, 100);
                hero.beHurt(enemies[(i + 1) % 3], { type: 1, rate: 100 }, null, 100);
            }
            assert.equal(hits.length, Math.max(0, round - 2) * 3);
        }
        assert.deepEqual(hits, Array(6).fill([['大营', 136], ['中军', 136], ['前锋', 136]]).flat());
    }
    {
        const { battle, carrier, team, enemies, hits } = setup();
        const hurt = hero => hero.callHook('实际受伤后', 100, { type: 1 }, enemies[0]);
        // 整数概率先洗牌 99 次，保持顺序后抽取第 51、50 个百分位。
        let calls = 0;
        Math.random = () => ++calls % 100 ? 0.99999 : (calls === 100 ? 0.505 : 0.495);
        hurt(team[1]);
        hurt(team[1]);
        assert.equal(calls, 100);
        assert.equal(hits.length, 0);
        assert(battle.Record.Records.some(r => r.msg?.includes('50%判定失败')));
        carrier.Attrs.int = 300;
        hurt(team[2]);
        assert.equal(calls, 200);
        assert.deepEqual(hits, [['大营', 356]]);
        battle.Round++;
        carrier.Attrs.int = 360;
        hurt(team[1]);
        assert.deepEqual(hits[1], ['大营', 416]);
    }
    {
        const { battle, carrier, team, enemies, hits } = setup(1);
        team[1].Storage.ironCampFirstDamageImmunity = true;
        team[1].beHurt(enemies[0], { type: 1, rate: 100 }, null, 100);
        assert.equal(hits.length, 0);
        team[1].beHurt(enemies[1], { type: 2, rate: 100 }, null, 100);
        assert.deepEqual(hits, [['中军', 68]]);
        enemies[2].Arms = 0;
        carrier.callHook('实际受伤后', 100, null, enemies[2]);
        carrier.callHook('实际受伤后', 100, null, enemies[0]);
        assert.equal(hits.length, 1);
        battle.Round++;
        carrier.Attrs.int = 180;
        carrier.callHook('实际受伤后', 100, null, enemies[0]);
        assert.deepEqual(hits[1], ['大营', 118]);
    }
    {
        const { battle, carrier, team, enemies, hits } = setup();
        carrier.Attrs.int = 60;
        // 大营到敌方大营为 5，缩短距离后不能改打更近的敌人。
        carrier.Skills[skill.id].limit = 4;
        team[1].callHook('实际受伤后', 100, null, enemies[0]);
        team[1].callHook('实际受伤后', 100, null, enemies[1]);
        assert.equal(hits.length, 0);
        battle.Round++;
        team[1].callHook('实际受伤后', 100, null, enemies[1]);
        assert.deepEqual(hits, [['中军', 116]]);
        carrier.Arms = 0;
        team[2].callHook('实际受伤后', 100, null, enemies[2]);
        assert.equal(hits.length, 1);
    }
    {
        const { carrier, enemies } = setup(10, true);
        const enemy = enemies[0];
        const initial = [carrier.Arms, enemy.Arms];
        carrier.beHurt(enemy, { type: 1, rate: 100 }, null, 100);
        assert(carrier.Arms < initial[0] - 100 && enemy.Arms < initial[1]);
        const remaining = [carrier.Arms, enemy.Arms];
        carrier.callHook('实际受伤后', 100, null, enemy);
        enemy.callHook('实际受伤后', 100, null, carrier);
        assert.deepEqual([carrier.Arms, enemy.Arms], remaining);
    }
    log('诱敌深入等级、实时谋略、逐人判定、失败消耗、18次上限及双方联动验证通过');
} finally {
    console.log = log;
    Math.random = random;
    await vite.close();
}
