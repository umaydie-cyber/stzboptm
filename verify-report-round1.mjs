import assert from 'node:assert/strict';
import { createServer } from 'vite';

import { blue, red, seeds, rescue, replayReport, observedAfterOne } from './scripts/verify/reportReplay.mjs';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' });
try {
    const load = name => vite.ssrLoadModule('/src/' + name + '.js');
    const { validateTeam } = await load('ai/teamValidator');
    const { parseHeroPool, serializeHeroPool, validateBuild } = await load('buildPresets');
    assert.equal(validateBuild(blue).heros[0].heroTrait, 'jingjinInt');
    const pool = parseHeroPool(serializeHeroPool({ 1026: { config: blue.heros[0], enabled: true } }));
    assert.equal(pool[1026].config.heroTrait, 'jingjinInt');
    const bad = structuredClone(red);
    bad.heros[0].heroTrait = 'unknown';
    assert(!validateTeam(bad).valid);
    const { b, records, log, attacks } = await replayReport(vite);
    const count = re => log.filter(line => re.test(line)).length;
    function inOrder(...patterns) {
        let last = -1;
        for (const re of patterns) {
            const current = log.findIndex((line, i) => i > last && re.test(line));
            assert(current > last, `战报中找不到预期的下一项 ${re}，前一项为 ${log[last]}`);
            last = current;
        }
    }
    assert.deepEqual(attacks, ['木鹿大王', '曹彰', '黄盖', '刘徽', '曹操', '吕蒙']);
    assert.deepEqual(b.original[0], ['刘徽', 109.69, 201.18, 312.77, 153.86]);
    assert.equal(b.original[4][4], 270.81);
    // 战报的面板和扣减独立显示到 0.1。验证 12 个最终属性，包含先驱的 +15。
    const expected = [[92,165.8,258.3,132.2], [190.8,232.2,303.1,128.8], [196.2,207.7,220.8,133.9]];
    expected.forEach((row, i) => row.forEach((value, j) => {
        const actual = b.startPanel[i][j+1];
        assert(Math.abs(actual - value) < 0.06, `${b.startPanel[i][0]} 第${j+1}项为${actual}，预期约${value}`);
    }));
    assert.equal(b.BlueTeam.hero[0].Storage.lianweiQiongji, undefined);
    assert.equal(count(/吕蒙的【敛微穷极】策略伤害率波动至108%/), 2);
    assert.equal(count(/黄盖的【敛微穷极】策略伤害率波动至136%/), 5);
    assert.equal(count(/波动范围收敛至91%～168%/), 2);
    assert.equal(count(/策略伤害加成降至59%/), 2);
    assert.equal(count(/曹操的【白衣渡江】怯战/), 0);
    assert.equal(count(/白衣渡江】已对.*施加第3回合/), 2);
    assert.equal(count(/已对曹操施加第3回合策略攻击，伤害合计提高128%/), 1);
    assert.equal(count(/已对曹彰施加第3回合策略攻击，伤害合计提高71%/), 1);
    assert.equal(count(/军机营】洞察效果消失了/), 2);
    inOrder(/准备回合/, /徐氏匕首·天资.*300.51/, /精进·谋.*312.77/,
        /黄盖发动【势无虚动】/, /木鹿大王发动【夔吼象踏】/, /曹彰发动【击势】/, /发动【魏武之世】/,
        /一夫当关.*降低128%/, /曹彰已存在【大将·护主】/, /发动【先驱突击】/,
        /发动【敛微穷极】.*71%.*177%/, /曹彰的【白衣渡江】怯战/, /曹操的【反计之策】犹豫/,
        /第1回合/, /木鹿大王的分兵对黄盖/, /木鹿大王的分兵对刘徽/,
        /击势.*53.3%/, /击势.*44%/, /曹彰.*洞察免疫控制（怯战）/, /曹彰对黄盖发动普通攻击/);
    const hit = records.find(r => r.hero1?.Name === '黄盖' && r.damageModifiers?.total === 76);
    assert(hit?.msg.includes('1140'));
    assert(hit.damageModifiers.entries.some(e => e.name === '昂扬·攻' && e.value === 5));
    assert.equal(count(/黄盖的【烈火焚舟】发动率为100%/), 2);
    assert.equal(count(/黄盖的【烈火焚舟】第一段伤害率340\.026%/), 1);
    assert.equal(count(/黄盖的【烈火焚舟】第二段伤害率588\.1176%/), 2);
    assert.equal(count(/黄盖【势无虚动】本次【烈火焚舟】追击伤害提高40%/), 3);
    assert.equal(count(/曹操执行【单骑救主】效果/), 7);
    assert.equal(count(/曹操的【重骑兵】.*发动反击/), 3);
    assert.deepEqual(b.choices, ['曹操','吕蒙','曹彰','吕蒙','木鹿大王','刘徽','木鹿大王','吕蒙',
        '曹彰','刘徽','木鹿大王','吕蒙','曹操','吕蒙']);
    inOrder(/黄盖对曹操发动普通攻击/, /单骑救主.*第1\/7/, /重骑兵.*发动反击/,
        /元戎·迸发.*曹操（原目标）/, /剩余2次燃烧伤害/, /单骑救主.*第3\/7/,
        /黄盖对曹操发动普通攻击/, /单骑救主.*99%/, /单骑救主.*规避了本次伤害/,
        /剩余1次燃烧伤害/, /单骑救主.*第4\/7/, /刘徽对曹操发动普通攻击/,
        /单骑救主.*第5\/7/, /重骑兵.*发动反击/, /反计之策.*曹操陷入犹豫/,
        /曹操受到【烈火焚舟】/, /单骑救主.*第6\/7/, /曹操陷入犹豫无法发动战法/,
        /曹操对黄盖发动普通攻击/, /吕蒙对曹操发动普通攻击/, /单骑救主.*第7\/7/, /重骑兵.*发动反击/);
    const burn = records.filter(r => r.hero1?.Name === '曹操' && /受到【烈火焚舟】.*损失/.test(r.msg));
    assert.deepEqual(burn.map(r => r.damageModifiers.total), [140, 140, 120, 140]);
    assert.equal(count(/木鹿大王烈火焚舟焚烧.*提高(136|156)%/), 2);
    assert.equal(count(/木鹿大王受到【烈火焚舟】/), 0);
    assert.deepEqual(b.RedTeam.hero.map(h => h.Morale), [120, 100, 100]);
    assert.equal(b.BlueTeam.hero[2].Storage.panzhenProtection.round, 2);
    assert.equal(b.BlueTeam.hero[0].Storage.panzhenEvasion.round, 2);
    // 两段倍率按有效谋略核对，另外报告模拟与实测的绝对兵损差额。
    const ticks = burn.map(r => Number(r.msg.match(/损失 (\d+)/)[1]));
    const total = ticks.reduce((sum, loss) => sum + loss, 0);
    const result = { order: attacks, ticks, total, observedBurn: 8169, burnGap: 8169-total,
        arms: b.arms, observedArms: observedAfterOne };
    if (process.argv.includes('--trace')) {
        console.log(JSON.stringify({ ...result, config: {blue,red}, original: b.original, startPanel: b.startPanel,
            seeds: { setup: 803096, luCommand: 808, actions: seeds, rescue, round2: 0 }, log }, null, 2));
    } else {
        console.log('准备及首回合时序、选人、状态与增减伤验证通过', result);
    }
} finally {
    await vite.close();
}
