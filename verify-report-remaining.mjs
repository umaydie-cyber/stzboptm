import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { replayReport } from './scripts/verify/reportReplay.mjs';

// 战报 00bM20wy3L 的后 17 张图。只记实际损失，含规避，跨图重复行只记一次。
const names = ['刘徽', '吕蒙', '黄盖', '曹彰', '木鹿大王', '曹操'];
const observed = {
    3: [
        ['吕蒙', 282, 7593], ['木鹿大王', 2004, 3540], ['刘徽', 140, 4767], ['吕蒙', 246, 7347],
        ['曹彰', 2503, 6497], ['吕蒙', 1137, 6210], ['木鹿大王', 517, 3023], ['木鹿大王', 500, 2523],
        ['木鹿大王', 1891, 632], ['木鹿大王', 632, 0], ['刘徽', 1006, 3761], ['曹彰', 232, 6265], ['曹彰', 455, 5810]
    ],
    4: [
        ['曹彰', 3689, 2121], ['刘徽', 179, 3582], ['黄盖', 0, 5843], ['吕蒙', 0, 6210],
        ['黄盖', 446, 5397], ['曹彰', 417, 1704], ['刘徽', 1006, 2576], ['曹彰', 188, 1516], ['曹彰', 414, 1102]
    ],
    5: [['曹彰', 1102, 0]]
};
function balance(start, losses) {
    const arms = [...start];
    for (const [name, damage, after] of losses) {
        const i = names.indexOf(name);
        assert(i >= 0 && damage >= 0 && after >= 0);
        assert.equal(arms[i] - damage, after, name);
        arms[i] = after;
    }
    return arms;
}
const starts = { 3: [4907, 7875, 5843, 9000, 5544, 0] };
starts[4] = balance(starts[3], observed[3]);
starts[5] = balance(starts[4], observed[4]);
const observedEnd = balance(starts[5], observed[5]);
assert.deepEqual(starts[4], [3761, 6210, 5843, 5810, 0, 0]);
assert.deepEqual(starts[5], [2576, 6210, 5397, 1102, 0, 0]);
assert.deepEqual(observedEnd, [2576, 6210, 5397, 0, 0, 0]);

// 分段随机流用于复核指定行动分支。选人、发动、伤害和退场均走引擎。
const second = { 木鹿大王: 2, 曹彰: 966, 黄盖: 531, 刘徽: 1, 曹操: 2, 吕蒙: 9 };
const rounds = { 3: 1, 4: 5, 5: 0 };
const actions = {
    3: { 木鹿大王: 1, 曹彰: 2, 黄盖: 7, 刘徽: 1, 吕蒙: 9 },
    4: { 曹彰: 90, 黄盖: 37, 刘徽: 1, 吕蒙: 9 },
    5: { 曹彰: 966 }
};
function inOrder(lines, patterns) {
    let i = -1;
    for (const pattern of patterns) {
        const next = lines.findIndex((line, index) => index > i && pattern.test(line));
        assert(next > i, '战报第 ' + (i + 1) + ' 行后缺少 ' + pattern);
        i = next;
    }
}
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false },
    appType: 'custom', optimizeDeps: { noDiscovery: true } });
