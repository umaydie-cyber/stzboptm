import assert from 'node:assert/strict';

// 以 00bM20wy3L 的初始兵力与已展示的战法、特性为输入。未知加点受普通队预算限制。
// 先驱1、击势8、单骑8、一夫8、攻其2、汜水8是复核用推定等级，截图未直接展示等级。
// 汜水关按第二回合直伤 1318 推定，仅限本战报。
const team = (morale, heros) => ({ morale, heros, generalPlatformLevel: 10, zongheng: false,
    fourCampLevels: { swift: 10, iron: 10, strategy: 10, martial: 10 } });
export const blue = team(128, [
    {"id":1026,"level":46,"up":0,"arms":9600,"extraAttrsAlloc":{"atk":0,"def":0,"int":52,"spd":3},"bowType":"longbow","bowTraits":["terrain","scatter"],"equipskill":[1080,1017],"treasure":{"id":"xushibishou","lingdong":11,"podi":1,"forge":"tianzi","forgeValue":7},"heroTrait":"jingjinInt"},
    {"id":1009,"level":46,"up":0,"arms":10448,"extraAttrsAlloc":{"atk":0,"def":0,"int":80,"spd":10},"bowType":"deadly","bowTraits":["terrain","volley"],"equipskill":[1023,1054],"treasure":{"id":"chengying","xiaorui":6,"tianzi":6,"forge":"tianzi","forgeValue":7}},
    {"id":1027,"level":46,"up":0,"arms":10101,"extraAttrsAlloc":{"atk":0,"def":0,"int":60,"spd":30},"bowType":"deadly","bowTraits":["volley","direct"],"equipskill":[1072,1005],"treasure":{"id":"yuanrong","xianzhen":6,"wuwei":6,"forge":"xuanfeng","forgeValue":20},"skillLevels":{"1005":1}}
]);
export const red = team(120, [
    {"id":1015,"level":40,"up":0,"arms":9000,"extraAttrsAlloc":{"atk":57,"def":0,"int":0,"spd":0},"cavalryType":"light","cavalryTraits":["swift","rear"],"equipskill":[1085,1372],"treasure":{"id":"tongsu","xiaorui":6,"kangli":6,"forge":"yingyong","forgeValue":9},"heroTrait":"angyangAtk","skillLevels":{"1085":8,"1372":8}},
    {"id":1050,"level":40,"up":0,"arms":9400,"extraAttrsAlloc":{"atk":0,"def":0,"int":0,"spd":60},"cavalryType":"elephant","cavalryTraits":["swift","rear"],"equipskill":[1044,1047],"treasure":{"id":"bolang","anzhen":6,"jianren":6,"forge":"lingdong","forgeValue":12},"heroTrait":"jingjinSpd","skillLevels":{"1044":2}},
    {"id":1012,"level":40,"up":0,"arms":9200,"extraAttrsAlloc":{"atk":0,"def":40,"int":0,"spd":10},"cavalryType":"heavy","cavalryTraits":["surprise","guarded"],"equipskill":[1109,1089],"treasure":{"id":"dajiang","wengu":11,"qiangren":1,"forge":"lingdong","forgeValue":14},"skillLevels":{"1089":8,"1109":8}}
]);

export const seeds = { 木鹿大王: 2, 曹彰: 1, 黄盖: 117, 刘徽: 12, 曹操: 2, 吕蒙: 9 };
export const rescue = [8, 20, 1, 11, 2, 11, 8];
export const observedAfterOne = [9463, 10368, 7962, 9000, 9170, 370];

