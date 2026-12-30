import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { BattleHero } = await vite.ssrLoadModule('/src/battle/battleHero.js');
    const { Record } = await vite.ssrLoadModule('/src/battle/record.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { clacInteDamage } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

    function setup() {
        const manager = { Round: 0, Over: false, CollectRecords: true, addStat() {} };
        manager.Record = new Record(manager);
        const make = (id, camp) => new BattleHero({
            id, level: 50, up: 0, arms: 10400, extraAttrsAlloc: {}, equipskill: []
        }, camp, manager, 100);
        const simayi = make(1022, 'blue');
        const xunyu = make(1016, 'blue');
        const enemies = [1018, 1020, 1015].map(id => make(id, 'red'));
        manager.BlueTeam = { hero: [simayi, xunyu] };
        manager.RedTeam = { hero: enemies };
        const events = [];
        for (const enemy of enemies) {
            const original = enemy.beHurt.bind(enemy);
            enemy.beHurt = (attacker, info, skill, ...args) => {
                const event = { enemy, attacker, info, skill };
                events.push(event);
                event.loss = original(attacker, info, skill, ...args);
                return event.loss;
            };
        }
        return { manager, simayi, xunyu, enemies, events, quhu: xunyu.Skills[1035], qixu: simayi.Skills[1049] };
    }

    withBattleRuntime(() => 0.99, null, () => {
        // 同一次驱虎命中三人，两侧各触发一次株杀，中间触发两次。
        for (const [int, rate] of [[60, 116], [80, 153], [314.7, 587.195]]) {
            const { manager, simayi, xunyu, enemies, events, quhu, qixu } = setup();
            simayi.Attrs.int = 380;
            qixu.callskill(simayi);
            simayi.Attrs.int = 300;
            xunyu.Attrs.int = int;
            manager.Round = 2;
            assert.equal(quhu.callskill(xunyu, 100), true);
            const direct = events.filter(e => e.skill === quhu);
            const splash = events.filter(e => e.info.isStrategySplash);
            assert.deepEqual(direct.map(e => e.enemy), enemies);
            assert.deepEqual(splash.map(e => e.enemy), [enemies[1], enemies[0], enemies[2], enemies[1]]);
            assert.equal(events.length, 7);
            for (const e of direct) near(e.info.rate, rate);
            for (const e of splash) {
                assert.equal(e.attacker, xunyu);
                assert.equal(e.skill, qixu);
                near(e.info.rate, rate * 0.5);
            }
            const records = manager.Record.Records.filter(r => r.predicate?.includes('其徐如林'));
            assert.equal(records.length, 4);
            assert.ok(records.every(r => r.hero1 === simayi && r.predicate.includes('【荀彧】的')));
            for (const round of [2, 3, 4]) {
                manager.Round = round;
                for (const enemy of enemies) assert.equal(enemy.revocer(1, enemy, '休整'), round === 4 ? 1 : 0);
            }
        }

        // 改动任一成长时，另一项独立生效。首回合没有额外增量，后期允许超过 100%。
        for (const [int, round, overrides, ratio] of [
            [80, 1, {}, 0.15], [380, 1, {}, 0.375], [380, 8, {}, 1.25],
            [317.8, 3, {}, 0.54725], [466.7, 3, {}, 0.733375],
            [380, 2, { initialIntGrowth: 0 }, 0.275], [380, 2, { roundIntGrowth: 0 }, 0.425]
        ]) {
            const { manager, simayi, enemies, events, qixu } = setup();
            simayi.Attrs.int = int;
            const skill = { ...qixu, ...overrides };
            skill.callskill(simayi);
            manager.Round = round;
            enemies[0].beHurt(simayi, { type: 2, rate: 200 }, __SKILLS__.find(s => s.name === '落雷'));
            assert.equal(events.length, 2);
            near(events[1].info.rate, 200 * ratio);
        }

        // 无论指挥注册顺序如何，主伤和第一段株杀都应在下一段前叠层。
        const jiuzhan = __SKILLS__.find(skill => skill.id === 1064);
        const danqi = __SKILLS__.find(skill => skill.id === 1109);
        const modifiers = (manager, name) => manager.Record.Records.filter(r => r.damageModifiers)
            .map(r => r.damageModifiers.entries.find(e => e.name === name)?.value ?? 0);
        for (const reverse of [false, true]) {
            const { manager, simayi, xunyu, enemies, qixu, quhu } = setup();
            simayi.Attrs.int = 466.7;
            for (const skill of reverse ? [jiuzhan, qixu] : [qixu, jiuzhan]) skill.callskill(simayi);
            manager.Round = 1;
            enemies[1].beHurt(xunyu, { type: 2, rate: 100 }, quhu);
            assert.deepEqual(modifiers(manager, '久战熟谋'), [0, 15, 30]);
            assert.equal(xunyu.getState('inteDamageAdd', 1), 45);
        }

        // 主目标先给左邻规避、给攻击者降伤。左邻规避不叠层，右邻按降伤后的数值结算。
        // 若单骑持有者是左邻，其受伤后给右邻的规避也能赶上同一次株杀。
        for (const protectNext of [false, true]) {
            const { manager, simayi, xunyu, enemies, qixu, quhu, events } = setup();
            const [left, middle, right] = enemies;
            const owner = protectNext ? left : middle;
            const protectedAlly = protectNext ? right : left;
            simayi.Attrs.int = 466.7;
            qixu.callskill(simayi);
            jiuzhan.callskill(simayi);
            owner.Attrs.def = 208;
            owner.getTarget = (_range, _count, type) => [type === 2 ? protectedAlly : xunyu];
            danqi.callskill(owner);
            manager.Round = 3;
            middle.beHurt(xunyu, { type: 2, rate: 100 }, quhu);
            assert.deepEqual(events.map(e => e.enemy), [middle, left, right]);
            assert.equal(protectedAlly.Storage.danqiEvasion, false);
            assert.equal(protectedAlly.HurtArms, 0);
            assert.deepEqual(modifiers(manager, '久战熟谋'), [0, 15]);
            assert.deepEqual(modifiers(manager, '单骑救主'), [0, protectNext ? 0 : -41]);
            assert.equal(xunyu.getState('inteDamageAdd', 1), 30);
            const records = manager.Record.Records;
            const rescue = records.findIndex(r => r.msg.includes('获得1次规避'));
            const stack = records.findIndex(r => r.msg.includes(protectNext ? '已叠加2/5' : '已叠加1/5'));
            const splash = records.findIndex(r => r.hero2 === protectedAlly && r.predicate?.includes('其徐如林'));
            assert.ok(rescue >= 0 && rescue < stack && stack < splash);
        }

        const { manager, simayi, xunyu, enemies, events, quhu, qixu } = setup();
        simayi.Attrs.int = 380;
        qixu.callskill(simayi);
        const [left, middle, right] = enemies;
        const hit = (info, damage) => middle.beHurtByNum(xunyu, info, quhu, damage);
        hit({ type: 2, rate: 153 }, 100);
        middle.scheduleCommandDamage('恐慌', xunyu, __SKILLS__.find(s => s.name === '匠心不竭'), 100, 2);
        manager.Round = 2;
        hit({ type: 1, rate: 100 }, 100);
        hit({ type: 2, rate: 153 }, 0);
        middle.triggerContinuousDamage();
        assert.equal(events.length, 4);
        assert.ok(events.every(e => !e.info.isStrategySplash));
        events.length = 0;

        // 持续伤害只让原目标损失 1 兵，株杀仍用荀彧的兵力、增伤和各目标自己的谋略计算。
        const fire = __SKILLS__.find(skill => skill.name === '火势风威');
        xunyu.Attrs.int = 331;
        xunyu.Arms = 9447;
        xunyu.addState('inteDamageAdd', 20, -1, fire, xunyu);
        left.Attrs.int = 80;
        right.Attrs.int = 400;
        const expected = [left, right].map(target => clacInteDamage(xunyu, target, { type: 2, rate: 110.5 }, qixu));
        assert.ok(expected[0] > expected[1] && expected[1] > 1);
        middle.beHurtByNum(xunyu, { type: 4, rate: 221 }, fire, 1);
        assert.deepEqual(events.map(e => e.loss), [1, ...expected]);
        assert.deepEqual(events.map(e => e.enemy), [middle, left, right]);
        assert.ok(events.slice(1).every(e => e.info.isStrategySplash && e.info.rate === 110.5));
    });
    console.log('驱虎吞狼、其徐如林成长和防递归、单骑救主与久战熟谋逐击触发顺序验证通过');
} finally {
    await vite.close();
}