try {
    async function verify(overrides) {
        const snapshots = {};
        const onStart = (round, all) => {
            snapshots[round] = all.filter(hero => hero.Arms > 0).flatMap(hero =>
                Object.values(hero.State.continuousDamage).filter(e => [1071, 1372].includes(e.skill?.id))
                    .map(e => ({ name: hero.Name, kind: e.kind, damage: e.damage, rate: e.rate,
                        remaining: hero.remainingActionTicks(e), expires: e.expiresRound })));
        };
        const { b, log, records } = await replayReport(vite, {
            second, alignStart: !!overrides, later: { starts: overrides, actions, rounds, onStart }
        });
        assert(b.Over);
        assert.equal(b.Round, 5);
        const result = {};
        for (const round of [3, 4, 5]) {
            const start = overrides?.[round] ?? b.endArms[round - 1];
            const end = b.endArms[round];
            const slice = rows => rows.slice(b.roundIndices[round], b.roundIndices[round + 1]);
            const lines = slice(log);
            const losses = [], modifiers = [], phases = [];
            for (const r of slice(records)) {
                if (r.heroRoundStart) phases.push(r.hero1.Name);
                const match = r.msg.match(/损失了?\s*(\d+)\s*兵力\((\d+)\)/);
                if (!match) continue;
                const victim = r.hero2 ?? r.hero1;
                losses.push([victim.Name, Number(match[1]), Number(match[2])]);
                modifiers.push(r.damageModifiers ?? null);
            }
            assert.deepEqual(balance(start, losses), end);
            assert.deepEqual(losses.map(row => row[0]), observed[round].map(row => row[0]));
            result[round] = { start, phases, losses, modifiers, end, lines };
        }
        const { 3: r3, 4: r4, 5: r5 } = result;
        assert.deepEqual(r3.phases, ['木鹿大王', '曹彰', '黄盖', '刘徽', '吕蒙']);
        assert.deepEqual(r4.phases, ['曹彰', '黄盖', '刘徽', '吕蒙']);
        inOrder(r3.lines, [
            /刘徽获得【磐阵善守】/, /黄盖获得【磐阵善守】/, /103%～160%/,
            /夔吼象踏.*吕蒙/, /木鹿大王受到【烈火焚舟】/, /木鹿大王.*燃烧效果消失/,
            /绝水遏敌.*46%/, /绝水遏敌.*未发动/, /木鹿大王对刘徽/, /刘徽.*磐阵.*策略攻击伤害降低效果消失/,
            /刘徽.*5\/5层/, /分兵对吕蒙/, /吕蒙.*4\/5层/, /曹彰.*白衣渡江.*怯战.*消失/,
            /曹彰行动开始/, /击势.*73%.*成功.*53.3%/, /击势.*73%.*成功.*44%/, /白衣渡江.*曹彰损失/,
            /曹彰.*白衣渡江.*策略攻击伤害效果消失/, /五兵之烈.*48%/, /五兵之烈.*未发动/,
            /汜水关.*33%/, /汜水关.*未发动/, /曹彰对吕蒙/, /吕蒙.*5\/5层/,
            /黄盖对木鹿大王/, /烈火焚舟.*发动率为100%/, /波动至160%/, /木鹿大王.*燃烧效果已施加.*持续2回合.*134/,
            /黄盖对木鹿大王/, /烈火焚舟.*发动率为100%/, /引发木鹿大王剩余2次/,
            /木鹿大王受到【烈火焚舟】/, /木鹿大王受到【烈火焚舟】.*兵力\(0\)/, /木鹿大王无法再战/,
            /波动至160%/, /曹彰.*焚烧效果已施加.*持续1回合.*144/, /曹彰士气降低10.*110.*增幅为6%/,
            /刘徽受到【汜水关】/, /叠加次数上限/, /刘徽对曹彰/, /河内世泽.*未发动/, /吕蒙对曹彰/,
            /先驱突击.*先手.*消失/, /疾行.*先手.*消失/, /降至35%/, /降至35%/
        ]);
        inOrder(r4.lines, [
            /吕蒙.*齐射.*消失/, /黄盖.*齐射.*消失/, /刘徽获得【磐阵善守】/, /吕蒙获得【磐阵善守】/, /114%～153%/,
            /击势.*无视防御效果消失/, /击势.*攻击伤害提高效果消失/, /曹彰行动开始/,
            /击势.*69%.*失败/, /击势.*69%.*成功.*44%/, /曹彰受到【烈火焚舟】/, /曹彰.*燃烧效果消失/,
            /五兵之烈.*46%/, /发动【五兵之烈】/, /额外目标.*63%.*成功.*目标数3/, /刘徽损失/,
            /黄盖.*磐阵善守.*100%/, /黄盖损失 0 /, /黄盖.*规避.*消失/,
            /吕蒙.*磐阵善守.*100%/, /吕蒙损失 0 /, /吕蒙.*规避.*消失/,
            /汜水关.*31%/, /汜水关.*未发动/, /曹彰对黄盖/, /先驱突击.*攻击属性.*消失/, /先驱突击.*连击.*消失/,
            /黄盖对曹彰/, /烈火焚舟.*发动率为100%/, /波动至147%/, /曹彰.*燃烧效果已施加.*持续2回合.*117/,
            /刘徽受到【汜水关】/, /汜水关.*动摇效果消失/, /刘徽对曹彰/, /河内世泽.*未发动/, /吕蒙对曹彰/, /降至23%/, /降至23%/
        ]);
        assert(!r4.lines.some(line => /黄盖获得【磐阵善守】/.test(line)));
        assert.equal(r4.lines.filter(line => /黄盖对曹彰发动普通攻击/.test(line)).length, 1);
        inOrder(r5.lines, [
            /刘徽.*磐阵善守.*消失/, /126%～145%/, /击势.*攻击伤害提高效果消失/, /曹彰行动开始/,
            /击势.*69%.*失败/, /击势.*69%.*失败/, /曹彰受到【烈火焚舟】/, /曹彰无法再战/
        ]);
        assert.equal(r5.lines.at(-1), '曹彰无法再战');
        assert.deepEqual(r5.phases, ['曹彰']);
        assert.equal(r5.losses[0][2], 0);
        assert(!r5.lines.some(line => /五兵之烈|汜水关|普通攻击/.test(line)));
        assert(!b.RedTeam.hero[0].State.continuousDamage['烈火焚舟燃烧']);
        assert.deepEqual(r3.modifiers.map(m => Math.trunc(m.total)), [22,146,-90,22,71,94,21,21,134,134,60,0,15]);
        assert.deepEqual(r4.modifiers.map(m => m && Math.trunc(m.total)), [144,-90,null,null,22,16,60,0,0]);
        assert.equal(Math.trunc(r5.modifiers[0].total), 117);
        assert.equal(r3.losses[9][1], r3.losses[8][2], '第二跳受剩余兵力限制');
        const shake = snapshots[3].find(e => e.kind === '动摇');
        assert.equal(shake.remaining, 2);
        assert.equal(snapshots[4].find(e => e.kind === '动摇').remaining, 1);
        assert.equal(shake.expires, 4);
        assert.equal(r3.losses[10][1], shake.damage);
        assert.equal(r4.losses[6][1], shake.damage);
        assert(!snapshots[5].some(e => e.kind === '动摇'));
        for (const [round, index, target, enhanced] of [[3,1,'木鹿大王',true], [4,0,'曹彰',true], [5,0,'曹彰',false]]) {
            const fire = snapshots[round].find(e => e.name === target && e.kind.startsWith('烈火焚舟'));
            assert.equal(fire.expires, enhanced ? round : round + 1);
            assert.equal(fire.remaining, enhanced ? 1 : 2);
            assert.ok(Math.abs(fire.rate - (enhanced ? 588.1176 : 340.026)) < 1e-8);
            const hit = result[round].losses[index];
            assert.equal(hit[1], Math.min(fire.damage, hit[1] + hit[2]), '自然跳使用挂火时保存的伤害');
        }
        return { overrides, snapshots, result, end: b.arms };
    }
    const aligned = await verify(starts);
    const fromThird = await verify({ 3: starts[3] });
    const continuous = await verify(null);
    const data = { names, second, rounds, actions, starts, observed, observedEnd, aligned, fromThird, continuous };
    if (process.argv.includes('--trace')) console.log(JSON.stringify(data, null, 2));
    else console.log('第3～5回合战报对齐验证通过，实测23笔。各分支结束兵力', {
        observedEnd, aligned: aligned.end, fromThird: fromThird.end, continuous: continuous.end
    });
} finally {
    await vite.close();
}
