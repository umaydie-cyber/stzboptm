import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { __HEROS__ } = await vite.ssrLoadModule('/src/battle/heros.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const yuan = __HEROS__.find(hero => hero.id === 1038);
    const skill = __SKILLS__.find(item => item.id === yuan.skill);
    assert.deepEqual([yuan.camp, yuan.star, yuan.cost, yuan.army, yuan.limit], [5, 5, 35, 2, 2]);
    assert.equal(skill.name, '僭号天子');
    const records = [];
    const manager = {
        Round: 0, Over: false,
        Record: { Records: records, pushRecord(_hero, message) { records.push({ message }); },
            pushActionRecord(_source, _target, _prefix, message) { records.push({ message }); } },
        addStat() {}
    };
    const config = id => ({ id, level: 1, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 } });
    const source = new BattleHero({ ...config(yuan.id), level: 50 }, 'blue', manager, 100);
    const ally = new BattleHero(config(1003), 'blue', manager, 100);
    const lvMeng = new BattleHero(config(1009), 'red', manager, 100);
    manager.BlueTeam = { hero: [source, ally] };
    manager.RedTeam = { hero: [lvMeng] };
    for (const [def, rate] of [[462, 51.1], [60, 31], [80, 32], [220, 39], [1440, 100], [1500, 100], [200, 38]]) {
        source.Attrs.def = def;
        skill.callskill(source);
        assert.equal(source.Storage.yuxi.rate, rate, `袁术防御${def}时的承担率`);
        assert.equal(ally.Storage.yuxi.rate, rate);
        if (def === 462) {
            assert.equal(source.absorbYuxiDamage(1000), 489);
            assert.equal(ally.absorbYuxiDamage(1000), 489);
            assert.equal(source.Storage.yuxiAbsorbed, 1022, '袁术和友军按51.1%承担，合并累计');
        }
    }

    manager.Round = 1;
    ally.beHurtByNum(lvMeng, { type: 2, rate: 215, ignoreEvasion: true }, lvMeng.Skills[1021], 1000);
    assert.equal(ally.Arms, 9380); // 白衣渡江等预计算指挥伤害也被玉玺承接。
    assert.equal(source.Storage.yuxiAbsorbed, 380);

    const shiji = __SKILLS__.find(item => item.id === 1013);
    shiji.callskill(source);
    manager.Round = 2;
    source.Storage.maliangReduction = { round: 2, value: 9999, source: ally };
    const previous = source.Storage.yuxiAbsorbed;
    source.Storage.yuxiAbsorbed = 0;
    source.beHurt(source, { type: 5, yuxiSettlement: true, ignoreEvasion: true }, skill,
        Math.round(previous * 0.5));
    assert.equal(source.Arms, 9882); // 190伤害再次承接72，袁术受到118。
    assert.equal(source.Storage.yuxiAbsorbed, 72);
    assert.equal(source.Storage.insight, undefined, '玉玺结算不触发始计洞察');
    assert.ok(records.some(record => record.message.includes('玉玺承担51.1%')));

    // 固定首回合承担量，走真实回合开始结算。战报样本从玉玺的 393 点伤害开始。
    class SealBattle extends BattleManger {
        startBattle() {
            const [owner, zhangJi] = this.BattleHeros;
            owner.Attrs.def = 460; // 此处用恰好 51% 的独立样本验证跨回合结算。
            this.rounds = [];
            zhangJi.callAttack = () => {};
            owner.callAttack = () => {
                if (this.Round === 1) {
                    owner.absorbYuxiDamage(1541); // 786，次回合以 50% 结算
                    owner.Storage.ironCampFirstDamageImmunity = true;
                }
                // 新承担量和本轮再承担的 2 点合并，验证第 8 回合比例仍为 100%。
                if (this.Round === 7) owner.absorbYuxiDamage(1000);
                this.rounds.push([owner.Arms, owner.Storage.yuxiAbsorbed, owner.getState('beInteDamageAdd', 1)]);
            };
            super.startBattle();
        }
    }
    const teams = {
        blue: { morale: 100, heros: [{ ...config(yuan.id), arms: 10975 }] },
        red: { morale: 120, heros: [{ ...config(1008), equipskill: [1379, 0] }] }
    };
    for (const records of [true, false]) {
        const battle = withBattleRuntime(() => 0, null, () => new SealBattle(teams, { records, strictErrors: true }));
        const [owner] = battle.BlueTeam.hero;
        assert.deepEqual(battle.rounds.map(row => row.slice(0, 2)), [
            [10975, 786], [10782, 200], [10723, 61], [10702, 22],
            [10693, 9], [10689, 4], [10687, 512], [10436, 261]
        ], '上一轮只结算一次，第2至8回合按50%、60%、70%、80%、90%、100%、100%结算');
        assert.equal(battle.Stats.blue[`${owner.Index}:1095`].damage, 10975 - 10436);
        assert.equal(owner.Storage.ironCampFirstDamageImmunity, true);
        assert.deepEqual(battle.rounds.map(row => row[2]), [0, 8, 16, 24, 32, 40, 40, 40], '实际扣兵后判定一次，叠至5层');
        assert.equal(owner.getState('beAttackDamageAdd', 1), 0);
        if (!records) continue;
        const log = battle.Record.Records;
        const i = log.findIndex(row => row.predicate === '【玉玺】对' && row.hero2 === owner);
        assert.ok(i >= 0);
        assert.match(log[i].msg, /发动策略攻击.*393/);
        assert.equal(log[i + 1].hero1, owner);
        assert.equal(log[i + 1].hero2, owner);
        assert.match(log[i + 1].msg, /承担了200兵力的伤害\(200\)/);
        assert.match(log[i + 2].msg, /损失了193兵力\(10782\)/);
        assert.match(log[i + 3].msg, /知己知彼.*生效几率为67%/);
    }
    const miss = withBattleRuntime(() => 0.999, null, () => new SealBattle(teams, { strictErrors: true }));
    assert.deepEqual(miss.rounds[1], [10782, 200, 0], '知己知彼判定失败不影响玉玺兵损与累计');

    // 全额承担时不得触发受伤响应，也不能在本次结算中循环扣兵。
    source.Attrs.def = 1440;
    skill.callskill(source);
    source.addHook('实际受伤后', '零伤害', () => assert.fail('全额承担没有实际兵损'), skill, source);
    source.beHurt(source, { type: 5, yuxiSettlement: true, ignoreEvasion: true }, skill, 393);
    assert.deepEqual([source.Arms, source.Storage.yuxiAbsorbed], [9882, 393]);
    console.log('袁术玉玺再次承担、跨回合累计、实际兵损与知己知彼判定通过');
} finally {
    await vite.close();
}
