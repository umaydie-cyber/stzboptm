import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { clacAttackDamage, clacInte2Damage, getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const { armyTypesForHero, withArmyChoice } = await vite.ssrLoadModule('/src/battle/armys.js');
    const { armyEvaluationVariants } = await vite.ssrLoadModule('/src/battle/armyEvaluation.js');
    const { validateBuild } = await vite.ssrLoadModule('/src/buildPresets.js');
    const heroes = __HEROS__.filter(hero => !hero.landGuard);
    const horse = heroes.find(hero => hero.army === 3);
    const foot = heroes.find(hero => hero.army === 2 && !hero.cavalryConversion);
    const config = (id, cavalryType = 'basic') => ({ id, cavalryType, level: 40, up: 5, arms: 10000,
        equipskill: [1045, 0], extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    const manager = { Round: 1, Over: false, Record: { pushRecord() {} } };
    const basic = new BattleHero(config(horse.id), 'blue', manager, 100);
    const light = new BattleHero(config(horse.id, 'light'), 'blue', manager, 100);
    assert.equal(light.Attrs.spd, basic.Attrs.spd + 15);
    assert.equal(light.OriginAttrs.spd, basic.OriginAttrs.spd + 15);
    const target = { Name: '目标', BisicArm: 3, InfantryType: 'basic', CavalryType: 'basic',
        Storage: {}, State: {}, Manger: manager, getDamageStateValue: () => 0 };
    const entries = (source, destination, skill = null) => {
        const info = { type: 1 };
        getDamageAddition(source, destination, info, skill);
        return info.damageModifiers.entries;
    };
    const contains = (list, name, value) => list.some(entry => entry.name === name && entry.value === value);
    for (let i = 0; i < 4; i++) {
        assert(contains(entries(light, target), '轻骑兵', 18));
        light.callHook('造成伤害后', light, target, { type: 1 }, null, 100);
    }
    assert.equal(light.Storage.lightCavalryHits, 4);
    assert(!entries(light, target).some(entry => entry.name === '轻骑兵'));

    const archer = new BattleHero(config(horse.id, 'archer'), 'blue', manager, 100);
    assert.equal(archer.Limit, basic.Limit);
    assert.equal(archer.Skills[archer.Skill].limit, basic.Skills[basic.Skill].limit + 1);
    assert.equal(archer.Skills[1045].limit, basic.Skills[1045].limit + 1);
    assert.equal(basic.Skills[1045].limit, 4);

    const iron = new BattleHero(config(horse.id, 'iron'), 'blue', manager, 100);
    assert(!entries(basic, iron).some(entry => entry.name === '铁骑兵'));
    iron.State.confusion.rounds = 1;
    assert(contains(entries(basic, iron), '铁骑兵', -25));
    iron.State.activeLimit.rounds = 1;
    assert(contains(entries(basic, iron), '铁骑兵', -50));

    const heavy = new BattleHero(config(horse.id, 'heavy'), 'blue', manager, 100);
    const counters = [];
    manager.Record.Records = [];
    manager.addStat = () => {};
    const attacker = new BattleHero(config(horse.id), 'red', manager, 100);
    manager.BlueTeam = { hero: [heavy] };
    manager.RedTeam = { hero: [attacker] };
    attacker.beHurt = (_source, info, skill) => counters.push({ info, skill });
    const attackHeavy = () => heavy.beHurtByNum(attacker, { type: 1, isBasicAttack: true }, null, 100);
    attackHeavy();
    assert.equal(counters.length, 1);
    assert.deepEqual([counters[0].info.rate, counters[0].info.isCounterattack], [75, true]);
    assert.equal(counters[0].info.counterArms, 10000);
    assert.equal(heavy.Arms, 9900, '反击取受击前兵力，不能恢复已扣兵力');
    attacker.Treasure = { id: 'fenran', xiaorui: 6, buyi: 6, forge: 'qiangji', forgeValue: 3 };
    attackHeavy();
    assert.equal(counters.length, 1, '强击阻止重骑反击');
    attacker.Treasure = null;
    manager.Round = 3;
    attackHeavy();
    assert.equal(counters.length, 1);

    // 同一场两次低兵重骑反击。扣兵和判定存活先执行，反击伤害读取该次受击前的兵力。
    {
        const cao = new BattleHero(config(1012, 'heavy'), 'blue', manager, 100);
        const oldRound = manager.Round, oldBlue = manager.BlueTeam, oldRed = manager.RedTeam;
        const replies = [];
        manager.BlueTeam = { hero: [cao] };
        cao.Attrs.atk = 186.3;
        for (const [round, id, def, arms, damage, observed] of [[1,1009,232.23,601,231,80], [2,1027,207.73,370,213,60]]) {
            const enemy = new BattleHero({ ...config(id), bowType: 'deadly' }, 'red', manager, 100);
            manager.Round = round;
            manager.RedTeam = { hero: [enemy] };
            enemy.Attrs.def = def;
            enemy.beHurt = (source, info, skill) => {
                assert.equal(source.Arms, arms - damage);
                assert.equal(info.counterArms, arms);
                const values = props => Array.from({ length: 10 }, (_, i) => withBattleRuntime(
                    () => (i + 0.5) / 10, null, () => clacAttackDamage(cao, enemy, { ...props }, skill)));
                const range = values(info);
                assert(range.includes(observed), `${observed} 应在实际取值中 ${range}`);
                assert(Math.max(...values({ ...info, counterArms: undefined })) < observed);
                replies.push(observed);
            };
            cao.Arms = arms;
            cao.beHurtByNum(enemy, { type: 1, isBasicAttack: true }, null, damage);
        }
        const [enemy] = manager.RedTeam.hero;
        const hit = () => cao.beHurtByNum(enemy, { type: 1, isBasicAttack: true }, null, 1);
        cao.State.attackLimit.rounds = 1;
        hit();
        cao.State.attackLimit.rounds = 0;
        cao.State.confusion.rounds = 1;
        hit();
        cao.State.confusion.rounds = 0;
        const range = cao.Limit;
        cao.Limit = 0;
        hit();
        cao.Limit = range;
        cao.Arms = 1;
        hit();
        assert.deepEqual(replies, [80, 60], '怯战、混乱、超出攻击距离或阵亡不反击');
        manager.Round = oldRound;
        manager.BlueTeam = oldBlue;
        manager.RedTeam = oldRed;
    }

    manager.Round = 1;
    const traitConfig = (traits) => ({ ...config(horse.id, 'light'), cavalryTraits: traits });
    const swift = new BattleHero(traitConfig(['swift', 'surprise']), 'blue', manager, 100);
    assert.equal(swift.State.firstAction.rounds, 3);
    assert.equal(swift.State.firstAction.from.skill.name, '骑兵·疾行');
    assert(contains(entries(basic, swift), '骑兵·出奇', -60));
    manager.Round = 2;
    assert(!entries(basic, swift).some(entry => entry.name === '骑兵·出奇'));

    const guarded = new BattleHero(traitConfig(['guarded', 'break']), 'blue', manager, 100);
    assert(contains(entries(basic, guarded, { type: 3 }), '骑兵·难测', -25));
    const basicInfo = { type: 1, isBasicAttack: true };
    getDamageAddition(basic, guarded, basicInfo, null);
    assert(contains(basicInfo.damageModifiers.entries, '骑兵·难测', -25));
    assert(!entries(basic, guarded, { type: 2 }).some(entry => entry.name === '骑兵·难测'));

    const front = new BattleHero(config(horse.id), 'red', manager, 100);
    const middle = new BattleHero(config(horse.id), 'red', manager, 100);
    const back = new BattleHero(config(horse.id), 'red', manager, 100);
    front.Posname = '前锋'; middle.Posname = '中军'; back.Posname = '大营';
    front.Arms = 9000; middle.Arms = 8000; back.Arms = 7000;
    manager.RedTeam = { hero: [front, middle, back] };
    manager.BlueTeam = { hero: [guarded] };
    assert(contains(entries(guarded, front), '骑兵·挫锐', 18));
    assert(!entries(guarded, middle).some(entry => entry.name === '骑兵·挫锐'));
    middle.Arms = 9500;
    assert(contains(entries(guarded, middle), '骑兵·挫锐', 18));
    const rear = new BattleHero(traitConfig(['rear']), 'blue', manager, 100);
    assert(!entries(rear, front).some(entry => entry.name === '骑兵·扰后'));
    assert(contains(entries(rear, middle), '骑兵·扰后', 10));
    assert(contains(entries(rear, back), '骑兵·扰后', 10));

    const build = { morale: 100, generalPlatformLevel: 10,
        fourCampLevels: { swift: 10, iron: 10, strategy: 10, martial: 10 },
        heros: [config(horse.id, 'light'), config(foot.id), config(horse.id)] };
    assert.equal(validateBuild(build).heros[0].cavalryType, 'light');
    build.heros[0].cavalryTraits = ['swift', 'surprise'];
    assert.deepEqual(validateBuild(build).heros[0].cavalryTraits, ['swift', 'surprise']);
    build.heros[0].cavalryTraits = ['swift', 'swift'];
    assert.throws(() => validateBuild(build), /骑兵特性/);
    build.heros[0].cavalryTraits = ['swift', 'invalid'];
    assert.throws(() => validateBuild(build), /骑兵特性/);
    build.heros[0].cavalryTraits = ['swift', 'surprise'];
    build.heros[1].cavalryType = 'iron';
    assert.throws(() => validateBuild(build), /骑兵兵种/);
    build.heros[1].cavalryType = 'basic';
    const feng = heroes.find(hero => hero.id === 1023);
    assert.equal(feng.army, 3);
    assert.deepEqual(armyTypesForHero(feng).filter(type => type.army === 2).map(type => type.id), ['guard']);
    const mounted = { ...config(feng.id, 'fulong'), cavalryTraits: ['swift', 'surprise'] };
    const guard = armyEvaluationVariants(3, { id: 'fulong', traits: mounted.cavalryTraits }, feng.id, mounted.level)
        .find(type => type.id === 'guard' && type.traits.includes('defense') && type.traits.includes('brave'));
    assert.ok(guard);
    build.heros[0] = withArmyChoice(mounted, guard);
    const converted = new BattleHero(validateBuild(build).heros[0], 'blue', manager, 100);
    assert.equal(converted.BisicArm, 2);
    assert.equal(converted.InfantryType, 'guard');
    assert.deepEqual(converted.InfantryTraits, guard.traits);
    assert.deepEqual(converted.CavalryTraits, []);
    assert(contains(entries(basic, converted), '禁卫', -6));

    for (const hero of heroes) {
        const choice = armyTypesForHero(hero).find(type => type.id === 'fulong');
        assert.equal(Boolean(choice), hero.army === 3 || hero.name === '特性诸葛亮', hero.name);
        if (!choice) continue;
        build.heros[0] = withArmyChoice({ ...config(hero.id), cavalryTraits: ['swift', 'surprise'] }, choice);
        assert.deepEqual(validateBuild(build).heros[0].cavalryTraits, ['swift', 'surprise']);
        assert.equal(validateBuild(build).heros[0].cavalryType, 'fulong');
    }
    build.heros[1].cavalryType = 'fulong';
    assert.throws(() => validateBuild(build), /骑兵兵种/);

    const fulong = new BattleHero(config(horse.id, 'fulong'), 'blue', manager, 100);
    const initialInt = fulong.OriginAttrs.int;
    for (const round of [0, 1, 2, 3, 4, 5, 8]) {
        manager.Round = round;
        fulong.callHook('速度排序前');
        fulong.callHook('速度排序前');
        assert.equal(fulong.Attrs.int, Math.round(initialInt * (100 + Math.min(round, 4) * 4)) / 100);
        assert.equal(fulong.OriginAttrs.int, initialInt);
    }

    console.log = () => {};
    const records = [];
    manager.Record = {
        Records: records,
        pushRecord(_, msg) { records.push({ msg }); },
        pushActionRecord(_, recipient, __, msg) { records.push({ recipient, msg }); }
    };
    manager.addStat = () => {};
    manager.BlueTeam.hero = [fulong, basic];
    front.Arms = 10000;
    middle.Arms = back.Arms = 0;
    manager.Round = 1;

    const active = { id: 9010, name: '准备战法', type: 2, ready: 1, rate: 100 };
    fulong.SkillsOrder = [active.id];
    fulong.Skills[active.id] = active;
    active.callskill = () => false;
    fulong.callActiveSkill();
    assert.equal(front.Storage.fulongQizheng, undefined);
    active.callskill = () => fulong.addReadySkill(active, 1, () => {});
    fulong.callActiveSkill();
    assert.equal(front.Storage.fulongQizheng, undefined);
    fulong.callActiveSkill();
    assert.equal(front.Storage.fulongQizheng.source, fulong);
    assert.ok(records.some(record => record.recipient === front && record.msg.includes('15%')));

    const hit = (info, skill = active, damage = null) => {
        const start = records.length;
        front.beHurt(basic, info, skill, damage);
        return records.slice(start).find(entry => entry.damageModifiers)?.damageModifiers.entries
            .filter(entry => entry.name === '伏龙军·奇正').map(entry => entry.value);
    };
    assert.deepEqual(hit({ type: 1, rate: 100 }), []);
    front.Storage.evadeNextDamage = true;
    assert.equal(hit({ type: 2, rate: 100 }), undefined);
    assert.ok(front.Storage.fulongQizheng);
    // 再次标记同一目标只保留一次增伤。
    fulong.callHook('战法成功发动后', active);
    assert.deepEqual(hit({ type: 2, rate: 100 }), [15]);
    assert.deepEqual(hit({ type: 2, rate: 100 }), []);

    const snapshot = { type: 4, rate: 100 };
    const damage = clacInte2Damage(basic, front, snapshot, active);
    const pursuit = { id: 9011, name: '测试追击', type: 3, rate: 100, callskill() {} };
    fulong.SkillsOrder = [pursuit.id];
    fulong.Skills[pursuit.id] = pursuit;
    fulong.callPursuitSkill(front);
    assert.equal(front.Storage.fulongQizheng.source, fulong);
    assert.equal(basic.Storage.fulongQizheng, undefined);
    const armsBefore = front.Arms;
    assert.deepEqual(hit(snapshot, active, damage), [15]);
    assert.ok(armsBefore - front.Arms > damage);
    assert.deepEqual(hit(snapshot, active, damage), []);
    originalLog('Verified cavalry types, traits, builds, and Fulong round and damage effects');
} finally {
    console.log = originalLog;
    await vite.close();
}
