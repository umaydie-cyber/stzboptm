import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { regularHeroes } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const zhuge = regularHeroes.find(hero => hero.name === '诸葛亮');
    assert.deepEqual([zhuge.army, zhuge.camp, zhuge.star, zhuge.cost, zhuge.limit], [1, 1, 5, 30, 3]);
    assert.deepEqual(zhuge.attrs, { atk: 49, def: 95, int: 108, spd: 55, des: 12 });
    assert.equal(__SKILLS__.find(skill => skill.name === '胜兵求战').study, true);

    const manager = { Round: 0, Over: false, CollectRecords: true };
    manager.Record = new Record(manager);
    const unit = (id, camp, cavalryType) => new BattleHero({ id, cavalryType, level: 40, arms: 10000,
        equipskill: [], extraAttrsAlloc: {} }, camp, manager, 100);
    const caster = unit(zhuge.id, 'blue');
    const [rear, middle, front] = [unit(1016, 'red'), unit(1022, 'red'), unit(1021, 'red')];
    manager.BlueTeam = { hero: [caster, unit(1020, 'blue'), unit(1018, 'blue')] };
    manager.RedTeam = { hero: [rear, middle, front] };
    const enemies = manager.RedTeam.hero;
    for (const enemy of enemies) enemy.Attrs.int = 200;
    const main = caster.Skills[caster.Skill];
    assert.deepEqual([main.name, main.type, main.limit, main.target], ['明其虚实', 1, 5, 2]);
    Math.random = () => 0;
    caster.callCommandSkill();
    assert.deepEqual(enemies.map(hero => hero.State.activeLimit.rounds), [0, 2, 2]);
    for (const [round, expected] of [[1, 188], [2, 176], [3, 164]]) {
        manager.Round = round;
        for (const enemy of enemies) {
            enemy.callHook('速度排序前');
            enemy.callHook('速度排序前');
            assert.equal(enemy.Attrs.int, expected);
            if (round === 3 && enemy !== rear) assert(enemy.isActiveLimit(), '行动前仍保留原犹豫');
            enemy.clearStateRounds();
        }
        assert.deepEqual(enemies.map(hero => hero.isActiveLimit()), [false, round <= 2, round <= 2]);
    }
    assert(manager.Record.Records.some(record => record.hero2 === rear && record.msg.includes('谋略降低12点')));

    manager.Round = 0;
    const elephant = unit(1050, 'red', 'elephant');
    manager.RedTeam.hero = [unit(1016, 'red'), unit(1022, 'red'), elephant];
    elephant.Attrs.int = 200;
    main.callskill(caster);
    manager.Round = 1;
    elephant.callHook('速度排序前');
    assert.equal(elephant.Attrs.int, 200);
    assert(!elephant.isActiveLimit());
    assert(manager.Record.Records.some(record => record.hero1 === elephant && record.msg.includes('不受指挥战法【明其虚实】影响')));
    console.log('弓兵诸葛亮、谋略叠加、两回合犹豫、距离及象兵免疫验证通过');
} finally {
    Math.random = random;
    await vite.close();
}
