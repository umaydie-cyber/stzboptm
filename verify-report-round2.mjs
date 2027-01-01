import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { observedAfterOne, replayReport } from './scripts/verify/reportReplay.mjs';

// 第 2 回合图 1～12。每行记录受击者、实损、剩余，跨图重复行只计一次。
const names = ['刘徽', '吕蒙', '黄盖', '曹彰', '木鹿大王', '曹操'];
const observed = [
    ['黄盖', 126, 7836], ['木鹿大王', 3134, 6036], ['吕蒙', 352, 10016],
    ['黄盖', 265, 7571], ['刘徽', 0, 9463],
    ['刘徽', 2232, 7231], ['黄盖', 1668, 5903], ['吕蒙', 2141, 7875], ['刘徽', 1318, 5913],
    ['曹操', 0, 370], ['曹操', 213, 157], ['黄盖', 60, 5843], ['曹操', 157, 0],
    ['刘徽', 1006, 4907], ['曹彰', 0, 9000], ['木鹿大王', 492, 5544]
];
function balances(start, events) {
    const result = [...start];
    for (const [name, loss, after] of events) {
        const i = names.indexOf(name);
        assert(i >= 0 && loss >= 0 && after >= 0);
        assert.equal(result[i] - loss, after, name);
        result[i] = after;
    }
    return result;
}
const observedEnd = balances(observedAfterOne, observed);
assert.deepEqual(observedEnd, [4907, 7875, 5843, 9000, 5544, 0]);
const second = { 木鹿大王: 2, 曹彰: 966, 黄盖: 531, 刘徽: 1, 曹操: 2, 吕蒙: 9 };
const thirdSeed = 1;
const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' });
try {
    async function verify(alignStart) {
        const replay = await replayReport(vite, { second, alignStart, thirdSeed });
        const { b } = replay;
        const log = replay.log.slice(b.roundTwoIndex);
        const records = replay.records.slice(b.roundTwoIndex);
        const start = alignStart ? observedAfterOne : b.roundOneArms;
        const phases = records.filter(r => r.heroRoundStart).map(r => [r.hero1.Name, r.arms]);
        assert.deepEqual(phases.map(([name]) => name), ['木鹿大王', '曹彰', '黄盖', '刘徽', '吕蒙']);
        const losses = [];
        const totals = [];
        for (const record of records) {
            const match = record.msg.match(/损失\s*(\d+)\s*兵力\((\d+)\)/);
            if (!match) continue;
            losses.push([record.hero1.Name, Number(match[1]), Number(match[2])]);
            totals.push(record.damageModifiers?.total ?? null);
        }
        const expectedTargets = observed.map(row => row[0]);
        const ignition = records.filter(r => r.hero1?.Name === '曹操' && /受到【烈火焚舟】.*损失/.test(r.msg));
        assert.equal(ignition.length, alignStart ? 1 : 2, '对齐时首跳击倒曹操，连续推演需结算第二跳');
        if (!alignStart) {
            expectedTargets.splice(13, 0, '曹操');
            assert.ok(losses[12][2] > 0 && losses[13][1] === losses[12][2]);
        }
        const lastBurn = 11 + ignition.length;
        assert.equal(losses[lastBurn][2], 0);
        assert.deepEqual(losses.map(row => row[0]), expectedTargets);
        assert.deepEqual(balances(start, losses), b.arms);
        if (alignStart) {
            assert.deepEqual(losses[0], observed[0], '以燃烧前兵力发动象踏');
            assert.deepEqual(losses[2], observed[2], '燃烧结算后普攻吕蒙');
        }
        assert.deepEqual(losses.flatMap((row, i) => row[1] === 0 ? [i] : []), [4, 9, lastBurn + 2]);
        assert.deepEqual(totals.map(n => n == null ? n : Math.round(n)).slice(0, 9),
            [-90, 156, -6, -30, null, 38, 8, 49, 46]);
        for (const tick of ignition) assert.equal(Math.round(tick.damageModifiers.total), 188);
        assert.equal(Math.round(totals[lastBurn + 1]), 60);
        assert.equal(totals[lastBurn + 3], 5);
        const [liu, lu, huang] = b.BlueTeam.hero;
        const [zhang, mu, cao] = b.RedTeam.hero;
        assert.equal(zhang.Skills[1372].battleLevel, 8);
        assert.equal(liu.State.continuousDamage['2·动摇'].damage, losses[lastBurn + 1][1]);
        assert.equal(cao.Arms, 0);
        assert.equal(mu.Morale, 90);
        assert.equal(zhang.Morale, 120);
        assert.equal(zhang.Storage.lightCavalryHits, 4);
        assert(!zhang.Storage.danqiEvasion && !zhang.Storage.ironCampFirstDamageImmunity);
        assert(!zhang.State.continuousDamage['烈火焚舟焚烧']);
        const fire = mu.State.continuousDamage['烈火焚舟焚烧'];
        assert.equal(fire.source, huang);
        assert.ok(Math.abs(fire.rate - 588.1176) < 1e-9);
        assert.equal(fire.expiresRound, 3);
        assert.equal(Math.round(fire.damageModifiers.total), 146);
        assert(fire.damageModifiers.entries.some(e => e.name === '弓兵·直射' && e.value === 10));
        assert.equal(liu.Storage.panzhenProtection.round, 3);
        assert.equal(huang.Storage.panzhenEvasion.round, 3);
        for (const state of ['beAttackDamageAdd', 'beInteDamageAdd']) {
            assert.equal(Math.round(liu.getDamageStateValue(state)), 56);
            assert.equal(Math.round(lu.getDamageStateValue(state)), 42);
        }
        assert.equal(log.filter(line => /黄盖.*波动至99%/.test(line)).length, 2);
        assert.equal(log.filter(line => line.includes('策略伤害加成降至47%')).length, 2);
        assert.equal(log.filter(line => line.includes('波动范围收敛至103%～160%')).length, 2);
        assert(!log.some(line => /曹彰对.*发动普通攻击|曹操执行【单骑救主】|元戎·迸发/.test(line)));
        let last = -1;
        for (const pattern of [
            /曹操.*出奇.*消失/, /黄盖获得【磐阵善守】/, /刘徽获得【磐阵善守】/, /91%～168%/,
            /木鹿大王.*夔吼象踏.*黄盖/, /黄盖损失/, /黄盖.*磐阵善守.*策略攻击伤害降低效果消失/,
            /木鹿大王受到【烈火焚舟】/, /木鹿大王.*燃烧效果消失/, /绝水遏敌.*50%/, /绝水遏敌.*未发动/,
            /木鹿大王对吕蒙/, /木鹿大王的分兵对黄盖/, /刘徽.*磐阵善守.*100%/, /刘徽损失 0 /,
            /曹彰.*击势.*73%.*失败/, /曹彰.*击势.*73%.*失败/, /白衣渡江.*曹彰.*怯战1回合/,
            /五兵之烈.*67%.*成功/, /汜水关.*33%/, /刘徽动摇效果已施加/, /冲阵.*消失/, /曹彰陷入怯战/,
            /黄盖对曹操/, /曹操.*单骑救主.*88%/, /曹操损失 0 /, /曹操烈火焚舟燃烧效果已施加.*188/,
            /黄盖对曹操/, /曹操.*重骑兵.*反击/, /烈火焚舟.*引发曹操/, /曹操受到【烈火焚舟】.*兵力\(0\)/,
            /木鹿大王烈火焚舟焚烧效果已施加/, /木鹿大王士气降低10.*90.*降幅为6%/, /刘徽受到【汜水关】/,
            /刘徽.*攻其不备.*4\/5/, /刘徽对曹彰/, /曹彰.*铁壁营.*免疫/, /曹彰.*单骑救主.*99%/,
            /曹彰损失 0 /, /曹彰.*铁壁营.*消失/, /曹彰.*单骑救主.*消失/,
            /河内世泽.*未发动/, /吕蒙对木鹿大王/, /先发.*消失/, /护主.*消失/, /降至47%/,
            /第3回合/, /刘徽获得【磐阵善守】/, /黄盖获得【磐阵善守】/, /103%～160%/
        ]) {
            const next = log.findIndex((line, i) => i > last && pattern.test(line));
            assert(next > last, `第 ${last} 行后未找到 ${pattern}`);
            last = next;
        }
        return { alignStart, start, phases, losses, totals, end: b.arms, log };
    }
    const aligned = await verify(true);
    const continuous = await verify(false);
    const data = { names, second, thirdSeed, observed, observedEnd, aligned, continuous };
    if (process.argv.includes('--trace')) console.log(JSON.stringify(data, null, 2));
    else console.log('第2回合及第3回合行动前校验通过，对齐起始兵力 16 笔，连续推演 17 笔', {
        observedEnd, aligned: aligned.end, continuous: continuous.end
    });
} finally {
    await vite.close();
}
