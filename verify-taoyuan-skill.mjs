import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { calcRecoverAtRate } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const idFor = level => level === 15 ? 1359 : 1203;
    const squad = (ids, level) => ({ morale: 100, heros: ids.map((id, i) => ({
        id, level: 40, up: 0, arms: 10000, equipskill: i || !level ? [0, 0] : [idFor(level), 0],
        skillLevels: i || !level || level === 15 ? {} : { 1203: level },
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    })) });
    function check(level, intelligence, recovery, damage, sameCamp) {
        const battle = new Setup({
            blue: squad([1003, 1039, sameCamp ? 1040 : 1009], level),
            red: squad([1001, 1002, 1016])
        });
        const [source, middle, front] = battle.BlueTeam.hero;
        const [far, enemy, near] = battle.RedTeam.hero;
        source.Attrs.int = intelligence;
        middle.Arms = 5000;
        far.Arms = 100;
        enemy.Arms = 2000;
        const hits = [], heals = [];
        for (const unit of battle.RedTeam.hero) unit.beHurt = (_, info) => hits.push([unit.Id, info.type, info.rate]);
        for (const unit of battle.BlueTeam.hero) unit.revocer = amount => heals.push([unit.Id, amount]);
        const skill = source.Skills[idFor(level)];
        assert.equal(skill.awakened, level === 15);
        if (level === 15) {
            assert.equal(skill.fixedLevel, 15);
            assert.equal(skill.name, '桃园结义觉');
            assert.match(skill.desc, /236.39%.*178.89%/);
        }
        skill.callskill(source);
        assert.ok(battle.Record.Records.some(item => item.msg?.includes(`（${level}级）`)));
        for (let round = 1; round <= 8; round++) {
            battle.Round = round;
            source.callHook('回合开始时');
            const guard = round > 4 && sameCamp ? (round % 2 ? front : middle) : null;
            for (const ally of battle.BlueTeam.hero) {
                assert.equal(near.resolveBasicAttackGuard(ally).Id, (guard ?? ally).Id);
            }
            assert.equal(heals.length, Math.min(round, 4));
            assert.equal(hits.length, Math.max(0, round - 4));
        }
        assert.deepEqual(heals, Array(4).fill([middle.Id, calcRecoverAtRate(source.Arms, recovery)]));
        assert.deepEqual(hits, Array(4).fill([enemy.Id, 2, damage]));
    }
    check(1, 80, 92.5, 70, true);
    check(10, 80, 185, 140, false);
    check(10, 180, 285, 200, true);
    check(7, 80, 154.17, 116.67, true);
    check(15, 80, 236.39, 178.89, true);
    check(15, 180, 364.17, 255.56, false);
    console.log('桃园结义战法等级、谋略成长、目标距离、回合切换和交替援护校验通过');
} finally {
    await vite.close();
}
