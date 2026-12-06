import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const originalRandom = Math.random;
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { calcRecover, clacInteDamage, clacInte2Damage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const skill = id => __SKILLS__.find(item => item.id === id);

    function setup(activeId, subSkillIds = []) {
        const manager = {
            Round: 1, Over: false, addStat() {},
            Record: { Records: [], pushRecord() {}, pushActionRecord() {} }
        };
        const config = (id, equipskill = []) => ({ id, level: 50, up: 0, arms: 10000, extraAttrsAlloc: {}, equipskill });
        const caster = new BattleHero(config(1021, activeId === 1048 ? [] : [activeId]), 'blue', manager, 100);
        const ally = new BattleHero(config(1020), 'blue', manager, 100);
        const enemy = new BattleHero(config(1018), 'red', manager, 100);
        manager.BlueTeam = { hero: [caster, ally] };
        manager.RedTeam = { hero: [enemy] };
        caster.SkillsOrder = [activeId];
        caster.Attrs.int = 80;
        enemy.Attrs.int = 200;
        caster.getRealSkillRate = () => 100;
        caster.getLowestRecoveryTarget = () => ally;
        caster.getTarget = () => [enemy];
        const subSkills = [...subSkillIds];
        if (subSkills.length) {
            const callSubSkill = caster.callSubSkill.bind(caster);
            caster.callSubSkill = (parent, _rolled, range) => {
                assert.ok(subSkills.length, 'Unexpected additional sub-skill');
                return callSubSkill(parent, skill(subSkills.shift()), range);
            };
        }
        const hits = [];
        const beHurt = enemy.beHurt.bind(enemy);
        enemy.beHurt = (source, info, from, ...args) => {
            const before = enemy.Arms;
            beHurt(source, info, from, ...args);
            hits.push({ id: from.id, info, damage: before - enemy.Arms });
        };
        assert.equal(skill(1075).callskill(caster, 100), true);
        manager.Round = 2;
        return { caster, ally, enemy, manager, hits };
    }

    function expectedRepeatDamage(calc, caster, enemy, info, child) {
        const intelligence = enemy.Attrs.int;
        enemy.Attrs.int = intelligence * 0.7;
        try {
            return Math.floor(calc(caster, enemy, { ...info }, child) * 0.5);
        } finally {
            enemy.Attrs.int = intelligence;
        }
    }

    Math.random = () => 0;
    // 首发落石、落雷、落雷，第二发仅绝水遏敌，合计三种后降士气。
    {
        const { caster, ally, enemy, hits } = setup(1048);
        ally.HurtArms = 2 * calcRecover(caster, 225, 1.472, 2);
        ally.Arms -= ally.HurtArms;
        // 整数概率判定使用 100 次抽样，其余抽样用于选择子战法。
        let draw = 0;
        Math.random = () => ({ 201: 0.5, 404: 0.9 })[++draw] ?? 0;
        caster.callActiveSkill();
        Math.random = () => 0;
        assert.deepEqual(hits.map(hit => hit.id), [1046, 1045, 1045, 1047]);
        assert.equal(enemy.Morale, 80);
        assert.equal(caster.Storage.weiyuBuff, null);
        assert.equal(hits[3].damage, expectedRepeatDamage(clacInteDamage, caster, enemy, hits[3].info, skill(1047)));
    }

    // 被免疫的一次谋伤保留未雨效果。之后实际命中时连发，第二次恢复减半。
    {
        const { caster, ally, enemy, hits } = setup(1048, [1045, 1045, 1045]);
        enemy.Storage.ironCampFirstDamageImmunity = true;
        caster.callActiveSkill();
        assert.equal(hits[0].damage, 0);
        assert.ok(caster.Storage.weiyuBuff);
        caster.getRealSkillRate = rate => rate === 45 ? 100 : 0;
        const recovery = calcRecover(caster, 225, 1.472, 2);
        ally.HurtArms = 4 * recovery;
        ally.Arms -= ally.HurtArms;
        const before = ally.Arms;
        caster.callActiveSkill();
        assert.equal(hits.length, 3);
        assert.equal(ally.Arms - before, 2 * (recovery + Math.floor(recovery * 0.5)));
    }

    // 河内的直接伤害和持续伤害均继承第二次发动的结算效果。
    {
        const { caster, enemy, manager, hits } = setup(1054, [1057, 1059, 1057, 1060]);
        caster.callActiveSkill();
        assert.deepEqual(hits.map(hit => hit.id), [1057, 1059, 1057, 1060]);
        assert.equal(hits[2].damage, expectedRepeatDamage(clacInteDamage, caster, enemy, hits[2].info, skill(1057)));
        assert.equal(caster.Storage.weiyuBuff, null);
        const burn = expectedRepeatDamage(clacInte2Damage, caster, enemy, { type: 4, kind: '燃烧', rate: 75 }, skill(1060));
        manager.Round = 3;
        enemy.triggerContinuousDamage();
        assert.equal(hits[4].id, 1060);
        assert.equal(hits[4].damage, burn);
    }
    console.log('Verified 未雨绸缪 repeats, sub-skill attribution, and repeat damage and recovery');
} finally {
    Math.random = originalRandom;
    await vite.close();
}
