import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const log = console.log;
try {
    console.log = () => {};
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { __SKILLS__, conflictsWithAwakening } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { supportsEquippedSkillLevel } = await vite.ssrLoadModule('/src/battle/equippedSkillLevels.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    class Setup extends BattleManger {
        startBattle() { this.Round = 1; }
        exitBattle() {}
    }
    const team = ids => ({
        morale: 100, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 },
        heros: ids.map(id => ({ ...createHeroConfig(id), equipskill: [0, 0] }))
    });
    function setup(level, allies = [1020, 1022]) {
        const blue = team([1337, ...allies]);
        const id = level === 15 ? 1382 : 1381;
        blue.heros[0].equipskill = [id, 0];
        blue.heros[0].skillLevels = { [id]: level === 15 ? 1 : level };
        const battle = new Setup({ blue, red: team([1016, 1009, 1026]) });
        const [self] = battle.BlueTeam.hero;
        const [camp, middle, front] = battle.RedTeam.hero;
        const skill = self.Skills[id];
        const hits = [];
        for (const enemy of battle.RedTeam.hero) {
            const hurt = enemy.beHurt.bind(enemy);
            enemy.beHurt = (attacker, info, from) => {
                assert.equal(from, skill);
                assert.equal(attacker, self);
                if (allies.length === 2 && front.Arms && middle.Arms) {
                    assert.ok(enemy !== camp, '双方满编时大营距离5，超出猛攻范围');
                }
                assert.ok(enemy.Arms > 0);
                hits.push([battle.Round, info.type, info.rate, bonus()]);
                return hurt(attacker, info, from);
            };
        }
        function act(round) {
            self.LastActionRound = battle.Round = round;
            battle.ActingHero = self;
            self.clearStateRounds();
            self.callHook('行动前');
        }
        act(1);
        const bonus = () => self.getState('attackDamageAdd', 2);
        const hit = (type, amount = 50) => self.beHurt(front, { type, rate: 10 }, null, amount);
        const heal = () => self.revocer(5, self, '测试恢复');
        return { self, battle, skill, act, hit, heal, hits, middle, front, bonus,
            cast: () => skill.callskill(self, 100) };
    }
    for (const id of [1381, 1382]) {
        const skill = __SKILLS__.find(s => s.id === id);
        assert.deepEqual([skill.name, skill.level, skill.type, skill.rate, skill.limit, skill.target_type, skill.study, skill.armies],
            [id === 1381 ? '凤仪亭' : '凤仪亭觉', 'A', 2, 40, 4, 'self', true, [1, 2, 3]]);
        assert.equal(skill.fixedLevel, id === 1382 ? 15 : undefined);
        assert.equal(supportsEquippedSkillLevel(id), id === 1381);
        for (const other of [1381, 1382, 1372, 1373, 1073, 1246]) assert.ok(conflictsWithAwakening(id, other));
        assert.ok(!conflictsWithAwakening(id, 1371));
    }
    for (const level of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15]) {
        for (const same of [true, false]) {
            const { self, skill, cast, act, hits, hit, heal, bonus, battle } = setup(level, same ? [1020, 1022] : [1020, 1009]);
            const tenths = Math.round((same ? 125 : 100) * (level + 8) / 9);
            assert.equal(skill.callskill(self, 0), false);
            assert.equal(bonus(), 0);
            assert.ok(cast());
            hit(1, 0);
            assert.equal(bonus(), tenths / 10);
            assert.equal(self.getDamageStateValue('inteDamageAdd'), 0);
            for (const [i, type] of [1, 2, 3, 4].entries()) {
                hit(type);
                assert.equal(bonus(), tenths * Math.min(i + 2, 4) / 10);
            }
            assert.equal(heal(), same ? 0 : 5);
            assert.equal(hits.length, 0);
            battle.Round = 2;
            self.callHook('回合开始时');
            assert.equal(hits.length, 0);
            act(2);
            self.callHook('行动前');
            assert.deepEqual(hits, [[2, 1, 144 + 16 * (level - 1), tenths * 4 / 10]]);
            assert.ok(battle.Record.Records.some(r => r.damageModifiers?.entries.some(
                e => e.name === skill.name && e.value === tenths * 4 / 10)));
            battle.Round = 3;
            assert.equal(heal(), same ? 0 : 5, '新回合未轮到本人时仍有效');
            act(3);
            assert.equal(bonus(), 0);
            assert.equal(heal(), 5);
            assert.ok(cast());
            assert.equal(bonus(), tenths / 10);
        }
    }
    {
        const { self, cast, hit, act, hits, bonus, battle } = setup(15);
        cast();
        hit(1);
        act(2);
        cast();
        assert.equal(bonus(), 63.8);
        assert.ok(battle.Record.Records.some(r => r.msg?.includes('效果冲突') && r.msg.includes('凤仪亭觉')));
        hit(2);
        assert.equal(bonus(), 95.7);
        act(3);
        assert.deepEqual(hits, [[2, 1, 368, 63.8], [3, 1, 368, 0]], '增伤冲突不续期，猛攻独立结算');
        assert.equal(bonus(), 0);
        hit(1);
        assert.equal(bonus(), 0);
        assert.equal(self.getDamageStateValue('attackDamageAdd'), 0);
    }
    {
        const { self, cast, hit, act, hits, bonus, heal } = setup(10);
        cast();
        hit(1);
        self.clearActiveBuffs();
        assert.equal(heal(), 5);
        hit(2);
        assert.equal(bonus(), 0);
        act(2);
        assert.deepEqual(hits, [[2, 1, 288, 0]]);
    }
    {
        const { self, cast, hit, act, hits, bonus, heal } = setup(10);
        const other = __SKILLS__.find(s => s.name === '及锋而试');
        self.addState('attackDamageAdd', 15, 2, other, self);
        cast();
        cast();
        hit(1);
        assert.equal(bonus(), 15, '其他主动增伤不被替换，也不参与受伤叠层');
        assert.equal(heal(), 5, '未获得同兵种增伤时不附加禁疗');
        act(2);
        assert.deepEqual(hits, [[2, 1, 288, 15], [2, 1, 288, 15]], '同回合两次发动分别安排猛攻');
    }
    {
        const { cast, act, hits, bonus, middle, front } = setup(10, [1020]);
        cast();
        assert.equal(bonus(), 20, '仅两名同兵种不满足追加条件');
        middle.Arms = front.Arms = 0;
        act(2);
        assert.equal(hits.length, 1, '出手时按存活队列重算距离');
    }
    log('凤仪亭普通刻度、觉醒互斥、实际受伤叠层、同兵种禁疗、到期和行动前猛攻验证通过');
} finally {
    console.log = log;
    await vite.close();
}