export async function replayReport(vite, { second, alignStart = false, thirdSeed = 0, opponent = red, later } = {}) {
    const load = name => vite.ssrLoadModule('/src/' + name + '.js');
    const { BattleManger } = await load('battle/battleManger');
    const { withBattleRuntime } = await load('battle/runtime');
    const { createRandom } = await load('ai/random');
    const { requireTeam } = await load('ai/teamValidator');
    requireTeam(blue);
    requireTeam(opponent);
    const stopAt = later ? null : second ? 3 : 2;
    const stop = Symbol('下一回合');
    let stream = createRandom(803096);
    const attacks = [];
    class ReportBattle extends BattleManger {
        startBattle() {
            const [liu, lu, huang] = this.BlueTeam.hero;
            const [zhang, mu, cao] = this.RedTeam.hero;
            const all = [liu, lu, huang, zhang, mu, cao];
            const panel = () => all.map(hero => [hero.Name, ...['atk','def','int','spd'].map(k => hero.Attrs[k])]);
            this.original = panel();
            // 未知进阶或额外属性不写入普通构筑。仅隔离本场战报里的施法前读数及对应基数。
            // 吕蒙与黄盖基数由 (战前面板 - 可见固定值) / (1 + 可见百分比) 反推。
            lu.Attrs.int = 360.6;
            lu.BaseAttrs.int = (360.6 - 63) / 1.15;
            huang.Attrs.int = 268.1;
            huang.BaseAttrs.int = (268.1 - 38) / 1.08;
            cao.Attrs.atk = 186.3;
            cao.Attrs.int = 240.5;
            const command = lu.callCommandSkill.bind(lu);
            lu.callCommandSkill = () => {
                const luDraw = createRandom(808);
                return withBattleRuntime(() => { stream(); return luDraw(); }, null, command);
            };
            const round = this.Record.pushRoundRecord.bind(this.Record);
            this.roundIndices = {};
            this.endArms = {};
            this.Record.pushRoundRecord = title => {
                this.roundIndices[this.Round] = this.Record.Records.length;
                if (this.Round > 1) this.endArms[this.Round - 1] = all.map(hero => hero.Arms);
                if (this.Round === 2) {
                    this.roundOneArms = all.map(hero => hero.Arms);
                    this.roundTwoIndex = this.Record.Records.length;
                    // 隔离上一回合的兵损误差。持续伤害、施法快照和状态沿用实际引擎结算。
                    if (alignStart) all.forEach((hero, index) => { hero.Arms = observedAfterOne[index]; });
                    stream = createRandom(0);
                }
                if (this.Round === 3) stream = createRandom(thirdSeed);
                if (later && this.Round >= 3) {
                    // 只校准回合起始兵力。保留上回合的伤害快照、士气、速度与控制。
                    const start = later.starts?.[this.Round];
                    if (start) all.forEach((hero, index) => {
                        assert.equal(hero.Arms > 0, start[index] > 0, '不能通过校准兵力改变存亡');
                        hero.Arms = start[index];
                    });
                    if (later.rounds?.[this.Round] != null) stream = createRandom(later.rounds[this.Round]);
                    later.onStart?.(this.Round, all);
                }
                round(title);
            };
            const begin = this.Record.pushHeroRoundStart.bind(this.Record);
            this.Record.pushHeroRoundStart = hero => {
                if (!attacks.length) this.startPanel = panel();
                const actions = this.Round === 1 ? seeds : this.Round === 2 ? second : later?.actions[this.Round];
                if (actions?.[hero.Name] != null) stream = createRandom(actions[hero.Name]);
                attacks.push(hero.Name);
                begin(hero);
            };
            const sort = this.sortBattleHerosBySpd.bind(this);
            this.sortBattleHerosBySpd = () => {
                sort();
                if (this.Round === stopAt) throw stop;
            };
            // 独立指定每次单骑选人的随机流，保留实际受伤、次数、冲突、规避及反击判定。
            const choose = cao.getTarget.bind(cao);
            const choices = this.choices = [];
            let nextRescue;
            cao.getTarget = (...args) => {
                if (this.Round !== 1 || args[0] !== 5 || args[1] !== 1) return choose(...args);
                if (args[2] === 2) nextRescue = createRandom(rescue[choices.length / 2]);
                const result = withBattleRuntime(nextRescue, null, () => choose(...args));
                choices.push(result[0].Name);
                return result;
            };
            try { super.startBattle(); if (!later) assert.fail('未到达预期回合'); }
            catch (error) { if (error !== stop) throw error; }
            this.arms = all.map(hero => hero.Arms);
            if (later) this.endArms[this.Round] = this.arms;
        }
        exitBattle() {}
    }
    const b = withBattleRuntime(() => stream(), null, () => new ReportBattle({ blue, red: opponent }, { strictErrors: true }));
    const records = b.Record.Records;
    const log = records.map(r => [r.hero1?.Name, r.predicate, r.hero2?.Name, r.msg].join(''));
    return { b, records, log, attacks };
}
