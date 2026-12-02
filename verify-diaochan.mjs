import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const hero = __HEROS__.find(item => item.name === '貂蝉');
    assert.deepEqual([hero.camp, hero.star, hero.army, hero.cost, hero.limit], [5, 5, 2, 25, 2]);
    assert.deepEqual(hero.attrs, { atk: 75, def: 72, int: 88, spd: 58, des: 17 });
    assert.deepEqual(hero.attrs_grow, { atk: 1.27, def: 1.33, int: 1.63, spd: 0.71, des: 1.73 });
    const skill = __SKILLS__.find(item => item.id === hero.skill);
    assert.deepEqual([skill.name, skill.level, skill.type, skill.limit, skill.target, skill.study],
        ['白楼独舞', 'S', 1, 5, 2, false]);

    Math.random = () => 0.99999;
    for (const [int, expected] of [[80, 26], [180, 48.5]]) {
        const manager = { Round: 0, Over: false, CollectRecords: true };
        manager.Record = new Record(manager);
        const createUnit = (id, camp) => new BattleHero({ id, level: 1, up: 0, arms: 10000,
            equipskill: [0, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } }, camp, manager, 100);
        const diaochan = createUnit(hero.id, 'blue');
        const enemies = [1002, 1012, 1004].map(id => createUnit(id, 'red'));
        manager.BlueTeam = { hero: [diaochan] };
        manager.RedTeam = { hero: enemies };
        diaochan.Attrs.int = int;
        diaochan.callCommandSkill();
        const reduction = (attacker, type) => {
            const info = { type };
            getDamageAddition(attacker, diaochan, info);
            return info.damageModifiers.entries.find(entry => entry.name === skill.name)?.value;
        };
        const picked = enemies.filter(enemy => reduction(enemy, 1) === -expected);
        assert.equal(picked.length, 2);
        const unpicked = enemies.find(enemy => !picked.includes(enemy));
        for (let round = 1; round <= 6; round++) {
            manager.Round = round;
            for (const enemy of enemies) {
                enemy.clearStateRounds();
                enemy.callHook('行动前');
                const affected = picked.includes(enemy);
                for (const type of [1, 2]) {
                    assert.equal(reduction(enemy, type), affected && round <= 3 ? -expected : undefined);
                }
                assert.equal(enemy.isRage(), affected && (round === 4 || round === 5));
                if (enemy.isRage()) {
                    assert.equal(enemy.getAttackTarget()?.BattleCamp, 'red');
                    enemy.StateFlag.rage = true;
                }
            }
        }
        assert.equal(reduction(unpicked, 1), undefined);
    }
    console.log('群貂蝉面板、白楼独舞两路降伤、同目标暴走、无差别攻击及生效回合通过');
} finally {
    Math.random = random;
    await vite.close();
}
