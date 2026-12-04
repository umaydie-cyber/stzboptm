import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalRandom = Math.random;
const originalLog = console.log;

try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__, ZHENJI_CUIFENG_IDS, hasZhenjiCuifengConflict,
        canEquipZhenjiCuifengSkill } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { clacAttackDamage, getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { validateBuild, parseBuildPresets, parseEnvironmentTeams } =
        await vite.ssrLoadModule('/src/buildPresets.js');
    const { prepareBuildEvaluation, prepareEnvironmentComparison } =
        await vite.ssrLoadModule('/src/battle/buildEvaluation.js');
    const skill = name => __SKILLS__.find(item => item.name === `${name}×5`);
    const setup = () => {
        const records = [];
        const manager = {
            Round: 0, Over: false, addStat() {},
            Record: { Records: records, pushRecord: (...args) => records.push(args),
                pushActionRecord: (...args) => records.push(args) },
            BlueTeam: { hero: [] }, RedTeam: { hero: [] }
        };
        const make = camp => new BattleHero({ id: 1001, level: 50, up: 0,
            extraAttrsAlloc: {}, equipskill: [] }, camp, manager, 100);
        manager.BlueTeam.hero = Array.from({ length: 3 }, () => make('blue'));
        manager.RedTeam.hero = Array.from({ length: 3 }, () => make('red'));
        return { manager, allies: manager.BlueTeam.hero, enemies: manager.RedTeam.hero, records };
    };
    const startRound = (manager, allies, round) => {
        manager.Round = round;
        for (const ally of allies) ally.callHook('速度排序前');
        for (const ally of allies) ally.callHook('回合开始时');
    };
    Math.random = () => 0;
    console.log = () => {};

    {
        const { manager, allies, enemies } = setup();
        assert.equal(skill('定极').callskill(allies[0]), true);
        assert.equal(allies.filter(ally => Object.keys(ally.HOOKS.ROUND_START).length === 1).length, 3);
        startRound(manager, allies, 1);
        assert.deepEqual(allies.map(ally => ally.State.splitAttack?.rate), [50, 50, 50]);
        for (const ally of allies) ally.finishRound();
        assert.ok(allies.every(ally => !ally.State.splitAttack));
        assert.equal(skill('观象').callskill(allies[1]), false, '同系列战法不能同时生效');
        assert.equal(skill('观象').callskill(enemies[0]), true, '敌军可独立使用同系列战法');
    }

    {
        const { manager, allies, enemies } = setup();
        allies.forEach((ally, index) => { ally.Attrs.spd = 100 + index * 20; });
        const chosen = allies[2];
        skill('观象').callskill(allies[0]);
        startRound(manager, allies, 1);
        assert.equal(chosen.State.splitAttack.rate, 75);
        assert.equal(chosen.State.doubleAttack.rounds, 2);
        chosen.clearStateRounds();
        assert.equal(chosen.State.doubleAttack.rounds, 1);
        let normalHits = 0;
        let splitHits = 0;
        for (const enemy of enemies) enemy.beHurt = (_, info) => {
            if (info.isSplitAttack) splitHits++;
            else if (info.isBasicAttack) normalHits++;
        };
        chosen.getAttackTarget = () => enemies[1];
        chosen.callPursuitSkill = () => {};
        chosen.callAttack();
        assert.equal(normalHits, 2, '连击应发动两次普通攻击');
        assert.equal(splitHits, 4, '两次普通攻击均应触发相邻分兵');
        for (const ally of allies) ally.finishRound();
        startRound(manager, allies, 4);
        assert.equal(chosen.State.splitAttack, null);
    }

    {
        const { manager, allies, enemies } = setup();
        allies.forEach((ally, index) => { ally.Attrs.atk = 100 + index * 20; });
        const chosen = allies[2];
        const target = enemies[1];
        target.Attrs.def = 200;
        skill('地动').callskill(allies[0]);
        Math.random = () => 0.99; // 分兵判定失败，不影响防御无视。
        startRound(manager, allies, 1);
        assert.equal(chosen.State.splitAttack, null);
        assert.equal(chosen.Storage.zhenjiDidongIgnoreDefenseRound, 1);
        const info = () => ({ type: 1, rate: 100 });
        const damageWithIgnore = clacAttackDamage(chosen, target, info());
        chosen.Storage.zhenjiDidongIgnoreDefenseRound = 0;
        const damageWithoutIgnore = clacAttackDamage(chosen, target, info());
        target.Attrs.def = 150;
        const damageAtEffectiveDefense = clacAttackDamage(chosen, target, info());
        target.Attrs.def = 200;
        assert.ok(damageWithIgnore > damageWithoutIgnore);
        assert.equal(damageWithIgnore, damageAtEffectiveDefense, '应按目标防御的75%结算');
        assert.equal(target.Attrs.def, 200, '不得直接修改敌军防御');
        startRound(manager, allies, 4);
        assert.notEqual(chosen.Storage.zhenjiDidongIgnoreDefenseRound, 4);
        Math.random = () => 0;
    }

    {
        const { manager, allies, enemies } = setup();
        skill('察微').callskill(allies[0]);
        Math.random = () => 0.99; // 分兵判定失败，追击增伤仍生效。
        startRound(manager, allies, 1);
        const selected = allies.filter(ally => ally.Storage.zhenjiChaweiPursuitRound === 1);
        assert.equal(selected.length, 2);
        assert.ok(selected.every(ally => !ally.State.splitAttack));
        const attacker = selected[0];
        const target = enemies[0];
        const pursuit = getDamageAddition(attacker, target, { type: 1, rate: 100 }, { type: 3 });
        const basic = getDamageAddition(attacker, target, { type: 1, rate: 100 });
        const active = getDamageAddition(attacker, target, { type: 1, rate: 100 }, { type: 2 });
        assert.ok(Math.abs(pursuit - basic - 0.17) < 1e-10);
        assert.equal(active, basic);
        startRound(manager, allies, 4);
        assert.equal(getDamageAddition(attacker, target, { type: 1, rate: 100 }, { type: 3 }), basic);
        Math.random = () => 0;
    }

    {
        const { manager, allies } = setup();
        const originalAttacks = allies.map(ally => ally.Attrs.atk);
        skill('发机').callskill(allies[0]);
        assert.deepEqual(allies.map(ally => ally.Attrs.atk), originalAttacks.map(value => value + 10));
        for (let round = 1; round <= 3; round++) {
            startRound(manager, allies, round);
            assert.equal(allies.filter(ally => ally.State.splitAttack?.rate === 90).length, 1);
            assert.deepEqual(allies.map(ally => ally.Attrs.atk), originalAttacks.map(value => value + 10));
            for (const ally of allies) ally.finishRound();
        }
        startRound(manager, allies, 4);
        assert.deepEqual(allies.map(ally => ally.Attrs.atk), originalAttacks);
        assert.ok(allies.every(ally => !ally.State.splitAttack));
    }

    {
        assert.equal(new Set(__SKILLS__.map(item => item.id)).size, __SKILLS__.length,
            '五个新战法不得与现有战法共用 ID');
        assert.deepEqual([...ZHENJI_CUIFENG_IDS].sort((a, b) => a - b),
            ['定极', '观象', '地动', '察微', '发机'].map(name => skill(name).id).sort((a, b) => a - b));
        const defaults = JSON.parse(readFileSync(new URL('./src/defaultTeams.json', import.meta.url)));
        const build = structuredClone(defaults.blue);
        build.heros[0].equipskill[0] = skill('定极').id;
        const opponent = structuredClone(defaults.red);
        assert.equal(canEquipZhenjiCuifengSkill(build, 0, 0, skill('观象').id), true,
            '替换唯一一个同系列战法时应允许其他词条');
        assert.equal(canEquipZhenjiCuifengSkill(build, 1, 0, skill('观象').id), false,
            '其他武将不能再携带同系列战法');
        assert.equal(canEquipZhenjiCuifengSkill(opponent, 1, 0, skill('观象').id), true,
            '敌方队伍独立计算携带次数');
        assert.equal(hasZhenjiCuifengConflict(build), false);
        assert.deepEqual(validateBuild(build), build);

        const invalid = structuredClone(build);
        invalid.heros[1].equipskill[0] = skill('观象').id;
        assert.equal(hasZhenjiCuifengConflict(invalid), true);
        assert.throws(() => validateBuild(invalid), /只能携带一个震极摧锋战法/);
        const repaired = validateBuild(invalid, { repairZhenjiConflict: true });
        assert.equal(repaired.heros[0].equipskill[0], skill('定极').id);
        assert.equal(repaired.heros[1].equipskill[0], 0);
        assert.equal(hasZhenjiCuifengConflict(repaired), false);
        const savedPresets = JSON.stringify({ version: 1, presets: [{ name: '旧构筑', build: invalid }] });
        assert.throws(() => parseBuildPresets(savedPresets), /只能携带一个震极摧锋战法/);
        assert.deepEqual(parseBuildPresets(savedPresets, { repairZhenjiConflict: true })[0].build, repaired);
        const savedEnvironment = JSON.stringify({ version: 1,
            teams: [{ name: '旧环境', weight: 1, build: invalid }] });
        assert.throws(() => parseEnvironmentTeams(savedEnvironment), /只能携带一个震极摧锋战法/);
        assert.deepEqual(parseEnvironmentTeams(savedEnvironment,
            { repairZhenjiConflict: true })[0].build, repaired);
        assert.throws(() => prepareEnvironmentComparison([build], [{ build: invalid, weight: 1 }], 'blue'),
            /只能携带一个震极摧锋战法/);

        for (const evaluation of ['skill', 'hero', 'treasure', 'army']) {
            assert.throws(() => prepareBuildEvaluation({ name: '重复携带', build: invalid,
                opponents: [{ build: opponent, weight: 1 }], excluded: 0,
                evaluation, battlesPerOpponent: 1 }), /只能携带一个震极摧锋战法/);
            const plan = prepareBuildEvaluation({ name: '测试', build,
                opponents: [{ build: opponent, weight: 1 }], excluded: 0,
                evaluation, battlesPerOpponent: 1 });
            for (let index = 0; index < plan.jobCount; index++)
                assert.equal(hasZhenjiCuifengConflict(plan.getBuild(index)), false,
                    `${evaluation}测评产生了同队重复携带的方案`);
            if (evaluation === 'skill') {
                assert.ok(Array.from({ length: plan.jobCount - 1 }, (_, index) => plan.getBuild(index + 1))
                    .some(candidate => candidate.heros[0].equipskill[0] === skill('观象').id),
                '允许把已装备的词条替换成同系列其他词条');
            }
        }
    }

    originalLog('Verified five 震极摧锋 variants, per-team equip limit, all evaluations and round-four expiry');
} finally {
    Math.random = originalRandom;
    console.log = originalLog;
    await vite.close();
}
