import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const random = Math.random;
const log = console.log;
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const skill = name => __SKILLS__.find(s => s.name === name);
    const squad = (...ids) => ({ morale: 100, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 },
        heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] })) });
    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    const setup = (red = squad(1040)) => {
        const battle = new Setup({ blue: squad(1009), red });
        const source = battle.BlueTeam.hero[0];
        const target = battle.RedTeam.hero.at(-1);
        const conflicts = () => battle.Record.Records.filter(r => r.hero1 === target && r.msg?.includes('效果冲突'));
        return { battle, source, target, conflicts };
    };
    console.log = () => {};
    Math.random = () => 0;
    {
        const { battle, source, target, conflicts } = setup();
        const original = skill('浑水摸鱼');
        const controls = ['confusion', 'rage', 'attackLimit', 'activeLimit'];
        const first = controls.map(key => target.applyControl(key, 1, original, source));
        target.clearStateRounds();
        target.skipRoundByConfusion();
        battle.Round = 2;
        for (const [i, key] of controls.entries()) {
            assert.equal(target.applyControl(key, 3, skill('双艳'), source), null);
            assert.equal(target.State[key], first[i]);
            assert.equal(target.State[key].rounds, 1);
            assert.equal(target.StateFlag[key], true);
        }
        assert.equal(conflicts().length, 4);
        assert(conflicts().every(r => /浑水摸鱼.*双艳.*无效/.test(r.msg)));
        target.clearStateRounds();
        for (const key of controls) {
            assert.equal(target.State[key].rounds, 0, key);
            assert(target.applyControl(key, 2, original, source));
        }
        target.clearAllHarmfulEffects(skill('靖边*5'));
        assert(target.applyControl('rage', 1, original, source));
    }
    {
        const { source, target, conflicts } = setup();
        const rage = target.applyControl('rage', 1, skill('白楼独舞'), source);
        const range = target.Limit;
        skill('双艳').callskill(source, 100);
        assert.equal(target.State.rage, rage);
        assert.equal(target.Limit, range - 1, '冲突不阻止降低攻击距离');
        assert.match(conflicts()[0].msg, /暴走效果冲突.*白楼独舞.*双艳/);
        const hesitation = target.applyControl('activeLimit', 1, skill('反计之策'), source);
        skill('明其虚实').callskill(source);
        assert.equal(target.State.activeLimit, hesitation);
        assert.match(conflicts()[1].msg, /犹豫效果冲突.*反计之策.*明其虚实/);
    }
    {
        const { battle, source, target, conflicts } = setup();
        skill('措手不及').callskill(source);
        for (const n of [4, 5, 6]) {
            battle.Round = n;
            target.callHook('回合开始时');
            assert(target.isAttackLimit());
            target.clearStateRounds();
            assert.equal(target.isAttackLimit(), n !== 5);
        }
        assert.equal(conflicts().length, 1);
        assert.match(conflicts()[0].msg, /怯战效果冲突.*措手不及.*措手不及/);
    }
    for (const name of ['attackDamageAdd', 'inteDamageAdd', 'attackDamageSub', 'inteDamageSub',
        'beAttackDamageAdd', 'beInteDamageAdd', 'beAttackDamageSub', 'beInteDamageSub',
        'activeDamageAdd', 'activeDamageSub', 'beActiveDamageAdd', 'beActiveDamageSub',
        'activePursuitDamageAdd', 'pursuitDamageSub', 'allDamageSub']) {
        const { battle, source, target, conflicts } = setup();
        const skills = [1, 2, 3, 4].map(type => ({ id: type, type, name: '原战法' + type }));
        target.clearStateRounds(); // 目标已行动，下一次行动才是第一回合。
        for (const s of skills) target.addState(name, 10, 1, s, source);
        battle.Round = 2;
        target.clearStateRounds();
        battle.Round = 3;
        assert.equal(target.getDamageStateValue(name), 40);
        for (const s of skills) {
            const other = { ...s, id: 9, name: '后发战法' };
            assert(!target.addState(name, 90, 3, other, source));
            assert.match(conflicts().at(-1).msg, /原战法.*后发战法.*无效/);
            assert.equal(target.getState(name, s.type), 10);
        }
        target.clearStateRounds();
        assert.equal(target.getDamageStateValue(name), 0);
        assert(target.addState(name, 20, 2, skills[0], source));
        assert(target.addState(name, 20, 2, skills[0], source, true));
        assert.equal(target.getDamageStateValue(name), 40);
    }
    {
        const { battle, target, source, conflicts } = setup();
        battle.ActingHero = target;
        target.addState('beAttackDamageSub', 12, 1, skill('双艳'), target);
        battle.ActingHero = null;
        battle.Round++;
        assert.equal(target.getState('beAttackDamageSub', 2), 12);
        target.clearStateRounds();
        assert.equal(target.getState('beAttackDamageSub', 2), 0);
        source.Attrs.int = 80;
        target.addState('attackDamageSub', 15, 1, skill('反计'), source);
        skill('陈王求隐').callskill(source, 100);
        assert.equal(conflicts().length, 1);
        assert.equal(target.getState('attackDamageSub', 2), 15);
        for (const value of [39, 26, 13, 0]) {
            target.clearStateRounds();
            assert.equal(target.getState('inteDamageSub', 2), value);
            battle.Round++;
        }
    }
    {
        const { battle, target, conflicts } = setup();
        battle.Round = 0;
        skill('当敌制决').callskill(target);
        skill('谋议宏图').callskill(target);
        assert(!target.Storage.simayanReduction);
        assert.match(conflicts()[0].msg, /当敌制决.*谋议宏图/);
        const morale = target.Morale;
        battle.Round = 1;
        target.callHook('回合开始时');
        assert.equal(target.Morale, morale + 8, '减伤冲突不应阻止士气提升');
        battle.ActingHero = target;
        skill('拔剑护主').callskill(target, 100);
        skill('临危').callskill(target, 100);
        assert.equal(target.getState('beAttackDamageSub', 2), 30);
        assert.equal(target.getState('beInteDamageSub', 2), 30);
        assert.equal(conflicts().length, 3);
        assert.match(conflicts()[2].msg, /拔剑护主.*临危/);
    }
    {
        const { battle, source, target, conflicts } = setup(squad(1009, 1040));
        target.Posname = '前锋';
        const ally = battle.RedTeam.hero[0];
        skill('避其锋芒').callskill(target);
        skill('一夫当关').callskill(target);
        assert.match(conflicts()[0].msg, /受到攻击伤害降低效果冲突.*避其锋芒.*一夫当关/);
        assert.equal(target.Storage.yifudangguan.damageReductionScale, 0);
        assert.equal(source.resolveBasicAttackGuard(ally), target, '减伤冲突时援护仍生效');
    }
    {
        const { battle, target, conflicts } = setup();
        const wine = skill('酒池肉林');
        wine.callskill(target);
        const original = target.Storage.jiuchiRoulin;
        wine.callskill(target);
        assert.match(conflicts()[0].msg, /酒池肉林.*酒池肉林.*无效/);
        assert.equal(target.Storage.jiuchiRoulin, original);
        battle.Round = 3;
        assert(target.hasAllReductionConflict(skill('谋议宏图'), target));
        target.clearStateRounds();
        assert(!target.hasAllReductionConflict(skill('谋议宏图'), target));
    }
    for (const kind of ['燃烧', '恐慌', '妖术']) {
        const { target, source, conflicts } = setup();
        const apply = rate => target.applyContinuousDamage(kind, source, skill('密谋定蜀'), rate, 2);
        assert(apply(100));
        assert(!apply(25));
        assert(conflicts().at(-1).msg.includes(kind + '效果冲突'));
        assert.match(conflicts().at(-1).msg, /更强.*密谋定蜀.*密谋定蜀.*无效/);
        assert(apply(200));
        assert.equal(target.State.continuousDamage[kind].rate, 200);
    }
    log('控制、增减伤冲突与到期、战报、独立联动及持续伤害强度判定通过');
} finally {
    Math.random = random;
    console.log = log;
    await vite.close();
}
