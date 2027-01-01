import { random, debug } from './runtime';
import { availableReduction, reductionApplies } from './damageReduction';
/**
 * 技能配置
 * 
 * Name: 名称
 * Desc: 描述
 * Level: 战法评级
 * Type: 类型 1=指挥 2=主动 3=追击 4=被动
 * Target: 目标数量 示例值 1=1目标 [2,3]=2-3目标
 * TargetType: 目标类型 self=自身 enemy=敌军 friend=友军(除了自己) 当类型为self时 数量强制为1
 * Limit: 距离 追击战法距离填写0,实际距离按武将攻击距离计算
 * Rate: 发动率 %
 * Study: 是否可学习
 */

import { clacAttackDamage, getRandomBool, calcRecover, calcRecoverAtRate, calcDefenseRecover, getRandomInt, clacSkillAdditionRate, clacInteDamage, clacInte2Damage, moraleRateModifier, LARGE_DAMAGE_REDUCTION } from "./battleCalcFunc"
import { keepTwoDecimal, makeSkillTag } from "../uilts";
import { BattleHero, pickRandomTargets } from "./battleHero";

const DINGZUO_DOUBLING_INT = 100;
const WEIZHEN_DAMAGE_DOUBLING_SPEED = 400;
const commandRecipients = (heroes, skill, source) => heroes.filter(hero => !hero.blocksCommandEffect(skill, source));
const effectTargets = (hero, range, count, type, skill) => commandRecipients(hero.getTarget(range, count, type), skill, hero);

// 指挥阶段已选定目标。军机营只挡白衣第一回合的怯战，不吞掉第二回合的剩余时长。
function prepareFirstActionControl(target, source, skill, event, control, rounds, chance = null) {
    const label = control === 'attackLimit' ? '怯战' : '犹豫';
    const { Manger: manager } = target;
    const tag = target.addHook(event, skill.name + label + '预备', () => {
        if (manager.Round < 1) return;
        const keepForSecondRound = skill.id === 1021 && manager.Round === 1 &&
            target.Storage.strategyCampInsight && !target.State.attackLimit.rounds;
        if (!keepForSecondRound) target.clearHook(event, tag);
        const remaining = rounds - manager.Round + 1;
        if (remaining <= 0 || target.Arms <= 0) return;
        if (chance != null) {
            const rate = Math.min(100, source.getRealSkillRate(chance));
            manager.Record.pushRecord(target, `的【${skill.name}】${label}(预备)当前生效几率为${rate}%`, 1);
            if (rate < 100 && !getRandomBool(rate)) return;
        }
        const applied = target.applyControl(control, remaining, skill, source);
        if (applied) manager.Record.pushActionRecord(source, target, `的【${skill.name}】使`, `陷入${label}${applied.rounds}回合`, 1);
    }, skill, source, 'debuff');
    if (tag) manager.Record.pushRecord(target, `的【${skill.name}】${label}(预备)效果已施加`, 1);
}

function lowestEnemy(self, range, value) {
    const enemies = self.getTarget(range, Infinity);
    const min = Math.min(...enemies.map(value));
    return pickRandomTargets(enemies.filter(enemy => value(enemy) === min), 1)[0];
}

// 魏武之世与明其虚实在指挥阶段逐目标判定。明其先施加时，从首回合起只叠加自身的降谋。
function claimCommandIntReduction(source, target, skill) {
    if (target.hasStoredConflict('谋略降低', skill, source, target.Storage.commandIntReduction)) return false;
    target.Storage.commandIntReduction = { skill, source };
    return true;
}

function applyCommandRest(source, target, skill, timing, recover) {
    const existing = target.Storage.commandRest;
    if (existing) {
        source.Manger.Record.pushActionRecord(source, target, `的【${skill.name}】对`, `的休整与【${existing.name}】冲突`, 1);
        return;
    }
    const cleanup = () => { delete target.Storage.commandRest; };
    const hook = target.addHook(timing, skill.name, recover, skill, source, 'buff', true, cleanup);
    if (hook) target.Storage.commandRest = skill;
}
export const ZHENJI_CUIFENG_IDS = new Set([1132, 1133, 1134, 1135, 1136]);
export const isZhenjiCuifengSkill = id => ZHENJI_CUIFENG_IDS.has(Number(id));
export const hasZhenjiCuifengConflict = build =>
    (build?.heros || []).reduce((count, hero) =>
        count + (hero.equipskill || []).filter(isZhenjiCuifengSkill).length, 0) > 1;
export const canEquipZhenjiCuifengSkill = (build, heroIndex, slotIndex, skillId) =>
    !isZhenjiCuifengSkill(skillId) || !(build?.heros || []).some((hero, index) =>
        (hero.equipskill || []).some((id, slot) =>
            (index !== heroIndex || slot !== slotIndex) && isZhenjiCuifengSkill(id)));

function startZhenjiCommand(self, skill) {
    const active = self.Manger.zhenjiCuiFengActive ||= {};
    if (active[self.BattleCamp]) {
        self.Manger.Record.pushRecord(self, `【${skill.name}】与已生效的【${active[self.BattleCamp]}】冲突`, 1);
        return false;
    }
    active[self.BattleCamp] = skill.name;
    self.Manger.Record.pushRecord(self, `发动【${skill.name}】`);
    return true;
}

function applyZhenjiSplitEachRound(target, skill, source, chance, damageRate) {
    target.addHook('回合开始时', `${skill.name}分兵`, () => {
        const round = source.Manger.Round;
        if (round < 1 || round > 3 || target.Arms <= 0) return;
        if (getRandomBool(chance)) target.applySplitAttack(damageRate, 1, skill, source);
    }, skill, source);
}

function createTaoyuanSkill(id, awakened = false) {
    const fixedLevel = awakened ? 15 : undefined;
    // 1 到 10 级共 9 个间隔，觉醒沿用同一刻度，不提前舍入每级增量。
    const scaleAt = level => 1 + (level - 1) / 9;
    const displayRate = base => awakened
        ? (base * scaleAt(fixedLevel)).toFixed(2) + '%'
        : base.toFixed(1) + '%→' + (base * 2).toFixed(1) + '%';
    return {
        id, name: awakened ? '桃园结义觉' : '桃园结义', awakened, fixedLevel,
        desc: `${awakened ? '觉醒（15级）：' : ''}前4回合，每回合为我军兵力最低的单体恢复兵力（恢复率${displayRate(92.5)}，受谋略影响）。第5回合起，每回合对距离4内兵力最低的敌军单体发动一次策略攻击（伤害率${displayRate(70)}，受谋略影响）。若我军3名武将阵营相同，第5回合起，前锋、中军交替援护友军群体。`,
        level: 'S', type: 1, target: 1, target_type: 'team', limit: 3, rate: '--', study: true, armies: [1, 2, 3],
        callskill(self) {
            const skillLevel = fixedLevel ?? this.battleLevel ?? 10;
            const scale = scaleAt(skillLevel);
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            const sameCamp = team.length === 3 && team.every(hero => hero.Camp === self.Camp);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.addHook('回合开始时', this.name, () => {
                const round = self.Manger.Round;
                if (round <= 4) {
                    const ally = self.getTarget(this.limit, Infinity, 2)
                        .filter(target => !target.blocksCommandEffect(this, self))
                        .sort((a, b) => a.Arms - b.Arms)[0];
                    if (!ally) return;
                    const rate = clacSkillAdditionRate(92.5 * scale, 0.5 * scale, self.Attrs.int, keepTwoDecimal);
                    self.Manger.Record.pushActionRecord(self, ally, `的【${this.name}】为`, `恢复兵力（恢复率${rate.toFixed(awakened ? 2 : 1)}%）`, 1);
                    ally.revocer(calcRecoverAtRate(self.Arms, rate), self, this.name);
                    return;
                }
                if (sameCamp) {
                    const position = round % 2 ? '前锋' : '中军';
                    const guard = team.find(hero => hero.Posname === position);
                    if (guard?.Arms > 0 && !guard.blocksCommandEffect(this, self)) {
                        guard.Storage.taoyuanGuard = { round, skill: this, source: self };
                        self.Manger.Record.pushRecord(guard, `受【${this.name}】影响，本回合援护友军群体`, 1);
                    }
                }
                const enemy = self.getTarget(4, Infinity)
                    .filter(target => !target.blocksCommandEffect(this, self))
                    .sort((a, b) => a.Arms - b.Arms)[0];
                if (!enemy) return;
                const rate = clacSkillAdditionRate(70 * scale, 0.3 * scale, self.Attrs.int, keepTwoDecimal);
                self.Manger.Record.pushActionRecord(self, enemy, `的【${this.name}】对`, `发动策略攻击（伤害率${rate.toFixed(awakened ? 2 : 1)}%）`, 1);
                enemy.beHurt(self, { type: 2, rate }, this);
            }, this, self);
        }
    };
}

function createQiqinSkill(id, name, effectLevel, awakened = false) {
    const levelProgress = (effectLevel - 1) / 9;
    const defenseRate = keepTwoDecimal(25 + (50 - 25) * levelProgress);
    const finalRate = keepTwoDecimal(50 + (100 - 50) * levelProgress);
    return {
        id, name, awakened, defenseRate, finalRate,
        level: "S", type: 1, target: [2, 3], target_type: "team", limit: 5, rate: "--", study: true,
        desc: `正式回合后，我军群体受到的前7次伤害或控制，每次有${defenseRate}%基础几率规避或抵御；7次结束后，下回合开始时以${finalRate}%基础几率使累计伤害最高的敌军本回合造成所有伤害大幅降低（概率受施加者士气影响）`,
        callskill(self) {
            const allies = effectTargets(self, this.limit, getRandomInt(...this.target), 2, this);
            const effect = { source: self, skill: this, count: 0, completed: false };
            for (const ally of allies) ally.Storage.qiqinQizong = effect;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，保护${allies.map(ally => ally.Name).join('、')}，共享前7次伤害或控制判定`);
        }
    };
}

function createDangyangSkill(id, name, rate, damageBonus, awakened = false) {
    return {
        id, name, rate, awakened, level: 'S', type: 2, target: 1, target_type: 'enemy', limit: 4, study: true, ready: true,
        desc: `准备1回合，使敌军单体混乱1～2回合。对敌军群体施加犹豫预备和怯战预备，分别在1、2回合后生效，各持续1回合。张飞发动时，自身造成的主动战法伤害提高${damageBonus}%，持续3回合。`,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const applyControl = (target, state, label, rounds) => {
                if (!target.applyControl(state, rounds, this, self)) return;
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `陷入${label}${rounds}回合`, 1);
            };
            return self.addReadySkill(this, 1, () => {
                const [confused] = self.getTarget(this.limit, 1);
                if (confused) applyControl(confused, 'confusion', '混乱', getRandomInt(1, 2));
                for (const target of self.getTarget(this.limit, 2)) {
                    const pending = target.Storage.dangyangPending ??= {};
                    const startRound = manager.Round + Number(target.LastActionRound === manager.Round);
                    for (const [state, label, delay] of [['activeLimit', '犹豫', 1], ['attackLimit', '怯战', 2]]) {
                        if (pending[state]) {
                            target.recordEffectConflict(label + '预备', { skill: this, hero: self }, target.getHookObj('行动前')[pending[state]]);
                            continue;
                        }
                        const cleanup = () => { delete pending[state]; };
                        pending[state] = target.addHook('行动前', `${label}预备`, () => {
                            if (manager.Round < startRound + delay) return;
                            target.clearHook('行动前', pending[state]);
                            cleanup();
                            applyControl(target, state, label, 1);
                        }, this, self, 'debuff', true, cleanup);
                        manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `进入${label}预备状态`, 1);
                    }
                }
                if (self.Name !== '张飞') return;
                self.addState('activeDamageAdd', damageBonus, 3, this, self);
            });
        }
    };
}

function createWeizhenSkill(id, name, damageRate, baseBonus, awakened = false) {
    return {
        id, name, awakened, level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 30, study: true,
        desc: `使敌军群体陷入动摇，发动或受到普通攻击后产生逃兵（伤害率${damageRate}%），每名目标最多触发2次。使其受到的攻击伤害提高${baseBonus}%（受速度属性影响）。两种效果均持续2回合且无法被移除。张辽发动时，动摇伤害无视规避`,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            const expiresRound = manager.Round + 2;
            const value = baseBonus * (1 + (self.Attrs.spd - 80) / WEIZHEN_DAMAGE_DOUBLING_SPEED);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const enemy of self.getTarget(this.limit, this.target)) {
                enemy.tryChengyuDebuff('special', self);
                if (!enemy.tryQiqinDefense('控制', self)) {
                    // 先确定动摇伤害，再施加本次受到攻击伤害提高效果。
                    const info = { type: 3, rate: damageRate, kind: '动摇', ignoreEvasion: self.Name === '张辽' };
                    const damage = clacAttackDamage(self, enemy, info, this);
                    const previous = enemy.Storage.weizhenShaken;
                    if (!previous?.remaining || previous.expiresRound <= manager.Round || damage >= previous.damage) {
                        enemy.Storage.weizhenShaken = { source: self, skill: this, info, damage, expiresRound, remaining: 2 };
                        manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, '陷入动摇，持续2回合，最多触发2次', 1);
                    }
                }
                const bonus = enemy.addState('beAttackDamageAdd', value, 2, this, self);
                if (bonus) bonus.unclearable = true;
            }
            return true;
        }
    };
}

function createDingzuoSkill(id, name, rate, baseRecovery, baseDamageBonus, awakened = false) {
    const recoveryGrowth = baseRecovery / DINGZUO_DOUBLING_INT;
    const bonusGrowth = baseDamageBonus / DINGZUO_DOUBLING_INT;
    return {
        id, name, rate, awakened, level: 'A', type: 2, target: 2, target_type: 'team', limit: 2, study: true,
        desc: `恢复我军群体兵力（恢复率${baseRecovery.toFixed(1)}%，受谋略属性影响），并使其休整1回合，每回合恢复兵力（恢复率${baseRecovery.toFixed(1)}%，受谋略属性影响）；同时使其攻击与策略攻击伤害提高${baseDamageBonus.toFixed(1)}%（受谋略属性影响），持续2回合。若我军3名武将兵种相同，休整改为立即恢复`,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            const sameArmy = team.length === 3 && team.every(ally => ally.BisicArm === team[0].BisicArm);
            const intelligence = self.Attrs.int;
            const damageBonus = clacSkillAdditionRate(baseDamageBonus, bonusGrowth, intelligence, awakened ? keepTwoDecimal : Math.round);
            const recovery = awakened
                ? calcRecoverAtRate(self.Arms, Math.max(0, baseRecovery + recoveryGrowth * (intelligence - 80)))
                : calcRecover(self, baseRecovery, recoveryGrowth, 2);

            for (const ally of self.getRecoveryTargets(this.limit, this.target)) {
                ally.revocer(recovery, self, this.name);
                ally.addState('attackDamageAdd', damageBonus, 2, this, self);
                ally.addState('inteDamageAdd', damageBonus, 2, this, self);
                if (sameArmy) {
                    ally.revocer(recovery, self, this.name);
                } else {
                    ally.Storage.dingzuoRestId = (ally.Storage.dingzuoRestId || 0) + 1;
                    const nextRound = self.Manger.Round + 1;
                    const tag = ally.addHook('回合开始时', `鼎足江东休整${ally.Storage.dingzuoRestId}`, () => {
                        if (ally.Manger.Round < nextRound) return;
                        ally.revocer(recovery, self, this.name);
                        ally.clearHook('回合开始时', tag);
                    }, this, self);
                }
            }
            return true;
        }
    };
}

function applyDoubleAttackPreparation(target, skill) {
    const current = target.Storage.doubleAttackPreparation;
    if (current) {
        target.Manger.Record.pushRecord(target, `已有【${current}】的连击预备，【${skill.name}】的连击预备冲突`, 1);
        return false;
    }
    target.Storage.doubleAttackPreparation = skill.name;
    target.Manger.Record.pushRecord(target, `的【${skill.name}】连击(预备)效果已施加`, 1);
    return true;
}

function applyNoRecover(target, until, source, skill) {
    if (typeof target.applyNoRecoverUntil === 'function') return target.applyNoRecoverUntil(until, source, skill);
    target.State.noRecoverUntil = Math.max(target.State.noRecoverUntil || 0, until);
    return true;
}

function payTroopCost(hero, skill) {
    const loss = Math.floor(hero.Arms * 0.03);
    if (!loss) return;
    hero.Arms -= loss;
    hero.Manger.Record.pushRecord(hero, `因【${skill.name}】损失自身兵力${loss}（剩余${hero.Arms}）`, 1);
}

function reduceAttributesTemporarily(target, source, skill, values, rounds) {
    target.tryChengyuDebuff?.('special', source);
    changeAttributesTemporarily(target, source, skill, values, rounds, 'debuff');
}

function changeAttributesTemporarily(target, source, skill, values, rounds, type, refresh = false) {
    const expiresRound = target.Manger.Round + rounds;
    target.Storage.attributeReductionId = (target.Storage.attributeReductionId || 0) + 1;
    const hookName = `${skill.name}属性恢复${target.Storage.attributeReductionId}`;
    let restored = false;
    const restore = type === 'buff' ? target.applyAttributeIncrease(skill, values, { refresh }) : () => {
        if (restored) return;
        restored = true;
        for (const [attribute, amount] of Object.entries(values)) target.Attrs[attribute] += amount;
    };
    if (!restore) return;
    if (type === 'debuff') {
        for (const [attribute, amount] of Object.entries(values)) {
            target.applyAttributeDelta(attribute, -amount, { exact: true });
        }
    }
    const tag = target.addHook('回合开始时', hookName, () => {
        if (target.Manger.Round < expiresRound) return;
        restore();
        target.clearHook('回合开始时', tag);
    }, skill, source, type, true, restore);
    return true;
}

const huozhi = {
    name: '火辎', rate: 50, base: 75, firstLevelBase: 37.5, grow: 0.75, fixedGrowth: true,
    targets: 2, effect: 'burn', ready: true,
    desc: '准备1回合，对距离4内最多2名敌军发动策略攻击，并使其燃烧1回合。两段伤害率均为54.2%（5级）或75.0%（10级），受谋略影响。'
};

const kuidi = {
    name: '溃堤', rate: 45, base: 79.8, firstLevelBase: 39.9, grow: 0.785, fixedGrowth: true,
    targets: 2, effect: 'attackDown',
    desc: '对距离3内最多2名敌军发动策略攻击，并使其攻击降低2回合。5级基础伤害率57.6%、基础降攻7.2点，10级为79.8%和10.0点，均受谋略影响。'
};

const duquan = {
    name: '毒泉', rate: 50, base: 85, firstLevelBase: 42.5, grow: 0.875, fixedGrowth: true,
    targets: 2, effect: 'panic', ready: true,
    desc: '准备1回合，使距离5内最多2名敌军陷入恐慌2回合。每回合损失兵力，基础伤害率61.4%（5级）或85.0%（10级），受谋略影响。'
};

const STRATEGY_ACTIVE_SKILLS = [
    { id: 1055, name: '迷阵', rate: 35, base: 155, firstLevelBase: 77.5, grow: 1.5, targets: 1, effect: 'rage', desc: '对距离4内的1名敌军发动策略攻击（5级基础伤害率111.9%，10级155.0%，受谋略影响），并使其暴走1回合。' },
    { ...kuidi, id: 1056 },
    { id: 1057, name: '夹攻', rate: 45, base: 89.6, grow: 0.945, targets: 2, desc: '对敌军群体发动策略攻击（伤害率89.6%，受谋略属性影响）' },
    { id: 1058, name: '伐谋', rate: 40, base: 209, firstLevelBase: 104.5, grow: 2.175, targets: 1, effect: 'attackIntelDown', desc: '对距离3内的1名敌军发动策略攻击，使其攻击和谋略降低2回合。基础伤害率和降幅分别为150.9%和32.5点（5级）、174.2%和37.5点（7级）、209.0%和45.0点（10级），均受谋略影响。' },
    { id: 1059, name: '雀伏', rate: 45, base: 165, grow: 1.75, targets: 1, desc: '对敌军单体发动策略攻击（伤害率165.0%，受谋略属性影响）' },
    { ...huozhi, id: 1060 },
    { ...duquan, id: 1061 },
    { id: 1218, name: '雀伏', rate: 45, base: 165, firstLevelBase: 82.5, grow: 165 / 150, targets: 1, level: 'C', study: false, desc: '基础发动率45%。对距离4内的1名敌军发动策略攻击。5级基础伤害率119.2%，以80点谋略为基准，每额外150点谋略增加一个基础伤害率。' },
    { id: 1226, name: '伏兵', rate: 45, base: 105.2, firstLevelBase: 52.6, grow: 105.2 / 150, targets: 1, level: 'C', study: false, desc: '对距离4内的1名敌军发动策略攻击。5级基础伤害率76.0%，以80点谋略为基准，每额外150点谋略增加一个基础伤害率。' },
    { ...huozhi, id: 1229, level: 'C', study: false },
    { ...kuidi, id: 1230, level: 'C', study: false },
    { ...duquan, id: 1231, level: 'C', study: false },
    {
        id: 1273, name: '焰焚箕轸', level: 'A', rate: 50, limit: 4, targets: [2, 3],
        base: 119, firstLevelBase: 59.5, grow: 119 / 150, effect: 'burn', ready: true, study: true,
        desc: '准备1回合，对距离4内随机2至3名敌军发动策略攻击，并使其燃烧1回合。两段基础伤害率均为59.5%（1级）、99.2%（7级）或119.0%（10级），受谋略影响。'
    },
    {
        id: 1274, name: '水淹七军', level: 'B', rate: 50, limit: 3, targets: 2,
        base: 205, firstLevelBase: 102.5, grow: 205 / 150, effect: 'attackDown', ready: true, study: true,
        desc: '准备1回合，对距离3内最多2名敌军发动策略攻击，并使其攻击降低2回合。基础伤害率和降幅分别为102.5%和5.0点（1级）、170.8%和8.3点（7级）、205.0%和10.0点（10级），均受谋略影响。'
    },
    {
        id: 1280, name: '长社怒焰', level: 'C', rate: 45, limit: 4, targets: 2, armies: [3],
        base: 100.2, firstLevelBase: 50.1, grow: 100.2 / 150, roundDamage: keepTwoDecimal, effect: 'burn', study: false,
        desc: '对距离4内最多2名敌军发动策略攻击，并使其燃烧1回合。两段基础伤害率均为50.1%（1级）、83.5%（7级）或100.2%（10级），受谋略影响。'
    },
    {
        id: 1349, name: '风声鹤唳', level: 'A', rate: 40, limit: 5, targets: [2, 3],
        base: 130, firstLevelBase: 65, grow: 130 / 150, roundDamage: keepTwoDecimal,
        effect: 'panic', strategyVulnerability: 6, ready: true, study: true,
        desc: '准备1回合，使距离5内2至3名敌军陷入恐慌，每回合伤害率65%至130%，受到策略攻击伤害提高6%至12%，均受谋略影响，持续2回合。'
    },
    {
        id: 1292, name: '楚歌四起', level: 'A', rate: 50, limit: 5, targets: [2, 3],
        base: 127, firstLevelBase: 63.5, grow: 127 / 150, roundDamage: keepTwoDecimal, effect: 'panic', ready: true, study: true,
        desc: '准备1回合，使距离5内随机2至3名敌军陷入恐慌2回合。每回合基础伤害率63.5%至127%，受谋略影响。'
    },
];

function createHeneiSkill(id, name, effectLevel, awakened = false) {
    const rate = keepTwoDecimal(25 + (35 - 25) * (effectLevel - 1) / 9);
    return {
        id, name, rate, awakened,
        desc: `随机发动落雷、迷阵、溃堤、夹攻中的一种，并再次随机发动伐谋、雀伏、火辎、毒泉中的一种。发动的战法有效距离为4，跳过准备回合${awakened ? '，子战法伤害率按15级计算' : '，效果与原战法同等级相同'}`,
        level: 'S', type: 2, target: [1, 2], target_type: 'enemy', limit: 4, study: true,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const group of [[1045, 1055, 1056, 1057], [1058, 1059, 1060, 1061]]) {
                if (self.Manger.Over || self.Arms <= 0) break;
                const id = group[getRandomInt(0, group.length - 1)];
                const derived = __SKILLS__.find(skill => skill.id === id);
                self.callSubSkill(this, awakened ? { ...derived, damageLevel: effectLevel } : derived, 4);
            }
            return true;
        }
    };
}


export const BIRUI_ZHIQI_ID = 1107;

export function skillSupportsArmy(skill, army) {
    return !skill?.armies || skill.armies.includes(army);
}

const tianzizhaoling = {
    id: 1177, name: '天子诏令',
    desc: '正式回合开始时随机标记距离5内的一名敌军。该敌军每层受到的伤害增加8%（1级）至16%（10级）。本回合每名我军首次造成主动战法伤害或发动普攻时，有50%至100%几率无视距离改为攻击标记目标。标记目标若在回合中实际受伤至少3次，回合末再加一层，并降低全部属性6至12点。增伤和降属性均受谋略影响，可叠加至战斗结束。',
    level: 'S', type: 1, target: 1, target_type: 'enemy', limit: 5, rate: '--', study: false, armies: [3],
    callskill(self) {
        const manager = self.Manger;
        const record = manager.Record;
        const levelScale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
        record.pushRecord(self, '发动【天子诏令】');
        self.addHook('回合结算前', this.name, () => {
            if (self.Arms <= 0) return;
            const enemies = self.getTarget(this.limit, Infinity).filter(hero => hero.BattleCamp !== self.BattleCamp);
            if (!enemies.length) return;
            const target = enemies[getRandomInt(0, enemies.length - 1)];
            if (target.blocksCommandEffect(this, self)) return;

            const round = manager.Round;
            const strategyScale = Math.max(0, 1 + (self.Attrs.int - 80) * 0.005);
            const vulnerability = keepTwoDecimal(8 * levelScale * strategyScale);
            const reduction = keepTwoDecimal(6 * levelScale * strategyScale);
            const addLayer = () => {
                const total = keepTwoDecimal((target.Storage.tianzizhaolingDamageTaken || 0) + vulnerability);
                target.Storage.tianzizhaolingDamageTaken = total;
                record.pushActionRecord(self, target, '的【天子诏令】使',
                    '受到伤害提高' + vulnerability + '%（累计' + total + '%）', 1);
            };
            addLayer();

            for (const ally of commandRecipients(self.getTarget(Infinity, Infinity, 2), this)) {
                ally.Storage.tianzizhaolingAim = { target, round, chance: keepTwoDecimal(50 * levelScale) };
            }

            let hits = 0;
            const countTag = target.addHook('实际受伤后', this.name, () => { hits++; }, this, self, 'other');
            const endTag = target.addHook('回合结束时', this.name, () => {
                target.clearHook('实际受伤后', countTag);
                target.clearHook('回合结束时', endTag);
                if (hits < 3) return;
                addLayer();
                for (const attribute of Object.keys(target.Attrs)) {
                    target.applyAttributeDelta(attribute, -reduction);
                }
                record.pushActionRecord(self, target, '的【天子诏令】使',
                    '本回合受伤' + hits + '次，全属性下降' + reduction + '点', 1);
            }, this, self, 'other');
        }, this, self);
    }
};

const longSpearFormation = {
    name: '长兵方阵', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--',
    callskill(self) {
        const skillLevel = this.battleLevel ?? 10;
        const chance = Math.round((35 + (skillLevel - 1) * 40 / 9) * 10) / 10;
        self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
        for (const target of effectTargets(self, this.limit, this.target, 2, this)) {
            target.addHook('回合开始时', '长兵方阵分兵', () => {
                if (self.Manger.Round >= 1 && self.Manger.Round <= 3 && getRandomBool(chance)) {
                    target.applySplitAttack(60, 1, this, self);
                }
            }, this, self);
        }
    }
};

function createDamageReductionSkill(id, name, state, damageLabel) {
    return {
        id, name,
        desc: `基础发动率30%。使距离4内1至2名敌军造成的${damageLabel}降低，持续2回合。5级基础降幅10.8%，以80点谋略为基准，每额外150点谋略增加一个基础值。`,
        level: 'D', type: 2, target: [1, 2], target_type: 'enemy', limit: 4, rate: 30, study: false,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target));
            if (!targets.length) return false;
            const skillLevel = this.battleLevel ?? 10;
            const base = Math.round(7.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) target.addState(state, reduction, 2, this, self);
            return true;
        }
    };
}

function levelValue(level = 10, first, last = first * 2) {
    return Math.round((first + (last - first) * (level - 1) / 9) * 10) / 10;
}

// 战报、实际效果和面板共用同一刻度。固定值及随属性变化的效果不做整段缩放。
function scaledEffect(first, last, describe) {
    return {
        effectValue(level = this.battleLevel) { return levelValue(level, first, last); },
        describeEffect() { return describe(this.effectValue()); }
    };
}

function strategyBaseAtLevel(config, level) {
    if (level === 10 || (level < 10 && !config.firstLevelBase)) return config.base;
    const first = config.firstLevelBase ?? config.base / 2;
    if (level > 10) return keepTwoDecimal(first + (config.base - first) * (level - 1) / 9);
    return levelValue(level, first, config.base);
}

function strategyReductionAtLevel(effect, level) {
    return effect === 'attackDown' ? levelValue(level, 5) : 22.5 * (1 + (level - 1) / 9);
}

function huangtianAbsorption(level = 10, intelligence) {
    const scale = (1 + (level - 1) / 9) / 2;
    return keepTwoDecimal((26 + (intelligence - 80) * 0.2) * scale);
}

function intelligenceRecovery(self, base) {
    const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
    return calcRecoverAtRate(self.Arms, rate);
}

// 倍率以百分数传给伤害和恢复公式，等级同时缩放基础值和成长。
function liveIntelligenceRate(skill, self, base, growth, round = keepTwoDecimal) {
    const scale = (1 + ((skill.battleLevel ?? 10) - 1) / 9) / 2;
    return clacSkillAdditionRate(base * scale, growth * scale, self.Attrs.int, round);
}

function createSishuiSkill(id, awakened = false) {
    const fixedLevel = awakened ? 15 : undefined;
    const display = base => levelValue(fixedLevel, base).toFixed(1);
    return {
        id, name: awakened ? '汜水关觉' : '汜水关', awakened, fixedLevel,
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 30,
        study: true, armies: [1, 2, 3], causesAttackDamage: true,
        desc: `${awakened ? '觉醒（15级）' : ''}立即触发敌军单体由汜水关带来的剩余动摇效果，对其发动一次攻击（伤害率90.0%→${display(90)}%），并使其陷入动摇，目标每次行动时产生逃兵（伤害率65.0%→${display(65)}%），可生效3次。关羽发动时，动摇生效时同时移除目标的有益效果。`,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const level = fixedLevel ?? this.battleLevel ?? 10;
            manager.Record.pushRecord(self, `发动【${this.name}】（${level}级）`);
            const key = '2·动摇';
            const old = target.State.continuousDamage[key];
            const canContinue = () => !manager.Over && self.Arms > 0 && target.Arms > 0;
            if (old?.skill?.id === id && old.source === self) {
                const remaining = target.remainingActionTicks(old);
                for (let i = 0; i < remaining && canContinue() && target.State.continuousDamage[key] === old; i++) {
                    target.dealContinuousDamage(key, old);
                }
                if (target.State.continuousDamage[key] === old) delete target.State.continuousDamage[key];
            }
            if (!canContinue()) return true;
            target.beHurt(self, { type: 1, rate: levelValue(level, 90) }, this);
            if (canContinue()) {
                const onTick = self.Name === '关羽' ? () => target.clearActiveBuffs() : null;
                const onFinalTick = () => {
                    delete target.State.continuousDamage[key];
                    manager.Record.pushActionRecord(target, self, '的来自', `【${this.name}】的动摇效果消失了`, 1);
                };
                target.applyContinuousDamage('动摇', self, this, levelValue(level, 65), 3, false, null,
                    { atAction: true, canDetonate: true, onTick, onFinalTick });
            }
            return true;
        }
    };
}

function createFengyitingSkill(id, awakened = false) {
    const fixedLevel = awakened ? 15 : undefined;
    const display = base => levelValue(fixedLevel, base).toFixed(1);
    return {
        id, name: awakened ? '凤仪亭觉' : '凤仪亭', awakened, fixedLevel,
        level: 'A', type: 2, target: 1, target_type: 'self', limit: 4, rate: 40,
        study: true, armies: [1, 2, 3], causesAttackDamage: true,
        desc: `${awakened ? '觉醒（15级）' : ''}自身攻击伤害提高10.0%→${display(10)}%，受伤后可额外叠加3次，持续2回合。下一回合行动前对距离4内的敌军单体发动一次猛攻（伤害率144.0%→${display(144)}%）。若我军3名武将兵种相同，每层增幅提高至12.5%→${display(12.5)}%，期间自身无法恢复兵力。`,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const team = self.BattleCamp === 'blue' ? manager.BlueTeam.hero : manager.RedTeam.hero;
            const sameArmy = team.length === 3 && team.every(ally => ally.BisicArm === self.BisicArm);
            const level = fixedLevel ?? this.battleLevel ?? 10;
            const perLayer = levelValue(level, sameArmy ? 12.5 : 10);
            const rate = levelValue(level, 144);
            manager.Record.pushRecord(self, `发动【${this.name}】（${level}级），下回合行动前猛攻（伤害率${rate}%）`);
            const bonus = self.addState('attackDamageAdd', perLayer, 2, this, self);
            if (bonus) {
                // 叠层和同兵种禁疗与这份增伤同时到期或被驱散，不另计回合。
                bonus.blocksRecovery = sameArmy;
                if (sameArmy) manager.Record.pushRecord(self, `【${this.name}】三人同兵种，增伤期间自身无法恢复兵力`, 1);
                let layers = 1;
                const tag = self.addHook('实际受伤后', this.name, loss => {
                    if (loss <= 0 || self.Arms <= 0 || layers >= 4) return;
                    layers++;
                    bonus.value = keepTwoDecimal(perLayer * layers);
                    manager.Record.pushRecord(self, `【${this.name}】受伤后叠至${layers}/4层，攻击伤害提高${bonus.value}%`, 1);
                }, this, self, 'other');
                bonus.onRemove = () => self.clearHook('实际受伤后', tag);
            }

            // 猛攻独立于增伤。重复发动时不覆盖已排定的攻击，出手时才按距离选敌。
            const nextRound = manager.Round + 1;
            const sequence = self.Storage.fengyitingCasts = (self.Storage.fengyitingCasts || 0) + 1;
            const strike = self.addHook('行动前', `凤仪亭猛攻${sequence}`, () => {
                if (manager.Round < nextRound) return;
                self.clearHook('行动前', strike);
                if (manager.Round !== nextRound || self.Arms <= 0 || manager.Over) return;
                const [target] = self.getTarget(range, 1);
                if (!target) return;
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, `发动猛攻（伤害率${rate}%）`, 1);
                target.beHurt(self, { type: 1, rate }, this);
            }, this, self, 'other');
            return true;
        }
    };
}

export const __SKILLS__ = [
    {
        id: 1388, name: '青丘媚祸', level: 'A', type: 1, target: 1, target_type: 'enemy',
        limit: 4, rate: '--', study: false, armies: [2],
        desc: '自身受到伤害后，有25.0%→50.0%几率（受谋略、士气影响）使距离4内的随机敌军单体在下次行动时陷入暴走，进行无差别攻击，持续1回合，并使其下一次攻击和策略攻击的伤害下降12.0%→24.0%（受谋略影响），降幅可叠加，下一次造成伤害时一次消耗全部层数。',
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const { Record: record } = self.Manger;
            record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('实际受伤后', this.name, loss => {
                if (loss <= 0 || self.Arms <= 0) return;
                // 谋略修正先四舍五入到整数，士气修正后再向下取整。
                const base = liveIntelligenceRate(this, self, 50, 0.125, Math.round);
                const chance = Math.min(100, self.getRealSkillRate(base));
                const success = getRandomBool(chance);
                record.pushRecord(self, `的【${this.name}】受伤判定（谋略修正后${base}%，士气修正后${chance}%）：${success ? '成功' : '未触发'}`, 1);
                if (!success) return;
                const enemies = self.getTarget(this.limit, Infinity).filter(hero => hero.BattleCamp !== self.BattleCamp);
                const [target] = pickRandomTargets(enemies, this.target);
                if (!target || target.blocksCommandEffect(this, self)) return;

                // 已经生效的暴走不能续期，尚未生效的预备也只保留一份。降伤独立叠加。
                const pending = target.getHookObj('行动前')[makeSkillTag(self, this, this.name)];
                if (target.isRage() || pending) {
                    target.recordEffectConflict('暴走', { skill: this, hero: self }, target.isRage() ? target.State.rage.from : pending);
                } else {
                    const tag = target.addHook('行动前', this.name, () => {
                        target.clearHook('行动前', tag);
                        const rage = target.applyControl('rage', 1, this, self);
                        if (rage) record.pushRecord(target, `因【${this.name}】陷入暴走${rage.rounds}回合`, 1);
                    }, this, self, 'debuff');
                    record.pushActionRecord(self, target, `的【${this.name}】使`, '获得暴走预备，下次行动时生效', 1);
                }
                const reduction = liveIntelligenceRate(this, self, 24, 0.15, Math.round);
                target.addNextDamageModifier(-reduction, this, self, true);
            }, this, self);
        }
    },
    {
        id: 1387, name: '怒浪伐敌', level: 'A', type: 3, target: 1, target_type: 'enemy',
        limit: 0, rate: 40, study: false, armies: [1], causesAttackDamage: true,
        desc: '普通攻击后，对攻击目标发动一次突击（攻击伤害率120.0%→240.0%）。初始发动率40%，每成功发动一次提高10个百分点，可叠加至战斗结束。',
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const rate = levelValue(this.battleLevel, 120);
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】（伤害率${rate}%）`);
            target.beHurt(self, { type: 1, rate }, this);
            const bonus = (self.RATE_VAL[this.id]?.value ?? 0) + 10;
            self.RATE_VAL[this.id] = { value: bonus, rounds: -1 };
            self.Manger.Record.pushRecord(self, `的【${this.name}】发动率提高10个百分点（累计+${bonus}%）`, 1);
        }
    },
    {
        id: 1386, name: '西陵克晋', level: 'S', type: 1, target: 1, target_type: 'self',
        limit: 4, rate: '--', study: false, armies: [2], causesAttackDamage: true, causesStrategyDamage: true,
        roundRate: 50,
        recoveryRate: 100, // 暂用值，待实战验证。
        get desc() {
            return `每回合有${this.roundRate}%几率使我军当前攻击最高的武将发动一次攻击（伤害率90%→180%），谋略最高的武将发动一次策略攻击（伤害率90%→180%，受执行者谋略影响）。陆抗也可执行。每段从执行者距离4内随机选择敌军单体，随后每名执行者按自身当前兵力恢复一次（恢复率暂定${this.recoveryRate}%，待验证，不受谋略影响）。`;
        },
        callskill(self) {
            const manager = self.Manger;
            const scale = ((this.battleLevel ?? 10) + 8) / 18;
            let lastRound = 0;
            manager.Record.pushRecord(self, `发动【${this.name}】（恢复率暂定${this.recoveryRate}%，待验证）`);
            self.addHook('回合开始时', this.name, () => {
                if (manager.Round <= lastRound || self.Arms <= 0 || manager.Over) return;
                lastRound = manager.Round;
                const triggered = getRandomBool(this.roundRate);
                manager.Record.pushRecord(self, `的【${this.name}】判定（${this.roundRate}%）${triggered ? '成功' : '未触发'}`, 1);
                if (!triggered) return;

                const allies = effectTargets(self, Infinity, Infinity, 2, this);
                const executors = new Set();
                for (const attribute of ['atk', 'int']) {
                    if (manager.Over || self.Arms <= 0) return;
                    const alive = allies.filter(ally => ally.Arms > 0);
                    const highest = Math.max(...alive.map(ally => ally.Attrs[attribute]));
                    const [actor] = pickRandomTargets(alive.filter(ally => ally.Attrs[attribute] === highest), 1);
                    if (!actor) continue;
                    const enemies = actor.getTarget(this.limit, Infinity).filter(enemy => enemy.BattleCamp !== actor.BattleCamp);
                    const [enemy] = pickRandomTargets(enemies, 1);
                    if (!enemy) continue;

                    // 伤害引擎用百分数表示倍率，策略段每点谋略增加 1.25 个百分点。
                    const physical = attribute === 'atk';
                    const rate = keepTwoDecimal((physical ? 180 : 180 + (actor.Attrs.int - 80) * 1.25) * scale);
                    manager.Record.pushActionRecord(actor, enemy, `受【${this.name}】影响，对`,
                        `发动${physical ? '攻击' : '策略攻击'}（${physical ? '攻击' : '谋略'}最高，伤害率${rate}%）`, 1);
                    enemy.beHurt(actor, { type: physical ? 1 : 2, rate }, this);
                    executors.add(actor);
                }
                // 两段都结束后再按各自的当前兵力恢复。同一武将兼任时只恢复一次。
                for (const actor of executors) {
                    if (manager.Over) return;
                    if (actor.Arms > 0) actor.revocer(calcRecoverAtRate(actor.Arms, this.recoveryRate), actor, this.name, this);
                }
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1385, name: '九伐中原', level: 'A', type: 4, target: 2, target_type: 'enemy',
        limit: 5, rate: '--', study: false, armies: [1, 2, 3], causesAttackDamage: true, causesStrategyDamage: true,
        desc: '自身成功发动主动战法后，对敌军群体发动一次攻击（伤害率45.0%→90.0%）和一次策略攻击（伤害率45.0%→90.0%，受谋略属性影响），本场战斗最多触发9次。每回合开始时，自身造成的所有伤害提高2.5%→5.0%（受谋略属性影响），可叠加，持续至战斗结束。',
        callskill(self) {
            const manager = self.Manger;
            const scale = ((this.battleLevel ?? 10) + 8) / 18;
            const attackRate = keepTwoDecimal(90 * scale);
            let lastRound = 0;
            let casts = 0;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('回合开始时', this.name, () => {
                if (manager.Round <= lastRound || self.Arms <= 0 || manager.Over) return;
                lastRound = manager.Round;
                // 每层锁定施加时的谋略。所有伤害加成与单独的攻击、策略增伤分别累加。
                const layer = keepTwoDecimal((5 + (self.Attrs.int - 80) * 0.025) * scale);
                const total = keepTwoDecimal((self.Storage.jiufaZhongyuanBonus ?? 0) + layer);
                self.Storage.jiufaZhongyuanBonus = total;
                manager.Record.pushRecord(self, `的【${this.name}】本回合新增${layer}%增伤，累计所有伤害提高${total}%`, 1);
            }, this, self, 'buff', false);

            const followUp = skill => {
                if (skill?.type !== 2 || casts >= 9 || manager.Round < 1 || self.Arms <= 0 || manager.Over) return;
                const enemies = self.getTarget(this.limit, this.target);
                if (!enemies.length) return;
                const strategyRate = keepTwoDecimal((90 + (self.Attrs.int - 80) * 0.95) * scale);
                casts++;
                manager.Record.pushRecord(self, `发动【${skill.name}】后触发【${this.name}】（${casts}/9次），攻击伤害率${attackRate}%，策略伤害率${strategyRate}%`, 1);
                // 两段沿用同一批目标，各段独立消耗按次结算的群攻效果。
                for (const [type, rate] of [[1, attackRate], [2, strategyRate]]) {
                    const attackGroup = {};
                    for (const enemy of enemies) {
                        if (manager.Over || self.Arms <= 0) return;
                        if (enemy.Arms > 0) enemy.beHurt(self, { type, rate, attackGroup }, this);
                    }
                }
            };
            self.addHook('战法成功发动后', this.name, followUp, this, self, 'buff', false);
            self.addHook('主动战法再次发动后', this.name, followUp, this, self, 'buff', false);
        }
    },
    {
        id: 1384, name: '兼弱攻昧', level: 'A', type: 2, target: 1, target_type: 'enemy',
        limit: 4, rate: 35, study: true, armies: [1, 2, 3], causesAttackDamage: true, causesStrategyDamage: true,
        desc: '对有效距离内防御最低的敌军单体发动一次攻击（伤害率100.0%→200.0%），再对谋略最低的敌军单体发动策略攻击（伤害率79.5%→159.0%，受谋略属性影响）。',
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const first = lowestEnemy(self, range, enemy => enemy.Attrs.def);
            if (!first) return false;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            first.beHurt(self, { type: 1, rate: levelValue(this.battleLevel, 100) }, this);
            if (manager.Over || self.Arms <= 0) return true;
            const second = lowestEnemy(self, range, enemy => enemy.Attrs.int);
            if (second) {
                const base = levelValue(this.battleLevel, 79.5);
                const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                second.beHurt(self, { type: 2, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1383, name: '难知如阴', level: 'S', type: 1, target: 1, target_type: 'friend',
        limit: 2, rate: '--', study: false, armies: [3],
        desc: '战斗中，每2回合使友军单体在1回合内主动主战法发动率提高60.0%→120.0%，第3回合发动时目标调整为友军全体。如该主战法需要准备，则有30.0%→60.0%的几率（受速度属性影响）跳过1回合准备时间。',
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const manager = self.Manger;
            const bonus = levelValue(this.battleLevel, 60);
            const base = levelValue(this.battleLevel, 30);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('行动前', this.name, () => {
                const round = manager.Round;
                if (self.Arms <= 0 || round < 1 || round % 2 === 0) return;
                const allies = effectTargets(self, this.limit, round === 3 ? Infinity : this.target, 3, this);
                // 以法正施加时的速度和士气计算。满级、100士气下，200/300速度分别为78%/93%。
                const speedRate = clacSkillAdditionRate(base, base / 400, self.Attrs.spd, keepTwoDecimal);
                const skipRate = Math.min(100, self.getRealSkillRate(speedRate));
                for (const ally of allies) {
                    const main = ally.Skills[ally.Skill];
                    const record = msg => manager.Record.pushActionRecord(self, ally, `的【${this.name}】选中`, msg, 1);
                    // 先选友军。没有主动主战法或已经行动时，不补选，也不延至偶数回合。
                    if (main?.type !== 2 || ally.LastActionRound === round) {
                        record(main?.type !== 2 ? '，主战法非主动战法' : '，本回合已行动');
                        continue;
                    }
                    ally.Storage.nanzhiRuyin = { round, bonus, skipRate };
                    record(`，本回合【${main.name}】发动率提高${bonus}%${main.ready ? `，有${skipRate}%几率跳过1回合准备` : ''}`);
                }
            }, this, self, 'buff', false);
        }
    },
    createFengyitingSkill(1381),
    createFengyitingSkill(1382, true),
    {
        id: 1380, name: '悬权而动', level: 'A', type: 1, target: 2, target_type: 'friend',
        limit: 3, rate: '--', study: true, armies: [1, 2, 3],
        desc: '战斗前2回合，距离3内的2名友军士气低于160时，每造成一次攻击或策略伤害后，自身士气提升3点。第3回合施法者行动时，使士气最高的友军单体造成的攻击和策略伤害提高15.0%→30.0%，持续至战斗结束。',
        ...scaledEffect(15, 30, value => `第3回合自身行动时，士气最高的友军攻击和策略伤害提高${value.toFixed(1)}%`),
        callskill(self) {
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（${this.describeEffect()}）`);
            const allies = effectTargets(self, this.limit, this.target, 3, this);
            if (!allies.length) return;
            for (const ally of allies) {
                ally.addHook('造成伤害后', this.name, (_attacker, _target, info, _skill, damage) => {
                    if (manager.Round < 1 || manager.Round > 2 || ally.Arms <= 0 || ally.Morale >= 160 ||
                        !(damage > 0) || ![1, 2, 3, 4].includes(info?.type)) return;
                    // 160 是本次触发前的士气门槛，满足条件时完整加 3 点。
                    ally.Morale = keepTwoDecimal(ally.Morale + 3);
                    manager.Record.pushRecord(ally, `受【${this.name}】影响，士气提升3点（当前${ally.Morale}）`, 1);
                }, this, self, 'buff', false);
            }
            const tag = self.addHook('行动时', this.name, () => {
                if (manager.Round !== 3 || self.Arms <= 0) return;
                self.clearHook('行动时', tag);
                const alive = allies.filter(ally => ally.Arms > 0);
                if (!alive.length) return;
                const highest = Math.max(...alive.map(ally => ally.Morale));
                const [target] = pickRandomTargets(alive.filter(ally => ally.Morale === highest), 1);
                const bonus = this.effectValue();
                manager.Record.pushActionRecord(self, target, `的【${this.name}】选中`, `（友军最高士气${highest}）`, 1);
                target.addState('attackDamageAdd', bonus, -1, this, self);
                target.addState('inteDamageAdd', bonus, -1, this, self);
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1379, name: '知己知彼', level: 'A', type: 1, target: 2, target_type: 'both',
        limit: 5, rate: '--', study: true, armies: [1, 2, 3],
        desc: '战斗中，我军群体每次造成攻击或策略伤害后，有60%几率使其造成的同类伤害提高4.0%→8.0%。敌军群体每次受到攻击或策略伤害后，有60%几率使其受到的同类伤害提高4.0%→8.0%。双方独立判定，每名武将的物理、策略各最多叠加5层，持续至战斗结束。',
        ...scaledEffect(4, 8, value => `每层提高${value.toFixed(1)}%，物理、策略分别最多5层`),
        callskill(self) {
            const record = self.Manger.Record;
            const perLayer = this.effectValue();
            record.pushRecord(self, `发动【${this.name}】（${this.describeEffect()}）`);
            for (const side of [2, 1]) {
                const friendly = side === 2;
                const physical = friendly ? 'attackDamageAdd' : 'beAttackDamageAdd';
                const strategy = friendly ? 'inteDamageAdd' : 'beInteDamageAdd';
                for (const target of effectTargets(self, this.limit, this.target, side, this)) {
                    // 两侧分别监听每次实际伤害，层数随武将和伤害类型独立保存。
                    const stacks = { [physical]: 0, [strategy]: 0 };
                    const onDamage = (damage, info) => {
                        // 玉玺自己发动策略攻击，只有实际扣兵的袁术判定策略易伤。
                        const sealHit = !friendly && info?.yuxiSettlement;
                        if (damage <= 0 || target.Arms <= 0 || (!sealHit && ![1, 2, 3, 4].includes(info?.type))) return;
                        const key = info.type === 1 || info.type === 3 ? physical : strategy;
                        if (stacks[key] >= 5) return;
                        const chance = self.getRealSkillRate(60);
                        if (sealHit) record.pushActionRecord(target, self, '来自', `的【${this.name}】当前生效几率为${chance}%`, 1);
                        if (!getRandomBool(chance)) return;
                        if (!target.addState(key, perLayer, -1, this, self, true)) return;
                        stacks[key]++;
                        record.pushRecord(target, `【${this.name}】${key === physical ? '物理' : '策略'}${friendly ? '增伤' : '易伤'}已叠加${stacks[key]}/5层`, 1);
                    };
                    if (friendly) {
                        target.addHook('造成伤害后', this.name, (_attacker, _target, info, _skill, damage) =>
                            onDamage(damage, info), this, self, 'buff', false);
                    } else {
                        target.addHook('实际受伤后', this.name, onDamage, this, self, 'debuff', false);
                    }
                }
            }
        }
    },
    {
        id: 1378, name: '平壑拒吴', level: 'A', type: 2, target: 2, target_type: 'enemy',
        limit: 4, rate: 40, study: false, armies: [2], causesAttackDamage: true,
        desc: '对敌军防御最低和兵力最低的单体分别发动一次攻击（伤害率105.0%→210.0%），同时使敌军群体陷入怯战，无法进行普通攻击，持续2回合。',
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const first = lowestEnemy(self, range, enemy => enemy.Attrs.def);
            if (!first) return false;
            const rate = levelValue(this.battleLevel, 105);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（每段伤害率${rate.toFixed(1)}%）`);
            first.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0) return true;
            // 第一击结算后按当前兵力重新选敌，允许两击命中同一人。
            const second = lowestEnemy(self, range, enemy => enemy.Arms);
            if (!second) return true;
            second.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0) return true;
            for (const target of self.getTarget(range, this.target)) {
                const control = target.applyControl('attackLimit', 2, this, self);
                if (control) manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                    `陷入怯战，持续${control.rounds}回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1376, name: '袭屯夺气', level: 'A', type: 2, target: 2, target_type: 'enemy',
        limit: 4, rate: 35, study: true, armies: [1, 2, 3], causesStrategyDamage: true,
        maxTriggersPerAttribute: 4, // 暂按每个目标的每项属性独立计数，待实测验证。
        get desc() {
            return `对敌军群体发动一次策略攻击（伤害率80%→160%，受谋略影响），并施加恐慌。目标的攻击、防御、谋略、速度被成功降低时，按施加恐慌时的伤害快照结算（伤害率43.5%→87%，受谋略影响）。每种属性独立计算，最多生效${this.maxTriggersPerAttribute}次。`;
        },
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const scale = (1 + ((this.battleLevel ?? 10) - 1) / 9) / 2;
            const rate = (base, growth) => Math.max(0, keepTwoDecimal((base + (self.Attrs.int - 80) * growth) * scale));
            const attackGroup = {};
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) {
                if (self.Manger.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                target.beHurt(self, { type: 2, rate: rate(160, 1.5), attackGroup }, this);
                if (self.Manger.Over || self.Arms <= 0 || target.Arms <= 0) continue;
                target.applyContinuousDamage('恐慌', self, this, rate(87, 0.9), Infinity, false, null,
                    { attributeLimit: this.maxTriggersPerAttribute });
            }
            return true;
        }
    },
    {
        id: 1375, name: '举贤决机', level: 'S', type: 1, target: 3, target_type: 'both',
        limit: 5, rate: '--', study: false, armies: [2],
        desc: '首回合起，我军全体被成功施加属性提升效果前，有40%几率恢复兵力（恢复率30%→60%，受谋略影响）。敌军全体被成功施加属性下降效果前，有40%几率受到一次策略伤害（伤害率50%→100%，受谋略影响）。攻击、防御、谋略、速度各自独立判定。',
        callskill(self) {
            const manager = self.Manger;
            const names = { atk: '攻击', def: '防御', int: '谋略', spd: '速度' };
            const scale = (1 + ((this.battleLevel ?? 10) - 1) / 9) / 2;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const side of [2, 1]) {
                const friendly = side === 2;
                for (const target of self.getTarget(this.limit, this.target, side)) {
                    target.addHook('属性施加前', this.name, (attribute, increase) => {
                        if (increase !== friendly || !names[attribute] || self.Arms <= 0 || target.Arms <= 0) return;
                        if (!getRandomBool(self.getRealSkillRate(40))) return;
                        // 每项属性写入前读取即时谋略，80点以下同样沿用线性刻度。
                        const base = friendly ? 60 : 100;
                        const growth = friendly ? 0.6 : 1;
                        const rate = Math.max(0, keepTwoDecimal((base + (self.Attrs.int - 80) * growth) * scale));
                        manager.Record.pushActionRecord(self, target, `的【${this.name}】在`,
                            `${names[attribute]}${friendly ? '提升' : '下降'}前触发（${friendly ? '恢复' : '伤害'}率${rate}%）`, 1);
                        if (friendly) target.revocer(calcRecoverAtRate(self.Arms, rate), self, this.name);
                        else target.beHurt(self, { type: 2, rate, skipHuanshiXuchi: true }, this);
                    }, this, self, friendly ? 'buff' : 'debuff', false);
                }
            }
        }
    },
    {
        id: 1374, name: '缓师徐持', level: 'S', type: 1, target: 2, target_type: 'enemy',
        limit: 5, rate: '--', study: false, armies: [2],
        desc: '每回合，已行动的敌军群体每次受到伤害后，沮授独立判定两次，每次有25.0%→50.0%几率（受谋略影响）使目标攻击、防御、谋略、速度各下降20点，可叠加至战斗结束。',
        callskill(self) {
            const manager = self.Manger;
            const base = levelValue(this.battleLevel, 25);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const target of effectTargets(self, this.limit, this.target, 1, this)) {
                target.addHook('实际受伤后', this.name, (loss, info) => {
                    if (info?.skipHuanshiXuchi) return;
                    // LastActionRound 在行动前写入，行动中的受伤尚不满足已行动条件。
                    if (manager.Round < 1 || target.LastActionRound !== manager.Round || manager.ActingHero === target ||
                        loss <= 0 || target.Arms <= 0 || self.Arms <= 0) return;
                    // 概率按百分数传入，80 谋略两侧均沿用每点 0.125 个百分点的线性刻度。
                    const chance = self.getRealSkillRate(keepTwoDecimal(base + (self.Attrs.int - 80) * 0.125));
                    for (let i = 1; i <= 2; i++) {
                        const success = getRandomBool(chance);
                        if (success) {
                            target.tryChengyuDebuff('special', self);
                            for (const key of ['atk', 'def', 'int', 'spd']) {
                                target.applyAttributeDelta(key, -20);
                            }
                        }
                        manager.Record.pushActionRecord(self, target, `的【${this.name}】对`,
                            `第${i}次判定（${chance}%）${success ? '成功，攻击、防御、谋略、速度各下降20点，持续至战斗结束' : '失败'}`, 1);
                    }
                }, this, self, 'debuff', false);
            }
        }
    },
    createSishuiSkill(1373, true),
    createSishuiSkill(1372),
    {
        id: 1371, name: '及锋而试', level: 'S', type: 2, target: 2, target_type: 'enemy',
        limit: 5, rate: 35, study: true, armies: [1, 2, 3], causesAttackDamage: true,
        desc: '对敌军群体发动一次攻击（伤害率60.0%→120.0%）并使其士气降低5.0→10.0，每次发动后伤害率增加40.0%。',
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const casts = self.Storage.jifengCasts ?? 0;
            const rate = levelValue(this.battleLevel, 60) + casts * 40;
            const loss = levelValue(this.battleLevel, 5);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（伤害率${rate.toFixed(1)}%）`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                target.beHurt(self, { type: 1, rate, attackGroup }, this);
                if (manager.Over || self.Arms <= 0 || target.Arms <= 0) continue;
                target.Morale = Math.max(0, keepTwoDecimal(target.Morale - loss));
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `士气降低${loss}（当前${target.Morale}）`, 1);
            }
            self.Storage.jifengCasts = casts + 1;
            return true;
        }
    },
    {
        id: 1377, name: '母仪浮梦', level: 'A', type: 1, target: 3, target_type: 'team',
        limit: 5, rate: '--', study: false, armies: [1], hitReductionChance: 60,
        desc: '战斗开始后，我军全体各自首次受到攻击时可规避该次伤害。前4回合，敌军全体进行攻击或策略攻击时，有60%几率使本次伤害降低20%→40%（受何太后谋略影响，满级每点谋略增加0.2个百分点）。',
        callskill(self) {
            const record = self.Manger.Record;
            const reduction = liveIntelligenceRate(this, self, 40, 0.2);
            record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                if (ally.Storage.ironCampFirstDamageImmunity) {
                    ally.recordEffectConflict('首次规避', { skill: this, hero: self }, { skill: { name: '铁壁营' } });
                    continue;
                }
                if (ally.hasStoredConflict('首次规避', this, self, ally.Storage.muyiEvasion)) continue;
                ally.Storage.muyiEvasion = { skill: this, source: self };
                record.pushRecord(ally, `获得【${this.name}】首次攻击规避`, 1);
            }
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) {
                enemy.addState('attackDamageSub', reduction, 4, this, self);
                enemy.addState('inteDamageSub', reduction, 4, this, self);
            }
        }
    },
    {
        id: 1370, name: '恃强淬锋', level: 'A', type: 4, target: 1, target_type: 'self',
        limit: 5, rate: '--', study: true, armies: [1, 2, 3],
        desc: '自身受到的策略伤害降低15%→30%，每次受到策略伤害后减少初始减伤的1/5。每回合开始时或每次造成攻击伤害后，自身造成的攻击伤害提高1.7%→3.4%，最多叠加12层，持续至战斗结束。两项效果均受攻击属性影响。',
        callskill(self) {
            const record = self.Manger.Record;
            const initial = clacSkillAdditionRate(levelValue(this.battleLevel, 15), 0.1, self.Attrs.atk, keepTwoDecimal);
            const perStack = clacSkillAdditionRate(levelValue(this.battleLevel, 1.7), 0.005, self.Attrs.atk, value => value);
            record.pushRecord(self, `发动【${this.name}】`);
            const protection = self.addState('beInteDamageSub', initial, -1, this, self);
            let remaining = 5;
            if (protection) self.addHook('实际受伤后', this.name, (_loss, info) => {
                if (!remaining || ![2, 4].includes(info?.type)) return;
                protection.value = keepTwoDecimal(initial * --remaining / 5);
                if (!remaining) return self.delState('beInteDamageSub', this);
                record.pushRecord(self, `【${this.name}】策略减伤降至${protection.value}%`, 1);
            }, this, self);

            let stacks = 0;
            let bonus;
            const gain = () => {
                if (stacks >= 12 || self.Arms <= 0) return;
                const value = keepTwoDecimal(perStack * (stacks + 1));
                if (!bonus) {
                    bonus = self.addState('attackDamageAdd', value, -1, this, self);
                    if (!bonus) return;
                } else {
                    bonus.value = value;
                    record.pushRecord(self, `【${this.name}】叠加至${stacks + 1}层，攻击伤害提高${value}%`, 1);
                }
                stacks++;
            };
            self.addHook('回合开始时', this.name, gain, this, self);
            self.addHook('造成伤害后', this.name, (_attacker, _target, info, _skill, damage) => {
                if (damage > 0 && [1, 3].includes(info?.type)) gain();
            }, this, self);
        }
    },
    {
        id: 1369, name: '竭忠尽智', level: 'A', type: 2, target: 3, target_type: 'team',
        limit: 3, rate: 45, study: false, armies: [1],
        desc: '以自身与攻击属性最低的友军下一次行动时进入怯战状态为代价，使我军全体受到的攻击伤害降低15%→30%（受谋略属性影响），可叠加1次，持续2回合；并使我军全体下2次造成的策略伤害提高15%→30%（受谋略属性影响）。',
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = self.getTarget(this.limit, Infinity, 2);
            const lowest = allies.filter(ally => ally !== self).sort((a, b) => a.Attrs.atk - b.Attrs.atk)[0];
            const reduction = liveIntelligenceRate(this, self, 30, 0.1);
            const bonus = liveIntelligenceRate(this, self, 30, 0.225);
            for (const ally of allies) {
                const pending = ally.getHookObj('行动前')[makeSkillTag(self, this, this.name)];
                if ((ally === self || ally === lowest) && pending) {
                    ally.recordEffectConflict('怯战预备', { skill: this, hero: self }, pending);
                } else if (ally === self || ally === lowest) {
                    const tag = ally.addHook('行动前', this.name, () => {
                        ally.clearHook('行动前', tag);
                        if (ally.applyControl('attackLimit', 1, this, self)) {
                            manager.Record.pushRecord(ally, `因【${this.name}】陷入怯战1回合`, 1);
                        }
                    }, this, self, 'debuff');
                    manager.Record.pushRecord(ally, `因【${this.name}】下次行动时进入怯战`, 1);
                }
                const current = ally.getState('beAttackDamageSub', this.type, true);
                const stack = current?.from === this && current.hero === self && current.layers.length < 2;
                const state = ally.addState('beAttackDamageSub', reduction, 2, this, self, stack);
                if (state) {
                    // 两层分别保留施加时的数值和剩余行动次数，后叠的层不延长前一层。
                    if (!stack) {
                        state.layers = [];
                        state.valueAtAction = () => {
                            state.layers = state.layers.filter(layer => --layer.rounds >= 0);
                            return keepTwoDecimal(state.layers.reduce((sum, layer) => sum + layer.value, 0));
                        };
                    }
                    const rounds = manager.ActingHero === ally ? 1 : 2;
                    state.layers.push({ rounds, value: reduction });
                    state.rounds = Math.max(state.rounds, rounds);
                }
                if (!ally.hasDamageConflict('inteDamageAdd', this, self)) {
                    ally.Storage.jiezhongBonus = { skill: this, source: self, remaining: 2, value: bonus };
                    manager.Record.pushRecord(ally, `【${this.name}】下2次造成的策略伤害提高${bonus}%`, 1);
                }
            }
            return true;
        }
    },
    {
        id: 1368, name: '勠力同心', level: 'A', type: 1, target: 3, target_type: 'team',
        limit: 3, rate: '--', study: true, armies: [1, 2, 3],
        desc: '战斗中，我方大营每次行动前、发动主动战法或追击战法后，前锋和中军下次行动阶段主动战法和追击战法造成的伤害提升20%→40%，此效果可额外叠加1次。',
        callskill(self) {
            const manager = self.Manger;
            const team = effectTargets(self, this.limit, this.target, 2, this);
            const camp = team.find(hero => hero.Posname === '大营');
            if (!camp) return;
            const bonus = levelValue(this.battleLevel, 20);
            const recipients = team.filter(hero => hero.Posname === '中军' || hero.Posname === '前锋');
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of recipients) {
                // 两人独立结算，即使混乱跳过行动也会用掉本次增伤。
                const effect = { source: self, skill: this, pending: 0, value: 0 };
                ally.Storage.luliTongxin = effect;
                ally.addHook('行动时', this.name, () => {
                    effect.value = keepTwoDecimal(effect.pending * bonus);
                    effect.pending = 0;
                    effect.round = manager.Round;
                }, this, self, 'buff', false);
            }
            const grant = reason => {
                if (manager.Round < 1 || camp.Arms <= 0) return;
                for (const ally of recipients) {
                    const effect = ally.Storage.luliTongxin;
                    if (ally.Arms <= 0 || effect.pending >= 2) continue;
                    if (ally.hasDamageConflict('activePursuitDamageAdd', this, self)) continue;
                    effect.pending++;
                    manager.Record.pushRecord(ally, `因大营${reason}，获得【${this.name}】${effect.pending}层，下次行动主动和追击战法伤害提高${keepTwoDecimal(effect.pending * bonus)}%`, 1);
                }
            };
            camp.addHook('行动前', this.name, () => grant('行动前'), this, self, 'buff', false);
            camp.addHook('战法成功发动后', this.name, skill => {
                if (skill.type === 2 || skill.type === 3) grant(`发动【${skill.name}】`);
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1367, name: '蛮王御众', level: 'A', type: 4, target: 1, target_type: 'self',
        limit: 5, rate: '--', study: false, armies: [1, 2, 3], causesAttackDamage: true,
        desc: '自身受到所有伤害降低15%→30%（满级每增加10点防御，减伤增加1个百分点），前2回合援护友军全体。每受到5次伤害，攻击最高的友军有30%→60%几率攻击敌军群体（伤害率60%→120%）。蛮兵、藤甲兵、象兵友军前3回合享受一半减伤，援护延长至4回合，由其发动攻击时必定发动且伤害率额外增加60%→120%。',
        callskill(self) {
            const manager = self.Manger;
            const scale = (1 + ((this.battleLevel ?? 10) - 1) / 9) / 2;
            // 沿用80点属性基准，满级每10点防御增加1个百分点减伤。
            const reduction = keepTwoDecimal(Math.max(0, 30 + (self.Attrs.def - 80) / 10) * scale);
            const enhanced = ally => ['tribal', 'rattan'].includes(ally.InfantryType) || ally.CavalryType === 'elephant';
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(this.limit, Infinity, 2)) {
                if (ally !== self) {
                    const rounds = enhanced(ally) ? 4 : 2;
                    ally.Storage.manwangGuard = { source: self, skill: this, rounds };
                    manager.Record.pushRecord(self, `前${rounds}回合援护${ally.Name}`, 1);
                    if (!enhanced(ally)) continue;
                }
                const reductionScope = availableReduction(ally, this, self);
                if (!reductionScope) continue;
                const value = ally === self ? -reduction : -keepTwoDecimal(reduction / 2);
                ally.Storage.manwangReduction = { source: self, skill: this, name: this.name, hero: self, value, reductionScope };
                manager.Record.pushRecord(ally, `受【${this.name}】影响，${ally === self ? '' : '前3回合'}${reductionScope.label}${-value}%`, 1);
            }
            let hits = 0;
            self.addHook('实际受伤后', this.name, () => {
                if (manager.Over || self.Arms <= 0 || ++hits < 5) return;
                hits = 0;
                const [ally] = self.getTarget(this.limit, Infinity, 3).sort((a, b) => b.Attrs.atk - a.Attrs.atk);
                if (!ally) return;
                const boosted = enhanced(ally);
                if (!boosted && !getRandomBool(self.getRealSkillRate(60 * scale))) {
                    manager.Record.pushRecord(self, `的【${this.name}】累计受伤5次，${ally.Name}未发动攻击`, 1);
                    return;
                }
                const rate = keepTwoDecimal((boosted ? 240 : 120) * scale);
                manager.Record.pushRecord(ally, `受【${this.name}】影响，对敌军群体发动攻击（伤害率${rate}%）`, 1);
                for (const enemy of ally.getTarget(this.limit, 2)) {
                    if (manager.Over || ally.Arms <= 0) break;
                    enemy.beHurt(ally, { type: 1, rate }, this);
                }
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1366, name: '诱敌深入', level: 'A', type: 1, target: 1, target_type: 'self',
        limit: 5, rate: '--', study: true, armies: [1, 2, 3], causesStrategyDamage: true,
        desc: '战斗开始后第3回合起，我军全体（含自身）每名武将每回合首次受到伤害后，自身有50%几率对伤害来源发动一次策略攻击（伤害率68.0%→136.0%，受谋略属性影响）。判定失败也消耗该武将本回合的机会。',
        callskill(self) {
            const manager = self.Manger;
            const scale = (1 + ((this.battleLevel ?? 10) - 1) / 9) / 2;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(this.limit, Infinity, 2)) {
                let usedRound = 0;
                ally.addHook('实际受伤后', this.name, (loss, _info, source) => {
                    const round = manager.Round;
                    if (round < 3 || round > 8 || usedRound === round || loss <= 0 || self.Arms <= 0) return;
                    // 每人独立，先占用机会，避免判定失败或嵌套受伤再次触发。
                    usedRound = round;
                    const success = getRandomBool(50);
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】因`,
                        `本回合首次受伤，50%判定${success ? '成功' : '失败'}`, 1);
                    if (!success || !source || source.Arms <= 0) return;
                    const side = source.BattleCamp === self.BattleCamp ? 3 : 1;
                    if (!self.getTarget(this.limit, Infinity, side).includes(source)) return;
                    // 伤害率以百分数传入，80 谋略上下均按每点 1 个百分点线性变化。
                    const rate = keepTwoDecimal((136 + (self.Attrs.int - 80)) * scale);
                    manager.Record.pushActionRecord(self, source, `的【${this.name}】对`,
                        `发动策略攻击（伤害率${rate}%）`, 1);
                    source.beHurt(self, { type: 2, rate }, this);
                }, this, self, 'buff', false);
            }
        }
    },
    {
        id: 1365, name: '诸葛锦囊', level: 'A', type: 2, target: 3, target_type: 'team',
        limit: 2, rate: 40, study: false, armies: [2],
        desc: '使我军全体受到的攻击和策略攻击伤害降低17.5%至35.0%，造成的攻击和策略攻击伤害提高7.0%至14.0%（均受谋略影响），自身获得先手，持续2回合。发动时已有诸葛锦囊效果的目标额外恢复兵力（恢复率75.0%至150.0%）。',
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const scale = (1 + ((this.battleLevel ?? 10) - 1) / 9) / 2;
            const round = scale === 1 ? Math.round : keepTwoDecimal;
            const reduction = clacSkillAdditionRate(35 * scale, 0.25 * scale, self.Attrs.int, round);
            const bonus = clacSkillAdditionRate(14 * scale, 0.1 * scale, self.Attrs.int, round);
            const effects = {
                beAttackDamageSub: reduction, beInteDamageSub: reduction,
                attackDamageAdd: bonus, inteDamageAdd: bonus
            };
            const expiresRound = manager.Round + 2;
            manager.Record.pushRecord(self, `发动【${this.name}】（减伤${reduction}%，增伤${bonus}%）`);
            // 本回合已经排好行动顺序，先手只影响接下来两次排序。
            if (self.State.firstAction.rounds < expiresRound) {
                self.State.firstAction = { rounds: expiresRound, from: { hero: self, skill: this } };
                manager.Record.pushRecord(self, `因【${this.name}】获得先手，持续至第${expiresRound}回合`, 1);
            }
            const recovery = calcRecoverAtRate(self.Arms, 150 * scale);
            for (const ally of self.getTarget(this.limit, this.target, 2)) {
                let repeat = false;
                for (const [name, value] of Object.entries(effects)) {
                    if (ally.getState(name, this.type, true)?.from?.id === this.id) repeat = true;
                    ally.addState(name, value, 2, this, self);
                }
                if (repeat) ally.revocer(recovery, self, this.name);
            }
            return true;
        }
    },
    {
        id: 1363, name: '潜谋远计', level: 'S', type: 1, target: 1, target_type: 'self',
        limit: 5, rate: '--', study: false, armies: [2],
        recoveryRate(self) { return liveIntelligenceRate(this, self, 100, 0.8); },
        desc: '仅在前锋或中军生效。前4回合每次受伤有60%几率恢复自身兵力（恢复率50%→100%，受谋略影响），随后谋略、防御各提高7.5→15点，可叠加至战斗结束。第5回合起每回合行动时，对谋略低于自身的每名敌军各有60%几率发动策略攻击（伤害率70%→140%，受谋略影响）。',
        callskill(self) {
            if (!['前锋', '中军'].includes(self.Posname)) return;
            const manager = self.Manger;

            const bonus = levelValue(this.battleLevel, 7.5);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            // 待战报验证：恢复取叠层前实时谋略，行动时筛选目标并逐人独立判定。
            self.addHook('实际受伤后', this.name, () => {
                if (manager.Round < 1 || manager.Round > 4 || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(60))) return;
                const rate = this.recoveryRate(self);
                self.revocer(calcRecoverAtRate(self.Arms, rate), self, this.name);
                self.applyAttributeIncrease(this, { int: bonus, def: bonus }, { stack: true });
                manager.Record.pushRecord(self, `的【${this.name}】使谋略、防御各提高${bonus}点（谋略${self.Attrs.int}，防御${self.Attrs.def}）`, 1);
            }, this, self, 'buff', false);
            self.addHook('行动时', this.name, () => {
                if (manager.Round < 5 || manager.Round > 8 || self.Arms <= 0) return;
                const targets = self.getTarget(this.limit, Infinity).filter(enemy =>
                    enemy.BattleCamp !== self.BattleCamp && enemy.Attrs.int < self.Attrs.int);
                const attackGroup = {};
                for (const enemy of targets) {
                    if (manager.Over || self.Arms <= 0) break;
                    if (enemy.Arms <= 0 || !getRandomBool(self.getRealSkillRate(60))) continue;
                    const rate = liveIntelligenceRate(this, self, 140, 1.4);
                    self.Manger.Record.pushActionRecord(self, enemy, `的【${this.name}】对`,
                        `造成策略伤害（伤害率${rate}%）`, 1);
                    enemy.beHurt(self, { attackGroup, type: 2, rate }, this);
                }
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1364, name: '赏顺伐逆', level: 'A', type: 4, target: 1, target_type: 'self',
        limit: 5, rate: '--', study: false, armies: [2],
        counterGrowth: 1.5, // 待战报验证：参考配置有此成长值但未开启谋略加成。
        recoveryRate(self) { return liveIntelligenceRate(this, self, 65, 0.325); },
        desc: '自身受到恢复效果时，有75%几率为友军全体恢复兵力（恢复率32.5%→65%，受谋略影响）。自身受到策略伤害时，有75%几率对伤害来源发动一次策略攻击（伤害率90%→180%，受谋略影响）。',
        callskill(self) {

            // 仅阻止当前武将的同一监听器在同步调用链中重入，保留其他恢复和受伤联动。
            let healing = false;
            let countering = false;
            self.addHook('受到恢复后', this.name, () => {
                if (healing || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(75))) return;
                const rate = this.recoveryRate(self);
                const amount = calcRecoverAtRate(self.Arms, rate);
                healing = true;
                try {
                    for (const ally of self.getTarget(this.limit, Infinity, 3)) {
                        ally.revocer(amount, self, this.name);
                    }
                } finally {
                    healing = false;
                }
            }, this, self, 'buff', false);
            self.addHook('实际受伤后', this.name, (_loss, info, source) => {
                if (countering || self.Arms <= 0 || ![2, 4].includes(info?.type) || !source || source.Arms <= 0) return;
                const side = source.BattleCamp === self.BattleCamp ? 3 : 1;
                if (!self.getTarget(this.limit, Infinity, side).includes(source) || !getRandomBool(self.getRealSkillRate(75))) return;
                const rate = liveIntelligenceRate(this, self, 180, this.counterGrowth);
                countering = true;
                try {
                    self.Manger.Record.pushActionRecord(self, source, `的【${this.name}】对`,
                        `反击造成策略伤害（伤害率${rate}%）`, 1);
                    source.beHurt(self, { type: 2, rate, isCounterattack: true }, this);
                } finally {
                    countering = false;
                }
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1362, name: '徽言龙凤', level: 'S', type: 1, target: 2, target_type: 'friend',
        limit: 5, rate: '--', study: false, armies: [1, 2, 3],
        desc: '友军全体累计造成6次伤害后，友军全体士气提升5→10点，每回合行动时造成的所有伤害提高3.5%→7.0%，可叠加。上述效果受司马徽谋略影响。每回合行动时有60%几率对随机敌军单体造成一次攻击伤害（伤害率75%→150%）或策略伤害（伤害率60%→120%，受谋略影响），由出手武将攻击和谋略中较高的属性决定。',
        callskill(self) {
            const manager = self.Manger;
            const allies = effectTargets(self, this.limit, this.target, 3, this);
            const enemies = self.BattleCamp === 'blue' ? manager.RedTeam.hero : manager.BlueTeam.hero;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            // 40级全谋略、别鸣艮止和军机营约334谋略，满级士气约+18。增伤暂按相同比例成长。
            const morale = clacSkillAdditionRate(5 * scale, 5 * scale / 320, self.Attrs.int);
            const perStack = clacSkillAdditionRate(3.5 * scale, 3.5 * scale / 320, self.Attrs.int, keepTwoDecimal);
            let hits = 0;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) {
                ally.addHook('造成伤害后', this.name, (_attacker, _target, _info, _skill, damage) => {
                    if (hits >= 6 || !(damage > 0)) return;
                    hits++;
                    manager.Record.pushRecord(self, `的【${this.name}】友军累计造成伤害${hits}/6次`, 1);
                    if (hits !== 6) return;
                    for (const member of allies) {
                        if (member.Arms <= 0) continue;
                        const before = member.Morale;
                        member.Morale = Math.min(200, before + morale);
                        member.Storage.huiyanLongfeng = { stacks: 0, bonus: 0, source: self };
                        manager.Record.pushRecord(member, `受【${this.name}】影响，士气提升${member.Morale - before}点（当前${member.Morale}）`, 1);
                    }
                }, this, self, 'buff', false);
                ally.addHook('行动时', this.name, () => {
                    const effect = ally.Storage.huiyanLongfeng;
                    if (!effect || manager.Round < 1 || effect.round === manager.Round || ally.Arms <= 0 || manager.Over) return;
                    effect.round = manager.Round;
                    effect.bonus = keepTwoDecimal(++effect.stacks * perStack);
                    const chance = ally.getRealSkillRate(60);
                    manager.Record.pushRecord(ally, `的【${this.name}】增伤叠加至${effect.stacks}层，所有伤害提高${effect.bonus}%，追加攻击判定几率${chance}%`, 1);
                    if (!getRandomBool(chance)) return;
                    const alive = enemies.filter(enemy => enemy.Arms > 0);
                    if (!alive.length) return;
                    const target = alive[getRandomInt(0, alive.length - 1)];
                    const physical = ally.Attrs.atk >= ally.Attrs.int;
                    const rate = physical ? levelValue(this.battleLevel, 75)
                        : clacSkillAdditionRate(60 * scale, 60 * scale / 100, ally.Attrs.int, keepTwoDecimal);
                    manager.Record.pushActionRecord(ally, target, `的【${this.name}】对`,
                        `发动${physical ? '攻击' : '策略攻击'}（伤害率${rate}%）`, 1);
                    target.beHurt(ally, { type: physical ? 1 : 2, rate }, this);
                }, this, self, 'buff', false);
            }
        }
    },
    {
        id: 1361, name: '鸟云山兵', level: 'A', type: 1, target: 2, target_type: 'team',
        limit: 2, rate: '--', study: true, armies: [1, 2, 3],
        desc: '战斗开始后，距离2内我军群体2人每回合行动时，各有40.0%几率使自身受到的攻击伤害和策略攻击伤害降低40.0%→80.0%，持续1回合。两种减伤独立判定，生效几率每回合提升10个百分点。',
        callskill(self) {
            const manager = self.Manger;
            const reduction = levelValue(this.battleLevel, 40);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                ally.addHook('行动时', this.name, () => {
                    if (manager.Round < 1 || manager.Over || ally.Arms <= 0) return;
                    const chance = Math.min(100, self.getRealSkillRate(40 + (manager.Round - 1) * 10));
                    manager.Record.pushRecord(ally, `的【${this.name}】本回合攻击、策略减伤分别以${chance}%几率判定`, 1);
                    // 行动开始时已扣过持续回合，0 表示到下次行动开始时移除。
                    if (getRandomBool(chance)) ally.addState('beAttackDamageSub', reduction, 0, this, self);
                    if (getRandomBool(chance)) ally.addState('beInteDamageSub', reduction, 0, this, self);
                }, this, self, 'buff', false);
            }
        }
    },
    {
        id: 1360, name: '守静却敌', level: 'S', type: 1, target: 3, target_type: 'team',
        limit: 3, rate: '--', study: false, causesStrategyDamage: true,
        desc: '我军全体受到的恢复效果提高7.5%→15.0%。第2、4、6、8回合开始时，我军全体各对随机敌军单体造成一次策略伤害（伤害率75.0%→150.0%）。每次受到恢复后，受恢复武将造成的【守静却敌】伤害提高5.0%→10.0%，最多叠加15次。以上效果均受谋略影响，以80谋略为基准，每额外200点谋略增加一倍基础值。',
        callskill(self) {
            const manager = self.Manger;
            const allies = self.BattleCamp === 'blue' ? manager.BlueTeam.hero : manager.RedTeam.hero;
            const enemies = self.BattleCamp === 'blue' ? manager.RedTeam.hero : manager.BlueTeam.hero;
            const scaled = (first, hero) => {
                const base = levelValue(this.battleLevel, first);
                return clacSkillAdditionRate(base, base / 200, hero.Attrs.int, keepTwoDecimal);
            };
            const recovery = scaled(7.5, self);
            const perStack = scaled(5, self);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of commandRecipients(allies, this, self)) {
                ally.Storage.recoveryBonuses ||= {};
                ally.Storage.recoveryBonuses[this.id] = { name: this.name, value: recovery };
                const effect = { stacks: 0, perStack };
                ally.Storage.shoujingQuedi = effect;
                manager.Record.pushRecord(ally, `受【${this.name}】影响，受到的恢复效果提高${recovery}%`, 1);
                ally.addHook('回合开始时', this.name, () => {
                    if (![2, 4, 6, 8].includes(manager.Round) || ally.Arms <= 0 || manager.Over) return;
                    const candidates = enemies.filter(enemy => enemy.Arms > 0);
                    if (!candidates.length) return;
                    const target = candidates[getRandomInt(0, candidates.length - 1)];
                    const rate = scaled(75, ally);
                    const shoujingBonus = keepTwoDecimal(effect.stacks * perStack);
                    manager.Record.pushActionRecord(ally, target, `的【${this.name}】对`,
                        `造成策略伤害（伤害率${rate}%，增伤${shoujingBonus}%）`, 1);
                    target.beHurt(ally, { type: 2, rate, shoujingBonus }, this);
                }, this, self, 'buff', false);
            }
        }
    },
    {
        id: 1358, name: '退避',
        desc: '使自身受到的攻击和策略攻击伤害降低9%至18%（受速度影响），持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 35, study: true, armies: [1, 2, 3],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const base = levelValue(this.battleLevel, 9);
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.spd, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【退避】，攻击和策略减伤${reduction}%，持续2回合`);
            self.addState('beAttackDamageSub', reduction, 2, this, self);
            self.addState('beInteDamageSub', reduction, 2, this, self);
            return true;
        }
    },
    {
        id: 1357, name: '威震江左',
        desc: '每回合有50%几率免疫怯战。每回合首次普通攻击时分兵，伤害率50%至100%。每次普通攻击后使目标防御降低30至60点，持续2回合。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [2],
        callskill(self) {
            const manager = self.Manger;
            const splitRate = levelValue(this.battleLevel, 50);
            const loss = levelValue(this.battleLevel, 30);
            const reductions = new Map();
            self.addHook('速度排序前', this.name, () => {
                if (manager.Round < 1 || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(50))) return;
                self.Storage.weizhenJiangzuoImmuneRound = manager.Round;
                self.State.attackLimit.rounds = 0;
                manager.Record.pushRecord(self, '因【威震江左】本回合免疫怯战', 1);
            }, this, self);
            self.addHook('普攻前', this.name, () => {
                if (self.applySplitAttack(splitRate, 1, this, self)) self.State.splitAttack.singleUse = true;
            }, this, self);
            self.addHook('普通攻击后', this.name, target => {
                if (target.Arms <= 0) return;
                const expiry = manager.Round + 2;
                if (reductions.has(target)) {
                    reductions.set(target, expiry);
                    manager.Record.pushRecord(target, '的【威震江左】降防刷新至2回合', 1);
                    return;
                }
                target.tryChengyuDebuff('special', self);
                target.applyAttributeDelta('def', -loss);
                reductions.set(target, expiry);
                manager.Record.pushRecord(target, `因【威震江左】防御降低${loss}点，持续2回合`, 1);
                const restore = () => {
                    if (reductions.delete(target)) target.Attrs.def = keepTwoDecimal(target.Attrs.def + loss);
                };
                const tag = target.addHook('回合开始时', this.name, () => {
                    if (manager.Round < reductions.get(target)) return;
                    restore();
                    target.clearHook('回合开始时', tag);
                }, this, self, 'debuff', true, restore);
            }, this, self);
        }
    },
    {
        id: 1356, name: '计定山越',
        desc: '准备1回合，使距离4内2名敌军恐慌2回合，每回合伤害率67%至134%。其中士气一般或低落者同时围困2回合。为自身和1名友军恢复兵力，恢复率49%至98%。伤害率与恢复率均受谋略影响。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 40,
        study: false, ready: true, armies: [1], causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const execute = () => {
                const base = levelValue(this.battleLevel, 67);
                const panicRate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                for (const target of self.getTarget(range, this.target)) {
                    target.applyContinuousDamage('恐慌', self, this, panicRate, 2);
                    if (target.Morale < 100 && !target.tryQiqinDefense('控制', self) &&
                        applyNoRecover(target, manager.Round + 2, self, this)) {
                        manager.Record.pushActionRecord(self, target, '的【计定山越】使', '陷入围困，持续2回合', 1);
                    }
                }
                const recovery = intelligenceRecovery(self, levelValue(this.battleLevel, 49));
                const [ally] = self.getRecoveryTargets(range, 1, 3);
                self.revocer(recovery, self, this.name);
                ally?.revocer(recovery, self, this.name);
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, '发动【计定山越】');
            execute();
            return true;
        }
    },
    {
        id: 1354, name: '辅王抑寇',
        desc: '每次成功发动主动战法后，我军发动者攻击提高5.5至11点、谋略提高6.5至13点，敌军发动者防御和速度各降低3.5至7点（受谋略影响），每人最多叠加5次。我军中军和前锋各自受到的前2次主动战法伤害降低11%至22%（受谋略影响）。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 6, rate: '--', study: false, armies: [2],
        callskill(self) {
            const attack = levelValue(this.battleLevel, 5.5);
            const intellect = levelValue(this.battleLevel, 6.5);
            const scaled = first => {
                const base = levelValue(this.battleLevel, first);
                return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            };
            const loss = scaled(3.5);
            const reduction = scaled(11);
            const watch = (hero, friendly) => {
                let stacks = 0;
                const changes = friendly ? { atk: attack, int: intellect } : { def: -loss, spd: -loss };
                const apply = count => {
                    for (const [key, amount] of Object.entries(changes)) {
                        if (count > 0) hero.applyAttributeDelta(key, amount);
                        else hero.Attrs[key] = keepTwoDecimal(hero.Attrs[key] + count * amount);
                    }
                };
                hero.addHook('战法成功发动后', this.name, skill => {
                    if (skill?.type !== 2 || stacks >= 5 || hero.Arms <= 0) return;
                    if (!friendly) hero.tryChengyuDebuff('special', self);
                    apply(1);
                    stacks++;
                    const effect = friendly ? `攻击提高${attack}，谋略提高${intellect}` : `防御、速度各降低${loss}`;
                    self.Manger.Record.pushRecord(hero, `【辅王抑寇】${effect}（${stacks}/5）`, 1);
                }, this, self, friendly ? 'buff' : 'debuff', true, () => apply(-stacks));
            };
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                watch(ally, true);
                if (ally.Posname === '中军' || ally.Posname === '前锋') {
                    if (ally.hasDamageConflict('beActiveDamageSub', this, self)) continue;
                    ally.Storage.fuwangProtection = { source: self, skill: this, value: reduction, remaining: 2 };
                }
            }
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) watch(enemy, false);
        }
    },
    {
        id: 1355, name: '方圆',
        desc: '战斗中，我军全体步兵普通攻击伤害降低20%，主动和追击战法伤害提高8.4%至16.8%（受防御影响）。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: true, armies: [2],
        callskill(self) {
            const base = levelValue(this.battleLevel, 8.4);
            const bonus = clacSkillAdditionRate(base, base / 150, self.Attrs.def, keepTwoDecimal);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                if (ally.BisicArm !== 2) continue;
                ally.addState('activePursuitDamageAdd', bonus, -1, this, self);
                ally.Storage.fangyuanSource = self;
            }
        }
    },
    {
        id: 1352, name: '计谕废立',
        desc: '独立选取两次距离5内的敌军单体，分别发动策略攻击并施加恐慌、燃烧，持续2回合。直接伤害率70%至140%，持续伤害率78%至156%，均受谋略影响。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 30,
        study: false, armies: [1], causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const scaled = first => {
                const base = levelValue(this.battleLevel, first);
                return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            };
            const rate = scaled(70);
            const ongoing = scaled(78);
            self.Manger.Record.pushRecord(self, '发动【计谕废立】');
            for (const kind of ['恐慌', '燃烧']) {
                if (self.Manger.Over || self.Arms <= 0) break;
                const [enemy] = self.getTarget(range, this.target);
                if (!enemy) break;
                enemy.beHurt(self, { type: 2, rate }, this);
                if (!self.Manger.Over && enemy.Arms > 0) enemy.applyContinuousDamage(kind, self, this, ongoing, 2);
            }
            return true;
        }
    },
    {
        id: 1353, name: '持绢履险',
        desc: '移除距离4内2名友军的有害效果，攻击、防御、谋略和速度各提高20至40点，受谋略影响，每回合减少初始加成的三分之一。',
        level: 'B', type: 2, target: 2, target_type: 'friend', limit: 4, rate: 40, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getTarget(range, this.target, 3);
            if (!allies.length) return false;
            const manager = self.Manger;
            const start = manager.Round;
            const base = levelValue(this.battleLevel, 20);
            const bonus = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, '发动【持绢履险】');
            for (const ally of allies) {
                ally.clearActiveDebuffs(this);
                ally.Storage.chijuanCleanup?.();
                const apply = value => ally.applyAttributeIncrease(this,
                    { atk: value, def: value, int: value, spd: value }, { refresh: true });
                let remove = apply(bonus);
                if (!remove) continue;
                manager.Record.pushActionRecord(self, ally, '的【持绢履险】使', `攻、防、谋、速各提高${bonus}点`, 1);
                const cleanup = () => {
                    remove?.();
                    ally.clearHook('回合开始时', tag);
                    delete ally.Storage.chijuanCleanup;
                };
                const tag = ally.addHook('回合开始时', this.name, () => {
                    const remaining = 3 - (manager.Round - start);
                    if (remaining <= 0) return cleanup();
                    remove();
                    remove = apply(keepTwoDecimal(bonus * remaining / 3));
                    if (!remove) cleanup();
                }, this, self, 'buff', true, cleanup);
                ally.Storage.chijuanCleanup = cleanup;
            }
            return true;
        }
    },
    {
        id: 1350, name: '枭姬',
        desc: '准备1回合，攻击敌军全体，伤害率80%至160%，再随机攻击其中2名存活敌军，伤害率70%至140%。',
        level: 'B', type: 2, target: 3, target_type: 'enemy', limit: 5, rate: 35,
        study: false, armies: [1], ready: true, causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                for (const [count, base] of [[this.target, 80], [2, 70]]) {
                    const rate = levelValue(this.battleLevel, base);
                    const attackGroup = {};
                    for (const enemy of self.getTarget(range, count)) {
                        if (self.Manger.Over || self.Arms <= 0) return;
                        enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
                    }
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, '发动【枭姬】');
            execute();
            return true;
        }
    },
    {
        id: 1351, name: '遗志',
        desc: '第3回合为我军步兵或弓兵前锋恢复极大量兵力（暂按全部可恢复伤兵）。此后无法恢复兵力，受到普通攻击时反击，伤害率42.5%至85%，持续到战斗结束。',
        level: 'B', type: 1, target: 1, target_type: 'team', limit: 6, rate: '--', study: false, armies: [2],
        callskill(self) {
            const front = effectTargets(self, this.limit, 3, 2, this).find(ally => ally.Posname === '前锋');
            if (!front || ![1, 2].includes(front.BisicArm)) return;
            const counterRate = levelValue(this.battleLevel, 42.5);
            const manager = self.Manger;
            manager.Record.pushRecord(self, '发动【遗志】');
            front.addHook('回合开始时', this.name, () => {
                if (manager.Round !== 3 || front.Arms <= 0) return;
                front.revocer(front.HurtArms, self, this.name);
                front.Storage.yizhiCounter = { skill: this, counterRate };
                manager.Record.pushActionRecord(self, front, '的【遗志】使',
                    `获得反击（伤害率${counterRate}%），且无法再恢复兵力，持续至战斗结束`, 1);
            }, this, self);
        }
    },
    {
        id: 1347, name: '算无遗策',
        desc: '使距离5内2名敌军的攻击、谋略各降低11→22点，持续2回合。期间目标每次试图发动主动战法时，均受到一次妖术诅咒伤害（伤害率70%→140%），发动失败也会触发。两项效果均受谋略影响。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 35,
        study: false, armies: [2], causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const loss = liveIntelligenceRate(this, self, 22, 0.15);
            // 伤害引擎使用百分数，倍率成长 0.01375 对应 1.375 个百分点。
            const rate = liveIntelligenceRate(this, self, 140, 1.375);
            manager.Record.pushRecord(self, '发动【算无遗策】');
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                const current = target.Storage.suanwuYice;
                if (current && current.loss >= loss) {
                    target.recordEffectConflict('攻击、谋略降低', { skill: this, hero: self }, current, current.loss > loss);
                } else {
                    current?.restore();
                    // 两次写入分别触发举贤决机和袭屯夺气，撤销不触发属性事件。
                    target.applyAttributeDelta('atk', -loss, { exact: true });
                    target.applyAttributeDelta('int', -loss, { exact: true });
                    const expiresRound = manager.Round + 2 + Number(target.LastActionRound === manager.Round);
                    const restore = () => {
                        target.Attrs.atk += loss;
                        target.Attrs.int += loss;
                        target.clearHook('行动状态清理', expiry);
                        delete target.Storage.suanwuYice;
                    };
                    const expiry = target.addHook('行动状态清理', this.name, () => {
                        if (manager.Round >= expiresRound) restore();
                    }, this, self, 'debuff', true, restore);
                    target.Storage.suanwuYice = { skill: this, source: self, loss, restore };
                    manager.Record.pushActionRecord(self, target, '的【算无遗策】使', `攻击、谋略各降低${loss}点，持续2回合`, 1);
                }
                if (!manager.Over && target.Arms > 0 && self.Arms > 0) {
                    target.applyContinuousDamage('妖术', self, this, rate, 2, false, null, { onActiveAttempt: true });
                }
            }
            return true;
        }
    },
    {
        id: 1348, name: '伪帝',
        desc: '每回合损失自身一定兵力（暂按当前兵力的3%），攻击提高19.5至39点，防御提高21至42点，持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 30, study: false, armies: [2],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const atk = levelValue(this.battleLevel, 19.5);
            const def = levelValue(this.battleLevel, 21);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【伪帝】，攻击提高${atk}点，防御提高${def}点，持续2回合`);
            if (self.Storage.weidiCostRound !== manager.Round) payTroopCost(self, this);
            self.Storage.weidiCostRound = manager.Round;
            changeAttributesTemporarily(self, self, this, { atk, def }, 2, 'buff', true);
            const tag = self.addHook('回合开始时', this.name, () => {
                if (self.Arms > 0) payTroopCost(self, this);
                self.Storage.weidiCostRound = manager.Round;
                self.clearHook('回合开始时', tag);
            }, this, self);
            return true;
        }
    },
    {
        id: 1345, name: '兵行巧变',
        desc: '准备1回合。攻击2人时伤害率130%至260%，降低敌方攻防谋20至40点，并提高我军2人攻防谋20至40点。攻击3人时伤害率100%至200%，降低敌方攻防谋40至80点。降低值受攻击影响，属性变化持续2回合。',
        level: 'A', type: 2, target: [2, 3], target_type: 'enemy', limit: 4, rate: 40,
        study: false, armies: [3], ready: true, causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const targets = self.getTarget(range, getRandomInt(...this.target));
                if (!targets.length) return;
                const group = targets.length === 3;
                const rate = levelValue(this.battleLevel, group ? 100 : 130);
                const base = levelValue(this.battleLevel, group ? 40 : 20);
                const loss = clacSkillAdditionRate(base, base / 150, self.Attrs.atk, keepTwoDecimal);
                const attrs = value => ({ atk: value, def: value, int: value });
                const { Record: record } = self.Manger;
                const attackGroup = {};
                for (const target of targets) {
                    target.beHurt(self, { attackGroup, type: 1, rate }, this);
                    if (self.Manger.Over || self.Arms <= 0) return;
                    if (target.Arms <= 0) continue;
                    reduceAttributesTemporarily(target, self, this, attrs(loss), 2);
                    record.pushActionRecord(self, target, '的【兵行巧变】使', `攻击、防御、谋略各降低${loss}点，持续2回合`, 1);
                }
                if (group) return;
                for (const ally of self.getTarget(range, 2, 2)) {
                    changeAttributesTemporarily(ally, self, this, attrs(base), 2, 'buff', true);
                    record.pushActionRecord(self, ally, '的【兵行巧变】使', `攻击、防御、谋略各提高${base}点，持续2回合`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, '发动【兵行巧变】');
            execute();
            return true;
        }
    },
    {
        id: 1346, name: '怯弱',
        desc: '前3回合使敌军单体攻击距离降低1，造成的策略攻击伤害降低18%至36%，受谋略影响。',
        level: 'D', type: 1, target: 1, target_type: 'enemy', limit: 5, rate: '--', study: false, armies: [3],
        callskill(self) {
            const [enemy] = effectTargets(self, this.limit, this.target, 1, this);
            if (!enemy) return;
            const base = levelValue(this.battleLevel, 18);
            const loss = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            self.Manger.Record.pushActionRecord(self, enemy, '发动【怯弱】使', '前3回合攻击距离降低1', 1);
            enemy.addState('inteDamageSub', loss, 3, this, self);
            enemy.Limit--;
            const tag = enemy.addHook('速度排序前', this.name, () => {
                if (self.Manger.Round < 4) return;
                enemy.Limit++;
                enemy.clearHook('速度排序前', tag);
            }, this, self, 'debuff');
        }
    },
    {
        id: 1343, name: '增援',
        desc: '准备1回合，为距离3内的两名我军恢复兵力，基础恢复率99%至198%，受谋略影响。',
        level: 'B', type: 2, target: 2, target_type: 'team', limit: 3, rate: 45, ready: true, study: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const recovery = intelligenceRecovery(self, levelValue(this.battleLevel, 99));
                for (const ally of self.getRecoveryTargets(range, this.target)) {
                    ally.revocer(recovery, self, this.name);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1344, name: '焚舟叩营',
        desc: '普攻后追击原目标，伤害率从1级的105%至155%成长到10级的210%至310%。使目标犹豫2回合，同时自身攻击属性下降50%，持续1回合。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 35, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const min = levelValue(this.battleLevel, 105);
            const max = levelValue(this.battleLevel, 155);
            const rate = getRandomInt(Math.round(min * 10), Math.round(max * 10)) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `的攻击发动【${this.name}】，伤害率${rate}%`);
            target.beHurt(self, { type: 1, rate }, this);
            if (self.Manger.Over || self.Arms <= 0) return;
            if (target.Arms > 0 && target.applyControl('activeLimit', 2, this, self)) {
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入犹豫2回合', 1);
            }
            if (self.Storage.fenzhouAttackPenaltyRound !== self.Manger.Round) {
                self.Storage.fenzhouAttackPenaltyRound = self.Manger.Round;
                changeAttributesTemporarily(self, self, this, { atk: keepTwoDecimal(self.Attrs.atk / 2) }, 1, 'debuff');
                record.pushRecord(self, `的【${this.name}】使自身攻击降低50%，持续1回合`, 1);
            }
        }
    },
    {
        id: 1341, name: '令明负榇',
        desc: '距离4内的两名我军骑兵或步兵，前3回合每回合攻击伤害提高3%至6%，最多叠加3次。第4回合起获得分兵，基础伤害率25%至50%，受速度影响。两项效果均持续至战斗结束。',
        level: 'A', type: 1, target: 2, target_type: 'team', limit: 4, rate: '--', study: false, armies: [3],
        callskill(self) {
            const candidates = self.getTarget(this.limit, Infinity, 2).filter(ally => [2, 3].includes(ally.BisicArm));
            const targets = pickRandomTargets(candidates, this.target);
            const bonus = levelValue(this.battleLevel, 3);
            const base = levelValue(this.battleLevel, 25);
            const splitRate = clacSkillAdditionRate(base, base / 150, self.Attrs.spd, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of commandRecipients(targets, this, self)) {
                const tag = ally.addHook('回合开始时', this.name, () => {
                    const round = self.Manger.Round;
                    if (round >= 1 && round <= 3) {
                        ally.addState('attackDamageAdd', bonus, -1, this, self, true);
                    } else if (round === 4) {
                        ally.applySplitAttack(splitRate, Infinity, this, self);
                        ally.clearHook('回合开始时', tag);
                    }
                }, this, self);
            }
        }
    },
    {
        id: 1342, name: '回马',
        desc: '受到普通攻击时反击，伤害率30.0%至60.0%。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        causesAttackDamage: true,
        callskill(self) {
            const counterRate = levelValue(this.battleLevel, 30);
            self.Storage.huimaCounter = { skill: this, counterRate };
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，反击伤害率${counterRate}%`);
        }
    },
    {
        id: 1338, name: '去疾',
        desc: '基础发动率120%。为距离2内的两名其他友军恢复兵力，恢复率31.5%至63.0%，受谋略影响。另有25%至35%几率为一名友军额外恢复大量兵力，额外恢复量暂按单人治疗量的两倍计算。',
        level: 'C', type: 2, target: 2, target_type: 'friend', limit: 2, rate: 120, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getRecoveryTargets(range, this.target, 3);
            if (!allies.length) return false;
            const recovery = intelligenceRecovery(self, levelValue(this.battleLevel, 31.5));
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) ally.revocer(recovery, self, this.name);
            if (getRandomBool(self.getRealSkillRate(levelValue(this.battleLevel, 25, 35)))) {
                const [ally] = self.getRecoveryTargets(range, 1, 3);
                ally?.revocer(recovery * 2, self, this.name);
            }
            return true;
        }
    },
    {
        id: 1339, name: '安抚军心',
        desc: '基础发动率25%至35%。移除距离3内两名我军的有害效果并立即恢复兵力，恢复率54.0%至108.0%，受谋略影响。',
        level: 'B', type: 2, target: 2, target_type: 'team', limit: 3, rate: 35, study: true,
        rateAtLevel: level => levelValue(level, 25, 35),
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getTarget(range, this.target, 2);
            if (!allies.length) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) ally.clearAllHarmfulEffects(this);
            const recovery = intelligenceRecovery(self, levelValue(this.battleLevel, 54));
            for (const ally of allies) ally.revocer(recovery, self, this.name);
            return true;
        }
    },
    {
        id: 1340, name: '骁勇',
        desc: '基础发动率30%。攻击距离3内1至2名敌军，伤害率75.0%至150.0%，使其造成的攻击伤害降低12.5%至25.0%，持续2回合。',
        level: 'C', type: 2, target: [1, 2], target_type: 'enemy', limit: 3, rate: 30, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target));
            if (!targets.length) return false;
            const rate = levelValue(this.battleLevel, 75);
            const reduction = levelValue(this.battleLevel, 12.5);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (self.Manger.Over || self.Arms <= 0) break;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (target.Arms > 0) target.addState('attackDamageSub', reduction, 2, this, self);
            }
            return true;
        }
    },
    {
        id: 1295, name: '移花接木',
        desc: '移除自身有害效果，提高防御，并援护距离2内其他友军，代其承受普通攻击，持续2回合。7级基础发动率36.7%，防御提高41.7点。',
        ...scaledEffect(25, 50, v => `移除自身有害效果，防御提高${v}点，并援护距离2内其他友军，代其承受普通攻击，持续2回合。`),
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 2, rate: 40, study: true,
        rateAtLevel: level => Math.round((30 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const bonus = this.effectValue();
            const manager = self.Manger;
            const allies = self.getTarget(range, Infinity, 3);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.clearAllHarmfulEffects(this);
            changeAttributesTemporarily(self, self, this, { def: bonus }, 2, 'buff', true);
            const endRound = manager.Round + 2;
            self.Storage.yihuaJiemuGuard = { allies, endRound, skill: this };
            const remove = () => { delete self.Storage.yihuaJiemuGuard; };
            const tag = self.addHook('回合开始时', this.name, () => {
                if (manager.Round < endRound) return;
                remove();
                self.clearHook('回合开始时', tag);
            }, this, self, 'buff', true, remove);
            manager.Record.pushRecord(self, `防御提高${bonus}点，并援护有效距离内友军，持续2回合`, 1);
            return true;
        }
    },
    {
        id: 1294, name: '魏武之泽',
        desc: '基础发动率40%。使距离2内最多2名我军免疫怯战，普攻和追击战法伤害提高，并分别判定是否获得连击。效果持续2回合。7级基础增伤12.5%，以80点谋略为基准，每额外150点谋略增加一个基础值；连击基础概率83.3%。',
        level: 'B', type: 2, target: 2, target_type: 'team', limit: 2, rate: 40, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const base = Math.round(7.5 * multiplier * 10) / 10;
            const bonus = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const baseChance = Math.round(50 * multiplier * 10) / 10;
            const chance = baseChance === 100 ? 100 : self.getRealSkillRate(baseChance);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(range, this.target, 2)) {
                ally.Storage.weiwuZhize?.remove();
                const endRound = manager.Round + 2;
                const doubleAttack = getRandomBool(chance);
                const grantDoubleAttack = () => {
                    if (doubleAttack && manager.Round < endRound && ally.State.doubleAttack.rounds <= 0) {
                        ally.State.doubleAttack = { rounds: 1, from: { hero: self, skill: this } };
                    }
                };
                const remove = () => {
                    delete ally.Storage.weiwuZhize;
                    if (ally.State.doubleAttack.from?.skill === this && ally.State.doubleAttack.from?.hero === self) {
                        ally.State.doubleAttack = { rounds: 0, from: { hero: null, skill: 0 } };
                    }
                    ally.clearHook('行动前', actionTag);
                    ally.clearHook('回合开始时', expiryTag);
                };
                const actionTag = ally.addHook('行动前', this.name, grantDoubleAttack, this, self, 'other');
                const expiryTag = ally.addHook('回合开始时', this.name, () => {
                    if (manager.Round >= endRound) remove();
                }, this, self, 'buff', true, remove);
                ally.Storage.weiwuZhize = { skill: this, source: self, bonus, endRound, remove };
                ally.State.attackLimit = { rounds: 0, from: { hero: null, skill: 0 } };
                ally.StateFlag.attackLimit = false;
                grantDoubleAttack();
                manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`,
                    `免疫怯战，普攻和追击伤害提高${bonus}%${doubleAttack ? '，获得连击' : ''}，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1293, name: '望族不息',
        desc: '自身每次实际受到策略攻击伤害后，有90%基础概率恢复兵力。7级基础恢复率113.3%，以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'C', type: 1, target: 1, target_type: 'self', limit: 3, rate: '--', study: false, armies: [2],
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const base = Math.round(68 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('实际受伤后', this.name, (_damage, info) => {
                if (self.Arms <= 0 || info?.type !== 2 || !getRandomBool(self.getRealSkillRate(90))) return;
                const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                self.revocer(calcRecoverAtRate(self.Arms, rate), self, this.name);
            }, this, self);
        }
    },
    {
        id: 1291, name: '帝临回光',
        desc: '第3回合起自身无法恢复兵力，攻击距离+1，并获得分兵；距离5内2名敌军陷入恐慌，伤害无视规避。所有效果持续至战斗结束。7级分兵和恐慌基础伤害率分别为41.7%和57.5%，以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'A', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: false, armies: [1],
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const scaled = firstLevelBase => {
                const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            };
            const splitRate = scaled(25);
            const panicRate = scaled(34.5);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const enemy of effectTargets(self, this.limit, 2, 1, this)) {
                enemy.scheduleCommandDamage('恐慌', self, this, panicRate, 3);
            }
            const tag = self.addHook('速度排序前', this.name, () => {
                if (manager.Round < 3) return;
                self.clearHook('速度排序前', tag);
                if (self.Arms <= 0) return;
                self.Storage.dilinHuiguangNoRecovery = true;
                self.Limit++;
                self.applySplitAttack(splitRate, Infinity, this, self);
                manager.Record.pushRecord(self, `的【${this.name}】使攻击距离+1，无法恢复兵力`, 1);
            }, this, self);
        }
    },
    {
        id: 1337, name: '洛水佳人',
        desc: '战前使距离3内的我军全体进入休整。整场战斗中，每名武将行动时独立以80.0%基础概率恢复兵力。基础恢复率由1级的45.0%提升至10级的90.0%，以80点谋略为基准，每额外150点谋略增加一个基础值。同一目标的指挥休整效果互相冲突。',
        level: 'S', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false, armies: [1],
        callskill(self) {
            if (!skillSupportsArmy(this, self.BisicArm)) return;
            const baseRate = 45 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const rate = clacSkillAdditionRate(baseRate, baseRate / 150, self.Attrs.int, keepTwoDecimal);
            const recovery = calcRecoverAtRate(self.Arms, rate);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】，恢复率${rate}%`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                applyCommandRest(self, ally, this, '行动时', () => {
                    if (manager.Round > 0 && !manager.Over && ally.Arms > 0 && getRandomBool(self.getRealSkillRate(80))) {
                        ally.revocer(recovery, self, this.name);
                    }
                });
            }
        }
    },
    {
        id: 1336, name: '胡笳离愁',
        desc: '基础发动率40%。为距离2内的2名我军武将立即恢复兵力（基础恢复率78.5%至157.0%），并使其休整1回合，在目标下次行动前再次恢复兵力（基础恢复率103.0%至206.0%）。两段恢复均以80点谋略为基准，每额外150点谋略增加一个基础恢复率。',
        level: 'B', type: 2, target: 2, target_type: 'team', limit: 2, rate: 40, study: false, armies: [2, 3],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!skillSupportsArmy(this, self.BisicArm) || (!forced && !getRandomBool(currentRate))) return false;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const recoveryAt = firstLevelRate => {
                const baseRate = firstLevelRate * multiplier;
                const rate = clacSkillAdditionRate(baseRate, baseRate / 150, self.Attrs.int, keepTwoDecimal);
                return calcRecoverAtRate(self.Arms, rate);
            };
            const immediate = recoveryAt(78.5);
            const rest = recoveryAt(103);
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getRecoveryTargets(range, this.target)) {
                ally.revocer(immediate, self, this.name);
                const tag = ally.addHook('行动前', `${this.name}休整`, () => {
                    ally.clearHook('行动前', tag);
                    record.pushRecord(ally, `的【${this.name}】休整效果生效`, 1);
                    ally.revocer(rest, self, this.name);
                }, this, self);
                record.pushActionRecord(self, ally, `的【${this.name}】使`, '进入休整状态，持续1回合', 1);
            }
            return true;
        }
    },
    {
        id: 1333, name: '掎角之势',
        desc: '基础发动率40%。对距离3内敌军分别发动一次攻击和一次策略攻击，两段独立选敌。攻击伤害率90.0%至180.0%，策略基础伤害率71.5%至143.0%，以80点谋略为基准，每额外150点谋略增加一个基础伤害率。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 40, study: true,
        causesAttackDamage: true, causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [attackTarget] = self.getTarget(range, this.target);
            if (!attackTarget) return false;
            const { Manger: manager } = self;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const attackRate = Math.round(900 * scale) / 10;
            const base = 71.5 * scale;
            const strategyRate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            attackTarget.beHurt(self, { type: 1, rate: attackRate }, this);
            if (!manager.Over && self.Arms > 0) {
                const [strategyTarget] = self.getTarget(range, this.target);
                if (strategyTarget) strategyTarget.beHurt(self, { type: 2, rate: strategyRate }, this);
            }
            return true;
        }
    },
    {
        id: 1332, name: '火兽冲锋',
        desc: '自身普攻伤害提高40.0%至80.0%。每回合行动前有50%基础概率攻击距离4内的1名敌军（伤害率80.0%至160.0%），并使下一次普攻伤害额外提高80.0%至160.0%。',
        level: 'A', type: 4, target: 1, target_type: 'enemy', limit: 4, rate: '--', study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self) {
            const { Manger: manager } = self;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(800 * scale) / 10;
            const basicBonus = Math.round(400 * scale) / 10;
            const effect = { basicBonus, nextBonus: 0 };
            self.Storage.huoshouChongfeng = effect;
            manager.Record.pushRecord(self, `发动【${this.name}】，普攻伤害提高${basicBonus}%`);
            self.addHook('行动前', this.name, () => {
                if (manager.Round < 1 || manager.Over || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(50))) return;
                const [target] = self.getTarget(this.limit, this.target);
                if (!target) return;
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, `发动攻击（伤害率${rate}%）`, 1);
                target.beHurt(self, { type: 1, rate }, this);
                if (manager.Over || self.Arms <= 0) return;
                effect.nextBonus = rate;
                manager.Record.pushRecord(self, `的【${this.name}】使下一次普攻伤害额外提高${rate}%`, 1);
            }, this, self);
        }
    },
    {
        id: 1331, name: '近攻',
        desc: '基础发动率30%。对距离3内最近的敌军发动一次攻击，伤害率100.0%至200.0%。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 30, study: true, armies: [2, 3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target, 1, { nearest: true });
            if (!target) return false;
            const rate = Math.round(1000 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            return true;
        }
    },
    {
        id: 1330, name: '二夫之勇',
        desc: '基础发动率35%。攻击距离4内最多2名敌军（伤害率70.0%至140.0%），随后使其造成的主动战法伤害降低25.0%至50.0%，受到的主动战法伤害提高12.5%至25.0%，持续2回合。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const { Manger: manager } = self;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(700 * scale) / 10;
            const reduction = Math.round(250 * scale) / 10;
            const vulnerability = Math.round(125 * scale) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (manager.Over || target.Arms <= 0) continue;
                target.addState('activeDamageSub', reduction, 2, this, self);
                target.addState('beActiveDamageAdd', vulnerability, 2, this, self);
            }
            return true;
        }
    },
    {
        id: 1329, name: '北疆白马',
        desc: '前3回合，使距离3内我军全体骑兵的攻击提高18.0至36.0点，速度提高25.0至50.0点。',
        level: 'C', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false, armies: [3],
        callskill(self) {
            const { Manger: manager } = self;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const atk = Math.round(180 * scale) / 10;
            const spd = Math.round(250 * scale) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const cavalry = self.getTarget(this.limit, Infinity, 2).filter(ally => ally.BisicArm === 3);
            for (const ally of commandRecipients(cavalry, this, self)) {
                const remove = ally.applyAttributeIncrease(this, { atk, spd });
                if (!remove) continue;
                manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, `攻击提高${atk}点、速度提高${spd}点，持续前3回合`, 1);
                const tag = ally.addHook('速度排序前', this.name, () => {
                    if (manager.Round < 4) return;
                    remove();
                    ally.clearHook('速度排序前', tag);
                }, this, self);
            }
        }
    },
    {
        id: 1328, name: '将倾之柱',
        desc: '基础发动率35%。对距离3内最多2名敌军发动策略攻击（基础伤害率42.5%至85.0%，受谋略影响），并使自身受到的攻击与策略攻击伤害降低24.5%至49.0%（受防御影响），持续2回合。以80点对应属性为基准，每额外150点增加一个基础值。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 35, study: false, armies: [3],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const enemies = self.getTarget(range, this.target);
            if (!enemies.length) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const damageBase = 42.5 * scale;
            const reductionBase = 24.5 * scale;
            const rate = clacSkillAdditionRate(damageBase, damageBase / 150, self.Attrs.int, keepTwoDecimal);
            const reduction = clacSkillAdditionRate(reductionBase, reductionBase / 150, self.Attrs.def, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const enemy of enemies) {
                if (manager.Over || self.Arms <= 0) break;
                enemy.beHurt(self, { attackGroup, type: 2, rate }, this);
            }
            if (!manager.Over && self.Arms > 0) {
                self.addState('beAttackDamageSub', reduction, 2, this, self);
                self.addState('beInteDamageSub', reduction, 2, this, self);
            }
            return true;
        }
    },
    {
        id: 1327, name: '诱敌',
        desc: '基础发动率25.0%至35.0%。挑衅距离2内1名敌军，并使其攻击降低19.5至39.0点，持续2回合。以80点谋略为基准，每额外150点谋略增加一个基础降幅。',
        level: 'D', type: 2, target: 1, target_type: 'enemy', limit: 2, rate: 35, study: true,
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const base = 19.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            if (!target.tryQiqinDefense('控制', self)) target.applyTaunt(self, this, 2);
            reduceAttributesTemporarily(target, self, this, { atk: reduction }, 2);
            record.pushActionRecord(self, target, `的【${this.name}】使`, `攻击降低${reduction}点，持续2回合`, 1);
            return true;
        }
    },
    {
        id: 1326, name: '长驱直入',
        desc: '前3回合使距离3内最多2名我军的防御提高11.5至23.0点，每回合分别以35.0%至70.0%的基础概率获得先手。以80点谋略为基准，每额外150点谋略增加一个基础防御值。',
        level: 'C', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--', study: true,
        callskill(self) {
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const chance = Math.round(350 * scale) / 10;
            const base = 11.5 * scale;
            const defense = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                const removeDefense = ally.applyAttributeIncrease(this, { def: defense });
                if (removeDefense) {
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, `防御提高${defense}点，持续前3回合`, 1);
                }
                const tag = ally.addHook('速度排序前', this.name, () => {
                    const round = manager.Round;
                    if (round >= 4) {
                        removeDefense?.();
                        ally.clearHook('速度排序前', tag);
                        return;
                    }
                    if (round < 1 || ally.Arms <= 0 || !getRandomBool(self.getRealSkillRate(chance))) return;
                    if (ally.State.firstAction.rounds < round) {
                        ally.State.firstAction = { rounds: round, from: { hero: self, skill: this } };
                        manager.Record.pushRecord(ally, `因【${this.name}】获得本回合先手`, 1);
                    }
                }, this, self);
            }
        }
    },
    {
        id: 1325, name: '四世三公',
        desc: '基础发动率35%。使我军全体各自对距离5内随机1名敌军发动一次攻击（伤害率75.0%至150.0%），每名武将独立选敌。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 35, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const rate = Math.round(750 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const team = self.BattleCamp === 'blue' ? manager.BlueTeam : manager.RedTeam;
            for (const ally of team.hero) {
                if (manager.Over) break;
                if (ally.Arms <= 0) continue;
                const [target] = ally.getTarget(range, this.target);
                if (!target) continue;
                manager.Record.pushActionRecord(ally, target, `受【${this.name}】影响对`, `发动攻击（伤害率${rate}%）`, 1);
                target.beHurt(ally, { type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1324, name: '银龙冲阵',
        desc: '基础发动率50%。对距离5内随机敌军发动2次攻击（伤害率75.0%至150.0%），每段独立选敌。使每次发动中首个实际受到伤害的目标所受攻击和策略伤害提高10.0%至20.0%，持续至战斗结束，最多叠加3次。以80点攻击为基准，每额外150点攻击增加一个基础增幅。',
        level: 'S', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 50, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(750 * scale) / 10;
            const base = 10 * scale;
            const bonus = Math.max(0, clacSkillAdditionRate(base, base / 150, self.Attrs.atk, keepTwoDecimal));
            let damaged = false;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (let hit = 0; hit < 2 && !manager.Over && self.Arms > 0; hit++) {
                const [target] = self.getTarget(range, this.target);
                if (!target) break;
                let damagedTarget;
                const damage = target.beHurt(self, { type: 1, rate }, this, null, (loss, recipient) => {
                    damagedTarget = recipient;
                    manager.Record.pushRecord(recipient, `损失 ${loss} 兵力(${recipient.Arms})`, 1);
                }) ?? 0;
                if (damage <= 0 || damaged || !damagedTarget) continue;
                damaged = true;
                if (manager.Over || damagedTarget.Arms <= 0 || bonus <= 0) continue;
                for (const name of ['beAttackDamageAdd', 'beInteDamageAdd']) {
                    const current = damagedTarget.getState(name, this.type, true);
                    if ((current?.yinlongLayers ?? 0) >= 3) continue;
                    const state = damagedTarget.addState(name, bonus, -1, this, self, true);
                    if (state) state.yinlongLayers = (state.yinlongLayers ?? 0) + 1;
                }
            }
            return true;
        }
    },
    {
        id: 1323, name: '藤甲突击',
        desc: '不受敌方指挥战法影响。每回合首次成功发动主动战法后，攻击距离4内至多2名敌军（伤害率50.0%至100.0%），并使其下次造成的攻击或策略攻击伤害降低25.0%至50.0%。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [2],
        ignoresEnemyCommands: true, causesAttackDamage: true,
        callskill(self) {
            const { Manger: manager } = self;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(500 * scale) / 10;
            const value = Math.round(250 * scale) / 10;
            let lastRound = 0;
            manager.Record.pushRecord(self, `发动【${this.name}】，免疫敌方指挥战法`);
            self.addHook('战法成功发动后', this.name, skill => {
                if (skill.type !== 2 || manager.Round <= lastRound || manager.Over || self.Arms <= 0) return;
                lastRound = manager.Round;
                const enemies = self.getTarget(4, 2);
                if (!enemies.length) return;
                manager.Record.pushRecord(self, `触发【${this.name}】`);
                const attackGroup = {};
                for (const enemy of enemies) {
                    if (manager.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
                    if (enemy.Arms <= 0 || enemy.hasStoredConflict('下次攻击或策略攻击伤害降低', this, self,
                        enemy.Storage.rattanAssault ?? enemy.Storage.duanshouNextAttack)) continue;
                    enemy.Storage.rattanAssault = { value, source: self, skill: this };
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `下次攻击或策略攻击伤害降低${value}%`, 1);
                }
            }, this, self);
        }
    },
    {
        id: 1322, name: '虎痴嗔怒',
        desc: '基础发动率35%。使距离4内攻击最高的敌军武将攻击、防御、谋略、速度降低18.5%至37.0%，持续2回合，并对其发动一次攻击（伤害率150.0%至300.0%）。降幅以80点攻击为基准，每额外150点攻击增加一个基础值。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, Infinity).sort((a, b) => b.Attrs.atk - a.Attrs.atk);
            if (!target) return false;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const base = 18.5 * scale;
            const percent = Math.min(100, Math.max(0, clacSkillAdditionRate(base, base / 150, self.Attrs.atk, keepTwoDecimal)));
            const values = Object.fromEntries(['atk', 'def', 'int', 'spd'].map(key =>
                [key, keepTwoDecimal(Math.max(0, target.Attrs[key]) * percent / 100)]));
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            reduceAttributesTemporarily(target, self, this, values, 2);
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `攻击、防御、谋略和速度降低${percent}%，持续2回合`, 1);
            target.beHurt(self, { type: 1, rate: Math.round(1500 * scale) / 10 }, this);
            return true;
        }
    },
    {
        id: 1321, name: '中宫追玺',
        desc: '战斗开始后，使距离2内我军全体受到的攻击和策略伤害各降低30.0%至60.0%。每次实际受到攻击或策略攻击伤害后，仅使对应减伤降低初始值的1/5，各自最多降低5次。',
        level: 'C', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: false, armies: [2],
        callskill(self) {
            const record = self.Manger.Record;
            const reduction = Math.round(300 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                const attack = ally.addState('beAttackDamageSub', reduction, -1, this, self);
                const strategy = ally.addState('beInteDamageSub', reduction, -1, this, self);
                if (!attack && !strategy) continue;
                ally.addHook('实际受伤后', this.name, (_damage, info) => {
                    const state = info?.type === 1 ? attack : info?.type === 2 ? strategy : null;
                    if (!state?.value) return;
                    const name = info.type === 1 ? 'beAttackDamageSub' : 'beInteDamageSub';
                    if (ally.getState(name, this.type, true) !== state) return;
                    state.value = keepTwoDecimal(state.value - reduction / 5);
                    const label = info.type === 1 ? '攻击' : '策略';
                    record.pushRecord(ally, `的【${this.name}】${label}减伤降低至${state.value}%`, 1);
                    if (state.value === 0) ally.delState(name, this);
                }, this, self);
            }
        }
    },
    {
        id: 1320, name: '千里单骑',
        desc: '基础发动率50%。普通攻击后追击原目标（攻击伤害率100.0%至200.0%），并按本次实际伤害恢复自身伤兵。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 50, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const rate = Math.round(1000 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            const damage = target.beHurt(self, { type: 1, rate }, this) ?? 0;
            if (damage > 0 && self.Arms > 0) self.revocer(damage, self, this.name);
        }
    },
    {
        id: 1319, name: '攻心',
        desc: '基础发动率40%。普通攻击后对原目标发动策略攻击（基础伤害率53.0%至106.0%），并按本次实际伤害恢复自身伤兵。以80点谋略为基准，每额外150点谋略增加一个基础伤害率。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 40, study: true,
        causesStrategyDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const base = 53 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            const damage = target.beHurt(self, { type: 2, rate }, this) ?? 0;
            if (damage > 0 && self.Arms > 0) self.revocer(damage, self, this.name);
        }
    },
    {
        id: 1318, name: '重谋',
        desc: '基础发动率35%。使距离3内1名我军武将的谋略提高8.4至16.8点，防御提高9.0至18.0点，持续3回合。两项均以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'C', type: 2, target: 1, target_type: 'team', limit: 3, rate: 35, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target, 2);
            if (!target) return false;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const intelligence = self.Attrs.int;
            const int = clacSkillAdditionRate(8.4 * scale, 8.4 * scale / 150, intelligence, keepTwoDecimal);
            const def = clacSkillAdditionRate(9 * scale, 9 * scale / 150, intelligence, keepTwoDecimal);
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            if (changeAttributesTemporarily(target, self, this, { int, def }, 3, 'buff', true)) {
                record.pushActionRecord(self, target, `的【${this.name}】使`, `谋略提高${int}点、防御提高${def}点，持续3回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1317, name: '激昂',
        desc: '每回合有30%基础概率使自身造成的攻击与策略伤害提高30.0%至60.0%，持续本回合。',
        ...scaledEffect(30, 60, v => `每回合有30%基础概率使自身造成的攻击与策略伤害提高${v}%，持续本回合。`),
        level: 'C', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            const { Manger: manager } = self;
            const bonus = this.effectValue();
            const stateNames = ['attackDamageAdd', 'inteDamageAdd'];
            const applied = new Map();
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('回合开始时', this.name, () => {
                if (manager.Round < 1 || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(30))) return;
                for (const name of stateNames) {
                    const state = self.addState(name, bonus, -1, this, self);
                    if (state) applied.set(name, state);
                }
            }, this, self);
            self.addHook('回合结束时', this.name, () => {
                for (const [name, state] of applied) {
                    if (self.getState(name, this.type, true) === state) self.delState(name, this);
                }
                applied.clear();
            }, this, self);
        }
    },
    {
        id: 1316, name: '衡众',
        desc: '基础发动率35%。为距离3内至多2名友军随机施加同一种效果：造成的攻击伤害提高，或受到的攻击伤害降低。持续3回合，首回合为6.0%至12.0%，之后每回合增加同等幅度。',
        level: 'B', type: 2, target: 2, target_type: 'friend', limit: 3, rate: 35, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getTarget(range, this.target, 3);
            if (!allies.length) return false;
            const { Manger: manager } = self;
            const base = 6 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const increase = getRandomBool(50);
            const name = increase ? 'attackDamageAdd' : 'beAttackDamageSub';
            const roundValue = rounds => Math.round(base * rounds * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) {
                const state = ally.addState(name, roundValue(1), 3, this, self);
                if (state) state.valueAtAction = remaining => roundValue(3 - remaining);
            }
            return true;
        }
    },
    {
        id: 1315, name: '霸王渡江',
        desc: '战斗中无法发动主动战法。每回合行动时有40%基础概率，对距离5内的敌军发动3次攻击，每次独立选取目标，伤害率75.0%至150.0%。每次攻击造成伤害后，基础发动率提高3个百分点，最多叠加5次。',
        level: 'A', type: 4, target: 1, target_type: 'enemy', limit: 5, rate: '--', study: false, armies: [3],
        preventsActiveSkills: true, causesAttackDamage: true,
        callskill(self) {
            const { Manger: manager } = self;
            const record = manager.Record;
            const level = this.battleLevel ?? 10;
            const rate = Math.round(750 * (1 + (level - 1) / 9)) / 10;
            let stacks = 0;
            record.pushRecord(self, `的【${this.name}】生效，本场战斗无法发动主动战法`);
            self.addHook('造成伤害后', this.name, (_attacker, _target, info, _skill, damage) => {
                if (info.type !== 1 || damage <= 0 || stacks >= 5) return;
                stacks++;
                record.pushRecord(self, `的【${this.name}】基础发动率提高至${40 + 3 * stacks}%`, 1);
            }, this, self);
            self.addHook('行动时', this.name, () => {
                if (manager.Round < 1 || manager.Over || self.Arms <= 0) return;
                const chance = self.getRealSkillRate(40 + 3 * stacks);
                if (!getRandomBool(chance)) return;
                record.pushRecord(self, `触发【${this.name}】（发动率${chance}%）`);
                for (let hit = 0; hit < 3 && !manager.Over && self.Arms > 0; hit++) {
                    const [enemy] = self.getTarget(this.limit, 1);
                    if (!enemy) break;
                    enemy.beHurt(self, { type: 1, rate }, this);
                }
            }, this, self);
        }
    },
    {
        id: 1314, name: '六宫无怨',
        desc: '前3回合使距离3内我军群体（2至3名）受到的攻击和策略伤害降低13.0%至26.0%。以80点谋略为基准，每额外150点增加一个基础值。同时使自身及距离3内1名友军在首回合获得洞察。',
        level: 'B', type: 1, target: [2, 3], target_type: 'team', limit: 3, rate: '--', study: false, armies: [1],
        callskill(self) {
            const manager = self.Manger;
            const base = 13 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, getRandomInt(...this.target), 2, this)) {
                ally.addState('beAttackDamageSub', reduction, 3, this, self);
                ally.addState('beInteDamageSub', reduction, 3, this, self);
            }
            const [ally] = self.getTarget(this.limit, 1, 3);
            for (const target of commandRecipients(ally ? [self, ally] : [self], this)) {
                target.grantInsight(this, 1);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '首回合获得洞察', 1);
            }
        }
    },
    {
        id: 1313, name: '枪阵',
        desc: '发动率35%。准备1回合，对距离3内至多2名敌军各发动一次攻击（伤害率87.5%至175.0%），随后使其防御降低15至30点，持续2回合。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 35, study: true, ready: true, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!skillSupportsArmy(this, self.BisicArm)) return false;
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(875 * scale) / 10;
            const defenseLoss = Math.round(150 * scale) / 10;
            const execute = () => {
                const attackGroup = {};
                for (const enemy of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
                    if (manager.Over || enemy.Arms <= 0) continue;
                    reduceAttributesTemporarily(enemy, self, this, { def: defenseLoss }, 2);
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `防御降低${defenseLoss}点，持续2回合`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1312, name: '双艳',
        desc: '基础发动率25%至40%。使距离5内最多2名敌军暴走，并分别以50.0%至100.0%的基础概率使其普通攻击距离降低1，持续2回合。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 40, study: false, armies: [2],
        rateAtLevel: level => Math.round((25 + (level - 1) * 15 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const chance = Math.round(50 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const expiresRound = manager.Round + 2;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) {
                if (target.applyControl('rage', 2, this, self)) {
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入暴走，持续2回合', 1);
                }

                if (!getRandomBool(self.getRealSkillRate(chance))) continue;
                target.tryChengyuDebuff('special', self);
                const current = target.Storage.shuangyanRangePenalty;
                if (current) {
                    current.expiresRound = expiresRound;
                } else {
                    const penalty = { expiresRound };
                    target.Storage.shuangyanRangePenalty = penalty;
                    target.Limit--;
                    const restore = () => {
                        if (target.Storage.shuangyanRangePenalty !== penalty) return;
                        target.Limit++;
                        delete target.Storage.shuangyanRangePenalty;
                    };
                    const tag = target.addHook('速度排序前', '普攻距离降低到期', () => {
                        if (manager.Round < penalty.expiresRound) return;
                        restore();
                        target.clearHook('速度排序前', tag);
                    }, this, self, 'debuff', true, restore);
                }
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '普通攻击距离降低1，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1308, name: '蜀中老将',
        desc: '基础发动率30%。使距离3内我军全体攻击提高15.0至30.0点，持续2回合。',
        level: 'C', type: 2, target: 3, target_type: 'team', limit: 3, rate: 30, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const bonus = Math.round(15 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(range, this.target, 2)) {
                if (changeAttributesTemporarily(ally, self, this, { atk: bonus }, 2, 'buff', true)) {
                    record.pushActionRecord(self, ally, `的【${this.name}】使`, `攻击提高${bonus}点，持续2回合`, 1);
                }
            }
            return true;
        }
    },
    {
        id: 1309, name: '谨言',
        desc: '基础发动率30%。使距离3内最多2名其他友军受到策略攻击的伤害降低8.0%至16.0%，持续2回合。以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'D', type: 2, target: 2, target_type: 'friend', limit: 3, rate: 30, study: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getTarget(range, this.target, 3);
            if (!allies.length) return false;
            const manager = self.Manger;
            const base = Math.round(8 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) {
                ally.addState('beInteDamageSub', reduction, 2, this, self);
            }
            return true;
        }
    },
    {
        id: 1310, name: '险途暗渡',
        desc: '基础发动率45%。攻击距离4内最多2名敌军，伤害率80.0%至160.0%，并施加1回合动摇，伤害率40.0%至80.0%，同时使其士气降低5.0至10.0。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 45, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(80 * scale * 10) / 10;
            const shakenRate = Math.round(40 * scale * 10) / 10;
            const moraleLoss = Math.round(5 * scale * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (manager.Over || self.Arms <= 0 || target.Arms <= 0) continue;
                target.applyContinuousDamage('动摇', self, this, shakenRate, 1, false, null, { atAction: true });
                target.Morale = Math.max(0, keepTwoDecimal(target.Morale - moraleLoss));
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                    `士气降低${moraleLoss}（当前${target.Morale}）`, 1);
            }
            return true;
        }
    },
    {
        id: 1311, name: '黄天余音',
        desc: '基础发动率120%。吸取距离4内1名敌军的攻击、防御、谋略和速度，持续1回合。10级时，80点谋略下各吸取26点，每额外50点谋略多吸取10点。自身获得吸取值，1名其他友军获得其120%。',
        describeEffect(attrs) {
            const amount = huangtianAbsorption(this.battleLevel, attrs.int);
            return `按面板谋略估算，吸取敌军单体攻、防、谋、速各${amount}点，自身获得等量属性，另1名友军各获得${keepTwoDecimal(amount * 1.2)}点，持续1回合。实际数值随发动时谋略变化。`;
        },
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 120, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const [ally] = self.getTarget(range, 1, 3);
            const amount = huangtianAbsorption(this.battleLevel, self.Attrs.int);
            const allyAmount = keepTwoDecimal(amount * 1.2);
            const values = { atk: amount, def: amount, int: amount, spd: amount };
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            reduceAttributesTemporarily(target, self, this, values, 1);
            record.pushActionRecord(self, target, `的【${this.name}】使`, `攻、防、谋、速各降低${amount}点，持续1回合`, 1);
            if (changeAttributesTemporarily(self, self, this, values, 1, 'buff', true)) {
                record.pushRecord(self, `的【${this.name}】使攻、防、谋、速各提高${amount}点，持续1回合`, 1);
            }
            if (ally && changeAttributesTemporarily(ally, self, this,
                { atk: allyAmount, def: allyAmount, int: allyAmount, spd: allyAmount }, 1, 'buff', true)) {
                record.pushActionRecord(self, ally, `的【${this.name}】使`, `攻、防、谋、速各提高${allyAmount}点，持续1回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1307, name: '先登死士',
        desc: '基础发动率40%。自身谋略降低30点，获得洞察，并在受到普通攻击时反击。反击伤害率87.5%至175.0%，效果持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 40, study: false, armies: [2],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const endRound = manager.Round + 2;
            const counterRate = Math.round(87.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.grantInsight(this, endRound - 1);
            self.Storage.xiandengCounter = { skill: this, counterRate, endRound };
            const clearCounter = () => { delete self.Storage.xiandengCounter; };
            const counterTag = self.addHook('速度排序前', '反击到期', () => {
                if (manager.Round < endRound) return;
                clearCounter();
                self.clearHook('速度排序前', counterTag);
            }, this, self, 'buff', true, clearCounter);

            const currentPenalty = self.Storage.xiandengIntPenalty;
            if (currentPenalty) {
                currentPenalty.endRound = endRound;
            } else {
                const penalty = { endRound };
                self.Storage.xiandengIntPenalty = penalty;
                self.applyAttributeDelta('int', -30);
                const clearPenalty = () => {
                    if (self.Storage.xiandengIntPenalty !== penalty) return;
                    self.Attrs.int = keepTwoDecimal(self.Attrs.int + 30);
                    delete self.Storage.xiandengIntPenalty;
                };
                const penaltyTag = self.addHook('速度排序前', '谋略降低到期', () => {
                    if (manager.Round < penalty.endRound) return;
                    clearPenalty();
                    self.clearHook('速度排序前', penaltyTag);
                }, this, self, 'debuff', true, clearPenalty);
            }
            manager.Record.pushRecord(self,
                `的【${this.name}】使自身谋略降低30点，获得洞察与反击（伤害率${counterRate}%），持续2回合`, 1);
            return true;
        }
    },
    {
        id: 1305, name: '存嗣流愿',
        desc: '基础发动率30%至40%。以自身一定兵力为代价，使距离5内最多2名其他友军各规避下一次攻击或策略攻击。',
        level: 'B', type: 2, target: 2, target_type: 'friend', limit: 5, rate: 40, study: false, armies: [1],
        rateAtLevel: level => Math.round((30 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getTarget(range, this.target, 3);
            if (!allies.length) return false;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            payTroopCost(self, this);
            for (const ally of allies) {
                if (ally.Storage.cunsiEvasion) continue;
                ally.Storage.cunsiEvasion = true;
                record.pushActionRecord(self, ally, `的【${this.name}】使`, '获得1次规避', 1);
            }
            return true;
        }
    },
    {
        id: 1306, name: '措手不及',
        desc: '第4至6回合，距离4内的2名敌军每回合各以50.0%至80.0%的基础概率陷入怯战，无法普通攻击，概率受士气影响。',
        ...scaledEffect(50, 80, v => `第4至6回合，2名敌军每回合各有${v}%基础概率陷入怯战，受士气影响。`),
        level: 'B', type: 1, target: 2, target_type: 'enemy', limit: 4, rate: '--', study: true,
        callskill(self) {
            const manager = self.Manger;
            const base = this.effectValue();
            const targets = effectTargets(self, this.limit, this.target, 1, this);
            manager.Record.pushRecord(self, `发动【${this.name}】，目标：${targets.map(target => target.Name).join('、')}`);
            for (const target of targets) {
                target.addHook('回合开始时', '逐回合怯战判定', () => {
                    if (manager.Round < 4 || manager.Round > 6) return;
                    const chance = self.getRealSkillRate(base);
                    const triggered = getRandomBool(chance);
                    manager.Record.pushRecord(target, `的【${this.name}】怯战判定（${chance}%）：${triggered ? '成功' : '失败'}`, 1);
                    if (!triggered || !target.applyControl('attackLimit', 1, this, self)) return;
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入怯战1回合', 1);
                }, this, self, 'debuff');
            }
        }
    },
    {
        id: 1303, name: '金吾飞将',
        desc: '基础发动率35%。先攻击距离5内一名处于混乱或暴走的敌军，再独立选择一名敌军进行攻击并使其混乱2回合。两段伤害率均为137.5%至275.0%。',
        level: 'S', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 35, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const candidates = self.getTarget(range, Infinity);
            if (!candidates.length) return false;
            const controlled = candidates.filter(target => target.State.confusion.rounds > 0 || target.State.rage.rounds > 0);
            const rate = Math.round(137.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            if (controlled.length) {
                controlled[getRandomInt(0, controlled.length - 1)].beHurt(self, { type: 1, rate }, this);
            }
            if (manager.Over || self.Arms <= 0) return true;
            const [target] = self.getTarget(range, this.target);
            if (!target) return true;
            target.beHurt(self, { type: 1, rate }, this);
            if (!manager.Over && target.Arms > 0 && target.applyControl('confusion', 2, this, self)) {
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入混乱，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1304, name: '疾风迅雷',
        desc: '获得全程先手。第3回合起，普通攻击命中后有20.0%至40.0%的基础概率使目标混乱1回合。',
        ...scaledEffect(20, 40, v => `获得全程先手。第3回合起，普通攻击命中后有${v}%基础概率使目标混乱1回合。`),
        level: 'B', type: 1, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const chance = this.effectValue();
            const manager = self.Manger;
            self.State.firstAction = { rounds: Infinity, from: { hero: self, skill: this } };
            manager.Record.pushRecord(self, `发动【${this.name}】，获得全程先手`);
            self.addHook('造成伤害后', '普攻命中判定混乱', (_attacker, target, info, _skill, damage) => {
                if (manager.Round < 3 || !info.isBasicAttack || info.isSplitAttack || info.isCounterattack ||
                    damage <= 0 || target.Arms <= 0 ||
                    !getRandomBool(self.getRealSkillRate(chance))) return;
                if (target.applyControl('confusion', 1, this, self)) {
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入混乱，持续1回合', 1);
                }
            }, this, self, 'other', false);
        }
    },
    {
        id: 1301, name: '将门虎女',
        desc: '基础发动率35%。对距离5内最多2名敌军造成100.0%至200.0%攻击伤害，并使其无法恢复兵力，持续2回合。施加后本回合内，目标每次受到攻击伤害时有80%基础概率触发一次动摇，伤害率30.0%至60.0%。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 35, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(100 * scale * 10) / 10;
            const shakenRate = Math.round(30 * scale * 10) / 10;
            const manager = self.Manger;
            const round = manager.Round;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (manager.Over || self.Arms <= 0 || target.Arms <= 0) continue;
                if (applyNoRecover(target, round + 2, self, this)) {
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '无法恢复兵力，持续2回合', 1);
                }
                const tag = target.addHook('实际受伤后', '受攻击触发动摇', (_damage, info) => {
                    if (manager.Round !== round || info?.type !== 1 || target.Arms <= 0 || self.Arms <= 0) return;
                    if (getRandomBool(self.getRealSkillRate(80))) {
                        target.beHurt(self, { type: 3, rate: shakenRate, kind: '动摇', activeTargetRedirected: true }, this);
                    }
                }, this, self, 'debuff');
                const expiry = target.addHook('回合结束时', '动摇触发到期', () => {
                    target.clearHook('实际受伤后', tag);
                    target.clearHook('回合结束时', expiry);
                }, this, self, 'other', false);
            }
            return true;
        }
    },
    {
        id: 1302, name: '定军扬威',
        desc: '基础发动率120%。攻击距离3内随机1至2名敌军并挑衅，伤害率60.0%至120.0%。自身受到的攻击伤害降低12.5%至25.0%，以80点防御为基准，每额外150点防御增加一个基础值。',
        level: 'A', type: 2, target: [1, 2], target_type: 'enemy', limit: 3, rate: 120, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target));
            if (!targets.length) return false;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(60 * scale * 10) / 10;
            const base = Math.round(12.5 * scale * 10) / 10;
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.def, keepTwoDecimal);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms <= 0) continue;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (!manager.Over && target.Arms > 0 && !target.tryQiqinDefense('控制', self)) target.applyTaunt(self, this);
            }
            if (!manager.Over && self.Arms > 0) self.addState('beAttackDamageSub', reduction, 0, this, self);
            return true;
        }
    },
    {
        id: 1298, name: '天下无双',
        desc: '前4回合，自身攻击提高22.5至45.0点，攻击距离+2，并获得洞察。受到普通攻击时反击，反击伤害率100.0%至200.0%，同时挑衅敌军全体。',
        level: 'S', type: 4, target: 1, target_type: 'self', limit: 5, rate: '--', study: false, armies: [3],
        callskill(self) {
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const attackBonus = Math.round(22.5 * scale * 10) / 10;
            const counterRate = Math.round(100 * scale * 10) / 10;
            const manager = self.Manger;
            const enemies = self.BattleCamp === 'blue' ? manager.RedTeam.hero : manager.BlueTeam.hero;
            const removeAttackBonus = self.applyAttributeIncrease(this, { atk: attackBonus });
            self.Limit += 2;
            self.grantInsight(this, 4);
            self.Storage.tianxiaWushuangCounter = { skill: this, counterRate };
            manager.Record.pushRecord(self, `发动【${this.name}】，前4回合攻击提高${attackBonus}点、攻击距离+2，获得洞察与反击（伤害率${counterRate}%）`);
            const tag = self.addHook('速度排序前', this.name, () => {
                if (manager.Round < 1) return;
                if (manager.Round <= 4 && self.Arms > 0) {
                    for (const enemy of enemies) {
                        if (enemy.Arms > 0) enemy.applyTaunt(self, this);
                    }
                    return;
                }
                removeAttackBonus?.();
                self.Limit -= 2;
                delete self.Storage.tianxiaWushuangCounter;
                for (const enemy of enemies) {
                    if (enemy.State.taunt.from.hero !== self || enemy.State.taunt.from.skill !== this) continue;
                    enemy.State.taunt = { rounds: 0, from: { hero: null, skill: 0 } };
                    enemy.StateFlag.taunt = false;
                }
                self.clearHook('速度排序前', tag);
            }, this, self, 'other', false);
        }
    },
    {
        id: 1299, name: '谋定后动',
        desc: '开始准备主战法时，有50.0%至100.0%的概率获得洞察，持续2回合。发动主动战法后，有相同的概率使距离2内最多2名我军的攻击、防御和谋略各提高27.5至55.0点，持续2回合。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 2, rate: '--', study: true,
        callskill(self) {
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const chance = Math.round(50 * scale * 10) / 10;
            const bonus = Math.round(27.5 * scale * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('开始准备战法时', '准备主战法获得洞察', skill => {
                if (skill?.type !== 2 || skill.id !== self.Skill || !getRandomBool(self.getRealSkillRate(chance))) return;
                self.grantInsight(this, manager.Round + 1);
                manager.Record.pushRecord(self, `的【${this.name}】使自身获得洞察，持续2回合`, 1);
            }, this, self, 'other', false);
            self.addHook('战法成功发动后', '主动战法提升属性', skill => {
                if (skill?.type !== 2 || !getRandomBool(self.getRealSkillRate(chance))) return;
                for (const ally of self.getTarget(this.limit, 2, 2)) {
                    if (changeAttributesTemporarily(ally, self, this, { atk: bonus, def: bonus, int: bonus }, 2, 'buff', true)) {
                        manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`,
                            `攻击、防御和谋略各提高${bonus}点，持续2回合`, 1);
                    }
                }
            }, this, self, 'other', false);
        }
    },
    {
        id: 1300, name: '决绝',
        desc: '基础发动率35%。使距离4内1名敌军犹豫，并使其受到的策略攻击伤害提高14.0%至28.0%，持续2回合。以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const base = Math.round(14 * scale * 10) / 10;
            const bonus = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            if (target.applyControl('activeLimit', 2, this, self)) {
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入犹豫，持续2回合', 1);
            }
            target.addState('beInteDamageAdd', bonus, 2, this, self);
            return true;
        }
    },
    {
        id: 1297, name: '麦城追殇',
        desc: '以自身一定兵力为代价，提高主动战法伤害25.0%至50.0%，持续1回合，并对距离3内最多2名敌军发动攻击，伤害率50.0%至100.0%。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 35, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(50 * scale * 10) / 10;
            const bonus = Math.round(25 * scale * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            payTroopCost(self, this);
            self.addState('activeDamageAdd', bonus, 1, this, self);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1290, name: '索敌',
        desc: '基础发动率35%。先移除距离3内最多2名敌军的可驱散增益，再对其发动攻击。伤害率为37.5%（1级）、62.5%（7级）或75.0%（10级）。',
        ...scaledEffect(37.5, 75, v => `移除最多2名敌军的可驱散增益，再对其发动攻击，伤害率${v}%。`),
        level: 'D', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 35, study: true,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const rate = this.effectValue();
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) {
                target.clearActiveBuffs();
                record.pushActionRecord(self, target, `的【${this.name}】使`, '移除可驱散的有益效果', 1);
            }
            const attackGroup = {};
            for (const target of targets) {
                if (self.Manger.Over || self.Arms <= 0) break;
                if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1289, name: '怯心夺志',
        desc: '普通攻击后追击原目标，使其陷入犹豫1回合。基础发动率和伤害率分别为25.0%和100.0%（1级）、28.3%和166.7%（7级）或30.0%和200.0%（10级）。',
        level: 'A', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 30, study: true,
        rateAtLevel: level => Math.round((25 + (level - 1) * 5 / 9) * 10) / 10,
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const rate = Math.round(100 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (self.Manger.Over || target.Arms <= 0 || !target.applyControl('activeLimit', 1, this, self)) return;
            record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入犹豫1回合', 1);
        }
    },
    {
        id: 1288, name: '红颜铁骑',
        desc: '每回合可进行两次普通攻击，且攻击属性提高25.0点（1级）、41.7点（7级）或50.0点（10级），持续整场战斗。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        callskill(self) {
            const bonus = Math.round(25 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            self.applyAttributeIncrease(this, { atk: bonus });
            self.State.doubleAttack = { rounds: Infinity, from: { hero: self, skill: this } };
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，攻击提高${bonus}点，获得全程连击`);
        }
    },
    {
        id: 1287, name: '黄天当立',
        desc: '基础发动率35%。准备1回合，使距离5内敌军全体陷入妖术诅咒，持续2回合。每次诅咒造成伤害后恢复自身兵力。7级基础伤害率150.0%、恢复率50.0%，均以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'A', type: 2, target: 3, target_type: 'enemy', limit: 5, rate: 35, study: false, ready: true, armies: [3],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
                const scaledRate = (firstLevelBase, intelligence) => {
                    const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                    return clacSkillAdditionRate(base, base / 150, intelligence, keepTwoDecimal);
                };
                const damageRate = scaledRate(90, self.Attrs.int);
                self.addHook('造成伤害后', this.name, (_attacker, _target, info, skill, damage) => {
                    if (skill !== this || info.type !== 4 || info.kind !== '妖术' || damage <= 0 || self.Arms <= 0) return;
                    self.revocer(calcRecoverAtRate(self.Arms, scaledRate(30, self.Attrs.int)), self, this.name);
                }, this, self);
                for (const target of self.getTarget(range, this.target)) {
                    target.applyContinuousDamage('妖术', self, this, damageRate, 2);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1286, name: '连环',
        desc: '基础发动率45%。准备1回合，先对距离4内最远的敌军单体发动策略攻击，再在有效距离内重新随机选择一名敌军发动策略攻击。7级两段基础伤害率为110.0%和165.0%，均以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 45, study: true, ready: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
                const attack = (target, firstLevelRate) => {
                    const base = Math.round(firstLevelRate * multiplier * 10) / 10;
                    const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                    target.beHurt(self, { type: 2, rate }, this);
                };
                const [first] = self.getTarget(range, this.target, 1, { farthest: true });
                if (!first) return;
                attack(first, 66);
                if (self.Manger.Over || self.Arms <= 0) return;
                const [second] = self.getTarget(range, this.target);
                if (second) attack(second, 99);
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1285, name: '激水之疾',
        desc: '基础发动率35%。对距离4内最多2名敌军发动策略攻击，7级基础伤害率150.0%，以80点谋略为基准，每额外150点谋略增加一个基础值。士气低于施法者的目标额外降低谋略（7级16.7点），持续1回合。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const base = Math.round(90 * multiplier * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const reduction = Math.round(10 * multiplier * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (self.Manger.Over || self.Arms <= 0) break;
                target.beHurt(self, { attackGroup, type: 2, rate }, this);
                if (self.Manger.Over || target.Arms <= 0 || target.Morale >= self.Morale) continue;
                reduceAttributesTemporarily(target, self, this, { int: reduction }, 1);
                record.pushActionRecord(self, target, `的【${this.name}】使`, `谋略降低${reduction}点，持续1回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1284, name: '酒池肉林',
        desc: '前2回合使我军全体受到的所有伤害降低，以董卓发动指挥战法时的防御计算。10级减伤为32%且每高于80点防御1点增加0.2个百分点，上限100%；7级按10级数值的5/6结算。第3回合我军全体造成的所有伤害大幅降低，第4回合起董卓造成攻击伤害时按实伤恢复兵力（7级29.2%，10级35.0%），持续到战斗结束。',
        level: 'S', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false, armies: [2],
        callskill(self) {
            const level = this.battleLevel ?? 10;
            const scale = (1 + (level - 1) / 9) / 2;
            const fullLevelReduction = Math.min(100, Math.max(0, 32 + (self.Attrs.def - 80) * 0.2));
            const reduction = keepTwoDecimal(fullLevelReduction * scale);
            const recoveryRate = Math.round(35 * scale * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】，前2回合减伤${reduction}%，第4回合起攻击伤害恢复率${recoveryRate}%`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                const reductionScope = availableReduction(ally, this, self);
                ally.Storage.jiuchiRoulin ??= { skill: this, source: self, reduction, reductionScope, protected: !!reductionScope };
            }
            self.addHook('造成伤害后', this.name, (_attacker, _target, info, _skill, damage) => {
                if (manager.Round < 4 || self.Arms <= 0 || damage <= 0 || ![1, 3].includes(info.type)) return;
                self.revocer(Math.floor(damage * recoveryRate / 100), self, this.name);
            }, this, self);
        }
    },
    {
        id: 1283, name: '火积',
        desc: '基础发动率45%。普通攻击后对原目标立即造成燃烧伤害，并移除其可驱散的有益效果。基础伤害率为96.0%（1级）、160.0%（7级）或192.0%（10级），以80点谋略为基准，每额外150点谋略增加一个基础伤害率。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 45, study: false, armies: [1],
        causesStrategyDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const level = this.battleLevel ?? 10;
            const base = Math.round(96 * (1 + (level - 1) / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const record = self.Manger.Record;
            record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 4, rate, kind: '燃烧' }, this);
            if (target.Arms > 0) {
                target.clearActiveBuffs();
                record.pushActionRecord(self, target, `的【${this.name}】使`, '移除可驱散的有益效果', 1);
            }
        }
    },
    {
        id: 1282, name: '合流',
        desc: '基础发动率40%。为自身和距离3内1名友军恢复兵力。基础恢复率为65.5%（1级）、109.2%（7级）或131.0%（10级），以80点谋略为基准，每额外150点谋略增加一个基础恢复率。',
        level: 'B', type: 2, target: 1, target_type: 'self', limit: 3, rate: 40, study: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const level = this.battleLevel ?? 10;
            const base = Math.round(65.5 * (1 + (level - 1) / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const recovery = calcRecoverAtRate(self.Arms, rate);
            const allies = self.getRecoveryTargets(range, this.target, 3);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，恢复率${rate}%`);
            self.revocer(recovery, self, this.name);
            for (const ally of allies) ally.revocer(recovery, self, this.name);
            return true;
        }
    },
    {
        id: 1281, name: '形兵列阵',
        desc: '我方出战3名武将且兵系各不相同时生效。前锋受到的所有伤害降低12.5%（1级）、20.8%（7级）或25.0%（10级），中军获得先手，大营攻击距离+1，持续整场战斗。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: false,
        callskill(self) {
            const manager = self.Manger;
            const { hero: team } = self.BattleCamp === 'blue' ? manager.BlueTeam : manager.RedTeam;
            if (team.length !== 3 || new Set(team.map(ally => ally.BisicArm)).size !== 3) return;
            const level = this.battleLevel ?? 10;
            const reduction = Math.round(12.5 * (1 + (level - 1) / 9) * 10) / 10;
            const record = manager.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                const reductionScope = ally.Posname === '前锋' && availableReduction(ally, this, self);
                if (ally.Posname === '前锋' && !reductionScope) continue;
                if (ally.Storage.xingbingLiezhen) continue;
                ally.Storage.xingbingLiezhen = { skill: this, source: self, reductionScope };
                let message;
                if (ally.Posname === '前锋') {
                    ally.Storage.xingbingLiezhen.reduction = reduction;
                    message = `${reductionScope.label}${reduction}%`;
                } else if (ally.Posname === '中军') {
                    ally.State.firstAction = { rounds: Infinity, from: { hero: self, skill: this } };
                    message = '获得全程先手';
                } else {
                    ally.Limit += 1;
                    message = '攻击距离提高1';
                }
                record.pushActionRecord(self, ally, `的【${this.name}】使`, message, 1);
            }
        }
    },
    {
        id: 1279, name: '折戟强攻',
        desc: '基础发动率30%。攻击距离4内最多2名敌军，伤害率为112.5%（1级）、187.5%（7级）或225.0%（10级）。攻击结算后自身攻击降低50%，持续1回合。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 30, study: true, armies: [2, 3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const level = this.battleLevel ?? 10;
            const rate = Math.round(112.5 * (1 + (level - 1) / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (self.Manger.Over || self.Arms <= 0) break;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            if (!self.Manger.Over && self.Arms > 0) {
                changeAttributesTemporarily(self, self, this, { atk: keepTwoDecimal(self.Attrs.atk * 0.5) }, 1, 'debuff');
                record.pushRecord(self, `的【${this.name}】使自身攻击降低50%，持续1回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1278, name: '侵掠如火',
        desc: '战斗中可优先行动，攻击类主动战法的基础发动率提高10.0→20.0个百分点。进行攻击时有30%基础概率使本次攻击伤害提高25%→50%。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [2],
        callskill(self) {
            const rateBonus = levelValue(this.battleLevel, 10);
            const damageBonus = levelValue(this.battleLevel, 25);
            self.State.firstAction = { rounds: Infinity, from: { hero: self, skill: this } };
            self.Storage.qinlueRuhuo = { skill: this, rateBonus, damageBonus };
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，获得先手，攻击类主动战法基础发动率提高${rateBonus}个百分点`);
        }
    },
    {
        id: 1277, name: '经久善战',
        desc: '基础发动率30%。我军全体防御提高17.5点（1级）、29.2点（7级）或35.0点（10级），持续2回合。',
        level: 'C', type: 2, target: 3, target_type: 'team', limit: 3, rate: 30, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const bonus = Math.round(17.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(range, this.target, 2)) {
                changeAttributesTemporarily(ally, self, this, { def: bonus }, 2, 'buff', true);
                record.pushActionRecord(self, ally, `的【${this.name}】使`, `防御提高${bonus}点，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1276, name: '肆掠',
        desc: '基础发动率120%。普通攻击后追击原目标，伤害率为35.0%（1级）、58.3%（7级）或70.0%（10级），按本次追击伤害恢复兵力的基础概率为40.0%（1级）、53.3%（7级）或60.0%（10级）。独立判定50.0%基础概率获得一次规避。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 120, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const growth = ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round((35 + 35 * growth) * 10) / 10;
            const recoveryChance = Math.round((40 + 20 * growth) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `的攻击发动【${this.name}】`);
            const damage = target.beHurt(self, { type: 1, rate }, this) ?? 0;
            if (self.Manger.Over || self.Arms <= 0) return;
            if (damage > 0 && getRandomBool(self.getRealSkillRate(recoveryChance))) {
                self.revocer(damage, self, this.name);
            }
            if (getRandomBool(self.getRealSkillRate(50))) {
                self.Storage.evadeNextDamage = true;
                record.pushRecord(self, `的【${this.name}】使自身规避下一次伤害`, 1);
            }
        }
    },
    {
        id: 1275, name: '闪击',
        desc: '步兵主动战法，基础发动率50%。对距离4内最多2名敌军各发动一次攻击（伤害率25.0%→50.0%），并使其中随机1名存活目标下一次攻击的伤害大幅降低。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 50, study: true, armies: [2],
        causesAttackDamage: true,
        ...scaledEffect(25, 50, rate => `攻击伤害率${rate.toFixed(1)}%，使其中1名敌军下一次攻击伤害大幅降低`),
        levelLabel(level) { return `${this.effectValue(level).toFixed(1)}%`; },
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!skillSupportsArmy(this, self.BisicArm) || self.Arms <= 0 || self.Manger.Over) return false;
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const rate = this.effectValue();
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${this.battleLevel ?? 10}级，伤害率${rate.toFixed(1)}%）`);
            const attackGroup = {};
            for (const target of targets) {
                if (self.Manger.Over || self.Arms <= 0) return true;
                if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            if (self.Manger.Over || self.Arms <= 0) return true;
            const [target] = pickRandomTargets(targets.filter(enemy => enemy.Arms > 0), 1);
            if (!target || target.hasDamageConflict('attackDamageSub', this, self)) return true;
            target.tryChengyuDebuff('special', self);
            target.Storage.shanjiNextAttack = { skill: this, source: self };
            record.pushActionRecord(self, target, `的【${this.name}】使`, '下一次攻击伤害大幅降低', 1);
            return true;
        }
    },
    {
        id: 1270, name: '悍将',
        desc: '整场提高自身攻击、防御和谋略，各提高37.5点（7级）或45.0点（10级）。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [2],
        callskill(self) {
            const bonus = Math.round(22.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            self.applyAttributeIncrease(this, { atk: bonus, def: bonus, int: bonus });
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，攻击、防御和谋略各提高${bonus}点`);
        }
    },
    {
        id: 1271, name: '黄巾军威',
        desc: '前3回合，距离3内的2名我军获得防御加成，并在每回合分别判定普攻反击。7级防御提高24.2点，反击基础概率50.0%，反击伤害率83.3%。',
        level: 'C', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--', study: false, armies: [2],
        callskill(self) {
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const defense = Math.round(14.5 * scale * 10) / 10;
            const baseChance = Math.round(30 * scale * 10) / 10;
            const counterRate = Math.round(50 * scale * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                const removeDefense = ally.applyAttributeIncrease(this, { def: defense });
                manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, `防御提高${defense}点，持续前3回合`, 1);
                const tag = ally.addHook('速度排序前', this.name, () => {
                    const round = manager.Round;
                    if (round >= 4) {
                        removeDefense?.();
                        ally.clearHook('速度排序前', tag);
                        return;
                    }
                    if (round < 1 || ally.Arms <= 0) return;
                    const chance = self.getRealSkillRate(baseChance);
                    if (!getRandomBool(chance)) return;
                    ally.Storage.commandCounter = { skill: this, counterRate, round };
                    manager.Record.pushRecord(ally, `的【${this.name}】使其本回合可以反击，伤害率${counterRate}%`, 1);
                }, this, self);
            }
        }
    },
    {
        id: 1272, name: '重斩',
        desc: '基础发动率35%。普攻后追击原目标，使其攻击降低2回合。7级伤害率125.0%，使目标攻击降低20.8点。',
        level: 'C', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 35, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(75 * scale * 10) / 10;
            const reduction = Math.round(12.5 * scale * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || target.Arms <= 0) return;
            reduceAttributesTemporarily(target, self, this, { atk: reduction }, 2);
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `攻击降低${reduction}点，持续2回合`, 1);
        }
    },
    {
        id: 1266, name: '众叛亲离',
        desc: '全战斗使距离3内我军无法恢复兵力、谋略降低90%，并提高其攻击伤害。每回合各自以45%基础概率获得普攻反击。7级基础增伤19.2%，反击伤害率41.7%。增伤以施法者80点防御为基准，每额外200点防御增加一个基础值。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false, armies: [2],
        callskill(self) {
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const base = 11.5 * scale;
            const bonus = clacSkillAdditionRate(base, base / 200, self.Attrs.def, keepTwoDecimal);
            const counterRate = Math.round(25 * scale * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                applyNoRecover(ally, Infinity, self, this);
                const intelLoss = keepTwoDecimal(Math.max(0, ally.Attrs.int) * 0.9);
                reduceAttributesTemporarily(ally, self, this, { int: intelLoss }, Infinity);
                manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, `谋略降低${intelLoss}点`, 1);
                ally.addState('attackDamageAdd', bonus, -1, this, self);
                ally.addHook('回合开始时', this.name, () => {
                    if (manager.Round < 1 || ally.Arms <= 0) return;
                    const chance = self.getRealSkillRate(45);
                    if (!getRandomBool(chance)) return;
                    ally.Storage.commandCounter = { skill: this, counterRate, round: manager.Round };
                    manager.Record.pushRecord(ally, `的【${this.name}】使其本回合可以反击，伤害率${counterRate}%`, 1);
                }, this, self);
            }
        }
    },
    {
        id: 1267, name: '远攻秘策',
        desc: '使自身攻击、谋略各提高16.7点（7级）或20.0点（10级），普通攻击距离+1，持续整场。距离3内的其他友军前3回合也获得相同效果。',
        level: 'B', type: 1, target: 1, target_type: 'self', limit: 3, rate: '--', study: true,
        callskill(self) {
            const bonus = Math.round(10 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, 3, 2, this)) {
                const removeIncrease = ally.applyAttributeIncrease(this, { atk: bonus, int: bonus });
                ally.Limit++;
                const duration = ally === self ? '整场' : '前3回合';
                manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`,
                    `攻击和谋略各提高${bonus}点、攻击距离+1，持续${duration}`, 1);
                if (ally === self) continue;
                const tag = ally.addHook('回合开始时', this.name, () => {
                    if (manager.Round < 4) return;
                    removeIncrease?.();
                    ally.Limit--;
                    ally.clearHook('回合开始时', tag);
                }, this, self);
            }
        }
    },
    {
        id: 1268, name: '掠敌之利',
        desc: '基础发动率35%。普攻后追击原目标，伤害率85.0%至170.0%，吸取其18至36点攻击并加给自身，持续2回合。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 35, study: true,
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(85 * scale * 10) / 10;
            const amount = Math.round(18 * scale * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0 || target.Arms <= 0) return;
            reduceAttributesTemporarily(target, self, this, { atk: amount }, 2);
            changeAttributesTemporarily(self, self, this, { atk: amount }, 2, 'buff');
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                `攻击降低${amount}点，并使自身攻击提高${amount}点，持续2回合`, 1);
        }
    },
    {
        id: 1269, name: '恶来当道',
        desc: '基础发动率40%。准备1回合，提高自身攻击伤害，攻击距离3内的2名敌军，并对其中的弓兵追加攻击。7级基础增伤17.5%、首次伤害率100.0%、追加伤害率83.3%。增伤以80点防御为基准，每额外200点防御增加一个基础值。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 40, study: false, ready: true, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(60 * scale * 10) / 10;
            const extraRate = Math.round(50 * scale * 10) / 10;
            const manager = self.Manger;
            const execute = () => {
                const base = 10.5 * scale;
                const bonus = clacSkillAdditionRate(base, base / 200, self.Attrs.def, keepTwoDecimal);
                self.addState('attackDamageAdd', bonus, -1, this, self);
                const targets = self.getTarget(range, this.target);
                const attackGroup = {};
                for (const target of targets) {
                    if (manager.Over || self.Arms <= 0) return;
                    target.beHurt(self, { attackGroup, type: 1, rate }, this);
                }
                const followUpGroup = {};
                for (const target of targets) {
                    if (manager.Over || self.Arms <= 0) return;
                    if (target.BisicArm === 1 && target.Arms > 0) target.beHurt(self, { attackGroup: followUpGroup, type: 1, rate: extraRate }, this);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1264, name: '临危',
        desc: '基础发动率30%。消耗当前兵力的3%（向下取整），使自身受到的所有伤害降低1回合，再攻击距离3内的2名敌军。7级减伤20.8%，伤害率112.5%。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 30, study: false,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(67.5 * scale * 10) / 10;
            const reduction = Math.round(12.5 * scale * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            payTroopCost(self, this);
            self.addState('beAttackDamageSub', reduction, 1, this, self);
            self.addState('beInteDamageSub', reduction, 1, this, self);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1265, name: '神速奔袭',
        desc: '基础发动率30%。攻击距离3内随机1至2名敌军，并使其速度降低2回合。7级伤害率166.7%，使目标速度降低33.3点。',
        level: 'B', type: 2, target: [1, 2], target_type: 'enemy', limit: 3, rate: 30, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target));
            if (!targets.length) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(100 * scale * 10) / 10;
            const reduction = Math.round(20 * scale * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (manager.Over || target.Arms <= 0) continue;
                reduceAttributesTemporarily(target, self, this, { spd: reduction }, 2);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `速度降低${reduction}点，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1262, name: '师君乐道',
        desc: '基础发动率40%。使距离3内的2名友军提高攻击、防御、谋略、速度，持续2回合，并立即恢复兵力。7级四项属性各提高18.3点，基础恢复率94.2%。以80点谋略为基准，每额外200点谋略增加一个基础恢复率。',
        level: 'C', type: 2, target: 2, target_type: 'friend', limit: 3, rate: 40, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getTarget(range, this.target, 3);
            if (!allies.length) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const bonus = Math.round(11 * scale * 10) / 10;
            const base = Math.round(56.5 * scale * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 200, self.Attrs.int, keepTwoDecimal);
            const recovery = calcRecoverAtRate(self.Arms, rate);
            manager.Record.pushRecord(self, `发动【${this.name}】，恢复率${rate}%`);
            for (const ally of allies) {
                if (changeAttributesTemporarily(ally, self, this, { atk: bonus, def: bonus, int: bonus, spd: bonus }, 2, 'buff', true)) {
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`,
                        `攻击、防御、谋略和速度各提高${bonus}点，持续2回合`, 1);
                }
                ally.revocer(recovery, self, this.name);
            }
            return true;
        }
    },
    {
        id: 1263, name: '伪刺',
        desc: '基础发动率40%。自身规避下一次可规避的伤害，攻击伤害提高54.2%（7级）或65.0%（10级），两项效果持续1回合。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 40, study: false, armies: [1],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const bonus = Math.round(32.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const round = manager.Round;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addState('attackDamageAdd', bonus, 0, this, self);
            self.Storage.weiciEvasionRound = round;
            const remove = () => {
                delete self.Storage.weiciEvasionRound;
            };
            const tag = self.addHook('回合开始时', this.name, () => {
                if (manager.Round <= round) return;
                remove();
                self.clearHook('回合开始时', tag);
            }, this, self, 'buff', true, remove);
            manager.Record.pushRecord(self, '本回合进入规避状态，免疫下一次可规避的伤害', 1);
            return true;
        }
    },
    {
        id: 1261, name: '行樵偶遇',
        desc: '基础发动率50%。普通攻击后追击原目标，并使1名友军造成的主动和追击战法伤害提高，持续2回合。7级追击伤害率41.7%，基础增伤17.5%。以80点攻击为基准，每额外200点攻击增加一个基础增幅。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 50, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(25 * scale * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0) return;
            const [ally] = self.getTarget(Infinity, 1, 3);
            if (!ally) return;
            const base = 10.5 * scale;
            const bonus = clacSkillAdditionRate(base, base / 200, self.Attrs.atk, keepTwoDecimal);
            ally.addState('activePursuitDamageAdd', bonus, 2, this, self);
        }
    },
    {
        id: 1259, name: '虎贲牙将',
        desc: '基础发动率35%。攻击距离3内最近的敌军，使其防御降低1回合，并以50%基础概率再攻击该目标一次。7级每次伤害率104.2%，基础降防22.5%。以80点攻击为基准，每额外200点攻击增加一个基础降幅。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 35, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target, 1, { nearest: true });
            if (!target) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(62.5 * scale * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || target.Arms <= 0 || self.Arms <= 0) return true;

            const base = 13.5 * scale;
            const reduction = clacSkillAdditionRate(base, base / 200, self.Attrs.atk, keepTwoDecimal);
            const defenseLoss = keepTwoDecimal(Math.max(0, target.Attrs.def) * reduction / 100);
            reduceAttributesTemporarily(target, self, this, { def: defenseLoss }, 1);
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `防御降低${defenseLoss}点，持续1回合`, 1);
            if (getRandomBool(self.getRealSkillRate(50))) {
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, '发动追加攻击', 1);
                target.beHurt(self, { type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1260, name: '雄兵破敌',
        desc: '基础发动率35%。准备1回合，对距离4内的2名敌军发动攻击，伤害率105%至210%，使其防御和谋略各降低32.5至65点，持续2回合。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: true, ready: true,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(105 * scale * 10) / 10;
            const reduction = Math.round(32.5 * scale * 10) / 10;
            const execute = () => {
                const attackGroup = {};
                for (const enemy of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
                    if (manager.Over || enemy.Arms <= 0) continue;
                    reduceAttributesTemporarily(enemy, self, this, { def: reduction, int: reduction }, 2);
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `防御和谋略各降低${reduction}点，持续2回合`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1258, name: '陷敌之谋',
        desc: '基础发动率35%。准备1回合，对距离4内的2名敌军发动攻击，并使其谋略降低1回合。7级伤害率165.0%，谋略降低41.7点。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false, ready: true,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(99 * scale * 10) / 10;
            const intelLoss = Math.round(25 * scale * 10) / 10;
            const execute = () => {
                const attackGroup = {};
                for (const enemy of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
                    if (manager.Over || enemy.Arms <= 0) continue;
                    reduceAttributesTemporarily(enemy, self, this, { int: intelLoss }, 1);
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `谋略降低${intelLoss}点，持续1回合`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1257, name: '劫掠',
        desc: '基础发动率120%。普通攻击后追击原目标，伤害率25.0%（1级）、41.7%（7级）、50.0%（10级），另有30.0%（1级）、43.3%（7级）或50.0%（10级）的基础概率按本次追击伤害恢复兵力。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 120, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const growth = ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round((25 + 25 * growth) * 10) / 10;
            const recoveryChance = Math.round((30 + 20 * growth) * 10) / 10;
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            const damage = target.beHurt(self, { type: 1, rate }, this) ?? 0;
            if (damage > 0 && self.Arms > 0 && getRandomBool(self.getRealSkillRate(recoveryChance))) {
                self.revocer(damage, self, this.name);
            }
        }
    },
    {
        id: 1253, name: '奇士薄寿',
        desc: '整场提高自身谋略25.0点（1级）、41.7点（7级）或50.0点（10级）。前4回合自身防御降低50%，并获得洞察。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [2],
        callskill(self) {
            const bonus = Math.round(25 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const defenseLoss = keepTwoDecimal(self.Attrs.def * 0.5);
            const manager = self.Manger;
            self.applyAttributeIncrease(this, { int: bonus });
            self.applyAttributeDelta('def', -defenseLoss);
            self.grantInsight(this, 4);
            manager.Record.pushRecord(self, `发动【${this.name}】，谋略提高${bonus}点，前4回合防御降低50%并获得洞察`);
            const tag = self.addHook('回合开始时', this.name, () => {
                if (manager.Round < 5) return;
                self.Attrs.def = keepTwoDecimal(self.Attrs.def + defenseLoss);
                manager.Record.pushRecord(self, `的【${this.name}】防御降低效果结束，恢复${defenseLoss}点防御`, 1);
                self.clearHook('回合开始时', tag);
            }, this, self, 'other');
        }
    },
    {
        id: 1254, name: '猎敌之锋',
        desc: '基础发动率40%。准备1回合，对距离5内的敌军发动两次策略攻击，每次独立选择1名目标。基础伤害率99.0%（1级）、165.0%（7级）、198.0%（10级）。以80谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 40, study: false, ready: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const base = 99 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
                for (let hit = 0; hit < 2 && !self.Manger.Over && self.Arms > 0; hit++) {
                    const [enemy] = self.getTarget(range, this.target);
                    if (!enemy) break;
                    const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                    enemy.beHurt(self, { type: 2, rate }, this);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1255, name: '智取仁守',
        desc: '基础发动率35%。使距离5内的2名敌军追击战法伤害降低并陷入犹豫，持续2回合。基础降幅16.5%（1级）、27.5%（7级）、33.0%（10级）。以80谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 35, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const enemies = self.getTarget(range, this.target);
            if (!enemies.length) return false;
            const base = 16.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const enemy of enemies) {
                enemy.addState('pursuitDamageSub', reduction, 2, this, self);
                if (!enemy.applyControl('activeLimit', 2, this, self)) continue;
                record.pushActionRecord(self, enemy, `的【${this.name}】使`, '陷入犹豫2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1256, name: '疑兵避战',
        desc: '前2回合自身无法普攻及发动主动战法，受到普攻和主动战法的伤害大幅降低（-9999%）。第3回合起，自身攻击伤害提高10.0%（1级）、16.7%（7级）或20.0%（10级）。',
        level: 'B', type: 1, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const bonus = Math.round(10 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const manager = self.Manger;
            self.Storage.yibingBizhan = this;
            manager.Record.pushRecord(self, `发动【${this.name}】，前2回合避战，受到普攻及主动战法伤害-${LARGE_DAMAGE_REDUCTION}%`);
            const tag = self.addHook('回合开始时', this.name, () => {
                if (manager.Round < 3) return;
                self.addState('attackDamageAdd', bonus, -1, this, self);
                self.clearHook('回合开始时', tag);
            }, this, self);
        }
    },
    {
        id: 1250, name: '截断',
        desc: '基础发动率35%。使距离4内的2名敌军受到的攻击伤害提高，持续2回合。基础增幅6.5%（1级）、10.8%（7级）、13.0%（10级）。以80速度为基准，每额外200点速度增加一个基础值。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const base = 6.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const value = clacSkillAdditionRate(base, base / 200, self.Attrs.spd, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) target.addState('beAttackDamageAdd', value, 2, this, self);
            return true;
        }
    },
    {
        id: 1251, name: '迫近',
        desc: '基础发动率35%。使距离3内的2名敌军造成的攻击伤害降低，持续2回合。基础降幅7.5%（1级）、12.5%（7级）、15.0%（10级）。以80防御为基准，每额外200点防御增加一个基础值。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 35, study: false,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const base = 7.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const value = clacSkillAdditionRate(base, base / 200, self.Attrs.def, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) target.addState('attackDamageSub', value, 2, this, self);
            return true;
        }
    },
    {
        id: 1252, name: '拒盾',
        desc: '基础发动率35%。使自身受到的攻击和策略攻击伤害降低，持续2回合。基础降幅7.5%（1级）、12.5%（7级）、15.0%（10级）。以80防御为基准，每额外200点防御增加一个基础值。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 35, study: false,
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const base = 7.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const value = clacSkillAdditionRate(base, base / 200, self.Attrs.def, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addState('beAttackDamageSub', value, 2, this, self);
            self.addState('beInteDamageSub', value, 2, this, self);
            return true;
        }
    },
    {
        id: 1249, name: '拔剑护主',
        desc: '基础发动率35%。持续2回合，受到普通攻击时反击，且受到的攻击和策略攻击伤害降低。反击伤害率和减伤分别为40.0%和15.0%（1级）、66.7%和25.0%（7级）、80.0%和30.0%（10级）。',
        level: 'B', type: 2, target: 1, target_type: 'self', limit: 4, rate: 35, study: false, armies: [1],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const counterRate = Math.round(40 * multiplier * 10) / 10;
            const reduction = Math.round(15 * multiplier * 10) / 10;
            const endRound = manager.Round + 2;
            self.Storage.bajianHuzhu = { skill: this, counterRate, endRound };
            const remove = () => { delete self.Storage.bajianHuzhu; };
            const tag = self.addHook('回合开始时', this.name, () => {
                if (manager.Round < endRound) return;
                remove();
                self.clearHook('回合开始时', tag);
            }, this, self, 'buff', true, remove);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            manager.Record.pushRecord(self, `反击伤害率${counterRate}%，持续2回合`, 1);
            self.addState('beAttackDamageSub', reduction, 2, this, self);
            self.addState('beInteDamageSub', reduction, 2, this, self);
            return true;
        }
    },
    {
        id: 1248, name: '破魂',
        desc: '基础发动率25%。攻击距离3内1名敌军（7级伤害率150%），并使其暴走1回合。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 25, study: false,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const rate = 90 + ((this.battleLevel ?? 10) - 1) * 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (!manager.Over && target.Arms > 0 && target.applyControl('rage', 1, this, self)) {
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入暴走，持续1回合', 1);
            }
            return true;
        }
    },
    {
        id: 1335, name: '重整旗鼓',
        desc: '距离3内的2名我军从第5回合起每回合恢复兵力。基础恢复率70%至140%，以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'S', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--', study: true,
        callskill(self) {
            const base = Math.round((70 + ((this.battleLevel ?? 10) - 1) * 70 / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const recovery = calcRecoverAtRate(self.Arms, rate);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，恢复率${rate}%`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                applyCommandRest(self, ally, this, '回合开始时', () => {
                    if (self.Manger.Round >= 5) ally.revocer(recovery, self, this.name);
                });
            }
        }
    },
    {
        id: 1334, name: '衣带密诏',
        desc: '基础发动率40%。使距离2内1名友军提高攻击并休整2回合。7级基础攻击提高15.7点，基础恢复率66.7%，10级分别为18.8点和80.0%。两项均以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'C', type: 2, target: 1, target_type: 'friend', limit: 2, rate: 40, study: false,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [ally] = self.getTarget(range, this.target, 3);
            if (!ally) return false;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const scaled = firstLevelBase => {
                const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            };
            const attack = scaled(9.4);
            const recovery = calcRecoverAtRate(self.Arms, scaled(40));
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            const removeAttack = ally.applyAttributeIncrease(this, { atk: attack }, { refresh: true });
            const recoveryEffect = {};
            ally.Storage.yidaimizhao = recoveryEffect;
            let remaining = 2;
            const cleanup = () => {
                removeAttack?.();
                if (ally.Storage.yidaimizhao === recoveryEffect) delete ally.Storage.yidaimizhao;
                ally.clearHook('行动时', tag);
            };
            const castId = ally.Storage.yidaimizhaoCastId = (ally.Storage.yidaimizhaoCastId ?? 0) + 1;
            const hookName = `${this.name}休整${castId}`;
            const tag = ally.addHook('行动时', hookName, () => {
                if (!remaining) {
                    cleanup();
                    return;
                }
                remaining--;
                if (ally.Storage.yidaimizhao === recoveryEffect) ally.revocer(recovery, self, this.name);
            }, this, self, 'buff', true, cleanup);
            const effectText = removeAttack ? `攻击提高${attack}点并休整2回合` : '休整2回合';
            record.pushActionRecord(self, ally, `的【${this.name}】使`, effectText, 1);
            return true;
        }
    },
    {
        id: 1245, name: '凿穿',
        desc: '基础发动率25%。攻击距离2内1名敌军，5级伤害率97.5%。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 2, rate: 25, study: false, armies: [2, 3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(67.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            return true;
        }
    },
    {
        id: 1244, name: '破甲',
        desc: '基础发动率30%。普通攻击后追击原目标，伤害率119.2%（5级）或137.5%（7级），并使其防御降低18.1点（5级）或20.8点（7级），持续2回合。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 30, study: false,
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(82.5 * multiplier * 10) / 10;
            const reduction = Math.round(12.5 * multiplier * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (!manager.Over && target.Arms > 0) {
                reduceAttributesTemporarily(target, self, this, { def: reduction }, 2);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `防御降低${reduction}点，持续2回合`, 1);
            }
        }
    },
    {
        id: 1243, name: '花中秀',
        desc: '基础发动率35%。攻击距离4内1名敌军，伤害率184.2%（5级）、212.5%（7级），并按百分比降低目标当前攻击和谋略2回合。基础降幅32.5%（5级）、37.5%（7级），以施法者80点攻击为基准，每额外200点攻击增加一个基础降幅。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(127.5 * multiplier * 10) / 10;
            const baseReduction = 22.5 * multiplier;
            const reduction = clacSkillAdditionRate(baseReduction, baseReduction / 200, self.Attrs.atk, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (!manager.Over && target.Arms > 0) {
                const attackLoss = keepTwoDecimal(Math.max(0, target.Attrs.atk) * reduction / 100);
                const intelLoss = keepTwoDecimal(Math.max(0, target.Attrs.int) * reduction / 100);
                reduceAttributesTemporarily(target, self, this, { atk: attackLoss, int: intelLoss }, 2);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                    `攻击降低${attackLoss}点、谋略降低${intelLoss}点，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1242, name: '远攻奇略',
        desc: '自身普通攻击距离增加1，造成的策略伤害提高10.8%（5级）或15.0%（10级），持续整场战斗。',
        level: 'C', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = Math.round(7.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.Limit += 1;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），普通攻击距离增加1`);
            self.addState('inteDamageAdd', bonus, -1, this, self);
        }
    },
    {
        id: 1241, name: '顽抗',
        desc: '基础发动率35%。先移除自身有害效果，再攻击距离2内1名敌军，5级伤害率57.8%。',
        level: 'D', type: 2, target: 1, target_type: 'enemy', limit: 2, rate: 35, study: false,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(40 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.clearAllHarmfulEffects(this);
            const [target] = self.getTarget(range, this.target);
            if (target) target.beHurt(self, { type: 1, rate }, this);
            return true;
        }
    },
    {
        id: 1240, name: '佯攻',
        desc: '5级基础发动率29.4%。使距离3内1名敌军怯战，无法普通攻击，持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 35, study: false,
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            if (target.applyControl('attackLimit', 2, this, self)) {
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入怯战，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1239, name: '奇计迭出',
        desc: '基础发动率35%。准备1回合，对距离5内敌军全体发动策略攻击，并分别判定追加攻击。使存活目标燃烧2回合，每回合独立判定燃烧伤害。三段基础伤害率分别为46%至92%、66.5%至133%、38%至76%，均以80点谋略为基准，每额外150点谋略增加一个基础值。追加攻击和每次燃烧的基础概率均为35%至50%。',
        level: 'A', type: 2, target: 3, target_type: 'enemy', limit: 5, rate: 35, study: false, ready: true, armies: [2],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const execute = () => {
                const targets = self.getTarget(range, this.target);
                const skillLevel = this.battleLevel ?? 10;
                const multiplier = 1 + (skillLevel - 1) / 9;
                const scaled = firstLevelBase => {
                    const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                    return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                };
                const firstRate = scaled(46);
                const followUpRate = scaled(66.5);
                const burnRate = scaled(38);
                const chance = Math.round((35 + (skillLevel - 1) * 15 / 9) * 10) / 10;
                const roll = () => getRandomBool(self.getRealSkillRate(chance));
                const attackGroup = {};
                for (const target of targets) {
                    if (manager.Over || self.Arms <= 0) return;
                    target.beHurt(self, { attackGroup, type: 2, rate: firstRate }, this);
                }
                const followUpGroup = {};
                for (const target of targets) {
                    if (manager.Over || self.Arms <= 0) return;
                    if (target.Arms <= 0) continue;
                    if (roll()) target.beHurt(self, { attackGroup: followUpGroup, type: 2, rate: followUpRate }, this);
                    if (manager.Over || self.Arms <= 0) return;
                    if (target.Arms > 0) target.applyContinuousDamage('燃烧', self, this, burnRate, 2, false, roll);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1238, name: '浴血',
        desc: '基础发动率40%。普通攻击后，使原目标陷入动摇，每回合产生逃兵（5级伤害率54.2%），持续2回合。',
        level: 'D', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 40, study: false,
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(37.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.applyContinuousDamage('动摇', self, this, rate, 2, false, null, { atAction: true });
        }
    },
    {
        id: 1237, name: '分险',
        desc: '自身普通攻击距离增加1。每次受到伤害时独立判定，基础概率50%（受士气影响），5级触发时使本次伤害降低23.1%。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const reduction = Math.round(16 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.Limit += 1;
            const reductions = self.Storage.chanceDamageReductions ??= {};
            reductions[this.id] = { name: this.name, chance: 50, reduction };
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），普通攻击距离增加1`);
        }
    },
    {
        id: 1236, name: '斧钺之利',
        desc: '基础发动率30%。移除距离3内最多2名敌军可驱散的有益效果，并使其陷入动摇，持续2回合。5级动摇伤害率86.7%。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 30, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(60 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            for (const target of targets) {
                target.clearActiveBuffs();
                record.pushActionRecord(self, target, `的【${this.name}】使`, '移除可驱散的有益效果', 1);
                target.applyContinuousDamage('动摇', self, this, rate, 2, false, null, { atAction: true });
            }
            return true;
        }
    },
    {
        id: 1235, name: '饮鸩之怨',
        desc: '基础发动率40%。对距离4内1名敌军发动策略攻击，并使其无法恢复兵力2回合。基础伤害率127.8%（5级）或147.5%（7级），以80点谋略为基准，每额外150点谋略增加一个基础伤害率。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 40, study: false, armies: [3],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const base = Math.round(88.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 2, rate }, this);
            if (!manager.Over && target.Arms > 0 && !target.tryQiqinDefense('控制', self) &&
                applyNoRecover(target, manager.Round + 2, self, this)) {
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '无法恢复兵力，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1234, name: '齐射',
        desc: '基础发动率25%。攻击距离4内最多2名敌军，5级伤害率65.0%，并使其攻击降低11.6点，持续2回合。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 25, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const rate = Math.round(45 * multiplier * 10) / 10;
            const reduction = Math.round(8 * multiplier * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                target.beHurt(self, { attackGroup, type: 1, rate }, this);
                if (manager.Over || target.Arms <= 0) continue;
                reduceAttributesTemporarily(target, self, this, { atk: reduction }, 2);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `攻击降低${reduction}点，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1233, name: '辅臣应势',
        desc: '基础发动率40%。攻击距离2内1名敌军，伤害率72.2%（5级）或83.3%（7级），并提高其他友军造成的主动战法伤害1回合。基础增伤20.2%（5级）或23.3%（7级），以80点防御为基准，每额外150点防御增加一个基础值。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 2, rate: 40, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const rate = Math.round(50 * multiplier * 10) / 10;
            const base = Math.round(14 * multiplier * 10) / 10;
            const bonus = clacSkillAdditionRate(base, base / 150, self.Attrs.def, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (!self.Manger.Over) {
                for (const ally of self.getTarget(2, Infinity, 3)) {
                    ally.addState('activeDamageAdd', bonus, 1, this, self);
                }
            }
            return true;
        }
    },
    {
        id: 1232, name: '追击',
        desc: '5级基础发动率36.1%。普通攻击后对原目标再发动一次攻击，伤害率80%。',
        level: 'C', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 50, study: false,
        causesAttackDamage: true,
        rateAtLevel: level => Math.round((25 + (level - 1) * 25 / 9) * 10) / 10,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate: 80 }, this);
        }
    },
    createDamageReductionSkill(1228, '威压', 'attackDamageSub', '攻击伤害'),
    {
        id: 1227, name: '索命连环',
        desc: '移除距离4内1名敌军可驱散的有益效果，使其受到的策略伤害提高并陷入妖术诅咒，持续2回合。5级基础增伤24.6%，诅咒每回合以63.3%的基础概率造成伤害（基础伤害率104.7%）。增伤和伤害率均以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [2],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const scaled = firstLevelBase => {
                const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            };
            const chance = Math.round((50 + (skillLevel - 1) * 30 / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            target.clearActiveBuffs();
            record.pushActionRecord(self, target, `的【${this.name}】使`, '移除可驱散的有益效果', 1);
            target.addState('beInteDamageAdd', scaled(17), 2, this, self);
            target.applyContinuousDamage('妖术', self, this, scaled(72.5), 2, false,
                () => getRandomBool(self.getRealSkillRate(chance)));
            return true;
        }
    },
    {
        id: 1225, name: '危崖困军',
        desc: '基础发动率50%。准备1回合，对距离2内最多2名敌军发动策略攻击，并降低其防御2回合。5级基础伤害率151.7%，基础降防5.2点。两项效果均以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 2, rate: 50, study: false, ready: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const execute = () => {
                const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
                const scaled = firstLevelBase => {
                    const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                    return clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                };
                const rate = scaled(105);
                const reduction = scaled(3.6);
                const attackGroup = {};
                for (const target of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) break;
                    target.beHurt(self, { attackGroup, type: 2, rate }, this);
                    if (manager.Over || target.Arms <= 0) continue;
                    reduceAttributesTemporarily(target, self, this, { def: reduction }, 2);
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `防御降低${reduction}点，持续2回合`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1224, name: '援军秘策',
        desc: '为距离3内的2名我军施加恢复效果，第5回合起每回合恢复兵力。5级基础恢复率74.4%，以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'B', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const base = Math.round(51.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            const recovery = calcRecoverAtRate(self.Arms, rate);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），恢复率${rate}%`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                applyCommandRest(self, ally, this, '回合开始时', () => {
                    if (ally.Manger.Round >= 5) ally.revocer(recovery, self, this.name);
                });
            }
        }
    },
    {
        id: 1223, name: '十二奇策',
        desc: '基础发动率35%至45%。立即移除距离2内1名友军的有害效果。接下来3回合，每回合独立判定洞察、规避和先手，各有25%至50%的基础概率获得。',
        level: 'B', type: 2, target: 1, target_type: 'friend', limit: 2, rate: 45, study: false, armies: [2],
        rateAtLevel: level => Math.round((35 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [ally] = self.getTarget(range, this.target, 3);
            if (!ally) return false;
            const manager = self.Manger;
            const endRound = manager.Round + 3;
            const skillLevel = this.battleLevel ?? 10;
            const chance = Math.round(25 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            ally.clearAllHarmfulEffects(this);
            const tag = ally.addHook('速度排序前', this.name, () => {
                const round = manager.Round;
                if (round >= endRound || ally.Arms <= 0) ally.clearHook('速度排序前', tag);
                if (round > endRound || ally.Arms <= 0) return;
                if (getRandomBool(chance)) {
                    ally.grantInsight(this, round);
                    manager.Record.pushRecord(ally, `因【${this.name}】获得本回合洞察`, 1);
                }
                if (getRandomBool(chance)) {
                    ally.Storage.evadeNextDamage = true;
                    manager.Record.pushRecord(ally, `因【${this.name}】获得规避`, 1);
                }
                if (getRandomBool(chance) && ally.State.firstAction.rounds < round) {
                    ally.State.firstAction = { rounds: round, from: { hero: self, skill: this } };
                    manager.Record.pushRecord(ally, `因【${this.name}】获得本回合先手`, 1);
                }
            }, this, self);
            return true;
        }
    },
    {
        id: 1222, name: '游击',
        desc: '基础发动率30%。使距离4内1名敌军陷入动摇，每回合产生逃兵（5级伤害率90.3%），持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 30, study: false,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(62.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            target.applyContinuousDamage('动摇', self, this, rate, 2, false, null, { atAction: true });
            return true;
        }
    },
    {
        ...longSpearFormation, id: 1221, level: 'B', study: false,
        desc: '前3回合，距离3内的2名我军每回合各有52.8%（5级）或75.0%（10级）的概率进入分兵。普通攻击后对附近敌军造成伤害（伤害率60.0%）。'
    },
    {
        id: 1220, name: '坚守突击',
        desc: '整场战斗使自身攻击和防御各提高17.3点（5级）或24.0点（10级）。',
        level: 'D', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = Math.round(12 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            self.applyAttributeIncrease(this, { atk: bonus, def: bonus });
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），攻击和防御各提高${bonus}点`);
        }
    },
    {
        id: 1219, name: '急救',
        desc: '基础发动率35%。恢复距离3内1名友军的兵力。5级基础恢复率78.0%，以80点谋略为基准，每额外150点谋略增加一个基础恢复率。',
        level: 'D', type: 2, target: 1, target_type: 'friend', limit: 3, rate: 35, study: false,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [ally] = self.getRecoveryTargets(range, this.target, 3);
            if (!ally) return false;
            const skillLevel = this.battleLevel ?? 10;
            const base = 54 + (skillLevel - 1) * 6;
            const rate = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），恢复率${rate}%`);
            ally.revocer(calcRecoverAtRate(self.Arms, rate), self, this.name);
            return true;
        }
    },
    {
        id: 1217, name: '攻其要害',
        desc: '5级基础发动率26.7%。普通攻击后追击原目标，伤害率125%。',
        level: 'C', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 35, study: false,
        causesAttackDamage: true,
        rateAtLevel: level => Math.round((20 + (level - 1) * 15 / 9) * 10) / 10,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate: 125 }, this);
        }
    },
    {
        id: 1216, name: '犒劳',
        desc: '基础发动率30%。使自身造成的策略攻击伤害提高17.5%至35.0%，持续2回合。',
        level: 'D', type: 2, target: 1, target_type: 'self', limit: 2, rate: 30, study: false,
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const bonus = Math.round(17.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addState('inteDamageAdd', bonus, 2, this, self);
            return true;
        }
    },
    {
        id: 1215, name: '苦肉计',
        desc: '5级基础发动率29.4%。普攻后以自身兵力为代价，使原目标混乱1回合。自损暂按45%攻击伤害率结算。',
        level: 'C', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 35, study: false, armies: [2],
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            // 战法未给出自损比例，暂沿用幻花乱影的自损伤害率。
            self.beHurt(self, { type: 1, rate: 45 }, this);
            if (manager.Over || self.Arms <= 0 || target.Arms <= 0 || !target.applyControl('confusion', 1, this, self)) return;
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入混乱，持续1回合', 1);
        }
    },
    {
        id: 1214, name: '重伤',
        desc: '基础发动率30%。普通攻击后追击原目标，5级伤害率83.1%，并使其攻击降低10.8点，持续2回合。',
        level: 'D', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 30, study: false,
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(57.5 * multiplier * 10) / 10;
            const reduction = Math.round(7.5 * multiplier * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (!manager.Over && target.Arms > 0) {
                reduceAttributesTemporarily(target, self, this, { atk: reduction }, 2);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `攻击降低${reduction}点，持续2回合`, 1);
            }
        }
    },
    createDamageReductionSkill(1213, '乱阵', 'inteDamageSub', '策略伤害'),
    {
        id: 1212, name: '规避',
        desc: '5级基础发动率35.3%。使自身进入规避，免疫下一次可规避的伤害。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 42, study: false,
        rateAtLevel: level => Math.round((30 + (level - 1) * 12 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.Storage.evadeNextDamage = true;
            self.Manger.Record.pushRecord(self, '进入规避状态，免疫下一次可规避的伤害', 1);
            return true;
        }
    },
    {
        id: 1211, name: '黄须虎子',
        desc: '基础发动率25%。自身攻击伤害提高32.5%（5级）或37.5%（7级），并进入分兵状态（固定伤害率100%），两项均持续2回合。',
        level: 'A', type: 2, target: 1, target_type: 'self', limit: 1, rate: 25, study: false, armies: [3],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const bonus = Math.round(22.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addState('attackDamageAdd', bonus, 2, this, self);
            self.applySplitAttack(100, 2, this, self);
            return true;
        }
    },
    {
        id: 1210, name: '飞虹',
        desc: '基础发动率25%。攻击距离4内一名敌军，5级伤害率79.4%，并使其攻击降低10.8点，持续2回合。',
        level: 'D', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 25, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const rate = Math.round(55 * multiplier * 10) / 10;
            const reduction = Math.round(7.5 * multiplier * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (!self.Manger.Over && target.Arms > 0) {
                reduceAttributesTemporarily(target, self, this, { atk: reduction }, 2);
                record.pushActionRecord(self, target, `的【${this.name}】使`, `攻击降低${reduction}点，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1209, name: '小霸王',
        desc: '基础发动率25%。消耗当前兵力的3%（向下取整），攻击距离3内最多2名敌军，再以40%基础概率对原目标发动猛攻。两段伤害率分别为97.5%和144.4%（5级）、112.5%和166.7%（7级）。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 25, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const firstRate = Math.round(67.5 * multiplier * 10) / 10;
            const followUpRate = Math.round(100 * multiplier * 10) / 10;
            const record = manager.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);

            payTroopCost(self, this);
            const attackGroup = {};
            for (const enemy of targets) {
                if (manager.Over || self.Arms <= 0) return true;
                if (enemy.Arms > 0) enemy.beHurt(self, { attackGroup, type: 1, rate: firstRate }, this);
            }
            if (manager.Over || self.Arms <= 0 || !targets.some(enemy => enemy.Arms > 0)) return true;
            const chance = self.getRealSkillRate(40);
            const triggered = getRandomBool(chance);
            record.pushRecord(self, `的【${this.name}】追加猛攻判定（${chance}%）：${triggered ? '成功' : '失败'}`, 1);
            if (!triggered) return true;
            const followUpGroup = {};
            for (const enemy of targets) {
                if (manager.Over || self.Arms <= 0) break;
                if (enemy.Arms > 0) enemy.beHurt(self, { attackGroup: followUpGroup, type: 1, rate: followUpRate }, this);
            }
            return true;
        }
    },
    {
        id: 1208, name: '北狄互伐',
        desc: '基础发动率35%。先攻击距离3内的一名敌军，再从自身与距离内的随机敌军中选一个目标攻击。5级对敌伤害率122.8%，自伤暂按一半伤害率结算。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 35, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [firstTarget] = self.getTarget(range, this.target);
            if (!firstTarget) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(85 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            firstTarget.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0) return true;

            const secondTarget = getRandomBool(50) ? self : self.getTarget(range, this.target)[0] ?? self;
            if (secondTarget === self) {
                manager.Record.pushRecord(self, `的【${this.name}】第二次攻击选中自身（伤害率${rate / 2}%）`, 1);
                self.beHurt(self, { type: 1, rate: rate / 2, activeTargetRedirected: true }, this);
            } else {
                secondTarget.beHurt(self, { type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1207, name: '奇正之势',
        desc: '攻击距离4内的1名敌军，伤害率120%至240%。攻击最高的友军在1回合内首次尝试发动主动战法时，本回合攻击无视15%至30%防御，并攻击距离4内的1名敌军，伤害率110%至220%。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 30, study: true, armies: [1, 2, 3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [enemy] = self.getTarget(range, this.target);
            if (!enemy) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const attackRate = Math.round(120 * multiplier * 10) / 10;
            const followUpRate = Math.round(110 * multiplier * 10) / 10;
            const ignoreDefense = Math.round(15 * multiplier * 10) / 10;
            const record = manager.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            enemy.beHurt(self, { type: 1, rate: attackRate }, this);
            if (manager.Over || self.Arms <= 0) return true;

            const [ally] = self.getTarget(Infinity, Infinity, 3).sort((a, b) => b.Attrs.atk - a.Attrs.atk);
            if (!ally) return true;
            const triggerRound = manager.Round + Number(ally.LastActionRound === manager.Round);
            const remove = () => {
                ally.clearHook('尝试发动战法前', attemptTag);
                ally.clearHook('回合结算前', expiryTag);
            };
            const attemptTag = ally.addHook('尝试发动战法前', this.name, attempted => {
                if (attempted?.type !== 2 || manager.Round !== triggerRound) return;
                remove();
                const current = ally.Storage.qizhengIgnoreDefense;
                const percent = current?.round === manager.Round ? Math.max(current.percent, ignoreDefense) : ignoreDefense;
                ally.Storage.qizhengIgnoreDefense = { round: manager.Round, percent };
                record.pushRecord(ally, `的【${this.name}】生效，本回合攻击无视${percent}%防御`, 1);
                const [target] = ally.getTarget(this.limit, 1);
                if (target) target.beHurt(ally, { type: 1, rate: followUpRate }, this);
            }, this, self);
            const expiryTag = ally.addHook('回合结算前', this.name, () => {
                if (manager.Round > triggerRound) remove();
            }, this, self, 'other');
            record.pushActionRecord(self, ally, `的【${this.name}】使`, '获得奇正预备', 1);
            return true;
        }
    },
    {
        id: 1206, name: '愚勇',
        desc: '基础发动率30%。自身攻击提高21.7点（5级）、受到的伤害提高12%，持续2回合，再攻击距离3内随机1至2名敌军，5级伤害率151.7%。',
        level: 'C', type: 2, target: [1, 2], target_type: 'self', limit: 3, rate: 30, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const attack = Math.round(15 * multiplier * 10) / 10;
            const rate = Math.round(105 * multiplier * 10) / 10;
            const expiresRound = manager.Round + 2;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);

            const restoreAttack = self.applyAttributeIncrease(this, { atk: attack }, { refresh: true });
            if (restoreAttack) {
                const attackTag = self.addHook('回合结算前', '攻击提高到期', () => {
                    if (manager.Round < expiresRound) return;
                    restoreAttack();
                    self.clearHook('回合结算前', attackTag);
                }, this, self, 'buff', true, restoreAttack);
                manager.Record.pushRecord(self, `的【${this.name}】使攻击提高${attack}点，持续2回合`, 1);
            }

            const states = ['beAttackDamageAdd', 'beInteDamageAdd'];
            for (const name of states) self.addState(name, 12, 2, this, self);

            const attackGroup = {};
            for (const enemy of self.getTarget(range, getRandomInt(...this.target))) {
                if (manager.Over || self.Arms <= 0) break;
                enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1205, name: '穷追猛打',
        desc: '第4至7回合，使距离3内的2名我军每回合分别判定连击。基础概率35.0%（1级）、51.7%（7级）或60.0%（10级），成功时本回合可进行两次普通攻击。',
        ...scaledEffect(35, 60, v => `第4至7回合，2名我军每回合分别判定连击，基础概率${v}%。`),
        level: 'B', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--', study: true, armies: [1, 2, 3],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const baseChance = this.effectValue();
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                if (!applyDoubleAttackPreparation(ally, this)) continue;
                ally.addHook('行动前', this.name, () => {
                    if (manager.Round < 4 || manager.Round > 7) return;
                    const chance = self.getRealSkillRate(baseChance);
                    const success = getRandomBool(chance);
                    if (success && ally.State.doubleAttack.rounds <= 0) {
                        ally.State.doubleAttack = { rounds: 1, from: { hero: self, skill: this } };
                    }
                    manager.Record.pushRecord(ally, `的【${this.name}】连击判定（${chance}%）：${success ? '成功' : '未触发'}`, 1);
                }, this, self);
            }
        }
    },
    {
        id: 1204, name: '车悬',
        desc: '基础发动率40%。准备1回合，对距离3内的1名敌军发动一次攻击，伤害率256.4%（5级）、295.8%（7级）、355.0%（10级）。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 40, study: true, ready: true, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!skillSupportsArmy(this, self.BisicArm)) return false;
            if (!forced && !getRandomBool(currentRate)) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(177.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const execute = () => {
                const [target] = self.getTarget(range, this.target);
                if (!target) return;
                target.beHurt(self, { type: 1, rate }, this);
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    createTaoyuanSkill(1203),
    createTaoyuanSkill(1359, true),
    {
        id: 1202, name: '困守',
        desc: '战斗中自身处于围困状态，无法恢复兵力，同时造成的攻击与策略攻击伤害提高18.1%（5级）。',
        level: 'C', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [1],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = Math.round(12.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            if (applyNoRecover(self, Infinity, self, this)) {
                record.pushRecord(self, `因【${this.name}】陷入围困，战斗中无法恢复兵力`, 1);
            }
            self.addState('attackDamageAdd', bonus, -1, this, self);
            self.addState('inteDamageAdd', bonus, -1, this, self);
        }
    },
    {
        id: 1201, name: '名士在野',
        desc: '使距离2内最多2名友军在战斗中谋略提高25.3点（5级）。每回合分别以50%基础概率使其受到的攻击伤害降低1回合。5级在80谋略时减伤15.9%，每额外200点谋略增加一个基础值。',
        level: 'C', type: 1, target: 2, target_type: 'friend', limit: 2, rate: '--', study: false, armies: [2],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const intelligenceBonus = Math.round(17.5 * multiplier * 10) / 10;
            const reductionBase = Math.round(11 * multiplier * 10) / 10;
            const reduction = clacSkillAdditionRate(reductionBase, reductionBase / 200, self.Attrs.int, keepTwoDecimal);
            const record = self.Manger.Record;
            const state = 'beAttackDamageSub';
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const ally of effectTargets(self, this.limit, this.target, 3, this)) {
                ally.applyAttributeIncrease(this, { int: intelligenceBonus }, { origin: true });
                record.pushActionRecord(self, ally, `的【${this.name}】使`, `谋略提高${intelligenceBonus}点`, 1);
                ally.addHook('回合结算前', this.name, () => {
                    if (ally.Arms <= 0) return;
                    const chance = self.getRealSkillRate(50);
                    const success = getRandomBool(chance);
                    record.pushRecord(ally, `的【${this.name}】减伤判定（${chance}%）：${success ? '成功' : '失败'}`, 1);
                    if (success) ally.addState(state, reduction, 1, this, self);
                }, this, self);
            }
        }
    },
    {
        id: 1200, name: '北地枪王',
        desc: '基础发动率120%。普通攻击后对原目标再发动一次攻击，并有30%基础概率使其动摇2回合。追击伤害率和每回合动摇伤害率均为30%至60%。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 120, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(30 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】（${skillLevel}级）`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0 || target.Arms <= 0) return;
            const chance = self.getRealSkillRate(30);
            const triggered = getRandomBool(chance);
            manager.Record.pushRecord(target,
                `的【${this.name}】动摇判定（${chance}%）：${triggered ? '成功' : '失败'}`, 1);
            if (triggered) target.applyContinuousDamage('动摇', self, this, rate, 2, false, null, { atAction: true });
        }
    },
    {
        id: 1199, name: '反计',
        desc: '5级基础发动率29.4%，10级35.0%。使有效距离3内的1名敌军陷入犹豫，无法发动主动战法，持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 35, study: false, armies: [1, 2, 3],
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${this.battleLevel ?? 10}级）`);
            if (target.applyControl('activeLimit', 2, this, self)) {
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入犹豫，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1198, name: '明妃',
        desc: '5级基础发动率34.4%，10级40.0%。使自身及距离5内最多2名敌军陷入怯战，无法进行普通攻击，持续2回合。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 40, study: false, armies: [1],
        rateAtLevel: level => Math.round((30 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${this.battleLevel ?? 10}级）`);
            for (const target of [self, ...targets]) {
                if (!target.applyControl('attackLimit', 2, this, self)) continue;
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入怯战，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1197, name: '威震北疆',
        desc: '基础发动率35%。使距离4内最多2名敌军陷入恐慌并降低谋略，持续2回合。5级恐慌基础伤害率46.2%，降谋14.4点。以80点谋略为基准，4级地守军每额外150点谋略增加一个基础伤害率，5级地守军每额外200点增加一个基础伤害率。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [2],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const panicBase = Math.round(32 * multiplier * 10) / 10;
            const reduction = Math.round(10 * multiplier * 10) / 10;
            const doublingIntel = self.LandGuard?.landLevel === 4 ? 150 : 200;
            const rate = clacSkillAdditionRate(panicBase, panicBase / doublingIntel, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const target of targets) {
                if (manager.Over || self.Arms <= 0) break;
                target.applyContinuousDamage('恐慌', self, this, rate, 2);
                if (manager.Over || target.Arms <= 0) continue;
                reduceAttributesTemporarily(target, self, this, { int: reduction }, 2);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                    `谋略降低${reduction}点，持续2回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1196, name: '极火佐攻',
        desc: '基础发动率50%。准备1回合，使距离4内最多2名敌军燃烧1回合，基础伤害率100%至200%，并使其下1次受到的主动战法伤害提高13%至26%，均受谋略影响。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 50, study: true, ready: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const execute = () => {
                const skillLevel = this.battleLevel ?? 10;
                const multiplier = 1 + (skillLevel - 1) / 9;
                const burnBase = Math.round(100 * multiplier * 10) / 10;
                const bonusBase = Math.round(13 * multiplier * 10) / 10;
                const burnRate = clacSkillAdditionRate(burnBase, 2.05, self.Attrs.int, keepTwoDecimal);
                const bonus = clacSkillAdditionRate(bonusBase, 0.10, self.Attrs.int, keepTwoDecimal);
                for (const target of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) break;
                    target.applyContinuousDamage('燃烧', self, this, burnRate, 1, false, null, { atAction: true });
                    if (manager.Over || target.Arms <= 0) continue;
                    if (target.hasDamageConflict('beActiveDamageAdd', this, self)) continue;
                    target.tryChengyuDebuff('special', self);
                    target.Storage.jihuoVulnerability = { value: bonus, source: self, skill: this };
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                        `下1次受到的主动战法伤害提高${bonus}%`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1195, name: '陈王求隐',
        desc: '基础发动率30%。使距离5内最多2名敌军造成的所有伤害降低，随后逐回合恢复，持续3回合。5级基础降幅28.2%，受谋略影响。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 30, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, this.target);
            if (!targets.length) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const base = Math.round(19.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            // 20级守军有114.66谋略，5级战报的首段降幅为35%。
            const value = clacSkillAdditionRate(base, 0.1962, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const enemy of targets) {
                for (const name of ['attackDamageSub', 'inteDamageSub']) {
                    const state = enemy.addState(name, value, 3, this, self);
                    if (state) state.valueAtAction = remaining => keepTwoDecimal(value * (remaining + 1) / 3);
                }
            }
            return true;
        }
    },
    {
        id: 1194, name: '王佐之才',
        desc: '前4回合，使距离3内的2名我军武将受到的攻击与策略攻击伤害降低。5级基础减伤10.8%，受谋略影响，默认守军属性下减伤15%。',
        level: 'B', type: 1, target: 2, target_type: 'team', limit: 3, rate: '--', study: false, armies: [1],
        callskill(self) {
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const base = Math.round((7.5 + (skillLevel - 1) * 7.5 / 9) * 10) / 10;
            // 5级基础减伤10.8%，战报中121.27谋略的守军实际减伤15%。
            const growth = (15 - 10.8) / (121.27 - 80);
            const reduction = clacSkillAdditionRate(base, growth, self.Attrs.int, keepTwoDecimal);
            const states = ['beAttackDamageSub', 'beInteDamageSub'];
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                for (const state of states) ally.addState(state, reduction, 4, this, self);
            }
        }
    },
    {
        id: 1193, name: '傲将奇兵',
        desc: '基础发动率30%。普通攻击后对原目标发动一次追击，5级伤害率166.1%。追击后有30%概率直接损失约5%当前兵力。',
        level: 'C', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 30, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((115 + (skillLevel - 1) * 115 / 9) * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0 || !getRandomBool(30)) return;
            const loss = Math.floor(self.Arms * 0.05);
            if (!loss) return;
            self.Arms -= loss;
            manager.Record.pushRecord(self, `因【${this.name}】损失自身兵力${loss}（剩余${self.Arms}）`, 1);
        }
    },
    {
        id: 1192, name: '声东击西',
        desc: '基础发动率50%。准备1回合，对距离5内随机1至2名敌军发动策略攻击。5级基础伤害率166.8%，80点以上每点谋略增加2.45个百分点。',
        level: 'B', type: 2, target: [1, 2], target_type: 'enemy', limit: 5, rate: 50, study: false, ready: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const skillLevel = this.battleLevel ?? 10;
                const base = Math.round((115.5 + (skillLevel - 1) * 115.5 / 9) * 10) / 10;
                const rate = clacSkillAdditionRate(base, 2.45, self.Attrs.int, keepTwoDecimal);
                const attackGroup = {};
                for (const enemy of self.getTarget(range, getRandomInt(...this.target))) {
                    if (self.Manger.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 2, rate }, this);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    tianzizhaoling,
    {
        id: 1191, name: '白毦亲兵',
        desc: '基础发动率34.4%（5级）、36.7%（7级）。援护距离2内的我军大营，替其承受普通攻击，并使自身受到的所有伤害降低36.1%（5级）或41.7%（7级），持续2回合。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 2, rate: 40, study: false, armies: [2],
        rateAtLevel: level => Math.round((30 + (level - 1) * 10 / 9) * 10) / 10,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const skillLevel = this.battleLevel ?? 10;
            const reduction = Math.round(25 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const manager = self.Manger;
            const ally = self.getTarget(range, Infinity, 3).find(hero => hero.Posname === '大营');
            const endRound = manager.Round + 2;
            self.Storage.baierQinbingGuard = { ally, endRound, skill: this };
            const remove = () => { delete self.Storage.baierQinbingGuard; };
            const tag = self.addHook('回合开始时', this.name, () => {
                if (manager.Round < endRound) return;
                remove();
                self.clearHook('回合开始时', tag);
            }, this, self, 'buff', true, remove);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            if (ally) manager.Record.pushRecord(self, `援护${ally.Name}，持续2回合`, 1);
            self.addState('beAttackDamageSub', reduction, 2, this, self);
            self.addState('beInteDamageSub', reduction, 2, this, self);
            return true;
        }
    },
    {
        id: 1190, name: '国士',
        desc: '前4回合自身造成的伤害无视规避，每回合独立判定洞察（5级基础概率77.8%，受士气影响）。成功时本回合免疫混乱、犹豫、怯战、暴走和挑衅。',
        level: 'B', type: 1, target: 1, target_type: 'self', limit: 3, rate: '--', study: false, armies: [1],
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const skillLevel = this.battleLevel ?? 10;
            const chance = Math.round((60 + (skillLevel - 1) * 40 / 9) * 10) / 10;
            const lastRound = 4;
            self.Storage.guoshiIgnoreEvasionUntil = lastRound;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），前4回合造成的伤害无视规避`);
            self.addHook('速度排序前', this.name, () => {
                const round = self.Manger.Round;
                if (round < 1 || round > lastRound || self.Arms <= 0) return;
                const rate = self.getRealSkillRate(chance);
                const success = getRandomBool(rate);
                if (success) self.grantInsight(this, round);
                self.Manger.Record.pushRecord(self, `的【${this.name}】洞察判定（${rate}%）：${success ? '获得本回合洞察' : '未触发'}`, 1);
            }, this, self);
        }
    },
    {
        id: 1189, name: '青囊秘要',
        desc: '每回合自身行动时恢复一次兵力，按初始兵力结算。恢复率108.3%（5级）、125.0%（7级）、150.0%（10级）。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round(75 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const recovery = calcRecoverAtRate(self.OriginAttrs.arms, rate);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），每回合恢复率${rate.toFixed(1)}%`);
            self.addHook('行动时', this.name, () => {
                self.revocer(recovery, self, this.name);
            }, this, self);
        }
    },
    {
        id: 1188, name: '沙场破阵',
        desc: '基础发动率120%。普通攻击后对原目标发动一次策略攻击，基础伤害率85.9%（5级）或99.2%（7级）。以80点谋略为基准，每额外200点谋略增加一个基础值。另有28.9%（5级）或33.3%（7级）的基础概率使目标暴走1回合。',
        level: 'A', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 120, study: false, armies: [3],
        causesStrategyDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const base = Math.round(59.5 * multiplier * 10) / 10;
            const rate = clacSkillAdditionRate(base, base / 200, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】（${skillLevel}级），策略伤害率${rate}%`);
            target.beHurt(self, { type: 2, rate }, this);
            if (manager.Over || self.Arms <= 0 || target.Arms <= 0) return;
            const chance = Math.round(20 * multiplier * 10) / 10;
            if (!getRandomBool(self.getRealSkillRate(chance))) return;
            if (!target.applyControl('rage', 1, this, self)) return;
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入暴走，持续1回合', 1);
        }
    },
    {
        id: 1187, name: '幻花乱影',
        desc: '基础发动率40%。准备1回合并损失自身兵力，使距离5内随机1至2名敌军的攻击、防御、谋略和速度下降，同时令其陷入暴走，均持续3回合。5级基础降幅18.8点，受谋略影响。',
        level: 'B', type: 2, target: [1, 2], target_type: 'enemy', limit: 5, rate: 40, study: false, ready: true, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const base = 13 * (1 + (skillLevel - 1) / 9);
            const execute = () => {
                const targets = self.getTarget(range, getRandomInt(...this.target));
                if (!targets.length || self.Arms <= 0 || manager.Over) return;
                const reduction = clacSkillAdditionRate(base, base / 200, self.Attrs.int, value => Math.round(value * 10) / 10);
                // 以战报中2478兵力、形兵增伤约29%时损失199兵为参考拟合自损伤害率。
                self.beHurt(self, { type: 1, rate: 45, activeTargetRedirected: true }, this);
                if (self.Arms <= 0 || manager.Over) return;
                for (const target of targets) {
                    if (target.Arms <= 0) continue;
                    reduceAttributesTemporarily(target, self, this, {
                        atk: reduction, def: reduction, int: reduction, spd: reduction
                    }, 3);
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                        `攻击、防御、谋略和速度各降低${reduction}点，持续3回合`, 1);
                    if (!target.applyControl('rage', 3, this, self)) continue;
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入暴走，持续3回合', 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            execute();
            return true;
        }
    },
    {
        id: 1186, name: '义勇军',
        desc: '基础发动率35%。恢复距离2内2名我军的兵力，并使其防御提高1回合。基础恢复率和防御加成分别为83.1%和16.6点（5级）、95.8%和19.2点（7级）。以80点谋略为基准，每额外200点谋略，两项效果各增加一个基础值。',
        level: 'B', type: 2, target: 2, target_type: 'team', limit: 2, rate: 35, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const allies = self.getRecoveryTargets(range, this.target);
            if (!allies.length) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const scaled = firstLevelBase => {
                const base = Math.round(firstLevelBase * multiplier * 10) / 10;
                return clacSkillAdditionRate(base, base / 200, self.Attrs.int, keepTwoDecimal);
            };
            const recoveryRate = scaled(57.5);
            const defense = scaled(11.5);
            const recovery = calcRecoverAtRate(self.Arms, recoveryRate);
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），恢复率${recoveryRate}%`);
            for (const ally of allies) {
                ally.revocer(recovery, self, this.name);
                if (ally.Arms <= 0) continue;
                const remove = ally.applyAttributeIncrease(this, { def: defense });
                if (!remove) continue;
                const tag = ally.addHook('回合开始时', this.name, () => {
                    remove();
                    ally.clearHook('回合开始时', tag);
                }, this, self, 'buff', true, remove);
                record.pushActionRecord(self, ally, `的【${this.name}】使`, `防御提高${defense}点，持续1回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1185, name: '形兵之极',
        desc: '我军出战3人且兵系各不相同时，大营主动或追击主战法的发动率提高7.2个百分点。战斗前4回合，前锋受到的所有伤害降低36.1%，中军每回合首次造成的伤害提高28.9%（5级）。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: false,
        callskill(self) {
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            if (team.length !== 3 || new Set(team.map(hero => hero.BisicArm)).size !== 3) return;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const atLevel = base => Math.round(base * multiplier * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                if (ally.Storage.xingbingZhiji) continue;
                const effect = { name: this.name, hero: self, source: self, skill: this };
                if (ally.Posname === '大营' && [2, 3].includes(ally.Skills[ally.Skill]?.type)) {
                    effect.rateBonus = atLevel(5);
                    record.pushRecord(ally, `的主动或追击主战法发动率提高${effect.rateBonus}个百分点`, 1);
                } else if (ally.Posname === '中军') {
                    effect.firstDamageBonus = atLevel(20);
                    record.pushRecord(ally, `前4回合每回合首次伤害提高${effect.firstDamageBonus}%`, 1);
                } else if (ally.Posname === '前锋') {
                    effect.reductionScope = availableReduction(ally, this, self);
                    if (!effect.reductionScope) continue;
                    effect.damageReduction = atLevel(25);
                    record.pushRecord(ally, `前4回合${effect.reductionScope.label}${effect.damageReduction}%`, 1);
                } else continue;
                ally.Storage.xingbingZhiji = effect;
            }
        }
    },
    {
        id: 1184, name: '万箭齐发',
        desc: '弓兵可用。以35%基础概率攻击距离5内至多2名敌军，使其造成的策略伤害降低1回合。伤害率和基础降幅分别为75.0%和25.0%（1级）、125.0%和41.7%（7级）、150.0%和50.0%（10级）。以80点攻击为基准，每额外300点攻击增加一倍基础降幅，满级380点攻击时由50%提高至100%。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 35, study: true, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate) {
            if (!skillSupportsArmy(this, self.BisicArm) || !getRandomBool(currentRate)) return false;
            const damageRate = levelValue(this.battleLevel, 75);
            const base = 25 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const reduction = clacSkillAdditionRate(base, base / 300, self.Attrs.atk, value => Math.round(value * 10) / 10);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const enemy of self.getTarget(this.limit, this.target)) {
                if (manager.Over || self.Arms <= 0) break;
                enemy.beHurt(self, { attackGroup, type: 1, rate: damageRate }, this);
                if (enemy.Arms > 0) enemy.addState('inteDamageSub', reduction, 1, this, self);
            }
            return true;
        }
    },
    {
        id: 1183, name: '固军备战',
        desc: '自身每次受到攻击或策略攻击伤害时独立判定，基础概率36.1%（5级）或41.7%（7级），受士气影响。触发时本次受到的伤害降低60%。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const chance = Math.round(25 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const reductions = self.Storage.chanceDamageReductions ??= {};
            reductions[this.id] = { name: this.name, chance, reduction: 60 };
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），受伤时以${chance}%基础概率减伤60%`);
        }
    },
    {
        id: 1182, name: '方天余烈',
        desc: '基础发动率120%。先使自身主动战法伤害提高（5级25.3%，持续至战斗结束，同一效果不叠加），再攻击距离3内的1名敌军（5级基础伤害率57.8%）。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 120, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const damageBonus = Math.round(17.5 * multiplier * 10) / 10;
            const attackRate = Math.round(40 * multiplier * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.addState('activeDamageAdd', damageBonus, -1, this, self);
            target.beHurt(self, { type: 1, rate: attackRate }, this);
            return true;
        }
    },
    {
        id: 1181, name: '符医术毒',
        desc: '基础发动率40%。对距离4内的1名敌军发动策略攻击，并使其攻击降低23.1点，持续1回合（5级）。有50%基础概率为范围内1名友军恢复兵力。5级基础伤害率121.3%、基础恢复率110.5%，以80点谋略为基准，每额外150点谋略增加一个基础值。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 40, study: false, armies: [1],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [enemy] = self.getTarget(range, this.target);
            if (!enemy) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const atLevel = base => Math.round(base * multiplier * 10) / 10;
            const damageBase = atLevel(84);
            const attackReduction = atLevel(16);
            const damageRate = clacSkillAdditionRate(damageBase, damageBase / 150, self.Attrs.int, keepTwoDecimal);
            const manager = self.Manger;
            const record = manager.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），策略伤害率${damageRate}%`);
            enemy.beHurt(self, { type: 2, rate: damageRate }, this);
            if (manager.Over) return true;
            if (enemy.Arms > 0) {
                reduceAttributesTemporarily(enemy, self, this, { atk: attackReduction }, 1);
                record.pushActionRecord(self, enemy, `的【${this.name}】使`, `攻击降低${attackReduction}点，持续1回合`, 1);
            }
            if (self.Arms > 0 && getRandomBool(self.getRealSkillRate(50))) {
                const [ally] = self.getRecoveryTargets(range, 1, 3);
                if (ally) {
                    const recoveryBase = atLevel(76.5);
                    const rate = clacSkillAdditionRate(recoveryBase, recoveryBase / 150, self.Attrs.int, keepTwoDecimal);
                    ally.revocer(calcRecoverAtRate(self.Arms, rate), self, this.name);
                }
            }
            return true;
        }
    },
    {
        id: 1180, name: '觑隙',
        desc: '基础发动率35%。准备1回合，攻击距离4内的2名敌军（伤害率70%至140%），随后以50%基础概率从距离4内的存活敌军重新随机选取1名追加攻击（伤害率75%至150%）。',
        level: 'C', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false, ready: true,
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const attackRate = Math.round(70 * multiplier * 10) / 10;
            const extraRate = Math.round(75 * multiplier * 10) / 10;
            const execute = () => {
                const targets = self.getTarget(range, this.target);
                if (!targets.length) return;
                const attackGroup = {};
                for (const target of targets) {
                    if (manager.Over || self.Arms <= 0) return;
                    if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 1, rate: attackRate }, this);
                }
                if (manager.Over || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(50))) return;
                const [target] = self.getTarget(range, 1);
                if (!target) return;
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, `发动追加攻击（伤害率${extraRate}%）`, 1);
                target.beHurt(self, { type: 1, rate: extraRate }, this);
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            execute();
            return true;
        }
    },
    {
        id: 1179, name: '锐矛贯体',
        desc: '基础发动率25%。攻击距离3内随机1至2名敌军，伤害率90%至180%。控制概率40%至80%，持续2回合。8级地守军随机施加犹豫或怯战，其他版本分别判定两种控制。',
        level: 'B', type: 2, target: [1, 2], target_type: 'enemy', limit: 3, rate: 25, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target));
            if (!targets.length) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const attackRate = Math.round(90 * multiplier * 10) / 10;
            const controlRate = Math.round(40 * multiplier * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            const attackGroup = {};
            for (const target of targets) {
                if (self.Manger.Over) break;
                target.beHurt(self, { attackGroup, type: 1, rate: attackRate }, this);
                if (target.Arms <= 0 || self.Manger.Over) continue;
                const controls = [['activeLimit', '犹豫'], ['attackLimit', '怯战']];
                const choices = self.LandGuard?.landLevel === 8 ? [controls[getRandomInt(0, 1)]] : controls;
                for (const [state, label] of choices) {
                    if (!getRandomBool(self.getRealSkillRate(controlRate)) || !target.applyControl(state, 2, this, self)) continue;
                    record.pushActionRecord(self, target, `的【${this.name}】使`, `陷入${label}，持续2回合`, 1);
                }
            }
            return true;
        }
    },
    {
        id: 1178, name: '斫方善辞',
        desc: '基础发动率35%。移除距离3内随机2至3名我军的有害效果并立即恢复兵力。5级基础恢复率75.8%，以80点谋略为基准，每额外150点谋略增加一个基础恢复率。',
        level: 'C', type: 2, target: [2, 3], target_type: 'team', limit: 3, rate: 35, study: false, armies: [1],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target), 2);
            if (!targets.length) return false;
            const skillLevel = this.battleLevel ?? 10;
            const baseRate = Math.round(52.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(baseRate, baseRate / 150, self.Attrs.int, keepTwoDecimal);
            const recovery = calcRecoverAtRate(self.Arms, rate);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），恢复率${rate}%`);
            for (const target of targets) {
                target.clearAllHarmfulEffects(this);
                target.revocer(recovery, self, this.name);
            }
            return true;
        }
    },
    {
        id: 1176, name: '逆反毒杀',
        desc: '基础发动率35%。使距离4内随机1至2名敌军陷入恐慌和怯战，持续2回合。5级恐慌基础伤害率59.9%，以80点谋略为基准，每额外150点谋略增加一个基础伤害率。',
        level: 'A', type: 2, target: [1, 2], target_type: 'enemy', limit: 4, rate: 35, study: false, armies: [1],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, getRandomInt(...this.target));
            if (!targets.length) return false;
            const skillLevel = this.battleLevel ?? 10;
            const baseRate = Math.round((41.5 + (skillLevel - 1) * 41.5 / 9) * 10) / 10;
            const rate = clacSkillAdditionRate(baseRate, baseRate / 150, self.Attrs.int, keepTwoDecimal);
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），恐慌伤害率${rate}%`);
            for (const target of targets) {
                target.applyContinuousDamage('恐慌', self, this, rate, 2, false, null, { atAction: true });
                if (!target.applyControl('attackLimit', 2, this, self)) continue;
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入怯战，持续2回合', 1);
            }
            return true;
        }
    },
    {
        id: 1175, name: '不攻',
        desc: '自身无法普攻，策略伤害提高12.5%至25.0%。每回合行动时对距离5内的1名敌军发动一次策略攻击，基础伤害率41.5%至83.0%，受谋略影响。',
        level: 'S', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: true,
        causesStrategyDamage: true,
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const bonus = Math.round(12.5 * multiplier * 10) / 10;
            const baseRate = Math.round(41.5 * multiplier * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.Storage.basicAttackBlockingSkill = this;
            self.addState('inteDamageAdd', bonus, -1, this, self);
            self.addHook('行动时', this.name, () => {
                if (manager.Over || self.Arms <= 0) return;
                const [target] = self.getTarget(this.limit, this.target);
                if (!target) return;
                const rate = clacSkillAdditionRate(baseRate, 0.725, self.Attrs.int, keepTwoDecimal);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, `发动策略攻击（伤害率${rate}%）`, 1);
                target.beHurt(self, { type: 2, rate }, this);
            }, this, self);
        }
    },
    {
        id: 1174, name: '反间',
        desc: '使距离4内的2名敌军在造成攻击或策略伤害后，以70%基础概率降低自身后续同类伤害。每层降低5.8%（5级）或6.7%（7级），两类伤害各最多叠加5层，持续至战斗结束。',
        level: 'A', type: 1, target: 2, target_type: 'enemy', limit: 4, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const reduction = Math.round((4 + (skillLevel - 1) * 4 / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) {
                record.pushActionRecord(self, enemy, `的【${this.name}】使`, '受到反间效果', 1);
                const stacks = { attackDamageSub: 0, inteDamageSub: 0 };
                enemy.addHook('造成伤害后', this.name, (_attacker, _target, info, _skill, damage) => {
                    if (damage <= 0) return;
                    const type = info.type;
                    const state = type === 1 || type === 3 ? 'attackDamageSub' : 'inteDamageSub';
                    if (![1, 2, 3, 4].includes(type) || stacks[state] >= 5 || !getRandomBool(self.getRealSkillRate(70))) return;
                    if (enemy.addState(state, reduction, -1, this, self, true)) stacks[state]++;
                }, this, self, 'debuff');
            }
        }
    },
    {
        id: 1173, name: '固陵杀将',
        desc: '基础发动率30%。先使自身攻击伤害提高1回合，再攻击距离4内的1名敌军。基础增伤和本次伤害率分别为30.3%和93.9%（5级）、35.0%和108.3%（7级），增伤受攻击属性影响。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 30, study: false, armies: [2],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const bonusBase = Math.round(21 * multiplier * 10) / 10;
            const attackRate = Math.round(65 * multiplier * 10) / 10;
            // 以5级守军的108.9攻击与战报所示35%增伤为参考，拟合攻击成长。
            const damageBonus = clacSkillAdditionRate(bonusBase, bonusBase / 190, self.Attrs.atk);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.addState('attackDamageAdd', damageBonus, 0, this, self);
            target.beHurt(self, { type: 1, rate: attackRate }, this);
            return true;
        }
    },
    {
        id: 1172, name: '借刀斩叛',
        desc: '每回合行动时，有25%基础概率对距离3内的1名敌军发动猛攻，5级伤害率216.7%。发动后，本回合内无法再发动主动战法。',
        level: 'B', type: 4, target: 1, target_type: 'enemy', limit: 3, rate: '--', study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((150 + (skillLevel - 1) * 150 / 9) * 10) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.addHook('行动时', this.name, () => {
                if (manager.Over || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(25))) return;
                const [target] = self.getTarget(this.limit, this.target);
                if (!target) return;
                self.Storage.jiedaoActiveLockRound = manager.Round;
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, `发动猛攻（伤害率${rate}%）`, 1);
                target.beHurt(self, { type: 1, rate }, this);
            }, this, self);
        }
    },
    {
        id: 1171, name: '莽撞',
        desc: '提高自身防御，并随机恢复兵力或提高自身攻击伤害。防御提高17.5至35点，恢复率75%至150%，基础攻击增伤7%至14%（受防御影响）。属性和增伤效果持续至战斗结束，同一效果不叠加。',
        level: 'C', type: 2, target: 1, target_type: 'self', limit: 1, rate: 120, study: false, armies: [2],
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const atLevel = base => Math.round(base * multiplier * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            if (!self.Storage.mangzhuangDefense) {
                const defense = atLevel(17.5);
                self.Storage.mangzhuangDefense = true;
                self.applyAttributeIncrease(this, { def: defense });
                record.pushRecord(self, `的防御属性提高了${defense}（${self.Attrs.def}）`, 1);
            }
            if (getRandomBool(50)) {
                self.revocer(calcRecoverAtRate(self.Arms, atLevel(75)), self, this.name);
            } else {
                const base = atLevel(7);
                // 以战报中的125.4防御、12%增伤为参考，近似每额外240点防御增加一个基础值。
                const bonus = clacSkillAdditionRate(base, base / 240, self.Attrs.def);
                self.addState('attackDamageAdd', bonus, -1, this, self);
            }
            return true;
        }
    },
    {
        id: 1170, name: '土垒督战',
        desc: '战斗中，使距离3内我军全体骑兵攻城属性提高，5级固定提高11.0点。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false, armies: [3],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const siegeBonus = Math.round((7.6 + (skillLevel - 1) * 7.6 / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            const cavalry = self.getTarget(this.limit, Infinity, 2).filter(ally => ally.BisicArm === 3);
            for (const ally of commandRecipients(cavalry, this)) {
                ally.applyAttributeIncrease(this, { des: siegeBonus });
                record.pushActionRecord(self, ally, `的【${this.name}】使`, `攻城提高${siegeBonus.toFixed(1)}`, 1);
            }
        }
    },
    {
        id: 1169, name: '锦马慑敌',
        desc: '基础发动率30%。使距离2内的1名敌军动摇2回合，5级每回合动摇伤害率101.1%。每次结算时独立以50%基础概率使目标本次行动陷入混乱。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 2, rate: 30, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((70 + (skillLevel - 1) * 70 / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），动摇伤害率${rate}%`);
            const onTick = () => {
                const chance = self.getRealSkillRate(50);
                const triggered = getRandomBool(chance);
                record.pushRecord(target, `的【${this.name}】混乱判定（${chance}%）：${triggered ? '成功' : '失败'}`, 1);
                if (!triggered || !target.applyControl('confusion', 1, this, self)) return;
                target.StateFlag.confusion = true;
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入混乱，持续本次行动', 1);
            };
            target.applyContinuousDamage('动摇', self, this, rate, 2, false, null, { atAction: true, onTick });
            return true;
        }
    },
    {
        id: 1168, name: '鬼谋',
        desc: '基础发动率35%。使距离5内的1名敌军围困，持续3回合。期间目标行动前独立判定混乱、暴走、怯战和犹豫，每项基础概率28.9%（5级）或33.3%（7级），触发后持续本次行动。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 35, study: false, armies: [3],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const baseChance = Math.round((20 + (skillLevel - 1) * 20 / 9) * 10) / 10;
            const expiresRound = manager.Round + 3 + Number(target.LastActionRound === manager.Round);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            if (!target.tryQiqinDefense('控制', self) && applyNoRecover(target, expiresRound, self, this)) {
                manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入围困，持续3回合', 1);
            }
            const tag = target.addHook('行动前', this.name, () => {
                if (manager.Round >= expiresRound) {
                    target.clearHook('行动前', tag);
                    return;
                }
                const chance = self.getRealSkillRate(baseChance);
                for (const [state, label] of [['confusion', '混乱'], ['rage', '暴走'], ['attackLimit', '怯战'], ['activeLimit', '犹豫']]) {
                    if (!getRandomBool(chance) || !target.applyControl(state, 1, this, self)) continue;
                    // 行动已开始，即使混乱跳过主动战法和普攻，各项控制也只占本次行动。
                    target.StateFlag[state] = true;
                    manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, `陷入${label}1回合（判定概率${chance}%）`, 1);
                }
            }, this, self, 'debuff');
            return true;
        }
    },
    {
        id: 1167, name: '十面埋伏',
        desc: '基础发动率40%。准备1回合，对距离5内的敌军全体发动策略攻击（基础伤害率65%至130%，受谋略影响），并随机使其中1至2名存活敌军造成的所有伤害大幅降低，持续1回合。',
        level: 'S', type: 2, target: 3, target_type: 'enemy', limit: 5, rate: 40, study: true, ready: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const skillLevel = this.battleLevel ?? 10;
            const manager = self.Manger;
            const baseRate = Math.round((65 + (skillLevel - 1) * 65 / 9) * 10) / 10;
            const execute = () => {
                const rate = clacSkillAdditionRate(baseRate, 1.375, self.Attrs.int, keepTwoDecimal);
                const targets = self.getTarget(range, this.target);
                const attackGroup = {};
                for (const enemy of targets) {
                    if (manager.Over || self.Arms <= 0) return;
                    enemy.beHurt(self, { attackGroup, type: 2, rate }, this);
                }
                if (manager.Over || self.Arms <= 0) return;
                const survivors = targets.filter(enemy => enemy.Arms > 0);
                const count = Math.min(getRandomInt(1, 2), survivors.length);
                for (let i = 0; i < count; i++) {
                    const [enemy] = survivors.splice(getRandomInt(0, survivors.length - 1), 1);
                    enemy.addState('attackDamageSub', LARGE_DAMAGE_REDUCTION, 1, this, self);
                    enemy.addState('inteDamageSub', LARGE_DAMAGE_REDUCTION, 1, this, self);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            execute();
            return true;
        }
    },
    {
        id: 1166, name: '斩铁',
        desc: '基础发动率25%。攻击距离3内的1名敌军，伤害率122.8%（5级）或141.7%（7级），并使目标混乱1回合。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 25, study: false, armies: [2, 3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((85 + (skillLevel - 1) * 85 / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            target.beHurt(self, { type: 1, rate }, this);
            if (target.Arms > 0 && target.applyControl('confusion', 1, this, self)) {
                record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入混乱，持续1回合', 1);
            }
            return true;
        }
    },
    {
        id: 1165, name: '陷阵营',
        desc: '战斗中自身全程洞察，免疫混乱、犹豫、怯战、暴走和挑衅。5级攻城属性提高28.9。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const siegeBonus = Math.round((20 + (skillLevel - 1) * 20 / 9) * 10) / 10;
            self.grantInsight(this, Infinity);
            self.applyAttributeIncrease(this, { des: siegeBonus });
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），全程获得洞察，攻城提高${siegeBonus}`);
        }
    },
    {
        id: 1164, name: '古锭之锋',
        desc: '基础发动率30%。使距离2内的1名敌军陷入动摇，行动时损失兵力，持续2回合。5级动摇伤害率79.4%，本战法的动摇单独享有30%增伤。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 2, rate: 30, study: false, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((55 + (skillLevel - 1) * 55 / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            target.applyContinuousDamage('动摇', self, this, rate, 2, false, null, {
                atAction: true,
                hitModifiers: [{ name: this.name, value: 30, hero: self }]
            });
            return true;
        }
    },
    {
        id: 1163, name: '节镇关东',
        desc: '前2回合使距离5内的2名我军武将获得先手，并使距离5内的2名敌军陷入动摇。动摇伤害率为86.7%（5级）或100.0%（7级），在目标行动时结算，无视规避。',
        level: 'B', type: 1, target: 2, target_type: 'team', limit: 5, rate: '--', study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((60 + (skillLevel - 1) * 60 / 9) * 10) / 10;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                if (ally.State.firstAction.rounds >= 2) continue;
                ally.State.firstAction = { rounds: 2, from: { hero: self, skill: this } };
                record.pushActionRecord(self, ally, `的【${this.name}】使`, '获得前2回合先手', 1);
            }
            for (const enemy of self.getTarget(this.limit, this.target)) {
                enemy.applyContinuousDamage('动摇', self, this, rate, 2, false, null,
                    { atAction: true, commandSnapshot: true });
            }
        }
    },
    {
        id: 1162, name: '疏数',
        desc: '我军同时有弓兵和骑兵且没有其他兵种时生效。5级使弓兵防御提高36.1，骑兵每回合行动时有40%基础概率攻击距离3内的1名敌军（伤害率72.2%）。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: false, armies: [1, 3],
        causesAttackDamage: true,
        callskill(self) {
            const manager = self.Manger;
            const team = self.BattleCamp === 'blue' ? manager.BlueTeam.hero : manager.RedTeam.hero;
            const armies = new Set(team.map(hero => hero.BisicArm));
            if (armies.size !== 2 || !armies.has(1) || !armies.has(3)) return;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const defense = Math.round(25 * multiplier * 10) / 10;
            const attackRate = Math.round(50 * multiplier * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                if (ally.BisicArm === 1) {
                    ally.applyAttributeIncrease(this, { def: defense }, { origin: true });
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, `防御提高${defense}`, 1);
                    continue;
                }
                ally.addHook('行动时', this.name, () => {
                    if (manager.Over || ally.Arms <= 0 || !getRandomBool(ally.getRealSkillRate(40))) return;
                    const [target] = ally.getTarget(3, 1);
                    if (!target) return;
                    manager.Record.pushActionRecord(ally, target, `的【${this.name}】对`, `发动攻击（伤害率${attackRate}%）`, 1);
                    target.beHurt(ally, { type: 1, rate: attackRate }, this);
                }, this, self);
            }
        }
    },
    {
        id: 1161, name: '步步为营',
        desc: '开场获得1层减伤，每回合开始时再叠加1层，持续至战斗结束。每层使自身受到的所有伤害降低5.5%至11%。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const reduction = Math.round((5.5 + (skillLevel - 1) * 5.5 / 9) * 10) / 10;
            const reductionScope = availableReduction(self, this, self);
            if (!reductionScope) return;
            const modifier = { name: this.name, value: -reduction, skill: this, source: self, reductionScope };
            self.Storage.bubuWeiying = modifier;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），${reductionScope.label}${reduction}%`);
            self.addHook('速度排序前', this.name, () => {
                if (manager.Round < 1 || self.Arms <= 0) return;
                const total = keepTwoDecimal(reduction * (manager.Round + 1));
                modifier.value = -total;
                manager.Record.pushRecord(self, `的【${this.name}】叠加减伤，${reductionScope.label}${total}%`, 1);
            }, this, self);
        }
    },
    {
        id: 1160, name: '铁骑突击',
        desc: '基础发动率35%。准备1回合，攻击距离4内随机1至2名敌军并施加2回合动摇。首次伤害率93.9%（5级）或108.3%（7级），每回合动摇伤害率36.1%（5级）或41.7%（7级）。第二次动摇后，每名目标独立以50%基础概率产生额外逃兵，伤害率101.1%（5级）或116.7%（7级）。',
        level: 'B', type: 2, target: [1, 2], target_type: 'enemy', limit: 4, rate: 35, study: false, ready: true, armies: [3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const atLevel = base => Math.round(base * multiplier * 10) / 10;
            const attackRate = atLevel(65);
            const shakenRate = atLevel(25);
            const extraRate = atLevel(70);
            const execute = () => {
                const attackGroup = {};
                for (const enemy of self.getTarget(range, getRandomInt(...this.target))) {
                    if (manager.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 1, rate: attackRate }, this);
                    if (manager.Over || enemy.Arms <= 0) continue;
                    const onFinalTick = () => {
                        const chance = self.getRealSkillRate(50);
                        const triggered = getRandomBool(chance);
                        manager.Record.pushRecord(enemy,
                            `的【${this.name}】追加逃兵判定（${chance}%）：${triggered ? '成功' : '失败'}`, 1);
                        if (triggered) enemy.beHurt(self, { type: 3, rate: extraRate, kind: '动摇' }, this, null,
                            damage => manager.Record.pushRecord(enemy,
                                `因【${this.name}】额外产生 ${damage} 逃兵（剩余兵力${enemy.Arms}）`, 1));
                    };
                    enemy.applyContinuousDamage('动摇', self, this, shakenRate, 2, false, null, { onFinalTick });
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            execute();
            return true;
        }
    },
    {
        id: 1159, name: '水泽伏击',
        desc: '普攻后以30%基础概率伏击原目标，有机会对该目标再伏击一次。5级每次伤害率86.7%，追加基础概率38.9%，发动和追加概率均受士气影响。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 30, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, target) {
            const manager = self.Manger;
            if (manager.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const skillLevel = this.battleLevel ?? 10;
            const growth = (skillLevel - 1) / 9;
            const rate = Math.round((60 + 60 * growth) * 10) / 10;
            const followUpChance = Math.round((30 + 20 * growth) * 10) / 10;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】（${skillLevel}级），伤害率${rate}%`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || self.Arms <= 0 || target.Arms <= 0) return;
            const actualChance = self.getRealSkillRate(followUpChance);
            const followsUp = getRandomBool(actualChance);
            manager.Record.pushRecord(self,
                `的【${this.name}】追加判定：基础${followUpChance}%，士气修正后${actualChance}%：${followsUp ? '成功' : '失败'}`, 1);
            if (followsUp) target.beHurt(self, { type: 1, rate }, this);
        }
    },
    {
        id: 1158, name: '战伤无畏',
        desc: '受到普通攻击时可以反击，5级反击伤害率50.6%。每次受到攻击伤害时，有30%概率降低本次伤害，5级减伤36.1%。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [2],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const counterRate = Math.round(35 * multiplier * 10) / 10;
            const reduction = Math.round(25 * multiplier * 10) / 10;
            self.Storage.zhanshangWuwei = { skill: this, counterRate, reduction };
            self.Manger.Record.pushRecord(self,
                `发动【${this.name}】（${skillLevel}级），反击伤害率${counterRate}%，受攻击时有30%概率减伤${reduction}%`);
        }
    },
    {
        id: 1157, name: '冲锋',
        desc: '基础发动率30%。使自身攻击伤害提高1回合，随后攻击距离3内的1名敌军。5级攻击伤害提高21.7%，本次攻击伤害率130.0%。',
        level: 'C', type: 2, target: 1, target_type: 'enemy', limit: 3, rate: 30, study: false, armies: [2, 3],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const damageBonus = Math.round(15 * multiplier * 10) / 10;
            const attackRate = Math.round(90 * multiplier * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            // 从本次攻击起生效，在自身下一次行动前清除。
            self.addState('attackDamageAdd', damageBonus, 0, this, self);
            target.beHurt(self, { type: 1, rate: attackRate }, this);
            return true;
        }
    },
    {
        id: 1156, name: '擅兵不寡',
        desc: '每回合恢复自身兵力，并有30%概率追加一次恢复。基础恢复率90%至180%，追加恢复率150%至300%，均按初始兵力结算。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const rate = Math.round(90 * multiplier * 10) / 10;
            const extraRate = Math.round(150 * multiplier * 10) / 10;
            const recovery = calcRecoverAtRate(self.OriginAttrs.arms, rate);
            const extraRecovery = calcRecoverAtRate(self.OriginAttrs.arms, extraRate);
            self.Manger.Record.pushRecord(self,
                `发动【${this.name}】（${skillLevel}级），恢复率${rate.toFixed(1)}%，额外恢复率${extraRate.toFixed(1)}%（30%概率）`);
            self.addHook('行动时', this.name, () => {
                self.revocer(recovery, self, this.name);
                if (getRandomBool(30)) self.revocer(extraRecovery, self, this.name);
            }, this, self);
        }
    },
    {
        id: 1155, name: '鹤翼',
        desc: '第1、3、5、7回合，距离3内的我军弓兵行动时获得分兵，持续1回合。分兵基础伤害率24.5%至49%，受施法者谋略影响。期间普攻伤害降低20%，含分兵。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false, armies: [1],
        callskill(self) {
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const baseRate = Math.round((24.5 + (skillLevel - 1) * 24.5 / 9) * 10) / 10;
            // 参考战报的普攻与分兵损兵量，暂用每点额外谋略提高约0.52个百分点。
            const splitRate = clacSkillAdditionRate(baseRate, 0.52, self.Attrs.int, keepTwoDecimal);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），分兵伤害率${splitRate}%`);
            const archers = self.getTarget(this.limit, Infinity, 2).filter(ally => ally.BisicArm === 1);
            for (const ally of commandRecipients(archers, this)) {
                ally.addHook('行动时', this.name, () => {
                    const round = manager.Round;
                    if (round < 1 || round > 7 || round % 2 === 0) return;
                    ally.applySplitAttack(splitRate, 1, this, self);
                    ally.Storage.heyiBasicAttackReduction = { round, source: self };
                    manager.Record.pushRecord(ally, '的【鹤翼】使本回合造成的普通攻击伤害降低20%', 1);
                }, this, self);
            }
        }
    },
    {
        id: 1154, name: '传檄荆襄',
        desc: '基础发动率35%。使距离5内的1名敌军陷入恐慌，每回合损失兵力，并使其造成的主动战法伤害降低。两项效果持续2回合。恐慌基础伤害率68.5%至137%（受谋略影响），主动战法伤害降低12.5%至25%。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 35, study: false, armies: [1],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const skillLevel = this.battleLevel ?? 10;
            const levelMultiplier = 1 + (skillLevel - 1) / 9;
            const panicBase = Math.round(68.5 * levelMultiplier * 10) / 10;
            const reduction = Math.round(12.5 * levelMultiplier * 10) / 10;
            const panicRate = clacSkillAdditionRate(panicBase, panicBase / 150, self.Attrs.int, keepTwoDecimal);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            target.applyContinuousDamage('恐慌', self, this, panicRate, 2);
            target.addState('activeDamageSub', reduction, 2, this, self);
            return true;
        }
    },
    {
        id: 1153, name: '蝶舞红莲',
        desc: '基础发动率40%。对距离3内最多2名敌军发动策略攻击，并恢复距离3内所有其他友军兵力。5级基础伤害率85.9%、恢复率78.7%，均受谋略影响。',
        level: 'A', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 40, study: false, armies: [1],
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const growth = (skillLevel - 1) / 9;
            const rateAtIntelligence = firstLevelRate => {
                const baseRate = Math.round(firstLevelRate * (1 + growth) * 10) / 10;
                // 暂用每额外200点谋略增加一个基础值。
                return clacSkillAdditionRate(baseRate, baseRate / 200, self.Attrs.int, keepTwoDecimal);
            };
            const attackRate = rateAtIntelligence(59.5);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            const attackGroup = {};
            for (const target of self.getTarget(range, this.target)) {
                if (manager.Over || self.Arms <= 0) break;
                target.beHurt(self, { attackGroup, type: 2, rate: attackRate }, this);
            }
            if (!manager.Over && self.Arms > 0) {
                const recovery = calcRecoverAtRate(self.Arms, rateAtIntelligence(54.5));
                for (const ally of self.getTarget(range, Infinity, 3)) ally.revocer(recovery, self, this.name);
            }
            return true;
        }
    },
    {
        id: 1152, name: '轻侠妄为',
        desc: '战斗开始后前3回合自身获得洞察，免疫混乱、犹豫、怯战、暴走和挑衅，攻击伤害提高20%至40%。',
        level: 'A', type: 1, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [1],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = Math.round((20 + (skillLevel - 1) * 20 / 9) * 10) / 10;
            const manager = self.Manger;
            self.grantInsight(this, 3);
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），前3回合获得洞察`);
            self.addState('attackDamageAdd', bonus, 3, this, self);
        }
    },
    {
        id: 1151, name: '强弓连射',
        desc: '基础发动率25%。对距离4内的1名敌军攻击2次，每次伤害率45.0%至90.0%。随后以40.0%至50.0%概率对同一目标追加最多2次攻击，每次伤害率35.0%至70.0%。',
        level: 'B', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 25, study: false, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [target] = self.getTarget(range, this.target);
            if (!target) return false;
            const manager = self.Manger;
            const skillLevel = this.battleLevel ?? 10;
            const growth = (skillLevel - 1) / 9;
            const baseRate = Math.round(45 * (1 + growth) * 10) / 10;
            const followUpRate = Math.round(35 * (1 + growth) * 10) / 10;
            const followUpChance = Math.round((40 + 10 * growth) * 10) / 10;
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            for (let hit = 0; hit < 4 && !manager.Over && self.Arms > 0 && target.Arms > 0; hit++) {
                if (hit === 2) {
                    const followsUp = getRandomBool(followUpChance);
                    manager.Record.pushRecord(self, `的【${this.name}】追加判定（${followUpChance}%）：${followsUp ? '成功' : '失败'}`, 1);
                    if (!followsUp) break;
                }
                target.beHurt(self, { type: 1, rate: hit < 2 ? baseRate : followUpRate }, this);
            }
            return true;
        }
    },
    {
        id: 1150, name: '预识',
        desc: '自身成功发动主动战法后，恢复距离3内的1名我军武将兵力。80点谋略时5级恢复率108.5%，每额外200点谋略再提高一个基础恢复率。',
        level: 'B', type: 1, target: 1, target_type: 'team', limit: 3, rate: '--', study: false, armies: [2],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const baseRate = Math.round((75.1 + (skillLevel - 1) * 75.1 / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.addHook('战法成功发动后', this.name, skill => {
                if (skill?.type !== 2 || self.Arms <= 0) return;
                const [ally] = commandRecipients(self.getRecoveryTargets(this.limit, this.target), this);
                if (!ally) return;
                const rate = clacSkillAdditionRate(baseRate, baseRate / 200, self.Attrs.int, keepTwoDecimal);
                const recovery = calcRecoverAtRate(self.Arms, rate);
                ally.revocer(recovery, self, this.name);
            }, this, self);
        }
    },
    {
        id: 1149, name: '空城',
        desc: '战斗开始后的前2回合，每次受到伤害时先独立判定规避，成功则免疫该次伤害。基础规避概率40.0%（1级）、60.0%（7级）或70.0%（10级）。',
        ...scaledEffect(40, 70, v => `前2回合每次受到伤害时独立判定规避，基础概率${v}%，成功则免疫该次伤害。`),
        level: 'B', type: 1, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            if (self.blocksCommandEffect(this)) return;
            const chance = this.effectValue();
            self.Storage.kongchengEvasionChance = chance;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），前2回合每次受到伤害时有${chance.toFixed(1)}%概率规避`);
        }
    },
    {
        id: 1148, name: '奋不顾身',
        desc: '基础发动率30%。援护距离3内的1名友军，代其承受普通攻击，持续3回合。同时自身休整3回合，每回合恢复兵力，5级恢复率144.4%。',
        level: 'C', type: 2, target: 1, target_type: 'friend', limit: 3, rate: 30, study: false, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const [ally] = self.getTarget(range, this.target, 3);
            if (!ally) return false;
            const manager = self.Manger;
            const endRound = manager.Round + 3;
            const skillLevel = this.battleLevel ?? 10;
            const rate = Math.round((100 + (skillLevel - 1) * 100 / 9) * 10) / 10;
            const recovery = calcRecoverAtRate(self.Arms, rate);
            self.Storage.fenbugushenGuard = { ally, endRound, skill: this };
            manager.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），援护${ally.Name}并休整，恢复率${rate}%`);
            const tag = self.addHook('回合开始时', '奋不顾身休整', () => {
                self.revocer(recovery, self, this.name);
                if (manager.Round >= endRound) self.clearHook('回合开始时', tag);
            }, this, self);
            return true;
        }
    },
    {
        id: 1147, name: '靖边*5', causesAttackDamage: false,
        desc: '有90.0%几率移除我军全体由主动、追击战法施加的可净化有害效果；使除自身外的友军全体下2次造成的攻击伤害提高64.0%（概率受士气影响）',
        level: 'S', type: 2, target: 3, target_type: 'team', limit: 5, rate: 50, study: true,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = self.getTarget(this.limit, Infinity, 2);
            const cleanseRate = self.getRealSkillRate(90);
            const cleansed = getRandomBool(cleanseRate);
            self.Manger.Record.pushRecord(self,
                `的【${this.name}】净化判定：基础90%，士气修正后${cleanseRate}%：${cleansed ? '成功' : '失败'}`, 1);
            if (cleansed) for (const ally of allies) ally.clearActiveDebuffs(this);
            for (const ally of allies) {
                if (ally === self || ally.hasDamageConflict('attackDamageAdd', this, self)) continue;
                ally.Storage.jingbianAttackBonus = { value: 64, remaining: 2, source: self, skill: this };
                self.Manger.Record.pushRecord(ally, `的【${this.name}】下2次造成的攻击伤害提高64%`, 1);
            }
            return true;
        }
    },
    {
        id: 1145, name: '炬石',
        desc: '攻击距离4内随机1至3名敌军，并使其降防、燃烧2回合。伤害率93.9%（5级）或108.3%（7级），基础降防15.9点（5级）或18.3点（7级）。每回合燃烧判定概率61.1%（5级）或66.7%（7级），基础伤害率78.0%（5级）或90.0%（7级）。降防和燃烧伤害率受谋略影响。',
        level: 'B', type: 2, target: [1, 3], target_type: 'enemy', limit: 4, rate: 25, study: false, armies: [1],
        causesAttackDamage: true, causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const growth = ((this.battleLevel ?? 10) - 1) / 9;
            const tenth = value => Math.round(value * 10) / 10;
            const attackRate = tenth(65 + 65 * growth);
            const burnChance = tenth(50 + 25 * growth);
            const burnBase = 54 + 54 * growth;
            // 20级守军的基础谋略含全属性加持为91.3，5级降防约16.1点。
            const defenseLoss = clacSkillAdditionRate(11 + 11 * growth, 0.02, self.Attrs.int, tenth);
            // 战报只有施加记录，燃烧谋略系数用近似值。
            const burnRate = clacSkillAdditionRate(burnBase, burnBase / 195, self.Attrs.int, tenth);
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】（${this.battleLevel ?? 10}级）`);
            const attackGroup = {};
            for (const enemy of self.getTarget(range, getRandomInt(1, 3))) {
                if (manager.Over || self.Arms <= 0) break;
                enemy.beHurt(self, { attackGroup, type: 1, rate: attackRate }, this);
                if (manager.Over || enemy.Arms <= 0) continue;
                reduceAttributesTemporarily(enemy, self, this, { def: defenseLoss }, 2);
                manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`,
                    `防御降低${defenseLoss}（当前${tenth(enemy.Attrs.def)}），持续2回合`, 1);
                enemy.applyContinuousDamage('燃烧', self, this, burnRate, 2, false, () => getRandomBool(burnChance));
            }
            return true;
        }
    },
    {
        id: 1146, name: '箭岚',
        desc: '基础发动率35%。准备1回合，对距离4内的2名敌军各发动一次攻击，伤害率122.8%（5级）、141.7%（7级），使目标攻击降低32.5点（5级）或37.5点（7级），持续2回合。',
        level: 'B', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 35, study: false, ready: true, armies: [1],
        causesAttackDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!skillSupportsArmy(this, self.BisicArm)) return false;
            if (!forced && !getRandomBool(currentRate)) return false;
            const growth = ((this.battleLevel ?? 10) - 1) / 9;
            const attackRate = Math.round((85 + 85 * growth) * 10) / 10;
            const attackLoss = 22.5 + 22.5 * growth;
            const execute = () => {
                const manager = self.Manger;
                const attackGroup = {};
                for (const enemy of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) break;
                    enemy.beHurt(self, { attackGroup, type: 1, rate: attackRate }, this);
                    if (manager.Over || enemy.Arms <= 0) continue;
                    reduceAttributesTemporarily(enemy, self, this, { atk: attackLoss }, 2);
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `攻击降低${attackLoss}，持续2回合`, 1);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1144, name: '远攻强化',
        desc: '自身攻击距离提高1，攻击属性提高10.8点（5级）、12.5点（7级）或15.0点（10级）。',
        level: 'C', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = Math.round((7.5 + (skillLevel - 1) * (15 - 7.5) / 9) * 10) / 10;
            self.Limit++;
            self.applyAttributeIncrease(this, { atk: bonus });
            self.Manger.Record.pushRecord(self,
                `发动【${this.name}】（${skillLevel}级），攻击距离+1（当前${self.Limit}），攻击+${bonus}（当前${self.Attrs.atk}）`);
        }
    },
    {
        id: 1143, name: '以主制客',
        desc: '从第5回合开始，我军全体造成的攻击伤害提高28.9%（5级）或40.0%（10级），持续至战斗结束。',
        level: 'B', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: false, armies: [2],
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = Math.round((20 + (skillLevel - 1) * (40 - 20) / 9) * 10) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），第5回合起攻击伤害提高${bonus}%`);
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                // 在第5回合任何武将开始行动前生效，已施放的指挥效果不依赖朱桓存活。
                const tag = ally.addHook('速度排序前', this.name, () => {
                    if (self.Manger.Round !== 5) return;
                    ally.clearHook('速度排序前', tag);
                    if (ally.Arms > 0) ally.addState('attackDamageAdd', bonus, -1, this, self);
                }, this, self);
            }
        }
    },
    {
        id: 1142, name: '合众',
        desc: '获得全程先手，在第2、4、6、8回合行动时恢复自身兵力。恢复率130.0%（1级）、216.7%（7级）、260.0%（10级），恢复量以初始兵力计算。',
        level: 'B', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            const skillLevel = this.battleLevel ?? 10;
            // 1级130%，10级260%，按九段等差成长并保留一位小数。
            const rate = Math.round((130 + (skillLevel - 1) * (260 - 130) / 9) * 10) / 10;
            const recovery = calcRecoverAtRate(self.OriginAttrs.arms, rate);
            self.State.firstAction = { rounds: Infinity, from: { hero: self, skill: this } };
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级），获得先手，恢复率${rate}%`);
            self.addHook('行动时', this.name, () => {
                const round = self.Manger.Round;
                if (round >= 2 && round % 2 === 0 && self.Arms > 0) self.revocer(recovery, self, this.name);
            }, this, self);
        }
    },
    {
        id: 1141, name: '拔箭啖睛',
        desc: '每次受到攻击伤害后，自身攻击和防御各提高7.2（5级）或10（10级），最多叠加15次。',
        level: 'B', type: 1, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const skillLevel = this.battleLevel ?? 10;
            const increase = skillLevel === 5 ? 7.2 : 10;
            let stacks = 0;
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.addHook('实际受伤后', this.name, (damage, info) => {
                if (self.Arms <= 0 || damage <= 0 || ![1, 3].includes(info?.type) || stacks >= 15) return;
                stacks++;
                if (!self.applyAttributeIncrease(this, { atk: increase * stacks, def: increase * stacks })) return;
                record.pushRecord(self, `的【${this.name}】使攻击、防御各提高${increase}（${stacks}/15层）`, 1);
            }, this, self);
        }
    },
    {
        id: 1140, name: '匠心不竭',
        desc: '敌军全体从第1、3、5回合起分别受到恐慌、燃烧、妖术影响，每回合开始时损失兵力，直至战斗结束。三种伤害率分别为34%、41%、44%，受谋略影响。伤害在指挥阶段确定，结算时仅额外计算被动战法减伤，并无视规避。',
        level: 'A', type: 1, target: 3, target_type: 'enemy', limit: 6, rate: '--', study: false, armies: [2],
        callskill(self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const waves = [
                { kind: '恐慌', startRound: 1, baseRate: 34, growth: 0.10 },
                { kind: '燃烧', startRound: 3, baseRate: 41, growth: 0.125 },
                { kind: '妖术', startRound: 5, baseRate: 44, growth: 0.15 }
            ];
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) {
                for (const { kind, startRound, baseRate, growth } of waves) {
                    const rate = keepTwoDecimal(baseRate + (self.Attrs.int - 80) * growth);
                    enemy.scheduleCommandDamage(kind, self, this, rate, startRound, { passiveReductionOnly: true });
                }
            }
        }
    },
    {
        id: 1139, name: '定军山',
        desc: '使有效距离内敌军群体（2个目标）各自首个成功发动的主动或追击战法造成的伤害大幅降低。第4回合自身行动时，使我军攻击属性最高的单体下1次攻击类主动或追击战法基础发动率提高100.0%，并使其主动战法的首次伤害或首次普通攻击有40.0%几率选中敌军大营；黄忠发动时该几率提高至50.0%。',
        level: 'S', type: 1, target: 2, target_type: 'enemy', limit: 5, rate: '--', study: true,
        callskill(self) {
            const manager = self.Manger;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) {
                const effect = { source: self, skill: this, pending: true, selectedSkill: null };
                enemy.Storage.dingjunshanFirstSkill = effect;
                const tag = enemy.addHook('战法成功发动后', '定军山首次战法结束', skill => {
                    if (!effect.pending || ![2, 3].includes(skill?.type) ||
                        enemy.IN_READY_SKILL.some(entry => entry?.from === skill)) return;
                    effect.pending = false;
                    enemy.clearHook('战法成功发动后', tag);
                    manager.Record.pushRecord(enemy, `的【${skill.name}】消耗了【定军山】首次战法减伤`, 1);
                }, this, self, 'debuff', true, () => { effect.pending = false; });
                manager.Record.pushRecord(enemy, '受到【定军山】：首次主动或追击战法伤害大幅降低', 1);
            }
            self.addHook('行动时', '定军山第四回合增益', () => {
                if (manager.Round !== 4 || self.Storage.dingjunshanGranted) return;
                self.Storage.dingjunshanGranted = true;
                const allies = effectTargets(self, this.limit, Infinity, 2, this);
                const ally = allies.sort((a, b) => b.Attrs.atk - a.Attrs.atk)[0];
                if (!ally) return;
                ally.Storage.dingjunshanRate = { source: self, skill: this, value: 100 };
                ally.Storage.dingjunshanAim = { source: self, skill: this, chance: self.Name === '黄忠' ? 50 : 40 };
                manager.Record.pushRecord(ally,
                    `获得【定军山】：下1次攻击类主动或追击战法基础发动率+100%，首次主动战法伤害或普通攻击有${ally.Storage.dingjunshanAim.chance}%几率选中敌军大营`, 1);
            }, this, self);
        }
    },
    {
        id: 1138, name: '尽言直谏',
        desc: '自身每回合行动时，随机令友军全体的2个主动战法在下次行动阶段发动率提高10.0%，造成的伤害提高30.0%；若持续期间任一受益战法发动，下次行动可选择3个主动战法。发动率加成与基础发动率相加后受士气影响。',
        level: 'S', type: 1, target: 2, target_type: 'friend', limit: 3, rate: '--', study: false,
        callskill(self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const sourceSkill = this;
            self.addHook('行动时', '尽言直谏选择战法', () => {
                const choices = [];
                for (const ally of effectTargets(self, sourceSkill.limit, Infinity, 3, sourceSkill)) {
                    for (const id of ally.SkillsOrder) {
                        const skill = ally.Skills[id];
                        if (skill?.type === 2) choices.push({ ally, skill });
                    }
                }
                const count = self.Storage.tianfengNextPick ? 3 : 2;
                self.Storage.tianfengNextPick = false;
                for (let i = 0; i < count && choices.length; i++) {
                    const index = getRandomInt(0, choices.length - 1);
                    const { ally, skill } = choices.splice(index, 1)[0];
                    (ally.Storage.tianfengPending ||= []).push({ source: self, skillId: skill.id });
                    self.Manger.Record.pushRecord(ally, `的【${skill.name}】获得【尽言直谏】：下次行动基础发动率+10%，造成的伤害+30%`, 1);
                }
            }, sourceSkill, self);
            for (const ally of effectTargets(self, this.limit, Infinity, 3, this)) {
                ally.addHook('行动时', '尽言直谏加成生效', () => {
                    ally.Storage.tianfengActive = (ally.Storage.tianfengPending || []).map(entry => ({ ...entry, round: ally.Manger.Round }));
                    ally.Storage.tianfengPending = [];
                }, this, self);
                ally.addHook('战法成功发动后', '尽言直谏发动反馈', skill => {
                    if (skill?.type !== 2 || ally.IN_READY_SKILL.some(entry => entry?.from === skill)) return;
                    for (const bonus of ally.Storage.tianfengActive || []) {
                        if (bonus.round !== ally.Manger.Round || bonus.skillId !== skill.id) continue;
                        bonus.source.Storage.tianfengNextPick = true;
                    }
                }, this, self);
            }
        }
    },
    {
        id: 1136, name: '定极×5',
        desc: '战斗开始前3回合，我军全体每回合各有92%几率进入分兵状态，普通攻击后对附近敌军造成伤害（伤害率50%）。',
        level: 'S', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: true,
        callskill(self) {
            if (!startZhenjiCommand(self, this)) return false;
            for (const ally of effectTargets(self, this.limit, this.target, 2, this))
                applyZhenjiSplitEachRound(ally, this, self, 92, 50);
            return true;
        }
    },
    {
        id: 1132, name: '观象×5',
        desc: '战斗开始前3回合，速度最高的我军单体每回合进入分兵状态（伤害率75%），并各有40%几率进入连击状态。',
        level: 'S', type: 1, target: 1, target_type: 'team', limit: 2, rate: '--', study: true,
        callskill(self) {
            if (!startZhenjiCommand(self, this)) return false;
            const ally = self.getTarget(this.limit, 3, 2).sort((a, b) => b.Attrs.spd - a.Attrs.spd)[0];
            if (!ally || ally.blocksCommandEffect(this)) return true;
            applyZhenjiSplitEachRound(ally, this, self, 100, 75);
            ally.addHook('回合开始时', `${this.name}连击`, () => {
                const round = self.Manger.Round;
                if (round < 1 || round > 3 || ally.Arms <= 0) return;
                if (!getRandomBool(40) || ally.State.doubleAttack.rounds > 1) return;
                // 行动前会递减一次，故在回合开始时设置为2回合。
                ally.State.doubleAttack = { rounds: 2, from: { hero: self, skill: this } };
                self.Manger.Record.pushRecord(ally, `的【${this.name}】获得本回合连击`, 1);
            }, this, self);
            return true;
        }
    },
    {
        id: 1133, name: '地动×5',
        desc: '战斗开始前3回合，攻击最高的我军单体每回合各有68%几率进入分兵状态（伤害率60%），且攻击伤害无视目标25%防御。',
        level: 'S', type: 1, target: 1, target_type: 'team', limit: 2, rate: '--', study: true,
        callskill(self) {
            if (!startZhenjiCommand(self, this)) return false;
            const ally = self.getTarget(this.limit, 3, 2).sort((a, b) => b.Attrs.atk - a.Attrs.atk)[0];
            if (!ally || ally.blocksCommandEffect(this)) return true;
            applyZhenjiSplitEachRound(ally, this, self, 68, 60);
            ally.addHook('回合开始时', `${this.name}无视防御`, () => {
                if (self.Manger.Round >= 1 && self.Manger.Round <= 3)
                    ally.Storage.zhenjiDidongIgnoreDefenseRound = self.Manger.Round;
            }, this, self);
            return true;
        }
    },
    {
        id: 1134, name: '察微×5',
        desc: '战斗开始前3回合，我军群体每回合各有68%几率进入分兵状态（伤害率50%），且造成的追击战法伤害提高17%。',
        level: 'S', type: 1, target: 2, target_type: 'team', limit: 2, rate: '--', study: true,
        callskill(self) {
            if (!startZhenjiCommand(self, this)) return false;
            for (const ally of effectTargets(self, this.limit, this.target, 2, this)) {
                applyZhenjiSplitEachRound(ally, this, self, 68, 50);
                ally.addHook('回合开始时', `${this.name}追击增伤`, () => {
                    if (self.Manger.Round >= 1 && self.Manger.Round <= 3)
                        ally.Storage.zhenjiChaweiPursuitRound = self.Manger.Round;
                }, this, self);
            }
            return true;
        }
    },
    {
        id: 1135, name: '发机×5',
        desc: '战斗开始前3回合，我军单体持续进入分兵状态（伤害率90%），同时我军全体攻击属性提高10点，第4回合开始移除。',
        level: 'S', type: 1, target: 3, target_type: 'team', limit: 2, rate: '--', study: true,
        callskill(self) {
            if (!startZhenjiCommand(self, this)) return false;
            const allies = effectTargets(self, this.limit, 3, 2, this);
            const [splitTarget] = effectTargets(self, this.limit, 1, 2, this);
            if (splitTarget) applyZhenjiSplitEachRound(splitTarget, this, self, 100, 90);
            for (const ally of allies) {
                const removeAttack = ally.applyAttributeIncrease(this, { atk: 10 });
                if (!removeAttack) continue;
                self.Manger.Record.pushRecord(ally, `的【${this.name}】使攻击提高10点`, 1);
                const tag = ally.addHook('速度排序前', `${this.name}攻击恢复`, () => {
                    if (self.Manger.Round < 4) return;
                    removeAttack();
                    ally.clearHook('速度排序前', tag);
                    self.Manger.Record.pushRecord(ally, `的【${this.name}】攻击提高效果消失`, 1);
                }, this, self);
            }
            return true;
        }
    },
    {
        id: 1130, name: '怀德畏威',
        desc: '令谋略最低的友军单体对随机敌军单体发动一次攻击（伤害率160%），随后自身对敌军群体2个目标发动策略攻击（基础伤害率160%，受谋略影响）。两段攻击选中同一目标时，使其陷入混乱，持续1回合。',
        level: 'S', type: 2, target: 1, target_type: 'friend', limit: 5, rate: 40, study: false, armies: [3],
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = self.getTarget(this.limit, Infinity, 3);
            const lowest = Math.min(...allies.map(ally => ally.Attrs.int));
            const candidates = allies.filter(ally => ally.Attrs.int === lowest);
            const ally = candidates.length > 1 ? candidates[getRandomInt(0, candidates.length - 1)] : candidates[0];
            const physicalTarget = ally && self.getTarget(this.limit, 1)[0];
            if (physicalTarget) {
                manager.Record.pushActionRecord(ally, physicalTarget, `受【${this.name}】影响，对`, '发动攻击', 1);
                physicalTarget.beHurt(ally, { type: 1, rate: 160 }, this);
            }

            if (manager.Over || self.Arms <= 0) return true;
            const rate = Math.max(0, 160 + 1.75 * (self.Attrs.int - 80));
            const attackGroup = {};
            for (const enemy of self.getTarget(this.limit, 2)) {
                if (manager.Over || self.Arms <= 0) break;
                manager.Record.pushActionRecord(self, enemy, `的【${this.name}】对`, '发动策略攻击', 1);
                enemy.beHurt(self, { attackGroup, type: 2, rate }, this);
                if (enemy !== physicalTarget || enemy.Arms <= 0) continue;
                if (enemy.applyControl('confusion', 1, this, self)) {
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, '陷入混乱1回合', 1);
                }
            }
            return true;
        }
    },
    createDangyangSkill(1128, '当阳桥', 40, 10),
    createDangyangSkill(1129, '当阳桥觉', 48.3, 12.8, true),
    {
        id: 1296, name: '当敌制决',
        desc: '开战时获得25%至50%减伤。每次实际受到伤害时，按自身战斗防御为伤害来源叠加一层易伤，持续到战斗结束。满级时，80点防御对应每层8%易伤，每增加40点防御，每层多1个百分点。',
        level: 'S', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: false, armies: [1, 2, 3],
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const { Record: record } = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const reduction = keepTwoDecimal(25 * scale);
            record.pushRecord(self, `发动【${this.name}】`);
            const reductionScope = availableReduction(self, this, self);
            if (reductionScope) {
                self.Storage.dangdiZhijueReduction = { name: this.name, value: -reduction, hero: self, skill: this, source: self, reductionScope };
                record.pushRecord(self, `${reductionScope.label}${reduction}%`, 1);
            }
            self.addHook('实际受伤后', this.name, (_damage, _info, attacker) => {
                if (!attacker || attacker === self || attacker.Arms <= 0 || attacker.blocksCommandEffect(this, self)) return;
                const value = keepTwoDecimal((8 + 0.025 * (self.Attrs.def - 80)) * scale / 2);
                const effects = attacker.Storage.dangdiZhijueVulnerability ??= new Map();
                const total = keepTwoDecimal((effects.get(self)?.value ?? 0) + value);
                effects.set(self, { name: this.name, value: total, hero: self });
                record.pushActionRecord(self, attacker, `的【${this.name}】使`,
                    `受到的伤害提高${value}%（累计${total}%），持续至战斗结束`, 1);
            }, this, self, 'buff', false);
        }
    },
    {
        id: 1127, name: '以诱待来',
        desc: '受到任何伤害后，有50%基础几率挑衅伤害来源，使其下次行动时普通攻击自己，持续1回合。每次受到处于挑衅状态的武将造成的伤害时，恢复自身兵力（恢复率150%）。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 5, rate: '--', study: true,
        callskill(self) {
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('实际受伤后', this.name, (_damage, _info, attacker) => {
                if (!attacker || attacker === self || self.Arms <= 0) return;
                if (attacker.State.taunt.rounds > 0) {
                    self.revocer(calcRecoverAtRate(self.Arms, 150), self, this.name);
                }
                if (attacker.Arms <= 0 || Math.abs(self.Index - attacker.Index) > this.limit ||
                    !getRandomBool(self.getRealSkillRate(50))) return;
                attacker.applyTaunt(self, this);
            }, this, self);
        }
    },
    {
        id: 1126, name: '运筹决胜',
        desc: '每次尝试发动主动战法时，有30%基础几率使敌军单体暴走1回合，并独立以50%几率对敌军全体处于混乱或暴走状态的目标发动策略攻击（伤害率220%，受谋略影响）。',
        level: 'S', type: 1, target: 1, target_type: 'enemy', limit: 5, rate: '--', study: false, armies: [3],
        callskill(self) {
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('尝试发动战法前', this.name, attempted => {
                if (attempted.type !== 2) return;
                if (getRandomBool(self.getRealSkillRate(30))) {
                    const [target] = effectTargets(self, this.limit, this.target, 1, this);
                    if (target?.applyControl('rage', 1, this, self)) {
                        manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入暴走，持续1回合', 1);
                    }
                }
                if (!getRandomBool(50)) return;
                const enemies = self.BattleCamp === 'blue' ? manager.RedTeam.hero : manager.BlueTeam.hero;
                const rate = 220 + 1.585 * (self.Attrs.int - 80);
                const attackGroup = {};
                for (const enemy of enemies) {
                    if (manager.Over || self.Arms <= 0) break;
                    if (enemy.Arms <= 0 || !(enemy.State.confusion.rounds > 0 || enemy.isRage())) continue;
                    if (enemy.blocksCommandEffect(this, self)) continue;
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】对`, '发动策略攻击', 1);
                    enemy.beHurt(self, { attackGroup, type: 2, rate }, this);
                }
            }, this, self);
        }
    },
    {
        id: 1125, name: '断首何怒',
        desc: '受到伤害后有60%几率使伤害来源下一次攻击或策略攻击伤害降低42%（受防御影响）。每回合行动时自身获得80%全伤害减免，每次实际受到攻击或策略攻击伤害后，减免降低16个百分点。',
        level: 'S', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        callskill(self) {
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('行动时', this.name, () => {
                const reductionScope = availableReduction(self, this, self);
                if (!reductionScope) return;
                self.Storage.duanshouEffect = { skill: this, source: self, round: manager.Round, reductionScope };
                self.Storage.duanshouReduction = 80;
                manager.Record.pushRecord(self, `的【${this.name}】使${reductionScope.label}80%`, 1);
            }, this, self);
            self.addHook('实际受伤后', this.name, (_damage, info, attacker) => {
                if (self.Arms <= 0) return;
                const reduction = self.Storage.duanshouReduction;
                if (reduction > 0 && (info?.type === 1 || info?.type === 2) && reductionApplies(self.Storage.duanshouEffect, info.type)) {
                    self.Storage.duanshouReduction = reduction - 16;
                    manager.Record.pushRecord(self, `的【${this.name}】减伤降低至${reduction - 16}%`, 1);
                }
                if (!attacker || attacker === self || attacker.Arms <= 0 || !getRandomBool(60)) return;
                const value = keepTwoDecimal(42 + 0.25 * (self.Attrs.def - 80));
                if (attacker.hasStoredConflict('下次攻击或策略攻击伤害降低', this, self,
                    attacker.Storage.duanshouNextAttack ?? attacker.Storage.rattanAssault)) return;
                attacker.Storage.duanshouNextAttack = { value, source: self, skill: this };
                manager.Record.pushActionRecord(self, attacker, `的【${this.name}】使`,
                    `下一次攻击或策略攻击伤害降低${value}%`, 1);
            }, this, self);
        }
    },
    {
        id: 1124, name: '银龙孤胆',
        desc: '1回合准备，对距离5内随机敌军单体发动7次攻击。每次独立选择目标，首段伤害率40%至80%，之后每段提高7个百分点。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 5, rate: 40, study: false, ready: true, armies: [2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                for (let attack = 0; attack < 7 && !self.Manger.Over && self.Arms > 0; attack++) {
                    const [target] = self.getTarget(range, this.target);
                    if (!target) break;
                    const rate = levelValue(this.battleLevel, 40) + attack * 7;
                    self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】对`,
                        `发动第${attack + 1}段攻击（伤害率${rate}%）`, 1);
                    target.beHurt(self, { type: 1, rate }, this);
                }
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1123, name: '列营守险',
        desc: '我军全体的攻击、防御、速度和谋略提高14.6～29.2点，持续2回合。以80点谋略为基准，每额外200点谋略增加一个基础值。友军接下来受到的3次伤害各有50%几率被规避。自身士气达到100时，自身也获得规避。',
        level: 'A', type: 2, target: 3, target_type: 'team', limit: 4, rate: 40, study: false, armies: [1, 2],
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            const base = Math.round(146 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            const value = clacSkillAdditionRate(base, base / 200, self.Attrs.int, keepTwoDecimal);
            const includesSelf = self.Morale >= 100;
            const labels = { atk: '攻击', def: '防御', spd: '速度', int: '谋略' };
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(range, this.target, 2)) {
                const before = { ...ally.Attrs };
                const removeIncrease = ally.applyAttributeIncrease(this, { atk: value, def: value, spd: value, int: value });
                if (removeIncrease) {
                    const expiresRound = manager.Round + 2;
                    const hookName = `${this.name}属性到期${expiresRound}`;
                    const tag = ally.addHook('速度排序前', hookName, () => {
                        if (manager.Round >= expiresRound) remove();
                    }, this, self, 'buff', true, remove);

                    function remove() {
                        removeIncrease();
                        ally.clearHook('速度排序前', tag);
                    }
                    const increased = Object.keys(labels).filter(key => ally.Attrs[key] > before[key]);
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`,
                        `${increased.map(key => labels[key]).join('、')}获得${value}点加成，持续2回合`, 1);
                }
                if ((ally !== self || includesSelf) && !ally.Storage.lieyingEvades) {
                    ally.Storage.lieyingEvades = 3;
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, '获得3次50%规避判定', 1);
                }
            }
            return true;
        }
    },
    {
        id: 1122, name: '夔吼象踏',
        desc: '战斗中自身进入分兵状态（伤害率30.0%至60.0%），每回合对距离4内的敌军单体发动一次策略攻击（基础伤害率35.1%至70.2%，受谋略影响）。',
        level: 'S', type: 4, target: 1, target_type: 'self', limit: 4, rate: '--', study: false, armies: [3],
        callskill(self) {
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const splitRate = Math.round(300 * scale) / 10;
            const strategyRate = Math.round(351 * scale) / 10;
            self.applySplitAttack(splitRate, Infinity, this, self);
            // 象踏先以行动开始时的兵力攻击，随后才结算自身的燃烧等持续伤害。
            self.addHook('行动开始时', this.name, () => {
                if (manager.Round < 1 || self.Arms <= 0) return;
                const [target] = self.getTarget(this.limit, 1);
                if (!target) return;
                const rate = strategyRate + 0.69 * (self.Attrs.int - 80);
                manager.Record.pushActionRecord(self, target, `的【${this.name}】对`, '发动策略攻击', 1);
                target.beHurt(self, { type: 2, rate }, this);
            }, this, self);
        }
    },
    {
        id: 1121, name: '道行险阻',
        desc: '使距离4内的敌军单体防御降低25至50点（受攻击影响）、谋略降低25至50点（受谋略影响），持续1回合。目标下次行动前，先对其发动策略攻击（基础伤害率75.0%至150.0%，受谋略影响），再发动一次攻击（伤害率75.0%至150.0%）。',
        level: 'A', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 40, study: true,
        causesAttackDamage: true,
        causesStrategyDamage: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const [target] = self.getTarget(range, this.target);
            if (!target) return true;

            const current = target.Storage.daoxing;
            if (current && !current.triggered) {
                manager.Record.pushRecord(target, `已存在待结算的【${this.name}】效果`, 1);
                return true;
            }
            current?.remove();
            target.tryChengyuDebuff('special', self);
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const baseReduction = Math.round(25 * scale * 10) / 10;
            const attackRate = Math.round(75 * scale * 10) / 10;
            const defenseDown = keepTwoDecimal(baseReduction + 0.30 * (self.Attrs.atk - 80));
            const intelligenceDown = keepTwoDecimal(baseReduction + 0.30 * (self.Attrs.int - 80));
            const damageRate = attackRate + 1.575 * (self.Attrs.int - 80);
            target.applyAttributeDelta('def', -defenseDown);
            target.applyAttributeDelta('int', -intelligenceDown);
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                `防御降低${defenseDown}、谋略降低${intelligenceDown}，持续1回合`, 1);

            const effect = { triggered: false, remove };
            target.Storage.daoxing = effect;
            const tag = target.addHook('行动前', this.name, () => {
                if (effect.triggered) {
                    remove();
                    return;
                }
                effect.triggered = true;
                manager.Record.pushRecord(self, `的【${this.name}】在${target.Name}行动前结算`, 1);
                target.beHurt(self, { type: 2, rate: damageRate }, this);
                if (!manager.Over && target.Arms > 0) target.beHurt(self, { type: 1, rate: attackRate }, this);
            }, this, self, 'debuff', true, remove);

            function remove() {
                if (target.Storage.daoxing !== effect) return;
                target.Attrs.def = keepTwoDecimal(target.Attrs.def + defenseDown);
                target.Attrs.int = keepTwoDecimal(target.Attrs.int + intelligenceDown);
                delete target.Storage.daoxing;
                target.clearHook('行动前', tag);
            }
            return true;
        }
    },
    {
        id: 1120, name: '持节镇西',
        desc: '使友军全体在造成攻击伤害前叠加攻击、造成策略攻击伤害前叠加谋略、受到伤害前叠加防御。各属性以卫瓘对应属性80时每层提高22为基准，每项最多叠加4层，持续1回合。',
        level: 'A', type: 1, target: 2, target_type: 'friend', limit: 5, rate: '--', study: false, armies: [2],
        callskill(self) {
            const { Manger: manager } = self;
            const attributes = ['atk', 'int', 'def'];
            const perStack = Object.fromEntries(attributes.map(attribute =>
                [attribute, Math.round(22 + (self.Attrs[attribute] - 80) * 0.15)]));
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of effectTargets(self, this.limit, this.target, 3, this)) {
                if (ally.Storage.chijieZhenxi) continue;
                const stacks = { atk: 0, int: 0, def: 0 };
                const remove = {};
                ally.Storage.chijieZhenxi = { source: self, skill: this, perStack, stacks, remove };
                ally.addHook('速度排序前', this.name, () => {
                    for (const attribute of attributes) {
                        if (!stacks[attribute]) continue;
                        remove[attribute]?.();
                        delete remove[attribute];
                        stacks[attribute] = 0;
                    }
                }, this, self);
            }
        }
    },
    {
        id: 1119, name: '利兵谋胜',
        desc: '准备1回合，对距离3内最多2名敌军发动策略攻击，并为自身和1名友军恢复兵力，优先选择有伤兵的友军。基础伤害率和恢复率分别为166.7%和124.2%（7级）或200.0%和149.0%（10级），均受谋略影响。',
        level: 'S', type: 2, target: 2, target_type: 'enemy', limit: 3, rate: 50, study: true, ready: true,
        callskill(self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const { Manger: manager } = self;
                const intelligence = self.Attrs.int;
                const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
                const damageBase = Math.round(100 * multiplier * 10) / 10;
                const recoveryBase = Math.round(74.5 * multiplier * 10) / 10;
                const damageRate = intelligence >= 80 ? damageBase + 2.25 * (intelligence - 80)
                    : clacSkillAdditionRate(damageBase, 2.25, intelligence);
                const attackGroup = {};
                for (const target of self.getTarget(range, this.target)) {
                    if (manager.Over || self.Arms <= 0) return;
                    if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 2, rate: damageRate }, this);
                }
                if (manager.Over || self.Arms <= 0) return;
                const recovery = intelligence >= 80 ? calcRecoverAtRate(self.Arms, recoveryBase + 1.175 * (intelligence - 80))
                    : calcRecover(self, recoveryBase, 1.175, 2);
                const [ally] = self.getRecoveryTargets(range, 1, 3);
                self.revocer(recovery, self, this.name);
                ally?.revocer(recovery, self, this.name);
            };
            if (!forced) return self.addReadySkill(this, 1, execute);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            execute();
            return true;
        }
    },
    {
        id: 1118, name: '兵无常势',
        desc: '每回合自身行动时随机获得两种不同效果：恢复兵力，或使攻击、防御、谋略各提高，或降低所受的所有伤害。7级三项效果分别为208.3%恢复率、各提高41.7点、减伤33.3%，10级分别为250%、50点、40%。属性提高和减伤持续1回合。',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            const { Manger: manager } = self;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const recoveryRate = Math.round(125 * scale * 10) / 10;
            const attributeIncrease = Math.round(25 * scale * 10) / 10;
            const reduction = Math.round(20 * scale * 10) / 10;
            let removeIncrease;
            let lastRollRound = 0;
            manager.Record.pushRecord(self, `发动【${this.name}】`);

            self.addHook('行动前', this.name, () => {
                if (manager.Round <= lastRollRound) return;
                removeIncrease?.();
                removeIncrease = undefined;
                delete self.Storage.bingwuReduction;
            }, this, self);

            self.addHook('行动时', this.name, () => {
                if (manager.Round <= lastRollRound || self.Arms <= 0) return;
                lastRollRound = manager.Round;
                const omitted = getRandomInt(0, 2);
                if (omitted !== 0) self.revocer(calcRecoverAtRate(self.Arms, recoveryRate), self, this.name);
                if (omitted !== 1) {
                    removeIncrease = self.applyAttributeIncrease(this, { atk: attributeIncrease, def: attributeIncrease, int: attributeIncrease });
                    manager.Record.pushRecord(self, `的【${this.name}】使攻击、防御、谋略各提高${attributeIncrease}，持续1回合`, 1);
                }
                const reductionScope = omitted !== 2 && availableReduction(self, this, self);
                if (reductionScope) {
                    self.Storage.bingwuReduction = { name: this.name, value: -reduction, skill: this, source: self, reductionScope };
                    manager.Record.pushRecord(self, `的【${this.name}】使${reductionScope.label}${reduction}%，持续1回合`, 1);
                }
            }, this, self);
        }
    },
    {
        id: 1117, name: '百战无怯',
        desc: '自身位于中军或前锋时，开场获得3层减伤，每层使受到的攻击和策略伤害降低10.0%至20.0%。每次造成伤害后增加1层，最多3层。每回合开始时和受到攻击或策略攻击伤害后，若有层数则消耗1层并恢复兵力（恢复率100.0%至200.0%）。',
        level: 'S', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill(self) {
            if (!['中军', '前锋'].includes(self.Posname)) return;
            const { Record: record } = self.Manger;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const recoveryRate = Math.round(1000 * scale) / 10;
            const effect = { name: this.name, stacks: 3, reductionPerStack: Math.round(100 * scale) / 10 };
            self.Storage.baizhanWuqie = effect;
            record.pushRecord(self, `发动【${this.name}】，获得3层减伤`);

            const consume = () => {
                if (!effect.stacks || self.Arms <= 0) return;
                effect.stacks--;
                record.pushRecord(self, `的【${this.name}】消耗1层减伤（剩余${effect.stacks}层）`, 1);
                self.revocer(calcRecoverAtRate(self.Arms, recoveryRate), self, this.name);
            };
            self.addHook('回合开始时', this.name, consume, this, self);
            self.addHook('实际受伤后', this.name, (_damage, info) => {
                if (info?.type === 1 || info?.type === 2) consume();
            }, this, self);
            self.addHook('造成伤害后', this.name, (_attacker, _target, _info, _skill, damage) => {
                if (damage <= 0 || effect.stacks >= 3 || self.Arms <= 0) return;
                effect.stacks++;
                record.pushRecord(self, `的【${this.name}】增加1层减伤（当前${effect.stacks}层）`, 1);
            }, this, self);
        }
    },
    {
        id: 1116, name: '全军突击',
        desc: '移除我军全体由主动、追击战法施加的可净化有害效果，对距离4内的敌军单体攻击一次，随后提高我军全体骑兵和步兵接下来2次攻击的伤害。伤害率和基础增伤分别为120.8%和23.3%（7级）、145.0%和28.0%（10级）。增伤受谋略影响，以80谋略为基准，每点增加0.12个百分点。',
        level: 'A', type: 2, target: 3, target_type: 'team', limit: 4, rate: 35, study: true, armies: [2, 3],
        callskill(self, currentRate) {
            if (!skillSupportsArmy(this, self.BisicArm) || !getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            const multiplier = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const allies = self.getTarget(this.limit, this.target, 2);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) ally.clearActiveDebuffs(this);

            const [enemy] = self.getTarget(this.limit, 1);
            const rate = Math.round(72.5 * multiplier * 10) / 10;
            enemy?.beHurt(self, { type: 1, rate }, this);
            if (manager.Over) return true;

            const value = keepTwoDecimal(14 * multiplier + (self.Attrs.int - 80) * 0.12);
            for (const ally of allies) {
                if (ally.Arms <= 0 || !skillSupportsArmy(this, ally.BisicArm) || ally.hasDamageConflict('attackDamageAdd', this, self)) continue;
                ally.Storage.quanjunAttackBonus = { source: self, skill: this, value, remaining: 2 };
                manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, `接下来2次攻击的伤害提高${value}%`, 1);
            }
            return true;
        }
    },
    {
        id: 1115, name: '乘间击隙',
        desc: '自身每次发动主动主战法后，造成的攻击伤害提高15%，最多叠加3层。满3层时对敌军群体发动一次攻击（伤害率240%），攻击结束后清除增伤。',
        level: 'A', type: 1, target: 1, target_type: 'self', limit: 4, rate: '--', study: true,
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const { Record: record } = self.Manger;
            record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('主动主战法发动后', this.name, () => {
                const stacks = Math.min(3, (self.Storage.chengjianStacks || 0) + 1);
                self.Storage.chengjianStacks = stacks;
                record.pushRecord(self, `的【${this.name}】令攻击伤害提高${stacks * 15}%（${stacks}/3层）`, 1);
                if (stacks < 3) return;
                const enemies = self.getTarget(this.limit, 2);
                if (!enemies.length) return;
                record.pushRecord(self, `的【${this.name}】叠满3层，发动追加攻击`, 1);
                const attackGroup = {};
                for (const target of enemies) {
                    if (self.Manger.Over || self.Arms <= 0) break;
                    if (target.Arms > 0) target.beHurt(self, { attackGroup, type: 1, rate: 240 }, this);
                }
                self.Storage.chengjianStacks = 0;
                record.pushRecord(self, `的【${this.name}】攻击伤害提升效果消失`, 1);
            }, this, self);
        }
    },
    {
        id: 1114, name: '巾帼战阵',
        desc: '使自身造成的攻击伤害提高20.0%至40.0%，并对距离4内的2名敌军发动一次攻击（伤害率60.0%至120.0%）。自身无法进行普通攻击。',
        level: 'S', type: 2, target: 2, target_type: 'enemy', limit: 4, rate: 120, study: false,
        preventsBasicAttack: true,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            // 下次行动开始时由常规增伤状态结算移除，可再次发动后重新获得。
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const bonus = Math.round(20 * scale * 10) / 10;
            const rate = Math.round(60 * scale * 10) / 10;
            self.addState('attackDamageAdd', bonus, 0, this, self);
            const attackGroup = {};
            for (const enemy of self.getTarget(this.limit, this.target)) {
                if (self.Manger.Over || self.Arms <= 0) break;
                if (enemy.Arms > 0) enemy.beHurt(self, { attackGroup, type: 1, rate }, this);
            }
            return true;
        }
    },
    {
        id: 1113, name: '白楼独舞',
        desc: '战斗开始后前3回合，使敌军群体造成的攻击和策略攻击伤害降低26.0%（受谋略属性影响）。该效果结束后，使同一批目标陷入暴走，进行无差别攻击，持续2回合。',
        level: 'S', type: 1, target: 2, target_type: 'enemy', limit: 5, rate: '--', study: false,
        callskill(self) {
            const { Manger: manager } = self;
            const reduction = 26 + (self.Attrs.int - 80) * 0.225;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) {
                enemy.addState('attackDamageSub', reduction, 3, this, self);
                enemy.addState('inteDamageSub', reduction, 3, this, self);
                const tag = enemy.addHook('行动前', '白楼独舞暴走', () => {
                    if (manager.Round < 4) return;
                    enemy.clearHook('行动前', tag);
                    if (enemy.applyControl('rage', 2, this, self)) {
                        manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, '陷入暴走，持续2回合', 1);
                    }
                }, this, self, 'other');
            }
        }
    },
    {
        id: 1112, name: '巧音唤蝶',
        desc: '对敌军群体发动策略攻击（伤害率176%），并施加1回合燃烧，在目标兵力高于初始兵力50%时造成策略伤害（伤害率86%）。同时立即为我军群体恢复兵力（恢复率161%），并施加1回合休整，在目标兵力低于初始兵力50%时恢复兵力（恢复率82%）。四段效果均受谋略影响。',
        level: 'S', type: 2, target: 2, target_type: 'enemy', limit: 5, rate: 35, study: false,
        callskill(self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            const intelligence = self.Attrs.int;
            const scaledRate = (base, growth) => base + growth * (intelligence - 80);
            const damageRate = (base, growth) => intelligence >= 80 ? scaledRate(base, growth)
                : clacSkillAdditionRate(base, growth, intelligence);
            const recovery = (base, growth) => intelligence >= 80 ? calcRecoverAtRate(self.Arms, scaledRate(base, growth))
                : calcRecover(self, base, growth, 2);
            const attackRate = damageRate(176, 1.95);
            const burnRate = damageRate(86, 0.825);
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            for (const enemy of self.getTarget(this.limit, this.target)) {
                if (manager.Over) break;
                if (enemy.Arms <= 0) continue;
                enemy.beHurt(self, { attackGroup, type: 2, rate: attackRate }, this);
                if (!manager.Over && enemy.Arms > 0) {
                    enemy.applyContinuousDamage('燃烧', self, this, burnRate, 1, false,
                        target => target.Arms * 2 > target.OriginAttrs.arms);
                }
            }
            if (manager.Over) return true;
            const immediate = recovery(161, 1.325);
            const rest = recovery(82, 0.65);
            const restRound = manager.Round + 1;
            for (const ally of self.getRecoveryTargets(this.limit, this.target)) {
                ally.revocer(immediate, self, this.name);
                const tag = ally.addHook('回合开始时', '巧音唤蝶休整', () => {
                    if (manager.Round < restRound) return;
                    ally.clearHook('回合开始时', tag);
                    if (manager.Round === restRound && ally.Arms > 0 && ally.Arms * 2 < ally.OriginAttrs.arms) {
                        manager.Record.pushRecord(ally, `的【${this.name}】休整效果生效`, 1);
                        ally.revocer(rest, self, this.name);
                    }
                }, this, self);
                manager.Record.pushRecord(ally, `的【${this.name}】休整效果已施加，持续1回合`, 1);
            }
            return true;
        }
    },
    createWeizhenSkill(1110, '威震逍遥', 125, 24),
    createWeizhenSkill(1111, '威震逍遥觉', 159.7, 30.7, true),
    {
        id: 1109, name: '单骑救主',
        desc: '每次受到伤害后，使我军单体有50%至100%几率规避接下来受到的1次伤害，同时使敌方单体造成的所有伤害降低12.5%至25.0%（受防御属性影响），持续1回合。最多触发7次。赵云发动时，战斗开始后前2回合免疫怯战',
        level: 'A', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: true,
        describeEffect() {
            return `下次受伤时基础规避几率${this.evasionRate()}%，使敌军单体造成的所有伤害降低${levelValue(this.battleLevel, 12.5)}%（受防御影响），持续1回合。最多触发7次。赵云前2回合免疫怯战。`;
        },
        evasionRate() {
            // 等级从50%线性增长到100%。先截到两位，再计入施法者挂上预备时的士气。
            return Math.floor(5000 * ((this.battleLevel ?? 10) + 8) / 9) / 100;
        },
        callskill: function (self) {
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            if (!self.CommandImmune && ['赵云', 'SP赵云', 'XP赵云'].includes(self.Name)) {
                self.Storage.danqiAttackLimitImmuneUntil = 2;
                self.State.attackLimit = { rounds: 0, from: { hero: null, skill: 0 } };
                self.StateFlag.attackLimit = false;
                manager.Record.pushRecord(self, `的【${this.name}】使其前2回合免疫怯战`, 1);
            }
            const scale = ((this.battleLevel ?? 10) + 8) / 18;
            let triggers = 0;
            self.addHook('实际受伤后', this.name, damage => {
                if (damage <= 0 || self.Arms <= 0 || triggers >= 7) return;
                const [ally] = self.getTarget(this.limit, 1, 2);
                const [enemy] = self.getTarget(this.limit, 1);
                if (!ally || !enemy) return;
                triggers++;
                manager.Record.pushRecord(self, `执行【${this.name}】效果（第${triggers}/7次触发）`, 1);
                if (!ally.blocksCommandEffect(this, self) &&
                    !ally.hasStoredConflict('规避(预备)', this, self, ally.Storage.danqiEvasion)) {
                    const chance = Math.min(100, Math.floor(self.getRealSkillRate(this.evasionRate())));
                    ally.Storage.danqiEvasion = { skill: this, source: self, chance };
                    manager.Record.pushActionRecord(self, ally, `的【${this.name}】使`, '获得1次规避(预备)效果', 1);
                }
                const value = keepTwoDecimal((25 + (self.Attrs.def - 80) * 0.125) * scale);
                enemy.addState('allDamageSub', value, 1, this, self);
                if (triggers === 7) manager.Record.pushRecord(self, `的【${this.name}】效果消失了`, 1);
            }, this, self);
        }
    },
    {
        id: 1108, name: '敛众定气',
        desc: '移除我军全体的有害效果，立即为其恢复一定兵力（恢复率85.0%，受谋略属性影响），并有50%几率使其免疫围困效果，持续2回合',
        level: 'A', type: 2, target: 3, target_type: 'team', limit: 3, rate: 40, study: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const { Manger: manager } = self;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = self.getRecoveryTargets(this.limit, this.target);
            for (const ally of allies) ally.clearActiveDebuffs(this);
            const baseRate = 85;
            const recovery = calcRecover(self, baseRate, baseRate / DINGZUO_DOUBLING_INT, 2);
            for (const ally of allies) {
                ally.revocer(recovery, self, this.name);
                if (getRandomBool(50)) {
                    ally.Storage.lianzhongSiegeImmunityUntil = manager.Round + 2;
                    manager.Record.pushRecord(ally, `的【${this.name}】使其免疫围困，持续2回合`, 1);
                }
            }
            return true;
        }
    },
    {
        id: BIRUI_ZHIQI_ID, name: '避锐治气',
        desc: '战斗开始后前4回合，我军群体（有效距离内2个目标）受到伤害时，所有伤害提高与降低效果的净幅度累计每达到50%，有50.0%几率恢复自身兵力（恢复率70.0%），并使随机敌军单体造成的所有伤害降低10.0%，持续至战斗结束，最多叠加9次；前4回合每回合结束时额外触发一次判定（概率受士气影响）',
        level: 'S', type: 1, target: 2, target_type: 'team', limit: 5, rate: '--', study: true,
        callskill: function (self) {
            const allies = self.getTarget(this.limit, 2, 2);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，目标：${allies.map(ally => ally.Name).join('、')}`);
            const trigger = ally => {
                if (self.Manger.Round < 1 || self.Manger.Round > 4 || ally.Arms <= 0) return;
                const rate = self.getRealSkillRate(50);
                const success = getRandomBool(rate);
                self.Manger.Record.pushRecord(ally, `的【${this.name}】判定（${rate}%）：${success ? '成功' : '未触发'}`, 1);
                if (!success) return;
                ally.revocer(calcRecover(ally, 70, 0, 2), self, this.name);
                const enemy = effectTargets(self, this.limit, 1, 1, this)[0];
                if (!enemy) return;
                const effects = enemy.Storage.biruiZhiqiReductions ||= [];
                let effect = effects.find(item => item.source === self);
                if (!effect) effects.push(effect = { source: self, stacks: 0 });
                if (effect.stacks >= 9) return;
                effect.stacks++;
                self.Manger.Record.pushRecord(enemy, `受【${this.name}】影响，造成的所有伤害降低${effect.stacks * 10}%（${effect.stacks}/9层）`, 1);
            };
            for (const ally of allies) {
                if (ally.blocksCommandEffect(this)) continue;
                let accumulated = 0;
                ally.addHook('受伤时', '避锐治气受伤累计', (_attacker, damageInfo, _skill, damage) => {
                    if (self.Manger.Round < 1 || self.Manger.Round > 4 || damage <= 0) return;
                    const change = (damageInfo.damageModifiers?.entries || [])
                        .filter(entry => entry.name !== '增减伤下限')
                        .reduce((sum, entry) => sum + entry.value, 0);
                    accumulated += change;
                    self.Manger.Record.pushRecord(ally, `的【${this.name}】受伤增减伤净幅度${keepTwoDecimal(change)}%，累计${keepTwoDecimal(accumulated)}%`, 1);
                    while (accumulated >= 50) {
                        accumulated -= 50;
                        trigger(ally);
                    }
                }, this, self);
                ally.addHook('回合结束时', '避锐治气回合末', () => trigger(ally), this, self);
            }
        }
    },
    {
        id: 1104, name: '舍身卫主',
        desc: '战斗开始后，受到2距离以内敌军的伤害时，有60.0%几率对伤害来源发动一次攻击（伤害率120.0%）。位于前锋或中军时，战斗开始后前3回合，敌军对友军全体造成的攻击伤害由典韦承担（概率受士气影响）',
        level: 'S', type: 4, target: 1, target_type: 'self', limit: 2, rate: '--', study: false,
        passiveRangeBoost: true,
        callskill: function (self) {
            self.Storage.dianweiGuard = self.Posname === '前锋' || self.Posname === '中军' ? this : null;
            self.Storage.dianweiCounter = this;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('受伤时', '舍身卫主反击', (attacker, damageInfo, _skill, damage) => {
                if (damage <= 0 || self.Arms <= 0 || !attacker || attacker.Arms <= 0 ||
                    attacker.BattleCamp === self.BattleCamp || damageInfo.isDianweiCounter) return;
                const line = [...self.Manger.BlueTeam.hero, ...[...self.Manger.RedTeam.hero].reverse()]
                    .filter(hero => hero.Arms > 0);
                const distance = Math.abs(line.indexOf(self) - line.indexOf(attacker));
                const range = self.Skills[this.id]?.limit ?? this.limit;
                if (distance > range) return;
                const rate = self.getRealSkillRate(60);
                const success = getRandomBool(rate);
                self.Manger.Record.pushRecord(self, `的【${this.name}】反击判定（${rate}%，距离${distance}/${range}）：${success ? '成功' : '未触发'}`, 1);
                if (success) attacker.beHurt(self, { type: 1, rate: 120, isDianweiCounter: true }, this);
            }, this, self);
        }
    },
    {
        id: 1100, name: '谋议宏图',
        desc: '战斗开始后首回合，我军全体受到伤害降低30.0%（受谋略属性影响），该效果每回合开始时减少1/8；我军全体每回合开始时士气提升8.0',
        level: 'S', type: 1, target: 3, target_type: 'team', limit: 5, rate: '--', study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            const reduction = Math.max(0, 30 + (self.Attrs.int - 80) / 6);
            for (const ally of allies) {
                const reductionScope = availableReduction(ally, this, self);
                if (reductionScope) {
                    ally.Storage.simayanReduction = { source: self, skill: this, value: reduction, reductionScope };
                }
                ally.addHook('回合开始时', '谋议宏图士气', () => {
                    ally.Morale = Math.min(200, ally.Morale + 8);
                    self.Manger.Record.pushRecord(ally, `受【${this.name}】影响士气提升8（当前${ally.Morale}）`, 1);
                }, this, self);
            }
        }
    },
    {
        id: 1099, name: '三术奇谋', ready: true,
        desc: '1回合准备，对敌军单体发动3次策略攻击（伤害率178.0%，受谋略属性影响），并依次使目标的攻击、防御、谋略属性下降18.0（受谋略属性影响），持续2回合，每次目标独立判定',
        level: 'S', type: 2, target: 1, target_type: 'enemy', limit: 4, rate: 50, study: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            return self.addReadySkill(this, 1, () => {
                const scale = Math.max(0, 1 + (self.Attrs.int - 80) / 96.25);
                const damageRate = keepTwoDecimal(178 * scale);
                const reduction = keepTwoDecimal(18 * scale);
                for (const attribute of ['atk', 'def', 'int']) {
                    if (self.Manger.Over || self.Arms <= 0) break;
                    const target = self.getTarget(this.limit, 1)[0];
                    if (!target) break;
                    target.beHurt(self, { type: 2, rate: damageRate }, this);
                    if (target.Arms <= 0 || self.Manger.Over) continue;
                    reduceAttributesTemporarily(target, self, this, { [attribute]: reduction }, 2);
                    self.Manger.Record.pushRecord(target, `的${{ atk: '攻击', def: '防御', int: '谋略' }[attribute]}属性降低${reduction}，持续2回合`, 1);
                }
            });
        }
    },
    {
        id: 1098, name: '长坂之吼',
        ready: true,
        desc: '2回合准备，对有效距离4内的敌军群体2～3目标发动一次无视兵种相克的猛烈攻击（伤害率225.0%→450.0%）。若敌军全体3人均处于犹豫状态，则本次攻击无视规避，且伤害率提升至275.0%→550.0%',
        level: 'A', type: 2, target: [2, 3], target_type: 'enemy', limit: 4, rate: 75, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            return self.addReadySkill(this, 2, () => {
                const enemies = (self.BattleCamp === 'blue' ? self.Manger.RedTeam : self.Manger.BlueTeam).hero;
                // 在选取目标前统一判定，避免调用 isActiveLimit 清空敌军准备中的战法。
                const enhanced = enemies.length === 3 && enemies.every(enemy =>
                    enemy.Arms > 0 && enemy.State.activeLimit.rounds > 0);
                const rate = levelValue(this.battleLevel, enhanced ? 275 : 225);
                if (enhanced) self.Manger.Record.pushRecord(self, `的【${this.name}】因敌军全体犹豫，本次攻击无视规避，伤害率提升至${rate}%`, 1);
                const attackGroup = {};
                for (const target of self.getTarget(this.limit, getRandomInt(2, 3))) {
                    target.beHurt(self, { attackGroup, type: 1, rate, ignoreTroopCounter: true, ignoreEvasion: enhanced }, this);
                }
            });
        }
    },
    {
        id: 1097, name: '樊渊泅囚',
        ready: true,
        desc: '1回合准备，对敌军全体发动一次猛攻（伤害率95.0%至190.0%），并使其陷入犹豫状态，持续1回合',
        level: 'S', type: 2, target: 3, target_type: 'enemy', limit: 5, rate: 40, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const rate = Math.round(950 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            return self.addReadySkill(this, 1, () => {
                const attackGroup = {};
                for (const target of self.getTarget(this.limit, 3)) {
                    target.beHurt(self, { attackGroup, type: 1, rate }, this);
                    if (target.Arms <= 0) continue;
                    if (target.applyControl('activeLimit', 1, this, self)) {
                        self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入犹豫1回合', 1);
                    }
                }
            });
        }
    },
    {
        id: 1096, name: '胜敌益强',
        desc: '每回合行动时使自身恢复兵力（恢复率120.0%，受防御属性影响）；第2、4、6回合起，每回合恢复次数依次提升至2、3、4次，持续到战斗结束',
        level: 'A', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('行动时', '胜敌益强逐回合恢复', () => {
                const count = Math.min(4, 1 + Math.floor(self.Manger.Round / 2));
                for (let i = 0; i < count; i++) {
                    // 3500兵力时基础值150；防御250恢复400要求修正恢复率267%，
                    // 即 floor((250-80)*g)=147，取区间内的 g=0.865。
                    const recovery = calcDefenseRecover(self, 120, 0.865, 2);
                    self.revocer(recovery, self, this.name);
                }
            }, this, self);
        }
    },
    {
        id: 1095, name: '僭号天子',
        desc: '战斗开始后获得玉玺，为我军全体（含袁术）承担伤害。袁术有效防御为80时承担32%，每增减20点防御，承担比例相应增减1个百分点，最高100%。第2回合起，每回合开始时玉玺按上回合累计承担量的50%对袁术发动策略攻击，结算比例每回合提高10个百分点，最高100%。该伤害无视规避，不受袁术属性及增减伤影响，玉玺可再次承担并计入本回合累计量。',
        level: 'S', type: 1, target: 3, target_type: 'team', limit: 3, rate: '--', study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            // 按指挥发动时的有效防御锁定，单位为百分点。只在显示时舍入比例。
            const rate = Math.min(100, 32 + (self.Attrs.def - 80) / 20);
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            self.Storage.yuxiAbsorbed = 0;
            for (const ally of allies) {
                ally.Storage.yuxi = { source: self, skill: this, rate };
                self.Manger.Record.pushActionRecord(self, ally, '的【僭号天子·玉玺】使', `受到的所有伤害由玉玺承担${keepTwoDecimal(rate)}%`, 1);
            }
        }
    },
    {
        id: 1094, name: '雅虑适时',
        desc: '第3、5、7回合开始时，我军全体受到所有伤害降低24.0%（受谋略属性影响）并进入同心状态；同心武将受伤时，其余同心武将各分担其受到伤害的15%，持续1回合',
        level: 'A', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.Storage.maliangCommand = this;
        }
    },
    {
        id: 1093, name: '自擅江表',
        desc: '对友军群体发动一次攻击（伤害率30.0%→60.0%）并恢复自身兵力（恢复率60.0%→120.0%，受谋略属性影响），随后对敌军群体发动策略攻击（伤害率100.0%→200.0%，受谋略属性影响）；每次发动后，此策略攻击伤害率提高20.0%→40.0%（受谋略属性影响），【自擅江表】发动率提高3个百分点，均可叠加至战斗结束',
        level: 'S', type: 2, target: 2, target_type: 'both', limit: 5, rate: 50, study: false,
        causesStrategyDamage: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const scale = Math.max(0, 1 + (self.Attrs.int - 80) / 93.75);
            const casts = self.Storage.zishanJiangbiaoCasts || 0;
            const increase = levelValue(this.battleLevel, 20);
            const strategyRate = keepTwoDecimal((levelValue(this.battleLevel, 100) + increase * casts) * scale);
            const attackGroup = {};
            for (const ally of self.getTarget(this.limit, 2, 3)) {
                ally.beHurt(self, { attackGroup, type: 1, rate: levelValue(this.battleLevel, 30) }, this);
            }
            self.revocer(calcRecover(self, levelValue(this.battleLevel, 60) * scale, 0, 2), self, this.name);
            const followUpGroup = {};
            for (const enemy of self.getTarget(this.limit, 2, 1)) {
                enemy.beHurt(self, { attackGroup: followUpGroup, type: 2, rate: strategyRate }, this);
            }
            self.Storage.zishanJiangbiaoCasts = casts + 1;
            self.RATE_VAL[this.id] = { value: 3 * (casts + 1), rounds: -1 };
            self.Manger.Record.pushRecord(self, `的【${this.name}】下次策略攻击伤害率提高${keepTwoDecimal(increase * scale)}%，发动率提高3个百分点（累计发动${self.Storage.zishanJiangbiaoCasts}次）`, 1);
            return true;
        }
    },
    {
        id: 1092, name: '审时定计',
        desc: '敌军全体被施加特殊负面效果前，有50.0%概率使其本回合受到所有伤害提高30.0%（受谋略属性影响），并恢复我军单体一定兵力（恢复率65.0%，受谋略属性影响）；我军全体被施加挑衅、围困或控制效果时，有50.0%概率抵御该效果',
        level: 'S', type: 1, target: 3, target_type: 'enemy', limit: 5, rate: '--', study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            const enemies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero, this, self);
            for (const ally of allies) ally.Storage.chengyuDefense = { source: self, skill: this };
            for (const enemy of enemies) enemy.Storage.chengyuOffense = { source: self, skill: this };
        }
    },
    {
        id: 1091, name: '九锡黄龙',
        desc: '基础发动率25%至35%。移除我军全体由主动、追击战法施加的可净化有害效果，并使其进入规避状态，各免疫接下来受到的2次伤害',
        level: 'S', type: 2, target: 3, target_type: 'team', limit: 3, rate: 35, study: false,
        rateAtLevel: level => levelValue(level, 25, 35),
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of self.getTarget(this.limit, 3, 2)) {
                ally.clearActiveDebuffs(this);
                // 垒实迎击与九锡黄龙的规避互斥，按目标保留先获得的效果。
                const evasion = ally.Storage.evadeNextDamage;
                if (evasion?.skill?.id === 1015) {
                    ally.recordEffectConflict('规避', { skill: this, hero: self }, evasion);
                    continue;
                }
                ally.Storage.jiuxiHuanglongEvades = 2;
                self.Manger.Record.pushRecord(ally, `的【${this.name}】获得2次规避`, 1);
            }
            return true;
        }
    },
    {
        id: 1090, name: '辕门射戟',
        desc: '无视兵种相克，每次攻击独立选择目标。通常攻击2至3次，每次攻击单体（伤害率140.0%）；7级地守军攻击2次，每次攻击距离5内随机2至3名敌军（伤害率116.7%）。第一批受击目标造成的攻击伤害大幅降低1回合。',
        level: 'S', type: 2, target: [2, 3], target_type: 'enemy', limit: 5, rate: 35, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (self.LandGuard?.landLevel === 7) {
                const rate = Math.round(70 * (1 + (this.battleLevel - 1) / 9) * 10) / 10;
                for (let attack = 0; attack < 2; attack++) {
                    const attackGroup = {};
                    for (const target of self.getTarget(this.limit, getRandomInt(...this.target))) {
                        if (self.Manger.Over || self.Arms <= 0) return true;
                        target.beHurt(self, { attackGroup, type: 1, rate, ignoreTroopCounter: true }, this);
                        if (attack === 0 && target.Arms > 0 && !self.Manger.Over) {
                            target.addState('attackDamageSub', LARGE_DAMAGE_REDUCTION, 1, this, self);
                        }
                    }
                    if (self.Manger.Over || self.Arms <= 0) break;
                }
                return true;
            }
            const count = getRandomInt(2, 3);
            for (let i = 0; i < count && !self.Manger.Over && self.Arms > 0; i++) {
                const target = self.getTarget(this.limit, 1)[0];
                if (!target) break;
                target.beHurt(self, { type: 1, rate: 140, ignoreTroopCounter: true }, this);
                if (i !== 0 || target.Arms <= 0) continue;
                target.addState('attackDamageSub', 9999, 1, this, self);
            }
            return true;
        }
    },
    {
        id: 1089, name: "一夫当关",
        desc: "战斗开始后前2回合，援护友军全体并降低自身受到的攻击伤害（5级基础减伤36.1%，10级50.0%，受防御影响），仅在前锋位置生效",
        level: "A", type: 1, target: 1, target_type: "self", limit: 3, rate: "--", study: true, armies: [1, 2, 3],
        levelLabel: level => `基础减伤${levelValue(level, 25)}%`,
        reduction: (def, scale) => (19 + def * 0.38) * scale,
        callskill: function (self) {
            if (self.Posname !== '前锋' || self.blocksCommandEffect(this)) return;
            const skillLevel = this.battleLevel ?? 10;
            const baseReduction = levelValue(skillLevel, 25);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            const conflict = self.hasDamageConflict('beAttackDamageSub', this, self);
            const damageReductionScale = conflict ? 0 : baseReduction / 50;
            if (!conflict) {
                const reduction = Math.floor(this.reduction(self.Attrs.def, damageReductionScale));
                self.Manger.Record.pushRecord(self, `的【一夫当关】使受到攻击伤害降低${reduction}%`, 1);
            }
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam : self.Manger.RedTeam;
            const allies = [];
            for (const ally of team.hero) {
                if (ally === self || ally.Arms <= 0 || ally.blocksCommandEffect(this, self)) continue;
                // 大将·护主先于指挥战法生效。已受援护的目标不补挂一夫当关。
                if (ally.Posname === '大营' && team.hero.some(h => h !== ally && h.Arms > 0 && h.Treasure?.id === 'dajiang')) {
                    self.Manger.Record.pushRecord(ally, '已存在【大将·护主】援护效果，【一夫当关】本次援护无效', 1);
                    continue;
                }
                allies.push(ally);
            }
            self.Storage.yifudangguan ??= { skill: this, source: self, allies, damageReductionScale };
        }
    },
    {
        id: 1088, name: "令无空悬",
        desc: "战斗中，自身每次试图发动主动战法时，使主动战法造成的下一次伤害提升30.0%，此效果最多叠加4次；第1、3、5、7回合自身行动时，本回合内造成攻击或策略攻击伤害的主动战法发动率提升10.0%（与战法发动率相加后受士气影响）",
        level: "A", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('行动时', '令无空悬奇数回合发动率', () => {
                self.Storage.lingwukongxuanRateRound = [1, 3, 5, 7].includes(self.Manger.Round) ? self.Manger.Round : 0;
            }, this, self);
            self.addHook('尝试发动战法前', '令无空悬蓄势', (skill) => {
                if (skill?.type !== 2) return;
                self.Storage.lingwukongxuanStacks = Math.min(4, (self.Storage.lingwukongxuanStacks || 0) + 1);
                self.Manger.Record.pushRecord(self, `的【${this.name}】下次主动战法伤害提升${self.Storage.lingwukongxuanStacks * 30}%`, 1);
            }, this, self);
        }
    },
    {
        id: 1087, name: "强势",
        desc: "使敌军群体进行攻击时的伤害降低48.0%（受谋略属性影响），并使其陷入犹豫状态，无法发动主动战法，持续2回合",
        level: "A", type: 2, target: 2, target_type: "enemy", limit: 5, rate: 40, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const reduction = keepTwoDecimal(48 + (self.Attrs.int - 80) * 18 / 80);
            for (const target of self.getTarget(this.limit, this.target)) {
                target.addState('attackDamageSub', reduction, 2, this, self);
                if (!target.applyControl('activeLimit', 2, this, self)) continue;
                self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, `陷入犹豫${target.State.activeLimit.rounds}回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1086, name: "奇佐鬼谋",
        desc: "使自身和友军单体谋略属性提高11.0%至22.0%，并使敌军群体随机陷入混乱、暴走、怯战、犹豫状态中的1种，持续2回合",
        level: "S", type: 2, target: 2, target_type: "enemy", limit: 5, rate: 35, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = [self, ...self.getTarget(this.limit, 1, 3)];
            const rate = Math.round(110 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 1000;
            for (const ally of allies) {
                const existingBonus = ally.Storage.attributeIncreases?.get(`${this.type}:int`)?.value ?? 0;
                const bonus = keepTwoDecimal((ally.Attrs.int - existingBonus) * rate);
                const restore = ally.applyAttributeIncrease(this, { int: bonus }, { refresh: true });
                if (!restore) continue;
                const expiresRound = self.Manger.Round + 1;
                const tag = ally.addHook('回合结束时', '奇佐鬼谋谋略恢复', () => {
                    if (self.Manger.Round < expiresRound) return;
                    restore();
                    ally.clearHook('回合结束时', tag);
                }, this, self, 'buff', true, restore);
                self.Manger.Record.pushRecord(ally, `的谋略属性提高${bonus}(${ally.Attrs.int})`, 1);
            }
            const effects = [
                ['confusion', '混乱'], ['rage', '暴走'],
                ['attackLimit', '怯战'], ['activeLimit', '犹豫']
            ];
            for (const target of self.getTarget(this.limit, this.target)) {
                const [state, label] = effects[getRandomInt(0, effects.length - 1)];
                if (!target.applyControl(state, 2, this, self)) continue;
                self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, `陷入${label}${target.State[state].rounds}回合`, 1);
            }
            return true;
        }
    },
    {
        id: 1085, name: "击势",
        desc: "战斗中，每回合自身行动开始时有65.0%几率使自身攻击时的伤害提升50.0%，持续1回合；有65.0%几率使自身攻击时无视敌方60.0%防御属性，持续1回合。每个效果独立判定，概率受士气影响",
        level: "S", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: true,
        levelLabel: level => `攻击增伤${Math.floor(levelValue(level, 25))}%，无视防御${levelValue(level, 30)}%`,
        callskill: function (self) {
            self.Storage.jishiDamagePercent = Math.floor(levelValue(this.battleLevel, 25));
            self.Storage.jishiIgnoreDefensePercent = levelValue(this.battleLevel, 30);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            // 两项判定均先于行动时扣兵，即使随后的燃烧会令自身阵亡。
            self.addHook('行动开始时', '击势逐回合判定', () => {
                if (self.Manger.Round < 1 || self.Arms <= 0) return;
                const rate = self.getRealSkillRate(65);
                const ignoreDefense = getRandomBool(rate);
                const damage = getRandomBool(rate);
                if (ignoreDefense) self.Storage.jishiIgnoreDefenseRound = self.Manger.Round;
                if (damage) self.Storage.jishiDamageRound = self.Manger.Round;
                self.Manger.Record.pushRecord(self, `的【击势】无视防御判定（${rate}%）：${ignoreDefense ? '成功，无视目标防御' + self.Storage.jishiIgnoreDefensePercent + '%' : '失败'}`, 1);
                self.Manger.Record.pushRecord(self, `的【击势】攻击增伤判定（${rate}%）：${damage ? '成功，攻击伤害提高' + self.Storage.jishiDamagePercent + '%' : '失败'}`, 1);
            }, this, self);
        }
    },
    {
        id: 1084, name: "枭雄",
        desc: "战斗前4回合，每回合有90.0%的几率使自身处于洞察状态，免疫混乱、怯战、暴走和挑衅效果，期间无法发动主动战法。曹操发动此战法时，自身攻击、防御、谋略属性提升10.0%（概率受士气影响）",
        level: "B", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (self.Name === '曹操') {
                const values = Object.fromEntries(['atk', 'def', 'int'].map(attr => {
                    const current = self.Storage.attributeIncreases?.get(`${this.type}:${attr}`)?.value ?? 0;
                    return [attr, keepTwoDecimal((self.Attrs[attr] - current) * 0.1)];
                }));
                self.applyAttributeIncrease(this, values, { origin: true });
                self.Manger.Record.pushRecord(self, `的【${this.name}】使攻击、防御、谋略提升10%`, 1);
            }
            self.addHook('速度排序前', '枭雄逐回合洞察', () => {
                const round = self.Manger.Round;
                if (round < 1 || round > 4 || self.Arms <= 0) return;
                const rate = self.getRealSkillRate(90);
                const success = getRandomBool(rate);
                self.Manger.Record.pushRecord(self, `的【${this.name}】洞察判定（${rate}%）：${success ? '成功' : '失败'}`, 1);
                if (!success) return;
                self.Storage.xiaoxiongInsightRound = round;
                for (const name of ['confusion', 'rage', 'attackLimit', 'taunt']) {
                    if (self.State[name].rounds <= 0) continue;
                    self.State[name] = { rounds: 0, from: { hero: null, skill: 0 } };
                    self.StateFlag[name] = false;
                }
            }, this, self);
        }
    },
    {
        id: 1083, name: "疾战",
        armies: [2, 3],
        desc: "使自身在本回合可以进行两次普通攻击，并免疫怯战效果。基础发动率34.4%（5级）、36.7%（7级）、40.0%（10级）。",
        level: "B", type: 2, target: 1, target_type: "self", limit: 1, rate: 40, study: true,
        rateAtLevel: level => Math.round((30 + (level - 1) * 10 / 9) * 10) / 10,
        callskill: function (self, currentRate) {
            if (this.battleLevel && ![2, 3].includes(self.BisicArm)) return false;
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (self.State.doubleAttack.rounds <= 0) {
                self.State.doubleAttack = { rounds: 1, from: { hero: self, skill: this } };
                self.Manger.Record.pushRecord(self, `的【${this.name}】获得本回合连击`, 1);
            }
            self.Storage.jizhanAttackLimitImmuneRound = self.Manger.Round;
            // 本回合免疫怯战，不能移除仍在计时的指挥怯战。
            if (self.State.attackLimit.rounds > 0)
                self.Manger.Record.pushRecord(self, `的【${this.name}】本回合免疫怯战`, 1);
            return true;
        }
    },
    {
        id: 1082, name: "先声夺人",
        desc: "前3回合，每回合自身行动时有60.0%几率回合内进入连击状态；有60.0%几率进入分兵状态（伤害率70.0%）；有60.0%几率对敌军单体造成一次攻击伤害（伤害率110.0%）。每种效果独立判定，概率受士气影响",
        level: "A", type: 4, target: 1, target_type: "self", limit: 5, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('行动时', '先声夺人逐回合判定', () => {
                if (self.Manger.Round < 1 || self.Manger.Round > 3 || self.Arms <= 0) return;
                const rate = self.getRealSkillRate(60);
                if (getRandomBool(rate)) {
                    if (self.State.doubleAttack.rounds <= 0) {
                        self.State.doubleAttack = { rounds: 1, from: { hero: self, skill: this } };
                        self.Manger.Record.pushRecord(self, `的【${this.name}】获得本回合连击`, 1);
                    }
                }
                if (getRandomBool(rate)) self.applySplitAttack(70, 1, this, self);
                if (getRandomBool(rate) && !self.Manger.Over && self.Arms > 0) {
                    const target = self.getTarget(this.limit, 1)[0];
                    if (target) {
                        self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】对`, '发动攻击');
                        target.beHurt(self, { type: 1, rate: 110 }, this);
                    }
                }
            }, this, self);
        }
    },
    {
        id: 1081, name: "计险远近",
        desc: "当我军3名武将基础攻击距离均不相同时，大营造成的伤害无视规避，中军攻击、防御、谋略属性增加20.0，前锋每回合受到的首次攻击或策略攻击伤害减少50.0%；且我军全体在发动普通攻击后，使攻击目标本回合受到的所有伤害提高15.0%，可叠加",
        level: "A", type: 1, target: 3, target_type: "team", limit: 5, rate: "--", study: true,
        callskill: function (self) {
            const allies = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            if (allies.length !== 3 || new Set(allies.map(hero => hero.BasicLimit)).size !== 3) {
                self.Manger.Record.pushRecord(self, `的【${this.name}】因基础攻击距离未各不相同而未生效`);
                return;
            }
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const recipients = commandRecipients(allies, this);
            const rear = recipients.find(hero => hero.Posname === '大营');
            const middle = recipients.find(hero => hero.Posname === '中军');
            const front = recipients.find(hero => hero.Posname === '前锋');
            if (rear) rear.Storage.jixianIgnoreEvasion = true;
            if (middle) {
                middle.applyAttributeIncrease(this, { atk: 20, def: 20, int: 20 });
                self.Manger.Record.pushRecord(middle, `受【${this.name}】影响，攻击、防御、谋略各增加20`, 1);
            }
            if (front) {
                front.addHook('速度排序前', '计险远近前锋每回合减伤', () => {
                    if (front.Manger.Round >= 1) front.Storage.jixianFront = { round: front.Manger.Round, used: false };
                }, this, self);
            }
            for (const ally of recipients) {
                ally.addHook('普通攻击后', '计险远近普攻叠层', target => {
                    if (!target || target.Arms <= 0 || target.blocksCommandEffect(this, self)) return;
                    const round = self.Manger.Round;
                    const previous = target.Storage.jixianVulnerability;
                    target.Storage.jixianVulnerability = { round, stacks: (previous?.round === round ? previous.stacks : 0) + 1 };
                    self.Manger.Record.pushRecord(target, `受到【${this.name}】影响，本回合所受所有伤害提高${target.Storage.jixianVulnerability.stacks * 15}%`, 1);
                }, this, self);
            }
        }
    },
    {
        id: 1080, name: "磐阵善守",
        desc: "战斗开始后前4回合，每回合使我军兵力最低的武将本回合首次受到攻击或策略攻击时伤害大幅降低（两类共用1次），并使我军随机单体受到下1次伤害时有50.0%至100.0%几率规避该次伤害。未判定的规避预备可跨回合保留，不叠加",
        level: "A", type: 1, target: 1, target_type: "team", limit: 2, rate: "--", study: true,
        callskill: function (self) {
            const evasionChance = Math.round(500 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const tag = self.addHook('速度排序前', '磐阵善守逐回合保护', () => {
                const round = self.Manger.Round;
                if (round === 5) {
                    self.clearHook('速度排序前', tag);
                    self.Manger.Record.pushRecord(self, `的【${this.name}】效果消失了`, 1);
                }
                if (round < 1 || round > 4) return;
                const allies = self.getTarget(this.limit, 3, 2);
                if (!allies.length) return;
                const lowest = [...allies].sort((a, b) => a.Arms - b.Arms)[0];
                if (!lowest.blocksCommandEffect(this)) {
                    lowest.Storage.panzhenProtection = { round, attackUsed: false, strategyUsed: false };
                    self.Manger.Record.pushRecord(lowest, `获得【${this.name}】本回合首次受到攻击或策略攻击时伤害降低${LARGE_DAMAGE_REDUCTION}%（共用1次）`, 1);
                }
                const evader = allies[getRandomInt(0, allies.length - 1)];
                if (!evader.blocksCommandEffect(this)) {
                    const pending = evader.Storage.panzhenEvasion;
                    if (pending) {
                        evader.recordEffectConflict('规避(预备)', { skill: this, hero: self }, pending);
                        return;
                    }
                    evader.Storage.panzhenEvasion = { round, chance: evasionChance, skill: this, source: self };
                    self.Manger.Record.pushRecord(evader, `获得【${this.name}】规避(预备)，下一次伤害${evasionChance}%规避判定`, 1);
                }
            }, this, self);
        }
    },
    {
        id: 1079, name: "战必断金",
        desc: "战斗开始后前3回合，距离4内的2名敌军在各自行动前分别判定怯战，成功时无法普攻。基础概率45.0%（1级）、75.0%（7级）或90.0%（10级），受士气影响。",
        ...scaledEffect(45, 90, v => `前3回合，2名敌军在各自行动前分别判定怯战，基础概率${v}%，受士气影响。`),
        level: "S", type: 1, target: 2, target_type: "enemy", limit: 4, rate: "--", study: true,
        callskill: function (self) {
            const targets = self.getTarget(this.limit, this.target);
            const baseRate = this.effectValue();
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，目标：${targets.map(target => target.Name).join('、')}`);
            for (const target of targets) {
                if (target.blocksCommandEffect(this, self)) continue;
                target.addHook('行动前', '战必断金逐回合怯战', () => {
                    const round = self.Manger.Round;
                    if (round < 1 || round > 3 || target.Arms <= 0) return;
                    const rate = self.getRealSkillRate(baseRate);
                    const success = getRandomBool(rate);
                    self.Manger.Record.pushRecord(target, `的【${this.name}】怯战判定：${rate}%（受${self.Name}士气影响），${success ? '成功' : '失败'}`, 1);
                    if (!success) return;
                    if (!target.applyControl('attackLimit', 1, this, self)) return;
                    self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入怯战1回合', 1);
                }, this, self, 'debuff');
            }
        }
    },
    {
        id: 1078, name: "合纵连横",
        damageBonusAgainstOtherCampsOnly: true,
        desc: "战斗中，我方3名武将无法获得阵营属性加成，令我军全体武将战法距离+1，对非自身阵营的武将造成攻击与策略伤害提高10%；对非自身阵营的武将普通攻击后有40%概率（受士气影响）使目标陷入围困状态，持续1回合",
        level: "A", type: 1, target: 3, target_type: "team", limit: 3, rate: "--", study: true,
        callskill: function (self) {
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) {
                // 施加时分别占用指挥增伤，结算时才检查敌我阵营。
                for (const name of ['attackDamageAdd', 'inteDamageAdd']) {
                    ally.addState(name, 10, -1, this, self);
                }
                // 战法实例按武将保存，避免影响敌方和共享配置。
                for (const [id, equipped] of Object.entries(ally.Skills)) {
                    if (([1, 2].includes(equipped?.type) || equipped?.passiveRangeBoost) && equipped.limit > 0) {
                        ally.Skills[id] = { ...equipped, limit: equipped.limit + 1 };
                    }
                }
                ally.addHook('普通攻击后', '合纵连横围困', target => {
                    if (!target || target.Arms <= 0 || target.Camp === ally.Camp) return;
                    const rate = ally.getRealSkillRate(40);
                    if (!getRandomBool(rate)) return;
                    if (applyNoRecover(target, self.Manger.Round + 1, ally, this))
                        self.Manger.Record.pushActionRecord(ally, target, `的【${this.name}】使`, '陷入围困，1回合内无法恢复兵力', 1);
                }, this, self);
            }
        }
    },
    {
        id: 1077, name: "奉令护蜀",
        desc: "战斗中，任意友军发动普通攻击、主动战法、追击战法后，马岱的下1次普通攻击造成的伤害提升35.0%（受攻击属性影响），下1次受到的所有伤害降低20.0%（受防御属性影响），以上效果可叠加5次",
        level: "A", type: 4, target: 1, target_type: "self", limit: 2, rate: "--", study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const allies = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            const addLayer = () => {
                if (self.Arms <= 0) return;
                self.Storage.madaiAttackStacks = Math.min(5, (self.Storage.madaiAttackStacks || 0) + 1);
                self.Storage.madaiDefenseStacks = Math.min(5, (self.Storage.madaiDefenseStacks || 0) + 1);
                self.Manger.Record.pushRecord(self, `的【${this.name}】下次普攻增伤叠至${self.Storage.madaiAttackStacks}层，下次受伤减伤叠至${self.Storage.madaiDefenseStacks}层`, 1);
            };
            for (const ally of allies) {
                if (ally === self) continue;
                ally.addHook('普通攻击后', '奉令护蜀普攻叠层', addLayer, this, self);
                ally.addHook('战法成功发动后', '奉令护蜀战法叠层', skill => {
                    if (skill?.type === 2 || skill?.type === 3) addLayer();
                }, this, self);
            }
        }
    },
    {
        id: 1076,
        name: "宣威再战",
        desc: "战斗开始后前3回合，普通攻击后对攻击目标发动一次攻击（伤害率150.0%）；第4回合起，普通攻击后对敌军单体随机发动1-3次攻击（伤害率150.0%），每次目标独立判定",
        level: "A", type: 3, target: 1, target_type: "enemy", limit: 0, rate: 120,
        study: false, randomTargets: true,
        callskill: function (self, attackTarget) {
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            if (self.Manger.Round <= 3) {
                if (attackTarget.Arms > 0) attackTarget.beHurt(self, { type: 1, rate: 150 }, this);
                return;
            }
            const count = getRandomInt(1, 3);
            for (let i = 0; i < count; i++) {
                if (self.Manger.Over || self.Arms <= 0) break;
                const target = self.getTarget(self.Limit, 1)[0];
                if (!target) break;
                target.beHurt(self, { type: 1, rate: 150 }, this);
            }
        }
    },
    {
        id: 1075,
        name: "未雨绸缪",
        desc: "下回合开始后，2回合内自身下一次造成策略伤害的主动战法发动后可再次发动一次（跳过准备），造成原战法50%的伤害和恢复效果；再次发动造成的策略伤害无视目标30%的谋略属性（受自身谋略属性影响）",
        level: "A", type: 2, target: 1, target_type: "self", limit: 1, rate: 45, study: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (self.Storage.weiyuBuff) {
                self.Manger.Record.pushRecord(self, '已存在未雨绸缪效果', 1);
                return true;
            }
            const buff = { starts: self.Manger.Round + 1, expires: self.Manger.Round + 2 };
            self.Storage.weiyuBuff = buff;
            self.Manger.Record.pushRecord(self, `获得【${this.name}】效果，第${buff.starts}至${buff.expires}回合生效`, 1);
            const expiryTag = self.addHook('回合开始时', '未雨绸缪到期', () => {
                if (self.Manger.Round <= buff.expires) return;
                if (self.Storage.weiyuBuff === buff) self.Storage.weiyuBuff = null;
                self.clearHook('回合开始时', expiryTag);
                self.clearHook('战法成功发动后', triggerTag);
                self.clearHook('造成伤害后', damageTag);
            }, this, self);
            const triggerTag = self.addHook('战法成功发动后', '未雨绸缪再次发动', (skill) => {
                if (self.Storage.weiyuBuff !== buff || self.Manger.Round < buff.starts ||
                    self.Manger.Round > buff.expires || skill.type !== 2 || skill.id === this.id ||
                    self.Storage.weiyuRepeat || self.Storage.cijianRepeat) return;
                // 只在已经造成策略伤害的主动战法后消耗效果。
                if (!buff.strategyDamageSkills?.has(skill)) return;
                self.Storage.weiyuBuff = null;
                self.clearHook('战法成功发动后', triggerTag);
                self.clearHook('回合开始时', expiryTag);
                self.clearHook('造成伤害后', damageTag);
                const ignoreIntelRate = Math.max(0, Math.min(100, 30 + (self.Attrs.int - 80) * 40 / 300));
                self.Storage.weiyuRepeat = { skill, ignoreIntelRate };
                try {
                    self.Manger.Record.pushRecord(self, `的【${skill.name}】受【${this.name}】影响再次发动（跳过准备，伤害和恢复效果为50%，无视目标${Number(ignoreIntelRate.toFixed(2))}%谋略）`, 1);
                    self.repeatActiveSkill(skill);
                } finally {
                    self.Storage.weiyuRepeat = null;
                }
            }, this, self);
            const damageTag = self.addHook('造成伤害后', '未雨绸缪记录策略伤害', (attacker, target, damageInfo, skill, damage) => {
                if (self.Storage.weiyuBuff !== buff) return;
                if (self.Manger.Round < buff.starts || self.Manger.Round > buff.expires) return;
                if (damageInfo.type !== 2 || damage <= 0) return;
                const sourceSkill = attacker.getDamageSourceSkill(skill);
                if (sourceSkill?.type !== 2) return;
                (buff.strategyDamageSkills ||= new Set()).add(sourceSkill);
            }, this, self);
            return true;
        }
    },
    {
        id: 1074,
        name: "赐剑长驱",
        desc: "自身无法释放主动战法或进行普通攻击；友军全体每回合首次成功释放主动战法后，有40%几率（受刘禅谋略及当前士气影响）再次发动，跳过所有准备回合，造成原战法50%的伤害和恢复效果",
        level: "A", type: 1, target: 3, target_type: "team", limit: 3, rate: "--", study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (!self.CommandImmune) self.Storage.cijianDisabled = true;
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            for (const ally of allies) {
                let lastRound = -1;
                ally.addHook('战法成功发动后', '赐剑长驱再次发动', (skill) => {
                    if (skill.type !== 2 || self.Manger.Round < 1 || lastRound === self.Manger.Round ||
                        ally.Storage.cijianRepeat || ally.Arms <= 0) return;
                    lastRound = self.Manger.Round;
                    const baseRate = 40 + (self.Attrs.int - 80) * 43 / 303;
                    const rate = self.getRealSkillRate(Math.max(0, Math.min(100, baseRate)));
                    const success = getRandomBool(rate);
                    self.Manger.Record.pushRecord(ally, `的【${this.name}】判定（${rate}%）：${success ? '成功' : '未触发'}`, 1);
                    if (!success) return;
                    ally.Storage.cijianRepeat = { skill, multiplier: 0.5 };
                    try {
                        self.Manger.Record.pushRecord(ally, `的【${skill.name}】再次发动（跳过准备，伤害和恢复效果为50%）`, 1);
                        ally.repeatActiveSkill(skill);
                    } finally {
                        ally.Storage.cijianRepeat = null;
                    }
                }, this, self);
            }
        }
    },
    createQiqinSkill(1073, '七擒七纵', 10),
    createQiqinSkill(1246, '七擒七纵觉', 15, true),
    {
        id: 1072,
        name: "势无虚动",
        desc: "每次试图发动追击战法时，下一次造成伤害无视规避，且下一次发动追击战法造成的伤害提高40%，最多叠加3次",
        level: "A", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.Storage.shiwuOnAttempt = (attemptedSkill) => {
                if (attemptedSkill.type !== 3) return;
                self.Storage.shiwuStacks = Math.min(3, (self.Storage.shiwuStacks || 0) + 1);
                self.Storage.shiwuIgnoreNextDamage = true;
                self.Manger.Record.pushRecord(self,
                    `尝试【${attemptedSkill.name}】，获得【${this.name}】无视规避；追击增伤累计${self.Storage.shiwuStacks * 40}%（最多3层）`, 1);
            };
            self.addHook('尝试发动战法前', '势无虚动蓄势', self.Storage.shiwuOnAttempt, this, self);
        }
    },
    {
        id: 1071,
        name: "烈火焚舟",
        desc: "普通攻击后使目标燃烧2回合（基础伤害率150%，受谋略影响）。若目标已有本战法施加的燃烧，则立即结算全部剩余燃烧并移除，使目标及相邻敌军士气降低10，再施加1回合焚烧（基础伤害率270%，受谋略影响）。",
        level: "S", type: 3, target: 1, target_type: "enemy", limit: 0, rate: 100, fixedPursuitRate: true, study: false,
        callskill: function (self, target) {
            if (self.Manger.Over || target.Arms <= 0) return;
            const normal = '烈火焚舟燃烧';
            const enhanced = '烈火焚舟焚烧';
            const existing = target.State.continuousDamage[normal] ?? target.State.continuousDamage[enhanced];
            // 引爆仅使用旧火尚未结算的快照，不重新读取本次追击的增益。
            const remaining = existing?.skill?.id === this.id ? target.remainingActionTicks(existing) : 0;
            const upgraded = remaining > 0;
            const ignoreEvasion = !!self.Storage.shiwuIgnoreNextDamage;
            if (ignoreEvasion) self.Storage.shiwuIgnoreNextDamage = false;
            let targets = [target];
            const moraleChanges = [];
            if (upgraded) {
                // 引爆前锁定相邻者。前锋阵亡后，中军仍可接火，但大营不能补入。
                const team = target.BattleCamp === 'blue' ? self.Manger.BlueTeam : self.Manger.RedTeam;
                const line = team.hero.filter(hero => hero.Arms > 0);
                const index = line.indexOf(target);
                if (index >= 0) targets = line.slice(Math.max(index - 1, 0), index + 2);
                self.Manger.Record.pushActionRecord(self, target, '的【烈火焚舟】引发', `剩余${remaining}次燃烧伤害`, 1);
                for (let i = 0; i < remaining && target.Arms > 0 && !self.Manger.Over; i++) {
                    target.dealContinuousDamage(existing.kind, existing, { detonate: true });
                }
                if (target.State.continuousDamage[existing.kind] === existing) {
                    delete target.State.continuousDamage[existing.kind];
                }
                if (self.Manger.Over) return;
                targets = targets.filter(hero => hero.Arms > 0);
                for (const hero of targets) {
                    const before = hero.Morale;
                    hero.Morale = Math.max(0, hero.Morale - 10);
                    moraleChanges.push({ hero, amount: Math.min(before, 10), current: hero.Morale });
                }
            }
            // 只在挂新火时读取有效谋略。持续伤害接口接收百分数，保留小数至最终扣兵。
            const delta = self.Attrs.int - 80;
            const rate = (upgraded ? 2.70 + delta * 0.0226 : 1.50 + delta * 0.0135) * 100;
            // 同一次施加的各目标共享选锋和势无，不能等到扣兵时才消耗。
            const kind = upgraded ? enhanced : normal;
            if (ignoreEvasion) self.Manger.Record.pushRecord(self, '的【势无虚动】使本次【烈火焚舟】无视规避', 1);
            for (const hero of targets) {
                // 烈火在目标行动结算末跳后立即消失，后续可以重新挂火。
                const onFinalTick = () => {
                    delete hero.State.continuousDamage[kind];
                    self.Manger.Record.pushActionRecord(hero, self, '的来自', '【烈火焚舟】的燃烧效果消失了', 1);
                };
                hero.applyContinuousDamage(kind, self, this, rate, upgraded ? 1 : 2, false, null,
                    { atAction: true, canDetonate: true, ignoreEvasion, alternateKind: upgraded ? normal : enhanced, onFinalTick });
            }
            if (self.Storage.yuanrongXuanfengReady) self.Storage.yuanrongXuanfengReady = false;
            self.Manger.Record.pushRecord(self, `的【烈火焚舟】第${upgraded ? '二' : '一'}段伤害率${Number(rate.toFixed(4))}%`, 1);
            // 实际士气在群体挂火前已扣，战报在整组新火施加后汇报。
            for (const { hero, amount, current } of moraleChanges) {
                const change = moraleRateModifier(current);
                const percent = Math.trunc(Math.abs(change) * 100);
                self.Manger.Record.pushActionRecord(self, hero, '的【烈火焚舟】使',
                    `士气降低${amount}（当前${current}），当前战法发动率与效果生效几率${change < 0 ? '降幅' : '增幅'}为${percent}%`, 1);
            }
        }
    },
    {
        id: 1070,
        name: "敛微穷极",
        desc: "战斗开始后，友军全体策略伤害提高40%（受谋略影响），每回合结束降低六分之一；策略伤害率在80%至150%（上限受谋略影响）间浮动，第六回合收敛为固定伤害率，持续至战斗结束",
        level: "S", type: 1, target: 3, target_type: "team", limit: 5, rate: "--", study: false,
        callskill: function (self) {
            const intelligence = self.Attrs.int;
            // 334.6 谋略实测：增伤 85%，初始上限 188%。
            const bonus = Math.round(40 + Math.max(0, intelligence - 80) * 0.175);
            const max = Math.round(150 + Math.max(0, intelligence - 80) * 0.15);
            const finalMax = Math.round(115 + Math.max(0, intelligence - 80) * 0.15);
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam : self.Manger.RedTeam;
            const allies = commandRecipients(team.hero.filter(hero => hero !== self), this);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，策略增伤${bonus}%，伤害率初始波动80%～${max}%`);
            for (const ally of allies) {
                // 在指挥阶段立即施加；若先于白衣渡江结算，会进入其伤害快照。
                // 只有策略增伤参与同类指挥冲突，伤害率波动和收敛独立生效。
                const blocked = ally.hasDamageConflict('inteDamageAdd', this, self);
                ally.Storage.lianweiQiongji ??= { bonus: blocked ? 0 : bonus, max, finalMax, source: self, skill: this };
            }
        }
    },
    {
        id: 1001,
        name: "连战",
        desc: "使自身可以进行两次普通攻击，持续1回合。基础发动率29.4%（5级）、31.7%（7级）、35.0%（10级）。",
        describeEffect: () => '使自身可以进行两次普通攻击，持续1回合。',
        level: "B",
        type: 2,
        target: 1,
        target_type: "self",
        limit: 1,
        rate: 35,
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        study: true,
        callskill(self, currentRate, forced = false) {
            if (!forced && !getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (self.State.doubleAttack.rounds <= 0) {
                self.State.doubleAttack = { rounds: 1, from: { hero: self, skill: this } };
            }
            return true;
        }
    },

    {
        id: 1002,
        name: "温酒斩将",
        desc: "普通攻击后追击原目标，伤害率固定200.0%。基础发动率20%（1级）、30%（7级）、35%（10级）。",
        describeEffect: () => '普通攻击后追击原目标，伤害率固定200%。',
        level: "A",
        type: 3,
        target: 1,
        target_type: "enemy",
        limit: 0,
        rate: 35,
        rateAtLevel: level => Math.round((20 + (level - 1) * 15 / 9) * 10) / 10,
        study: true,
        causesAttackDamage: true,
        callskill: function (self, target) {
            self.Manger.Record.pushRecord(self, '的攻击发动【温酒斩将】');
            target.beHurt(self, {
                type: 1,
                rate: 200,
            }, this);
        }
    },

    {
        id: 1003, name: '血溅黄沙',
        desc: '自身无法发动主动战法，造成的攻击伤害提高60.0%至120.0%，持续整场战斗。',
        level: 'S', type: 4, target: 1, target_type: 'self', limit: 1, rate: '--', study: false, armies: [3],
        preventsActiveSkills: true,
        callskill(self) {
            const bonus = Math.round(600 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            self.Manger.Record.pushRecord(self, `的【${this.name}】生效，本场战斗无法发动主动战法`);
            self.addState('attackDamageAdd', bonus, -1, this, self);
        }
    },

    {
        id: 1004,
        name: "方阵突击",
        desc: "普通攻击后，对攻击目标再次发动攻击（伤害率100.0%至200.0%），并使其陷入混乱状态，持续1回合",
        level: "A",
        type: 3,
        target: 1,
        target_type: "enemy",
        limit: 0,
        rate: 30,
        study: false,
        causesAttackDamage: true,
        callskill: function (self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            self.Manger.Record.pushRecord(self, '的攻击发动【方阵突击】');
            target.beHurt(self, { type: 1, rate: levelValue(this.battleLevel, 100) }, this);
            if (self.Manger.Over || target.Arms <= 0) return;
            if (target.applyControl('confusion', 1, this, self)) {
                self.Manger.Record.pushActionRecord(self, target, '的【方阵突击】使', '陷入混乱1回合', 1);
            }
        }
    },

    {
        id: 1005,
        levelLabel: level => `攻击 +${levelValue(level, 15)}`,
        name: "先驱突击",
        desc: "战斗开始后前3回合，使自身优先行动，每回合可进行两次普通攻击，并使攻击属性提高25.0点（7级）或30.0点（10级）。",
        level: "A",
        type: 1,
        target: 1,
        target_type: "self",
        limit: 1,
        rate: "--",
        study: true,
        callskill: function (self) {
            if (self.blocksCommandEffect(this)) return;
            let manger = self.Manger;
            if (manger.Round == 0) {
                manger.Record.pushRecord(self, '发动【先驱突击】');

                if (self.State.firstAction.rounds < 3) {
                    self.State.firstAction = {
                        rounds: 3, // 先手按当前回合数判断，不在行动前递减。
                        from: { hero: self, skill: this }
                    };
                    manger.Record.pushRecord(self, '的先手(预备)效果已施加', 1);
                }

                const bonus = levelValue(this.battleLevel, 15);
                const removeAttack = self.applyAttributeIncrease(this, { atk: bonus });
                manger.Record.pushRecord(self, `[${self.Name}] 的攻击属性提高了${bonus}(${self.Attrs.atk})`, 1);
                const tag = self.addHook('速度排序前', this.name, () => {
                    if (manger.Round < 4) return;
                    const previous = self.Attrs.atk;
                    removeAttack?.();
                    if (manger.CollectRecords && self.Attrs.atk < previous) self.Storage.xianquAttackExpired = true;
                    self.clearHook('速度排序前', tag);
                }, this, self);

                self.State.doubleAttack = {
                    rounds: 4, // 连击在行动前递减，设为4才能覆盖第1至第3回合。
                    from: {
                        hero: self,
                        skill: this
                    }
                }
                manger.Record.pushRecord(self, '的连击(预备)效果已施加', 1);
            }
        }
    },

    {
        id: 1006, name: '钝兵挫锐',
        desc: '普通攻击后追击原目标（攻击伤害率100.0%至200.0%），并施加1回合怯战。基础发动率25.0%至30.0%。',
        level: 'A', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 30, study: true,
        rateAtLevel: level => Math.round((25 + (level - 1) * 5 / 9) * 10) / 10,
        causesAttackDamage: true,
        callskill(self, target) {
            if (self.Manger.Over || self.Arms <= 0 || !target || target.Arms <= 0) return;
            const rate = Math.round(1000 * (1 + ((this.battleLevel ?? 10) - 1) / 9)) / 10;
            const manager = self.Manger;
            manager.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate }, this);
            if (manager.Over || target.Arms <= 0) return;
            if (!target.applyControl('attackLimit', 1, this, self)) return;
            manager.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入怯战1回合', 1);
        }
    },

    {
        id: 1007,
        name: "皇裔流离",
        desc: "本场战斗中，使我军全体受到伤害时，有50.0%的几率能恢复一定兵力(恢复率68.0%，受谋略属性影响)",
        level: "S",
        type: 1,
        target: 3,
        target_type: "team",
        limit: 0,
        rate: "--",
        study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【皇裔流离】')
            let team;

            if (self.BattleCamp == 'red') {
                team = commandRecipients(self.Manger.RedTeam.hero, this);
            } else {
                team = commandRecipients(self.Manger.BlueTeam.hero, this);
            }

            let recover = calcRecover(self, 68, 0.6, 1, self.Attrs.int);
            team.forEach(e => {
                let subskill = () => {
                    if (getRandomBool(self.getRealSkillRate(50))) {
                        e.revocer(recover, self, '皇裔流离');
                    }
                }
                // e.ON_HURT.push(subskill);
                e.addHook("受伤时", "急救", subskill, this, self)
                self.Manger.Record.pushRecord(e, '的急救效果已施加', 1)
            });
        },
    },

    {
        id: 1008,
        name: "其疾如风",
        desc: "战斗开始后前3回合，使我军全体速度属性提高41（以80谋略为基准，每5点谋略使速度加成增加1），并使其每回合有70%的几率可以进行两次普通攻击",
        level: "S",
        type: 1,
        target: 3,
        target_type: "team",
        limit: 3,
        rate: "--",
        study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【其疾如风】')
            let team;

            if (self.BattleCamp == 'red') {
                team = commandRecipients(self.Manger.RedTeam.hero, this);
            } else {
                team = commandRecipients(self.Manger.BlueTeam.hero, this);
            }

            // 以80谋略为基准，每5点谋略增加1点速度；在指挥阶段确定数值。
            let spdadd = 41 + Math.floor((self.Attrs.int - 80) / 5);

            team.forEach(e => {
                const removeSpeed = e.applyAttributeIncrease(this, { spd: spdadd });
                self.Manger.Record.pushRecord(e, `的速度属性提高了${spdadd}(${e.Attrs.spd})`, 1);

                const expireTag = e.addHook("速度排序前", "移除其疾如风速度加成", () => {
                    if (self.Manger.Round < 4) return;
                    removeSpeed?.();
                    self.Manger.Record.pushRecord(e, `的【其疾如风】速度加成结束(${e.Attrs.spd})`, 1);
                    e.clearHook("速度排序前", expireTag);
                }, this, self);

                if (!applyDoubleAttackPreparation(e, this)) return;
                e.addHook("普攻前", "连击效果", () => {
                    if (self.Manger.Round >= 1 && self.Manger.Round <= 3) {
                        if (getRandomBool(self.getRealSkillRate(70))) {
                            if (e.State.doubleAttack.rounds <= 0) {
                                e.State.doubleAttack = {
                                    rounds: 1,
                                    from: {
                                        hero: self,
                                        skill: this
                                    }
                                }
                            }
                        } else {
                            self.Manger.Record.pushRecord(e, '的其疾如风未生效', 0)
                        }
                    }
                }, this, self);
            });
        },
    },

    {
        id: 1009, name: '奋疾先登',
        desc: '每回合行动时自身攻击伤害提高8.0%。与其他每名存活武将分别比较速度，自身速度更高时有70.0%几率，否则有30.0%几率额外提高8.0%（两种概率均受自身士气影响）。本战法增伤达到40%时，对距离3以内的敌军群体发动一次攻击（伤害率190.0%），随后清空本战法增伤，并使目标速度降低20.0点，可叠加至战斗结束。',
        level: 'S', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: false,
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const { Manger: manager } = self;
            const record = manager.Record;
            record.pushRecord(self, `发动【${this.name}】`);
            const addBonus = () => {
                const bonus = self.addState('attackDamageAdd', 8, -1, this, self, true);
                if (!bonus || bonus.value < 40) return;

                record.pushRecord(self, `【${this.name}】增伤达到40%，发动攻击`, 1);
                const attackGroup = {};
                for (const target of effectTargets(self, 3, 2, 1, this)) {
                    if (manager.Over) break;
                    target.beHurt(self, { attackGroup, type: 1, rate: 190 }, this);
                    if (target.Attrs.spd > 0) target.applyAttributeDelta('spd', -Math.min(20, target.Attrs.spd));
                    else target.Attrs.spd = 0;
                    record.pushActionRecord(self, target, `【${this.name}】使`, `速度降低20（当前${target.Attrs.spd}）`, 1);
                }
                self.delState('attackDamageAdd', this);
            };

            self.addHook('行动时', '增伤效果', () => {
                addBonus();
                for (const other of manager.SortSpdHeros) {
                    if (manager.Over || self.Arms <= 0) break;
                    if (other === self || other.Arms <= 0) continue;
                    const faster = self.Attrs.spd > other.Attrs.spd;
                    const baseRate = faster ? 70 : 30;
                    const rate = self.getRealSkillRate(baseRate);
                    const success = getRandomBool(rate);
                    record.pushActionRecord(self, other, `【${this.name}】速度${faster ? '高于' : '低于或等于'}`,
                        `，增伤判定基础${baseRate}%，士气修正后${rate}%，${success ? '成功' : '失败'}`, 1);
                    if (success) addBonus();
                }
            }, this, self);
        },
    },

    {
        id: 1010,
        name: "奇兵拒北",
        desc: "每回合行动时有30.0%几率对敌军大营和中军分别发动一次攻击（伤害率180.0%），同时使速度最高的友军单体对敌军大营及中军分别发动一次攻击（伤害率120.0%-180.0%）。每回合奇兵拒北未生效时可提升其5%的发动率，可叠加，生效后发动率提升效果消失",
        level: "S",
        type: 1,
        target: 1,
        target_type: "self",
        limit: 0,
        rate: "--",
        study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【奇兵拒北】')
            let rate = 30;
            let addRate = 5;
            let damageRate = 180;
            let teamMinDamageRate = 120;
            let teamMaxDamageRate = 180;

            let subskill = () => {
                let currentRate = self.getRealSkillRate(rate) + (self.RATE_VAL[1010] ? self.RATE_VAL[1010].value : 0);
                self.Manger.Record.pushRecord(self, '的【奇兵拒北】当前生效几率为(' + currentRate + '%)')
                if (getRandomBool(currentRate)) {
                    self.Manger.Record.pushActionRecord(self, self, '执行来自', '的【奇兵拒北】效果');
                    let targets;
                    let team;
                    if (self.BattleCamp == 'red') {
                        targets = self.Manger.BlueTeam.hero;
                        team = self.Manger.RedTeam.hero;
                    } else {
                        targets = self.Manger.RedTeam.hero;
                        team = self.Manger.BlueTeam.hero;
                    }
                    // console.log("【奇兵拒北】效果","debug",targets);
                    // 自身执行效果
                    const attackGroup = {};
                    targets.forEach(e => {
                        if ((e.Posname == '大营' || e.Posname == '中军') && e.Arms > 0) {
                            // console.log("【奇兵拒北】效果","debug",e);
                            e.beHurt(self, {
                                attackGroup,
                                type: 1,
                                rate: damageRate
                            }, this);
                        }
                    })
                    let spdhero = null;
                    team.forEach(e => {
                        if (e != self && e.Arms > 0) {
                            if (spdhero == null) {
                                spdhero = e;
                            } else if (e.Attrs.spd > spdhero.Attrs.spd) {
                                spdhero = e;
                            }
                        }
                    });
                    // 速度最快友军执行效果 暂时没考虑暴走
                    if (spdhero && !spdhero.blocksCommandEffect(this, self)) {
                        self.Manger.Record.pushActionRecord(spdhero, self, '执行来自', '的【奇兵拒北】效果');
                        const followUpGroup = {};
                        targets.forEach(e => {
                            if ((e.Posname == '大营' || e.Posname == '中军') && e.Arms > 0) {
                                e.beHurt(self, {
                                    attackGroup: followUpGroup,
                                    type: 1,
                                    rate: getRandomInt(teamMinDamageRate, teamMaxDamageRate)
                                }, this);
                            }
                        });
                    }

                    if (self.RATE_VAL[1010]) {
                        delete self.RATE_VAL[1010]
                    }
                } else {
                    self.Manger.Record.pushRecord(self, '的【奇兵拒北】没有生效')
                    if (self.RATE_VAL[1010]) {
                        self.RATE_VAL[1010].value += addRate;
                    } else {
                        self.RATE_VAL[1010] = {
                            value: addRate,
                            rounds: -1
                        }
                    }
                }
            }

            // self.ON_ACTION.push(subskill)
            self.addHook("行动时", "攻击效果", subskill, this, self)
        },
    },

    {
        id: 1011,
        name: "忠克猛烈",
        desc: "本战法造成的伤害无视兵种相克及目标的防御属性；对敌军单体发动1次攻击(伤害率280.0%)，并使其陷入犹豫状态，持续1回合；直到陈到下回合行动前，目标每受到1次攻击伤害，陈到对其发动1次攻击(伤害率80.0%)，期间最多可触发3次",
        level: "S",
        type: 2,
        target: 1,
        target_type: "enemy",
        limit: 4,
        rate: 50,
        study: false,
        callskill: function (self, currentRate) {
            if (getRandomBool(currentRate)) {
                const [target] = self.getTarget(this.limit, 1);
                if (!target) return false;
                self.Manger.Record.pushRecord(self, '发动【忠克猛烈】')
                target.beHurt(self, {
                    type: 1,
                    rate: 280,
                }, this)
                // 使其陷入犹豫1回合
                if (target.applyControl('activeLimit', 1, this, self)) {
                    self.Manger.Record.pushActionRecord(self, target, '的【忠克猛烈】使', `陷入犹豫${target.State.activeLimit.rounds}回合`);
                }

                // 施加受到伤害时陈到对其发动攻击
                let subskill = (attacker, damageInfo, skill) => {
                    // 需判处此伤害不是自己的【忠克猛烈】触发的,避免死循环
                    if (skill == this && attacker == self) return;
                    // 期间最多触发3次
                    if (self.countGet(makeSkillTag(self, this, "受伤效果计次")) >= 3) return;
                    self.countAdd(makeSkillTag(self, this, "受伤效果计次"));
                    self.Manger.Record.pushActionRecord(self, self, '执行来自', '的【忠克猛烈】效果');
                    target.beHurt(self, {
                        type: 1,
                        rate: 80,
                    }, this);

                }

                target.addHook("受伤时", "目标受伤时效果", subskill, this, self, 'debuff', false)
                // 陈到行动前 清除所有人的 【忠克猛烈】施加的 "受到伤害时陈到对其发动攻击" 的效果
                let clear = () => {
                    self.Manger.SortSpdHeros.forEach(e => {
                        e.clearHook("受伤时", makeSkillTag(self, this, "目标受伤时效果"));
                    });
                    self.countRest(makeSkillTag(self, this, "受伤效果计次"));
                }
                self.addHook("行动前", makeSkillTag(self, this, "清除"), clear, this, self, 'other');
                return true;
            }
        },
    },

    {
        id: 1012,
        name: "愈战愈勇",
        desc: "使自身进行攻击的伤害提高5.0%（1级）、8.3%（7级）或10.0%（10级），每回合开始时额外叠加一次，持续到战斗结束。",
        ...scaledEffect(5, 10, v => `攻击伤害提高${v}%，每回合开始时额外叠加一次，持续到战斗结束。`),
        level: "A",
        type: 4,
        target: 1,
        target_type: "self",
        limit: 0,
        rate: "--",
        study: true,
        callskill: function (self) {
            let manger = self.Manger;
            if (manger.Round == "-1") {
                const bonus = this.effectValue();
                self.Manger.Record.pushRecord(self, '的战法【愈战愈勇】生效');
                const state = self.addState('attackDamageAdd', bonus, -1, this, self);
                if (!state) return;
                let subskill = () => {
                    state.value = keepTwoDecimal(state.value + bonus);
                    self.Manger.Record.pushActionRecord(self, self, '的【愈战愈勇】使', '造成的攻击伤害提高' + self.State.attackDamageAdd.passive.value + '%');
                }

                self.addHook("回合开始时", "回合开始时添加攻击伤害提高", subskill, this, self);
            }
        }
    },

    {
        id: 1013, name: '始计',
        desc: '前4回合，自身行动前使我军大营下一次伤害提高10.0%至20.0%，使敌军兵力最多的单体下一次伤害降低15.0%至30.0%，均受谋略影响。自身受到攻击或策略攻击伤害后获得本回合洞察。',
        level: 'S', type: 1, target: 1, target_type: 'self', limit: 5, rate: '--', study: true,
        callskill(self) {
            if (self.blocksCommandEffect(this)) return;
            const manager = self.Manger;
            const allies = self.BattleCamp === 'blue' ? manager.BlueTeam.hero : manager.RedTeam.hero;
            const enemies = self.BattleCamp === 'blue' ? manager.RedTeam.hero : manager.BlueTeam.hero;
            const scale = 1 + ((this.battleLevel ?? 10) - 1) / 9;
            const bonus = clacSkillAdditionRate(10 * scale, 0.15, self.Attrs.int);
            const penalty = clacSkillAdditionRate(15 * scale, 0.25, self.Attrs.int);
            manager.Record.pushRecord(self, `发动【${this.name}】`);

            self.addHook('行动前', '始计施加增减伤', () => {
                if (manager.Round > 4) return;
                const camp = allies.find(ally => ally.Posname === '大营');
                const strongestEnemy = enemies.reduce((best, enemy) => enemy.Arms > (best?.Arms ?? 0) ? enemy : best, null);
                camp?.addNextDamageModifier(bonus, this, self);
                strongestEnemy?.addNextDamageModifier(-penalty, this, self);
            }, this, self, 'other', false);
            self.addHook('实际受伤后', '始计受伤洞察', (_damage, info) => {
                if (manager.Round > 4 || self.Arms <= 0 || ![1, 2].includes(info?.type)) return;
                self.grantInsight(this, manager.Round);
                manager.Record.pushRecord(self, `的【${this.name}】使自身进入洞察，持续本回合`, 1);
            }, this, self, 'other', false);
        }
    },

    {
        id: 1014,
        name: "浑水摸鱼",
        ready: true,
        desc: "基础发动率25.0%（1级）、31.7%（7级）、35.0%（10级）。准备1回合，使敌军群体陷入混乱，持续2回合。",
        describeEffect: () => '准备1回合，使敌军群体陷入混乱，持续2回合。',
        level: "S",
        type: 2,
        target: 2,
        target_type: "enemy",
        limit: 4,
        rate: 35,
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        study: true,
        callskill: function (self, currentRate) {
            // 准备型战法先创建子技能方法 然后提交在准备战法效果执行堆里
            if (getRandomBool(currentRate)) {
                let subskill = () => {
                    // 先获取目标
                    let targets = self.getTarget(this.limit, this.target);

                    targets.forEach(target => {
                        if (target.applyControl('confusion', 2, this, self)) {
                            self.Manger.Record.pushRecord(target, `陷入混乱2回合`, 1);
                        }
                    })
                }

                self.addReadySkill(this, 1, subskill);
                return true;
            }
        }
    },

    {
        id: 1015,
        name: "垒实迎击",
        desc: "受到普通攻击伤害时，有50.0%几率使自身恢复一定兵力（恢复率200.0%）；有50.0%几率移除自身由主动及追击战法带来的负面效果；使自身进入规避状态，有50.0%几率免疫下1次受到的伤害。同时当自身位于中军及前锋时，每回合开始时有50.0%几率援护友军全体，持续1回合",
        level: "S",
        type: 4,
        target: 1,
        target_type: "self",
        limit: 1,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            let subskill = (attacker, damageInfo, skill) => {
                if (damageInfo.type == 1 && (skill == null || damageInfo.isBasicAttack)) {
                    // 恢复一定兵力
                    if (getRandomBool(self.getRealSkillRate(50))) {
                        self.revocer(calcRecover(self, 200, 0, 2), self, this.name);
                    }

                    // 移除负面效果
                    if (getRandomBool(self.getRealSkillRate(50))) {
                        self.clearDebuff(this, self);
                    }

                    if (getRandomBool(self.getRealSkillRate(50))) {
                        if (self.Storage.jiuxiHuanglongEvades > 0) {
                            self.recordEffectConflict('规避', { skill: this, hero: self }, { skill: 1091 });
                            return;
                        }
                        self.Storage.evadeNextDamage = { skill: this, hero: self };
                        self.Manger.Record.pushRecord(self, `的【${this.name}】进入规避状态，可免疫下一次伤害`, 1);
                    }

                }
            }

            self.addHook("受伤时", "受伤时效果", subskill, this, self);
            if (!['中军', '前锋'].includes(self.Posname)) return;
            self.addHook('回合开始时', '援护友军', () => {
                const { Manger: manager } = self;
                if (manager.Round < 1 || self.Arms <= 0 || !getRandomBool(self.getRealSkillRate(50))) return;
                self.Storage.leishiGuard = { round: manager.Round, skill: this };
                manager.Record.pushRecord(self, `的【${this.name}】援护友军全体，持续1回合`, 1);
            }, this, self);
        }
    },

    {
        id: 1016,
        name: "金匮要略",
        desc: "战斗开始后前3回合，使我军全体受到的所有伤害降低20.4%（受谋略属性影响），同时使我军全体受到伤害时，有50.0%的几率能恢复一定兵力（恢复率80.0%，受谋略属性影响）",
        level: "S",
        type: 1,
        target: 3,
        target_type: "team",
        limit: 3,
        rate: "--",
        study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【金匮要略】')
            let team;
            if (self.BattleCamp == 'red') {
                team = commandRecipients(self.Manger.RedTeam.hero, this);
            } else {
                team = commandRecipients(self.Manger.BlueTeam.hero, this);
            }
            const levelScale = (1 + ((this.battleLevel ?? 10) - 1) / 9) / 2;
            const revocerRate = 80 * levelScale;
            let revocerRateAdd = 0.75;
            const damageSubRate = 20.4 * levelScale;
            let damageSubRateAdd = 0.13;
            let recover = calcRecover(self, revocerRate, revocerRateAdd, 1, self.Attrs.int);
            let damageReduction = clacSkillAdditionRate(damageSubRate, damageSubRateAdd, self.Attrs.int);


            team.forEach(e => {
                let subskill = () => {
                    if (self.Manger.Round <= 3 && getRandomBool(self.getRealSkillRate(50))) {
                        e.revocer(recover, self, '金匮要略');
                    }
                }
                e.addHook("受伤时", "急救", subskill, this, self);
                e.addHook("行动前", "移除急救", () => {
                    if (e.Manger.Round >= 4) {
                        e.clearHook("受伤时", makeSkillTag(self, this, "急救"))
                    }
                }, this, self);
                e.addState("beAttackDamageSub", damageReduction, 3, this, self)
                e.addState("beInteDamageSub", damageReduction, 3, this, self)
                self.Manger.Record.pushRecord(e, '的急救效果已施加', 1);
            });
        },
    },

    {
        id: 1017,
        name: "神兵天降",
        desc: "战斗开始后前3回合，使敌军群体受到攻击和策略攻击时的伤害提高30.0%（受谋略属性影响）",
        level: "S",
        type: 1,
        target: 2,
        target_type: "team",
        limit: 4,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【神兵天降】')
            let damageAddRate = 30;
            let damageAddRateAdd = 0.15;

            let enemy = effectTargets(self, 4, 2, 1, this);

            enemy.forEach(e => {
                let value = clacSkillAdditionRate(damageAddRate, damageAddRateAdd, self.Attrs.int);
                e.addState("beAttackDamageAdd", value, 3, this, self)
                e.addState("beInteDamageAdd", value, 3, this, self)
            });
        },
    },

    {
        id: 1018,
        name: "大赏三军",
        desc: "战斗开始后前3回合，使我军群体进行攻击和策略攻击时的伤害提高15.0%至30.0%（受谋略属性影响）",
        level: "S",
        type: 1,
        target: 2,
        target_type: "team",
        limit: 3,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【大赏三军】')
            const damageAddRate = 15 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            let damageAddRateAdd = 0.15;

            let team = effectTargets(self, 3, 2, 2, this);

            team.forEach(e => {
                let value = clacSkillAdditionRate(damageAddRate, damageAddRateAdd, self.Attrs.int);
                e.addState("attackDamageAdd", value, 3, this, self)
                e.addState("inteDamageAdd", value, 3, this, self)
            });
        },
    },
    {
        id: 1019,
        name: "无心恋战",
        desc: "战斗开始后前3回合，使距离4内2名敌军的攻击和策略伤害降低。基础降幅25.0%（7级）或30.0%（10级），受谋略影响。",
        level: "S",
        type: 1,
        target: 2,
        target_type: "enemy",
        limit: 4,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【无心恋战】')
            const damageSubRate = 15 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            let damageSubRateAdd = 0.15;

            let enemy = effectTargets(self, 4, 2, 1, this);

            enemy.forEach(e => {
                let value = clacSkillAdditionRate(damageSubRate, damageSubRateAdd, self.Attrs.int);
                e.addState("attackDamageSub", value, 3, this, self)
                e.addState("inteDamageSub", value, 3, this, self)
            });
        },
    },

    {
        id: 1020,
        name: "避其锋芒",
        desc: "战斗开始后前3回合，使我军群体受到攻击和策略攻击时的伤害降低30.0%（受谋略属性影响）",
        level: "S",
        type: 1,
        target: 2,
        target_type: "team",
        limit: 3,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【避其锋芒】')
            const damageSubRate = 15 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const damageSubRateAdd = 0.15;

            let team = effectTargets(self, 3, 2, 2, this);

            team.forEach(e => {
                let value = clacSkillAdditionRate(damageSubRate, damageSubRateAdd, self.Attrs.int);
                e.addState("beAttackDamageSub", value, 3, this, self)
                e.addState("beInteDamageSub", value, 3, this, self)
            });
        },
    },

    {
        id: 1051,
        name: "桃源问津",
        desc: "战斗开始后前3回合，使我军群体每回合各自有100.0%几率受到的前2次策略攻击伤害大幅降低；战斗开始后前3回合，使我军群体受到的攻击伤害降低40.2%（受谋略属性影响）",
        level: "S",
        type: 1,
        target: 2,
        target_type: "team",
        limit: 2,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const reduction = clacSkillAdditionRate(40.2, 0.15, self.Attrs.int);
            effectTargets(self, this.limit, this.target, 2, this).forEach(ally => {
                ally.addState("beAttackDamageSub", reduction, 3, this, self);
                ally.Storage.taoyuanStrategyReduction = { round: 0, remaining: 2 };
                self.Manger.Record.pushActionRecord(self, ally, `的【${this.name}】使`,
                    '前3回合每回合受到的前2次策略伤害大幅降低（-9999%）', 1);
            });
        },
    },

    {
        id: 1053,
        name: "了如指掌",
        desc: "移除敌军群体的有益效果，并使其无法恢复兵力，持续1回合。5级基础发动率29.4%，10级35.0%。",
        level: "C", type: 2, target: 2, target_type: "enemy", limit: 4, rate: 35, study: true,
        rateAtLevel: level => Math.round((25 + (level - 1) * 10 / 9) * 10) / 10,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.getTarget(this.limit, this.target).forEach(enemy => {
                enemy.clearActiveBuffs();
                if (applyNoRecover(enemy, self.Manger.Round + 1, self, this))
                    self.Manger.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, '无法恢复兵力，持续1回合', 1);
            });
            return true;
        }
    },

    {
        id: 1062,
        name: "众谋不懈",
        desc: "战斗中，每当自身试图发动主动及追击战法前，有40.0%的几率对距离5以内的敌军单体发动一次策略攻击（伤害率194.0%，受谋略属性影响）",
        level: "S", type: 1, target: 1, target_type: "enemy", limit: 5, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook("尝试发动战法前", "众谋不懈策略攻击", (sourceSkill) => {
                const rate = self.getRealSkillRate(40);
                const source = `【${sourceSkill.name}】`;
                if (!getRandomBool(rate)) {
                    self.Manger.Record.pushRecord(self, `因尝试发动${source}，判定【${this.name}】（${rate}%）：未触发`, 1);
                    return;
                }
                const target = self.getTarget(this.limit, this.target)[0];
                if (!target) {
                    self.Manger.Record.pushRecord(self, `因尝试发动${source}，判定【${this.name}】（${rate}%）：触发但无可攻击目标`, 1);
                    return;
                }
                self.Manger.Record.pushRecord(self, `因尝试发动${source}，判定【${this.name}】（${rate}%）：触发，对【${target.Name}】发动策略攻击`, 1);
                target.beHurt(self, {
                    type: 2,
                    rate: clacSkillAdditionRate(194, 1.925, self.Attrs.int)
                }, this);
            }, this, self);
        }
    },

    createDingzuoSkill(1063, '鼎足江东', 35, 75, 17),
    createDingzuoSkill(1131, '鼎足江东觉', 40, 95.8, 21.7, true),

    {
        id: 1137, name: '明其虚实',
        desc: '战斗中，使敌军全体的谋略降低3.0%（1级）、5.0%（7级）或6.0%（10级），每回合叠加一次；前2回合使有效距离内的敌军群体（2个目标）陷入犹豫，无法发动主动战法。',
        level: 'S', type: 1, target: 2, target_type: 'enemy', limit: 5, rate: '--', study: false, armies: [1],
        callskill(self) {
            const manager = self.Manger;
            const reductionRate = (3 + ((this.battleLevel ?? 10) - 1) * 3 / 9) / 100;
            manager.Record.pushRecord(self, `发动【${this.name}】`);
            const enemies = self.BattleCamp === 'blue' ? manager.RedTeam.hero : manager.BlueTeam.hero;
            for (const enemy of commandRecipients(enemies.filter(hero => hero.Arms > 0), this, self)) {
                if (!claimCommandIntReduction(self, enemy, this)) continue;
                let perRound;
                let lastRound = 0;
                enemy.addHook('速度排序前', '明其虚实逐回合降谋略', () => {
                    if (enemy.Arms <= 0 || lastRound >= manager.Round) return;
                    lastRound = manager.Round;
                    perRound ??= keepTwoDecimal(enemy.Attrs.int * reductionRate);
                    const reduction = Math.min(perRound, enemy.Attrs.int);
                    enemy.applyAttributeDelta('int', -reduction);
                    manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`,
                        `谋略降低${reduction}点（当前${enemy.Attrs.int}）`, 1);
                }, this, self, 'debuff', true, () => { delete enemy.Storage.commandIntReduction; });
            }
            for (const enemy of effectTargets(self, this.limit, this.target, 1, this)) {
                const hesitation = enemy.applyControl('activeLimit', 2, this, self);
                if (!hesitation) continue;
                manager.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `陷入犹豫${hesitation.rounds}回合`, 1);
            }
        }
    },

    {
        id: 1069,
        name: "健卒不殆",
        desc: "受到普通攻击后反击（7级伤害率33.3%，10级40%）。每次受到伤害时有50%基础概率使本次伤害降低（7级降低41.7%，10级50%，概率受自身士气影响）。",
        level: "A", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: true,
        callskill: function (self) {
            self.Storage.jianzuBudai = this;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，获得反击与受伤减伤效果`);
        }
    },
    {
        id: 1068,
        name: "不动如山",
        desc: "战斗中，自身所有属性提高50至100点，每次行动前移除自身所有有害效果",
        level: "A", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: false,
        callskill: function (self) {
            const bonus = levelValue(this.battleLevel, 50);
            self.applyAttributeIncrease(this, { atk: bonus, def: bonus, spd: bonus, des: bonus });
            self.applyAttributeIncrease(this, { int: bonus }, { origin: true });
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，攻击、防御、谋略、速度、攻城各提高${bonus}点`);
            self.Storage.budongrushan = this;
        }
    },
    {
        id: 1067,
        name: "衡轭",
        desc: "战斗中，我军仅由骑兵和步兵组成时，使我军骑兵谋略属性提高25至50点，步兵普通攻击伤害提高25%至50%",
        level: "B", type: 1, target: 3, target_type: "team", limit: 2, rate: "--", study: true,
        callskill: function (self) {
            const allies = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            if (!allies.every(ally => ally.BisicArm === 2 || ally.BisicArm === 3)) {
                self.Manger.Record.pushRecord(self, `的【${this.name}】未生效：我军包含弓兵`, 1);
                return;
            }
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const bonus = levelValue(this.battleLevel, 25);
            for (const ally of commandRecipients(allies, this)) {
                if (ally.BisicArm === 3) {
                    ally.applyAttributeIncrease(this, { int: bonus }, { origin: true });
                    self.Manger.Record.pushRecord(ally, `受【${this.name}】影响，谋略提高${bonus}（${ally.Attrs.int}）`, 1);
                } else {
                    ally.Storage.henge = bonus;
                    self.Manger.Record.pushRecord(ally, `受【${this.name}】影响，普通攻击伤害提高${bonus}%`, 1);
                }
            }
        }
    },
    {
        id: 1066,
        name: "除恶务尽",
        desc: "前三回合，我军全体处于怯战状态时受到的所有伤害降低30%；第四回合起，我军全体每回合有70%几率可以进行两次普通攻击，持续至战斗结束（概率受施加者士气影响）",
        level: "S", type: 1, target: 3, target_type: "team", limit: 5, rate: "--", study: true,
        callskill: function (self) {
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            for (const ally of allies) {
                ally.Storage.chuewujin = true;
                if (!applyDoubleAttackPreparation(ally, this)) continue;
                ally.addHook('行动前', '除恶务尽连击判定', () => {
                    if (self.Manger.Round < 4) return;
                    const rate = self.getRealSkillRate(70);
                    if (getRandomBool(rate)) {
                        if (ally.State.doubleAttack.rounds <= 0) {
                            ally.State.doubleAttack = { rounds: 1, from: { hero: self, skill: this } };
                        }
                        self.Manger.Record.pushRecord(ally, `的【${this.name}】连击判定（${rate}%）：成功`, 1);
                    } else {
                        self.Manger.Record.pushRecord(ally, `的【${this.name}】连击判定（${rate}%）：未触发`, 1);
                    }
                }, this, self);
            }
        }
    },
    {
        id: 1065,
        name: "心战为上",
        desc: "战斗中，我军全体每对敌军造成一次伤害，使目标士气降低5点，全队合计最多触发9次；我军全体造成攻击伤害后，按伤害值的一定比例恢复兵力（受马谡谋略影响）",
        level: "A", type: 1, target: 3, target_type: "team", limit: 5, rate: "--", study: false,
        callskill: function (self) {
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            // 截图中的回兵表：200谋略为73%，240为82%，330为100%。
            const recoveryRate = Math.max(0, 73 + Math.floor((self.Attrs.int - 200) / 5) + (self.Attrs.int >= 240 ? 1 : 0));
            let moraleTriggers = 0;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】，攻击伤害后恢复率${recoveryRate}%，降低士气最多触发9次`);
            for (const ally of allies) {
                ally.addHook('造成伤害后', '心战为上伤害效果', (attacker, target, info, sourceSkill, damage) => {
                    if (attacker !== ally || !damage || attacker.BattleCamp === target.BattleCamp) return;
                    if (moraleTriggers < 9 && !target.blocksCommandEffect(this, self)) {
                        moraleTriggers++;
                        target.Morale = Math.max(0, target.Morale - 5);
                        self.Manger.Record.pushActionRecord(attacker, target, `受【${this.name}】影响，使`, `士气降低5点（${moraleTriggers}/9，当前${target.Morale}）`, 1);
                    }
                    if (info.type === 1 && attacker.Arms > 0) {
                        attacker.revocer(Math.floor(damage * recoveryRate / 100), self, this.name);
                    }
                }, this, self);
            }
        }
    },
    {
        id: 1064,
        name: "久战熟谋",
        desc: "战斗中，使友军群体每造成一次策略伤害后，其策略伤害提高5.0%（受施加者谋略属性影响），最多叠加5次",
        level: "A", type: 1, target: 2, target_type: "friend", limit: 3, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            // 80谋略为5%/层；402谋略为13%/层。施加时锁定数值。
            const perLayer = clacSkillAdditionRate(5, 8 / 322, self.Attrs.int);
            effectTargets(self, this.limit, this.target, 3, this).forEach(ally => {
                // 指挥阶段即占用策略增伤，即使尚未叠层也与后续同类指挥效果冲突。
                const bonus = ally.addState('inteDamageAdd', 0, -1, this, self);
                if (!bonus) return;
                let layers = 0;
                ally.addHook('造成策略伤害后', '久战熟谋叠层', () => {
                    if (layers >= 5) return;
                    if (ally.getState('inteDamageAdd', this.type, true) !== bonus) return;
                    bonus.value = ++layers * perLayer;
                    self.Manger.Record.pushRecord(ally, `【${this.name}】已叠加${layers}/5层，策略伤害提高${bonus.value}%`, 1);
                }, this, self);
            });
        }
    },

    {
        id: 1052,
        name: "正始之变",
        desc: "有效距离：5；发动率：--；战斗开始后，敌军全体累计造成15次伤害后，下回合令敌军群体陷入犹豫状态，持续1回合；我军全体成功发动主动或追击战法后，必定再次发动（跳过准备），持续1回合。司马懿、司马师或司马昭发动时，犹豫生效后自身恢复一定兵力（恢复率300.0%）",
        level: "S", type: 1, target: 2, target_type: "enemy", limit: 5, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const enemies = self.BattleCamp === 'blue' ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero;
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            let hits = 0;
            let scheduledRound = null;
            let effectRound = null;
            for (const enemy of enemies) {
                if (enemy.blocksCommandEffect(this, self)) continue;
                enemy.addHook('造成伤害后', '正始之变累计伤害', (attacker, target, info, sourceSkill, damage) => {
                    if (scheduledRound !== null || !damage) return;
                    if (++hits >= 15) {
                        scheduledRound = self.Manger.Round + 1;
                        self.Manger.Record.pushRecord(self, `的【${this.name}】将在第${scheduledRound}回合生效`, 1);
                    }
                }, this, self);
            }
            self.addHook('回合开始时', '正始之变生效', () => {
                if (self.Manger.Round !== scheduledRound) return;
                effectRound = scheduledRound;
                let hesitationApplied = false;
                effectTargets(self, this.limit, this.target, 1, this).forEach(enemy => {
                    if (!enemy.applyControl('activeLimit', 1, this, self)) return;
                    hesitationApplied = true;
                    self.Manger.Record.pushActionRecord(self, enemy, `的【${this.name}】使`, `陷入犹豫${enemy.State.activeLimit.rounds}回合`, 1);
                });
                if (hesitationApplied && ['司马懿', '司马师', '司马昭'].includes(self.Name)) {
                    self.revocer(calcRecover(self, 300, 0, 2), self, this.name);
                }
            }, this, self);
            for (const ally of allies) {
                ally.addHook('战法成功发动后', '正始之变再次发动', (skill, target) => {
                    if (self.Manger.Round !== effectRound || ally.Storage.zhengshiRepeat || ally.Arms <= 0) return;
                    ally.Storage.zhengshiRepeat = true;
                    try {
                        self.Manger.Record.pushRecord(ally, `的【${skill.name}】受【${this.name}】影响再次发动`, 1);
                        if (skill.type === 3) skill.callskill(ally, target);
                        else ally.repeatActiveSkill(skill);
                    } finally {
                        ally.Storage.zhengshiRepeat = false;
                    }
                }, this, self);
            }
        },
    },

    {
        id: 1021,
        name: "白衣渡江",
        desc: "战斗前2回合使敌军群体（2人）无法普攻，第3回合对敌军全体发动一次无视规避的策略攻击。伤害在指挥阶段确定，结算时仅额外计算被动战法减伤。7级基础伤害率179.2%，10级215.0%，受谋略影响。",
        level: "S",
        type: 1,
        target: 3,
        target_type: "enemy",
        limit: 5,
        rate: "--",
        study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【白衣渡江】')

            for (const target of effectTargets(self, this.limit, 2, 1, this)) {
                prepareFirstActionControl(target, self, this, '行动时', 'attackLimit', 2);
            }
            const enemy = effectTargets(self, this.limit, this.target, 1, this);
            const skillLevel = this.battleLevel ?? 10;
            const base = Math.round(107.5 * (1 + (skillLevel - 1) / 9) * 10) / 10;
            const value = clacSkillAdditionRate(base, 2.25, self.Attrs.int, skillLevel === 10 ? Math.round : keepTwoDecimal);

            enemy.forEach(e => {
                const info = { type: 2, rate: value, ignoreEvasion: true, commandSnapshot: true, passiveReductionOnly: true };
                const damage = clacInteDamage(self, e, info, this);
                const tag = e.addHook('行动时', '策略攻击伤害', () => {
                    if (e.Manger.Round !== 3) return;
                    e.clearHook('行动时', tag);
                    e.beHurtByNum(self, info, this, damage, realDamage => {
                        self.Manger.Record.pushActionRecord(self, e, `的【${this.name}】使`, `损失了${realDamage}兵力(${e.Arms})`);
                    });
                    if (e.Arms > 0) self.Manger.Record.pushActionRecord(e, self, '的来自', '【白衣渡江】的策略攻击伤害效果消失了', 1);
                }, this, self, 'debuff');
                if (self.Manger.CollectRecords !== false) {
                    const total = info.damageModifiers.total;
                    self.Manger.Record.pushActionRecord(self, e, `的【${this.name}】已对`,
                        `施加第3回合策略攻击，伤害合计${total >= 0 ? '提高' : '降低'}${Math.abs(total)}%，预计伤害${damage}`, 1);
                }
            });
        },
    },

    {
        id: 1022,
        name: "威震河朔",
        desc: "对敌军群体发动一次攻击（伤害率120.0%→240.0%），使自身与友军单体主动战法伤害提升15.0%→30.0%（受攻击属性影响），持续2回合。此战法每发动一次，其发动率降低10.0%",
        level: "A",
        type: 2,
        target: 2,
        target_type: "enemy",
        limit: 5,
        rate: 80,
        study: false,
        callskill: function (self, currentRate = this.rate + (self.RATE_VAL[this.id]?.value ?? 0)) {
            let tag = makeSkillTag(self, this, "发动次数");
            if (getRandomBool(currentRate)) {
                self.Manger.Record.pushRecord(self, '发动【威震河朔】')
                self.countAdd(tag, 1);
                self.RATE_VAL[this.id] = {
                    value: -10 * self.countGet(tag),
                    rounds: -1
                }
                let enemy = self.getTarget(5, 2);
                const attackGroup = {};
                enemy.forEach(e => {
                    e.beHurt(self, {
                        attackGroup,
                        type: 1,
                        rate: levelValue(this.battleLevel, 120)
                    }, this);
                });
                const value = clacSkillAdditionRate(levelValue(this.battleLevel, 15), 0.125, self.Attrs.atk);
                self.addState("activeDamageAdd", value, 2, this, self);
                let targets = self.getTarget(5, 1, 3);
                if (targets.length > 0) {
                    targets[0].addState("activeDamageAdd", value, 2, this, self);
                }
                return true;
            }
        },
    },

    {
        id: 1023,
        name: "反计之策",
        desc: "前3回合使敌军群体的主动战法伤害大幅下降。首回合分别判定犹豫，7级基础概率83.3%，10级100.0%。",
        ...scaledEffect(50, 100, v => `前3回合使敌军群体主动战法伤害大幅下降，首回合分别判定犹豫，基础概率${v}%。`),
        level: "S",
        type: 1,
        target: 2,
        target_type: "enemy",
        limit: 4,
        rate: "--",
        study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, '发动【反计之策】')
            const enemy = effectTargets(self, this.limit, this.target, 1, this);
            const chance = this.effectValue();

            enemy.forEach(e => {
                prepareFirstActionControl(e, self, this, '行动开始时', 'activeLimit', 1, chance);
                e.addState("activeDamageSub", 9999, 3, this, self)
            });
        },
    },

    {
        id: 1024,
        name: "百战精兵",
        desc: "使自身攻击、防御、谋略和速度各提高23.1点（5级）、26.7点（7级）或32.0点（10级），持续整场战斗。",
        ...scaledEffect(16, 32, v => `自身攻击、防御、谋略和速度各提高${v}点，持续整场战斗。`),
        level: "B",
        type: 4,
        target: 1,
        target_type: "self",
        limit: 1,
        rate: "--",
        study: true,
        callskill: function (self) {
            const skillLevel = this.battleLevel ?? 10;
            const bonus = this.effectValue();
            const record = self.Manger.Record;
            record.pushRecord(self, `发动【${this.name}】（${skillLevel}级）`);
            self.applyAttributeIncrease(this, { atk: bonus, def: bonus, int: bonus, spd: bonus });
            for (const [attribute, label] of [['atk', '攻击'], ['def', '防御'], ['int', '谋略'], ['spd', '速度']]) {
                record.pushActionRecord(self, self, `【${this.name}】的效果使`, `的${label}属性提高了${bonus}(${self.Attrs[attribute]})`, 1);
            }
        },
    },

    {
        id: 1025, //ID
        name: "持刀从武", //名称
        desc: "自身每回合行动时，每次有50.0%概率对友军大营上次行动阶段造成伤害的目标发动一次攻击（伤害率120.0%），重复三次，每次目标独立判定。当该攻击目标未处于控制状态时，对同一目标的伤害率每次递减20.0%", //描述
        level: "A", //战法级别
        type: 4, //战法类型 1=指挥 2=主动 3=追击 4=被动
        target: 1, //目标数量
        target_type: "enemy", //作用目标
        limit: 5, //战法距离
        rate: "--", //战法发动率
        study: false, //战法是否可学习
        callskill: function (self) {
            //给友军大营添加造成伤害时记录目标
            let team = self.BattleCamp == "blue" ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            team[0].Storage[this.id] = {
                hero: [],
                clear: false
            };

            team[0].addHook("造成伤害后", "造成伤害后记录目标", (attacker, target) => {
                if (team[0].Storage[this.id].clear == true) {
                    team[0].Storage[this.id].clear = false;
                    team[0].Storage[this.id].hero = [];
                }
                let add = true;
                team[0].Storage[this.id].hero.forEach(e => {
                    if (e == target) {
                        debug?.('debug', "已有目标", target, `第${self.Manger.Round}回合`);
                        add = false;
                        return
                    }
                });
                if (add) {
                    debug?.('debug', "添加目标", target, `第${self.Manger.Round}回合`);
                    team[0].Storage[this.id].hero.push(target)
                }
            }, this, self);

            team[0].addHook("回合开始时", "设置清除标记", () => {
                team[0].Storage[this.id].clear = true;
            }, this, self);

            //周仓造成伤害
            let subskill = () => {
                let damageRate = 120;
                for (let index = 0; index < 3; index++) {
                    if (getRandomBool(self.getRealSkillRate(50))) {
                        if (team[0].Storage[this.id].hero.length > 0) {
                            let atkTarget = team[0].Storage[this.id].hero[Math.floor(random() * team[0].Storage[this.id].hero.length)];
                            debug?.('debug', team[0].Storage[this.id].hero, `第${self.Manger.Round}回合`);
                            self.Manger.Record.pushActionRecord(self, self, '执行来自', `的【${this.name}】效果`);
                            self.Manger.Record.pushRecord(self, `【${this.name}】当前伤害率${damageRate}%`)
                            atkTarget.beHurt(self, {
                                type: 1,
                                rate: damageRate
                            }, this);
                            //TODO 差一个暴走的控制判断
                            //如果目标不处于控制状态 伤害率降低20%
                            if (!atkTarget.isActiveLimit() && !atkTarget.isActiveLimit() && !atkTarget.isConfusion()) {
                                damageRate -= 20;
                            }
                        }
                    } else {
                        self.Manger.Record.pushRecord(self, `【${this.name}】的效果未生效`)
                    }
                }
            }

            self.addHook("行动时", "行动时概率造成伤害", subskill, this, self)
        },
    },

    {
        id: 1026, //ID
        name: "一骑当千", //名称
        ready: true,
        desc: "1回合准备，对敌军全体发动一次猛烈攻击（7级伤害率233.3%，10级280.0%）", //描述
        ...scaledEffect(140, 280, v => `准备1回合，对敌军全体发动一次攻击，伤害率${v}%。`),
        level: "S", //战法级别
        type: 2, //战法类型 1=指挥 2=主动 3=追击 4=被动
        target: 3, //目标数量
        target_type: "enemy", //作用目标
        limit: 5, //战法距离
        rate: 30, //战法发动率
        study: true, //战法是否可学习
        callskill: function (self, currentRate) {
            // 准备型战法先创建子技能方法 然后添加在准备战法效果执行堆里
            if (getRandomBool(currentRate)) {
                const rate = this.effectValue();
                let subskill = () => {
                    // 先获取目标
                    let targets = self.getTarget(this.limit, this.target);

                    const attackGroup = {};
                    targets.forEach(target => {
                        target.beHurt(self, {
                            attackGroup,
                            type: 1,
                            rate
                        }, this);
                    })
                }

                self.addReadySkill(this, 1, subskill);
                return true;
            }
        }
    },

    {
        id: 1027, //ID
        name: "三军之众", //名称
        ready: true,
        desc: "1回合准备，使我军单体恢复4次兵力，每次目标独立判定。基础恢复率为75.5%（1级）、125.8%（7级）或151.0%（10级），受谋略影响。", //描述
        ...scaledEffect(75.5, 151, v => `准备1回合，恢复我军单体兵力4次，每次独立选择目标。基础恢复率${v}%，受谋略影响。`),
        level: "S", //战法级别
        type: 2, //战法类型 1=指挥 2=主动 3=追击 4=被动
        target: 1, //目标数量
        target_type: "team", //作用目标
        limit: 3, //战法距离
        rate: 45, //战法发动率
        study: true, //战法是否可学习
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const recoveryRate = this.effectValue();
            return self.addReadySkill(this, 1, () => {
                for (let index = 0; index < 4; index++) {
                    for (const target of self.getRecoveryTargets(this.limit, this.target)) {
                        target.revocer(calcRecover(self, recoveryRate, 1.575, 2), self, this.name);
                    }
                }
            });
        }
    },

    {
        id: 1028, //ID
        name: "魏武之世", //名称
        desc: "在本场战斗中，使敌军全体攻击属性、防御属性、谋略属性、速度属性下降7.5%至15.0%（受谋略属性影响），并使我军全体攻击距离+1", //描述
        level: "S", //战法级别
        type: 1, //战法类型 1=指挥 2=主动 3=追击 4=被动
        target: 3, //目标数量
        target_type: "enemy", //作用目标
        limit: 5, //战法距离
        rate: "--", //战法发动率
        study: false, //战法是否可学习
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            let enemy = commandRecipients(self.BattleCamp == "blue" ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero, this, self);
            let friendly = commandRecipients(self.BattleCamp == "blue" ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            const base = 7.5 * (1 + ((this.battleLevel ?? 10) - 1) / 9);
            const subrate = clacSkillAdditionRate(base, 0.045, self.Attrs.int, keepTwoDecimal);
            const attrNames = { atk: '攻击', def: '防御', int: '谋略', spd: '速度' };

            enemy.forEach(e => {
                for (const key of ['atk', 'def', 'int', 'spd']) {
                    if (key === 'int' && !claimCommandIntReduction(self, e, this)) continue;
                    // 曹操当前谋略决定降幅，目标按等级与加点后的基础值扣减。
                    const subattr = keepTwoDecimal(e.BaseAttrs[key] * subrate / 100);
                    e.applyAttributeDelta(key, -subattr);
                    self.Manger.Record.pushRecord(e, `的${attrNames[key]}属性降低了${subrate}%(${subattr})(${e.Attrs[key]})`, 1);
                }
            });

            friendly.forEach(e => {
                e.Limit += 1;
                self.Manger.Record.pushRecord(e, `的攻击距离提高了1(${e.Limit})`, 1);
            });
        }
    },

    {
        id: 1029, //ID
        name: "火势风威", //名称
        ready: true,
        desc: "准备1回合，对敌军全体发动策略攻击（伤害率55.5%→111.0%）。若敌军任意单体处于燃烧状态，本次伤害率提升至84.5%→169.0%。随后使其下次受到伤害时额外引发一次燃烧（伤害率110.5%→221.0%）。以上伤害率均受谋略属性影响。", //描述
        level: "S", //战法级别
        type: 2, //战法类型 1=指挥 2=主动 3=追击 4=被动
        target: 3, //目标数量
        target_type: "enemy", //作用目标
        limit: 5, //战法距离
        rate: 45, //战法发动率
        study: false, //战法是否可学习
        callskill: function (self, currentRate) {
            // 准备型战法先创建子技能方法 然后添加在准备战法效果执行堆里
            const skillLevel = this.battleLevel ?? 10;
            const fireDamage = levelValue(skillLevel, 110.5);
            const round = skillLevel === 10 ? Math.round : keepTwoDecimal;

            if (getRandomBool(currentRate)) {
                let subskill = () => {
                    const targets = self.getTarget(this.limit, this.target);
                    // 结算前统一判定，避免首个目标受伤消耗燃烧后改变后续目标的倍率。
                    const enemyTeam = self.BattleCamp === 'blue' ? self.Manger.RedTeam : self.Manger.BlueTeam;
                    const burning = enemyTeam.hero.some(enemy => enemy.Arms > 0 && (
                        Object.entries(enemy.State.continuousDamage).some(([key, effect]) =>
                            /(?:燃烧|焚烧)$/.test(effect.kind ?? key) && effect.expiresRound >= self.Manger.Round) ||
                        Object.keys(enemy.HOOKS.ON_HURT).some(tag => tag.endsWith('受伤时燃烧'))
                    ));
                    const mainDamage = levelValue(skillLevel, burning ? 84.5 : 55.5);
                    const value = clacSkillAdditionRate(mainDamage, 0.95, self.Attrs.int, round);
                    const value2 = clacSkillAdditionRate(fireDamage, 2.45, self.Attrs.int, round);

                    const attackGroup = {};
                    targets.forEach(target => {
                        target.beHurt(self, {
                            attackGroup,
                            type: 2,
                            rate: value
                        }, this);
                    });
                    
                    targets.forEach(target => {
                        let damageInfo = {
                            type: 4,
                            rate: value2,
                            kind: '燃烧'
                        };
                        // 延迟燃烧走受伤钩子，需在记录伤害前补上通用持续伤害的特殊负面判定。
                        target.tryChengyuDebuff('special', self);
                        let damage = clacInte2Damage(self, target, damageInfo, this);
                        let tag = target.addHook("受伤时","受伤时燃烧",() => {
                            //需先清除执行堆或者判断该伤害不是自己触发的否则会死循环
                            target.clearHook("受伤时",tag);
                            target.beHurtByNum(self,damageInfo,this,damage,() => {
                                self.Manger.Record.pushActionRecord(target,self,`由于`,`【${this.name}】施加的燃烧效果损失了${damage}兵力(${target.Arms})`,1);
                            });
                        },this, self, "debuff");
                        self.Manger.Record.pushRecord(target,`的燃烧效果已施加`,1);
                        target.callHook('被施加持续伤害时',this,self,damage,damageInfo,"燃烧");
                    });
                }

                self.addReadySkill(this, 1, subskill);
                return true;
            }
        }
    },

    {
        id: 1030, //ID
        name: "衔命建功", //名称
        desc: "敌军全体每回合首次受到持续性伤害时，周瑜有50.0%几率对其发动一次策略攻击（伤害率140.0%，受谋略属性影响）；第3回合起，敌军武将陷入持续性伤害时，立即额外引发一次该持续性伤害", //描述
        level: "S", //战法级别
        type: 1, //战法类型 1=指挥 2=主动 3=追击 4=被动
        target: 3, //目标数量
        target_type: "enemy", //作用目标
        limit: 5, //战法距离
        rate: "--", //战法发动率
        study: false, //战法是否可学习
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            let enemy = commandRecipients(self.BattleCamp == "blue" ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero, this, self);
            let value = clacSkillAdditionRate(140, 0.8, self.Attrs.int);
            self.Storage[this.id] = {
                hero: {}
            };
            
            enemy.forEach(e => {
                //敌军武将陷入持续性伤害时，立即额外引发一次该持续性伤害
                e.addHook('被施加持续伤害时','立即额外引发一次该持续性伤害',(skill, hero, damage, damageInfo, damageName) => {
                    if(self.Manger.Round >= 3){
                        self.Manger.Record.pushRecord(e,`的${damageName}效果已被触发`,1);
                        e.beHurtByNum(self,damageInfo,this,damage,() => {
                            self.Manger.Record.pushActionRecord(e,hero,`由于`,`【${skill.name}】施加的${damageName}效果损失了${damage}兵力(${e.Arms})`,1);
                        });
                    }
                }, this, self, 'debuff');
                e.addHook('受伤时','受到持续性伤害时概率发动策略攻击',(attacker, damageInfo) => {
                    
                    if((damageInfo.type == 3 || damageInfo.type == 4) && self.Storage[this.id].hero[e.BattleCamp+e.Posname+e.Name] != true){
                        //必须在执行伤害前添加标记 否则会有问题
                        self.Storage[this.id].hero[e.BattleCamp+e.Posname+e.Name] = true;
                        self.Manger.Record.pushRecord(self,`的【${this.name}】当前生效几率为${self.getRealSkillRate(50)}%`,1)
                        if(getRandomBool(self.getRealSkillRate(50))){
                            self.Manger.Record.pushActionRecord(self, self, '执行来自', `的【${this.name}】效果`,1);
                            e.beHurt(self,{
                                type: 2,
                                rate: value
                            }, this);
                            // console.log('debug',damageInfo,self.Storage[this.id].hero,e.BattleCamp+e.Posname+e.Name,222);
                        }else{
                            self.Manger.Record.pushRecord(self,`的【${this.name}】效果没有生效`,1)
                        }
                    }
                },this,self,'debuff');
            });

            self.addHook("回合开始时", "清除标记", () => {
                self.Storage[this.id].hero = {};
            }, this, self);
        }
    },

    {
        id: 1031, //ID
        name: "胜兵求战", //名称
        desc: "自身主战法有40%至80%几率跳过1回合准备。友军发动主动战法后，下一次主动主战法首段有效伤害提高7.5%至15%，最多叠加3次。守军版本增益覆盖下一个主动战法的全部伤害段。",
        level: "B",
        type: 1,
        target: 1,
        target_type: "self",
        limit: 2,
        rate: "--",
        study: true,
        callskill: function (self) {
            if (self.blocksCommandEffect(this)) return;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('开始准备战法时', '胜兵求战跳过准备', skill => {
                if (skill.id !== self.Skill || skill.type !== 2) return;
                const rate = self.getRealSkillRate(levelValue(this.battleLevel, 40));
                const skip = getRandomBool(rate);
                self.Manger.Record.pushRecord(self,
                    `的【胜兵求战】判定（${rate}%）：${skip ? '主战法减少1回合准备' : '未生效'}`, 1);
                if (skip) self.READY_VAL[skill.id] = { skip: -1, from: this };
            }, this, self);

            if (!self.LandGuard && self.Skills[self.Skill]?.type !== 2) return;
            const bonus = levelValue(this.battleLevel, 7.5);
            self.Storage.shengbingPerStack = bonus;
            if (self.LandGuard) {
                // 准备完成或跳过准备后才结算，保留同一次发动的所有伤害段。
                self.addHook('战法成功发动后', '胜兵求战结算', skill => {
                    if (skill?.type !== 2 || !self.Storage.shengbingStacks) return;
                    self.Storage.shengbingStacks = 0;
                    self.Manger.Record.pushRecord(self, '的【胜兵求战】主动战法增伤已消耗', 1);
                }, this, self);
            }
            const allies = commandRecipients(self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero, this);
            for (const ally of allies) {
                if (ally === self) continue;
                ally.addHook('战法成功发动后', '胜兵求战增伤叠层', skill => {
                    if (skill?.type !== 2 || self.Arms <= 0) return;
                    const stacks = Math.min(3, (self.Storage.shengbingStacks || 0) + 1);
                    self.Storage.shengbingStacks = stacks;
                    const next = self.LandGuard ? '主动战法' : '主动主战法';
                    self.Manger.Record.pushRecord(self, `的【胜兵求战】下次${next}伤害提高${keepTwoDecimal(stacks * bonus)}%`, 1);
                }, this, self);
            }
        }
    },

    {
        id: 1032,
        name: "深谋远虑",
        desc: "使自身进行策略攻击的伤害提高5.5%至11.0%，每回合开始时额外叠加一次，持续至战斗结束。",
        ...scaledEffect(5.5, 11, v => `策略攻击伤害提高${v}%，每回合开始时额外叠加一次，持续到战斗结束。`),
        level: "A",
        type: 4,
        target: 1,
        target_type: "self",
        limit: 0,
        rate: "--",
        study: true,
        callskill: function (self) {
            const value = this.effectValue();
            if (self.Manger.Round == "-1") {
                self.Manger.Record.pushRecord(self, `的战法【${this.name}】生效`);
                self.addState("inteDamageAdd", value, -1, this, self, true)
                let subskill = () => {
                    self.addState("inteDamageAdd", value, -1, this, self, true)
                }

                self.addHook("回合开始时", "回合开始时添加策略伤害提高", subskill, this, self);
            }
        }
    },
    {
        id: 1033,
        name: "五兵之烈",
        desc: "对有效距离5内的2名敌军发动一次猛烈攻击（伤害率300.0%）。模拟时统一按弓宝物结算，有60%几率使本次战法目标数+1（受士气影响）。",
        level: "S",
        type: 2,
        target: 2,
        target_type: "enemy",
        limit: 5,
        rate: 35,
        study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;

            // 所有宝物及未装备时均按弓结算。
            const extraTargetRate = self.getRealSkillRate(60);
            const extra = getRandomBool(extraTargetRate);
            const targets = self.getTarget(this.limit, this.target + Number(extra));
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.Manger.Record.pushRecord(self,
                `的【${this.name}】额外目标当前生效几率为${extraTargetRate}%（${extra ? '成功' : '失败'}），本次目标数${targets.length}`, 1);
            const attackGroup = {};
            targets.forEach(target => {
                target.beHurt(self, { attackGroup, type: 1, rate: 300 }, this);
            });
            return true;
        }
    },
    {
        id: 1034,
        name: "妖术",
        ready: true,
        desc: "1回合准备，使敌军群体（随机2目标）陷入暴走，普通攻击及攻击战法无差别选择目标，持续2次实际行动。",
        describeEffect: () => '准备1回合，使2名敌军暴走，持续2次实际行动。',
        level: "S",
        type: 2,
        target: 2,
        target_type: "enemy",
        limit: 4,
        rate: 50,
        // 暂按1级30%、10级50%等差推算，待核对游戏内各级发动率。
        rateAtLevel: level => levelValue(level, 30, 50),
        study: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            const applyRage = () => {
                self.getTarget(this.limit, this.target).forEach(target => {
                    if (!target.applyControl('rage', 2, this, self)) return;
                    self.Manger.Record.pushRecord(target, '陷入暴走，持续2次行动', 1);
                });
            };
            return self.addReadySkill(this, 1, applyRage);
        }
    },
    {
        id: 1035,
        name: "驱虎吞狼",
        desc: "对敌军全体发动策略攻击（伤害率153.0%，受谋略属性影响），并使其无法恢复兵力，持续2回合",
        level: "S", type: 2, target: 3, target_type: "enemy", limit: 5, rate: 30, study: false,
        damageIntGrowth: 1.85, // rate 单位为百分数，每点有效谋略增加 1.85 个百分点。
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const enemies = self.BattleCamp == 'blue' ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero;
            const alreadyBlocked = enemies.some(e => e.Arms > 0 && e.State.noRecoverUntil > self.Manger.Round);
            const rate = 153 + (self.Attrs.int - 80) * this.damageIntGrowth;
            const attackGroup = {};
            enemies.filter(e => e.Arms > 0).forEach(e => {
                e.beHurt(self, { attackGroup, type: 2, rate }, this);
                if (applyNoRecover(e, self.Manger.Round + 2, self, this))
                    self.Manger.Record.pushRecord(e, '无法恢复兵力，持续2回合', 1);
            });
            if (alreadyBlocked) {
                const target = self.getTarget(this.limit, 1)[0];
                if (target?.applyControl('rage', 1, this, self)) {
                    self.Manger.Record.pushRecord(target, '陷入暴走，持续1次行动', 1);
                }
            }
            return true;
        }
    },
    {
        id: 1036,
        name: "迟智难酬",
        desc: "对敌军群体发动一次策略攻击（伤害率240.0%，受谋略属性影响），并使友军群体受到的下一次策略攻击伤害大幅度降低",
        level: "S", type: 2, target: 2, target_type: "enemy", limit: 5, rate: 35, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            self.getTarget(this.limit, this.target).forEach(e => {
                e.beHurt(self, { attackGroup, type: 2, rate: 240 }, this);
            });
            self.getTarget(this.limit, this.target, 2).forEach(e => {
                if (e.hasDamageConflict('beInteDamageSub', this, self)) return;
                e.State.nextInteDamageSub = { value: 9999, from: this, hero: self };
                self.Manger.Record.pushRecord(e, '受到的下一次策略攻击伤害降低9999%', 1);
            });
            return true;
        }
    },
    {
        id: 1037,
        name: "虎豹督军",
        desc: "首回合使距离3内的2至3名我军造成的攻击伤害提高25.0%至50.0%（以80点攻击为基准，每额外1点攻击提高0.2个百分点），以后每回合降低首回合增伤的1/8。",
        level: "A", type: 1, target: [2, 3], target_type: "team", limit: 3, rate: "--", study: false, armies: [3],
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const base = Math.round(25 * (1 + ((this.battleLevel ?? 10) - 1) / 9) * 10) / 10;
            const firstRoundBonus = keepTwoDecimal(base + (self.Attrs.atk - 80) * 0.2);
            const targetCount = getRandomInt(2, 3);
            effectTargets(self, this.limit, targetCount, 2, this).forEach(target => {
                const state = target.addState('attackDamageAdd', firstRoundBonus, -1, this, self);
                if (!state || state.from !== this || state.hero !== self) return;
                target.addHook('回合开始时', '虎豹督军增伤衰减', () => {
                    const round = self.Manger.Round;
                    if (round < 2 || round > 8 || target.State.attackDamageAdd.command !== state) return;
                    state.value = keepTwoDecimal(firstRoundBonus * (9 - round) / 8);
                    self.Manger.Record.pushRecord(target, `【虎豹督军】使造成攻击伤害提高${state.value}%`, 1);
                }, this, self);
            });
        }
    },
    {
        id: 1038,
        name: "盛气横凌",
        desc: "普通攻击后，对攻击目标再次发动猛攻（伤害率260.0%）。若目标士气高昂，则使其陷入混乱状态，持续1回合",
        level: "S", type: 3, target: 1, target_type: "enemy", limit: 0, rate: 50, study: false,
        callskill: function (self, target) {
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate: 260 }, this);
            if (target.Arms <= 0 || target.Morale < 100) return;
            if (!target.applyControl('confusion', 1, this, self)) return;
            self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入混乱1回合', 1);
        }
    },
    {
        id: 1039,
        name: "乘胜追击",
        desc: "普通攻击后，对攻击目标发动一次攻击（伤害率150.0%）；每次发动攻击后有60.0%基础概率再次攻击（伤害率100.0%，受士气影响），此基础概率每次降低20个百分点，战法结束后重置",
        level: "S", type: 3, target: 1, target_type: "enemy", limit: 0, rate: 35, study: true,
        callskill: function (self, target) {
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            target.beHurt(self, { type: 1, rate: 150 }, this);
            // 每次发动独立计算；追加攻击只对仍存活的原目标生效。
            for (let chance = 60; chance > 0 && target.Arms > 0; chance -= 20) {
                const actualChance = self.getRealSkillRate(chance);
                const moraleBonus = actualChance - chance;
                const success = getRandomBool(actualChance);
                self.Manger.Record.pushRecord(self, `的【${this.name}】追加攻击判定：基础${chance}%，士气修正${moraleBonus >= 0 ? '+' : ''}${moraleBonus}%，实际${actualChance}%：${success ? '成功' : '失败'}`, 1);
                if (!success) break;
                self.Manger.Record.pushRecord(self, `的【${this.name}】追加攻击发动`, 1);
                target.beHurt(self, { type: 1, rate: 100 }, this);
            }
        }
    },
    {
        id: 1040,
        name: "密谋定蜀",
        desc: "使距离5内最多2名敌军造成的攻击和策略伤害降低，并使其陷入恐慌、尝试发动追击时受到妖术诅咒，持续2回合。7级基础减伤25.0%，恐慌和妖术基础伤害率分别为119.2%和110.8%。每次发动后，使自身策略伤害提高（7级基础增幅4.2%），可叠加至战斗结束。以上数值均受谋略影响。",
        level: "S", type: 2, target: 2, target_type: "enemy", limit: 5, rate: 35, study: false,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const skillLevel = this.battleLevel ?? 10;
            const multiplier = 1 + (skillLevel - 1) / 9;
            const baseAtLevel = firstLevelBase => Math.round(firstLevelBase * multiplier * 10) / 10;
            const round = skillLevel === 10 ? Math.round : keepTwoDecimal;
            const reductionBase = baseAtLevel(15);
            const reduction = clacSkillAdditionRate(reductionBase, reductionBase / 120, self.Attrs.int, round);
            const panicRate = clacSkillAdditionRate(baseAtLevel(71.5), 1.125, self.Attrs.int, round);
            const curseRate = clacSkillAdditionRate(baseAtLevel(66.5), 1.225, self.Attrs.int, round);
            self.getTarget(this.limit, this.target).forEach(target => {
                target.addState('attackDamageSub', reduction, 2, this, self);
                target.addState('inteDamageSub', reduction, 2, this, self);
                target.applyContinuousDamage('恐慌', self, this, panicRate, 2);
                target.applyContinuousDamage('妖术', self, this, curseRate, 2, true);
            });
            const bonusBase = baseAtLevel(2.5);
            const bonus = clacSkillAdditionRate(bonusBase, bonusBase / 150, self.Attrs.int, round);
            self.addState('inteDamageAdd', bonus, -1, this, self, true);
            return true;
        }
    },
    {
        ...longSpearFormation, id: 1041, level: 'A', study: true,
        desc: "战斗开始后前3回合，使我军群体每回合都有75.0%的几率进入分兵状态，普通攻击后同时对附近的敌军造成伤害（伤害率60.0%）",
    },
    {
        id: 1042, name: "三军齐出",
        desc: "每回合行动时90.0%几率使自身进入分兵状态，普通攻击后同时对附近的敌军造成伤害（伤害率70.0%）",
        level: "A", type: 4, target: 1, target_type: "self", limit: 1, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('行动时', '三军齐出分兵', () => {
                if (getRandomBool(90)) self.applySplitAttack(70, 1, this, self);
            }, this, self);
        }
    },
    {
        id: 1043, name: "疾击其后",
        desc: "普通攻击后，随机对敌军单体再发动2次攻击（伤害率80.0%-140.0%），每次攻击的目标及伤害率独立判定",
        level: "S", type: 3, target: 1, target_type: "enemy", limit: 0, rate: 35, study: true, randomTargets: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】`);
            for (let i = 0; i < 2; i++) {
                if (self.Manger.Over || self.Arms <= 0) break;
                const target = self.getTarget(self.Limit, 1)[0];
                if (!target) break;
                target.beHurt(self, { type: 1, rate: getRandomInt(80, 140) }, this);
            }
        }
    },
    {
        id: 1044, name: "攻其不备",
        desc: "敌军群体每受到一次攻击伤害，受到的所有伤害提高5.8%至11.6%（受速度影响，以80速度为基准），最多叠加5次，持续至战斗结束。",
        level: "S", type: 1, target: 2, target_type: "enemy", limit: 5, rate: "--", study: true,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const perLayer = Math.max(0, keepTwoDecimal(levelValue(this.battleLevel, 5.8) + (self.Attrs.spd - 80) * 0.04));
            effectTargets(self, this.limit, this.target, 1, this).forEach(target => {
                let layers = 0;
                const tag = target.addHook('实际受伤后', '攻其不备叠层', (damage, damageInfo) => {
                    // 动摇在实际扣兵时叠层，挂上时的伤害快照不回算本层。
                    if (![1, 3].includes(damageInfo?.type) || damage <= 0 || target.Arms <= 0) return;
                    if (layers >= 5) {
                        self.Manger.Record.pushRecord(target, '的【攻其不备】受到攻击和策略攻击伤害提高效果已达到叠加次数上限', 1);
                        target.clearHook('实际受伤后', tag);
                        return;
                    }
                    const physical = target.addState('beAttackDamageAdd', perLayer, -1, this, self, true);
                    const strategy = target.addState('beInteDamageAdd', perLayer, -1, this, self, true);
                    if (physical || strategy) {
                        layers++;
                        self.Manger.Record.pushRecord(target, `【攻其不备】已叠加${layers}/5层，每层${perLayer}%`, 1);
                    }
                }, this, self, 'debuff');
            });
        }
    },
    {
        id: 1045, name: "落雷",
        desc: "对敌军单体发动策略攻击，基础伤害率106.9%（5级）、123.3%（7级）或148.0%（10级），受谋略影响，并使其陷入混乱1回合。",
        ...scaledEffect(74, 148, v => `对敌军单体发动策略攻击，基础伤害率${v}%（受谋略影响），并使其陷入混乱1回合。`),
        level: "A", type: 2, target: 1, target_type: "enemy", limit: 4, rate: 35, study: true,
        callskill: function (self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const target = self.getTarget(range, 1)[0];
            if (!target) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const skillLevel = this.damageLevel ?? this.battleLevel ?? 10;
            const baseAtLevel = 74 + (skillLevel - 1) * 74 / 9;
            const baseRate = skillLevel > 10 ? keepTwoDecimal(baseAtLevel) : this.effectValue(skillLevel);
            const growth = self.LandGuard?.landLevel === 4 ? baseRate / 150 : 1.35;
            const rate = clacSkillAdditionRate(baseRate, growth, self.Attrs.int,
                skillLevel === 10 ? Math.round : keepTwoDecimal);
            target.beHurt(self, { type: 2, rate }, this);
            if (target.Arms > 0 && target.applyControl('confusion', 1, this, self)) {
                self.Manger.Record.pushRecord(target, '陷入混乱，持续1回合', 1);
            }
            return true;
        }
    },
    {
        id: 1046, name: "落石",
        desc: "对敌军群体发动策略攻击（伤害率92.2%，受谋略属性影响），并使其防御属性降低5.2（受谋略属性影响），持续1回合",
        level: "B", type: 2, target: 2, target_type: "enemy", limit: 2, rate: 45, study: true,
        callskill: function (self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const targets = self.getTarget(range, 2);
            if (!targets.length) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const attackGroup = {};
            targets.forEach(target => {
                const damageRate = 92.2 * (1 + (self.Attrs.int - 80) / 150);
                target.beHurt(self, { attackGroup, type: 2, rate: damageRate }, this);
                if (target.Arms <= 0) return;
                if (target.luoshiDefense && !target.luoshiDefense.restored) {
                    target.Attrs.def += target.luoshiDefense.reduction;
                    target.luoshiDefense.restored = true;
                }
                const reduction = 5.2 * (1 + (self.Attrs.int - 80) / 150);
                target.applyAttributeDelta('def', -reduction, { exact: true });
                const expires = self.Manger.Round + 1;
                const effect = { reduction, restored: false };
                target.luoshiDefense = effect;
                const restore = () => {
                    if (effect.restored) return;
                    target.Attrs.def += reduction;
                    effect.restored = true;
                };
                const tag = target.addHook('回合开始时', '落石防御恢复', () => {
                    if (!effect.restored && self.Manger.Round >= expires) {
                        restore();
                        target.clearHook('回合开始时', tag);
                    }
                }, this, self, 'debuff', true, restore);
                self.Manger.Record.pushRecord(target, `防御降低${reduction}，持续1回合`, 1);
            });
            return true;
        }
    },
    {
        id: 1047, name: "绝水遏敌",
        ready: true,
        desc: "准备1回合，对距离4内随机2至3名敌军发动策略攻击，基础伤害率115.0%（1级）、191.7%（7级）或230.0%（10级），受谋略影响。使目标无法恢复兵力，持续1回合。",
        level: "A", type: 2, target: [2, 3], target_type: "enemy", limit: 4, rate: 50, study: true,
        callskill: function (self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const effect = () => {
                const level = this.battleLevel ?? 10;
                const baseRate = Math.round((115 + (level - 1) * 115 / 9) * 10) / 10;
                const rate = clacSkillAdditionRate(baseRate, 2.25, self.Attrs.int, level === 10 ? Math.round : keepTwoDecimal);
                const attackGroup = {};
                for (const target of self.getTarget(range, getRandomInt(...this.target))) {
                    if (self.Manger.Over || self.Arms <= 0) break;
                    target.beHurt(self, { attackGroup, type: 2, rate }, this);
                    if (target.Arms > 0) {
                        if (applyNoRecover(target, self.Manger.Round + 1, self, this))
                            self.Manger.Record.pushRecord(target, '无法恢复兵力，持续1回合', 1);
                    }
                }
            };
            if (forced) {
                self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
                effect();
                return true;
            }
            return self.addReadySkill(this, 1, effect);
        }
    },
    {
        id: 1048, name: "光武中兴",
        desc: "为我军兵力最低的单体恢复2次兵力（恢复率225.0%，受谋略属性影响），每次重新选目标并优先选择有伤兵的武将；每次实际恢复至少1兵力后独立判定30.0%几率额外随机发动落雷、落石、绝水遏敌之一；两次恢复后固定随机发动其中之一；同回合三种均发动后敌军全体士气降低20.0",
        level: "S", type: 2, target: 1, target_type: "team", limit: 5, rate: 45, study: false,
        causesStrategyDamage: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            if (self.guangwuRound !== self.Manger.Round) {
                self.guangwuRound = self.Manger.Round;
                self.guangwuUsed = new Set();
                self.guangwuMoraleApplied = false;
            }
            const cast = () => {
                const ids = [1045, 1046, 1047];
                const id = ids[getRandomInt(0, 2)];
                const skill = self.Skills[id] || __SKILLS__.find(item => item.id === id);
                if (!skill || !self.callSubSkill(this, skill, 5)) return;
                self.guangwuUsed.add(skill.id);
                if (self.guangwuUsed.size === 3 && !self.guangwuMoraleApplied) {
                    self.guangwuMoraleApplied = true;
                    const enemies = self.BattleCamp === 'blue' ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero;
                    enemies.filter(target => target.Arms > 0).forEach(target => {
                        target.Morale = Math.max(0, target.Morale - 20);
                        self.Manger.Record.pushRecord(target, '士气降低20', 1);
                    });
                }
            };
            for (let i = 0; i < 2; i++) {
                const target = self.getLowestRecoveryTarget(this.limit);
                if (!target) break;
                // 隐藏成长未测定；1.472 是待实现记录中基于单次回血观测的条件估计。
                const recovered = target.revocer(calcRecover(self, 225, 1.472, 2), self, this.name);
                // 只有实际恢复伤兵才算造成恢复效果。
                if (recovered >= 1 && getRandomBool(self.getRealSkillRate(clacSkillAdditionRate(30, 0.07, self.Attrs.int)))) cast();
            }
            // 固定的三选一在两次恢复及其额外判定之后结算。
            cast();
            return true;
        }
    },
    {
        id: 1049, name: "其徐如林",
        desc: "我军全体在正式回合施加的策略伤害生效时，对目标相邻敌军额外造成策略伤害。伤害率为原伤害率的15.0%，此比例每回合结束后提升5.0%，初始比例和每回合提升均受司马懿谋略影响，可叠加至战斗结束",
        level: "S", type: 1, target: 3, target_type: "team", limit: 5, rate: "--", study: false,
        initialIntGrowth: 0.075,
        roundIntGrowth: 0.025,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            const enemies = self.BattleCamp === 'blue' ? self.Manger.RedTeam.hero : self.Manger.BlueTeam.hero;
            // 指挥发动时分别锁定初始比例和每回合增量，单位为百分点。
            const extraInt = self.Attrs.int - 80;
            const initial = 15 + extraInt * this.initialIntGrowth;
            const perRound = 5 + extraInt * this.roundIntGrowth;
            commandRecipients(team, this).forEach(ally => ally.addHook('策略分兵', '其徐如林策略分兵', (attacker, target, damageInfo, sourceSkill) => {
                // 战前已施加、正式回合才结算的指挥伤害不触发株杀。
                if (self.Manger.Round < 1 || self.Arms <= 0 || damageInfo.commandSnapshot) return;
                const index = enemies.indexOf(target);
                if (index < 0) return;
                const ratio = (initial + (self.Manger.Round - 1) * perRound) / 100;
                const attackGroup = {};
                for (const neighbor of [enemies[index - 1], enemies[index + 1]]) {
                    if (!neighbor || neighbor.Arms <= 0 || self.Manger.Over || neighbor.blocksCommandEffect(this, self)) continue;
                    const sourceName = sourceSkill?.name || '策略伤害';
                    const sourceText = attacker === self
                        ? `【${sourceName}】`
                        : `【${attacker.Name}】的【${sourceName}】`;
                    self.Manger.Record.pushActionRecord(self, neighbor, `的【其徐如林】因${sourceText}命中【${target.Name}】对`, '造成策略分兵伤害');
                    neighbor.beHurt(attacker, { attackGroup, type: 2, rate: damageInfo.rate * ratio, isStrategySplash: true }, this);
                }
            }, this, self));
        }
    },
    {
        id: 1050, name: "锦车持节",
        desc: "每回合开始前有50.0%几率（受谋略属性影响）使敌军单体本回合造成所有伤害大幅降低，或进入暴走状态且攻击距离与主动战法距离-2；触发后于回合结束时恢复我军兵力最低单体（恢复率150.0%，受谋略属性影响）",
        level: "S", type: 1, target: 1, target_type: "enemy", limit: 5, rate: "--", study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            self.addHook('回合开始时', '锦车持节判定', () => {
                const effectRate = clacSkillAdditionRate(50, 0.25, self.Attrs.int);
                if (self.Manger.Round < 1 || !getRandomBool(self.getRealSkillRate(effectRate))) return;
                const target = self.getTarget(this.limit, 1)[0];
                if (!target) return;
                const round = self.Manger.Round;
                self.addHook('回合结束时', '锦车持节回合末恢复', () => {
                    if (self.Manger.Round !== round || self.Arms <= 0) return;
                    const ally = self.getLowestRecoveryTarget(this.limit);
                    if (ally) ally.revocer(calcRecover(self, 150, 1.472, 2), self, this.name);
                }, this, self);
                const reduceDamage = getRandomBool(50);
                if (target.blocksCommandEffect(this, self)) return;
                self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, '本回合陷入负面状态');
                if (reduceDamage) {
                    // 战法施加-9999%；伤害计算会把最终增伤乘子钳制到0.1。
                    const attack = target.addState('attackDamageSub', 9999, -1, this, self);
                    const strategy = target.addState('inteDamageSub', 9999, -1, this, self);
                    target.addHook('回合结束时', '锦车持节清除降伤', () => {
                        if (target.Manger.Round !== round) return;
                        if (attack && target.State.attackDamageSub.command === attack) target.delState('attackDamageSub', this);
                        if (strategy && target.State.inteDamageSub.command === strategy) target.delState('inteDamageSub', this);
                    }, this, self, 'debuff');
                } else {
                    const rage = target.applyControl('rage', 1, this, self);
                    const originalLimit = target.Limit;
                    target.Limit = Math.max(0, originalLimit - 2);
                    const skills = [];
                    for (const [id, skill] of Object.entries(target.Skills)) {
                        if (skill?.type !== 2) continue;
                        const reduced = { ...skill, limit: Math.max(0, skill.limit - 2) };
                        target.Skills[id] = reduced;
                        skills.push([id, skill, reduced]);
                    }
                    let restored = false;
                    const restore = () => {
                        if (restored) return;
                        restored = true;
                        target.Limit = originalLimit;
                        for (const [id, original, reduced] of skills) {
                            if (target.Skills[id] === reduced) target.Skills[id] = original;
                        }
                        if (rage && target.State.rage === rage) target.State.rage.rounds = 0;
                    };
                    target.addHook('回合结束时', '锦车持节恢复距离', () => {
                        if (target.Manger.Round !== round) return;
                        restore();
                    }, this, self, 'debuff', true, restore);
                }
            }, this, self);
        }
    },
    createHeneiSkill(1054, '河内世泽', 10),
    createHeneiSkill(1247, '河内世泽觉', 15, true),
    {
        id: 1103, name: '同仇敌忾',
        desc: '我军全体每次受到伤害后，其距离1以内的友军全体受到的伤害降低2%且造成所有伤害提高2%（受谋略影响），最多叠加8次，持续至战斗结束',
        level: 'S', type: 4, target: 3, target_type: 'friend', limit: 3, rate: 100, study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const team = self.BattleCamp === 'blue' ? self.Manger.BlueTeam.hero : self.Manger.RedTeam.hero;
            const perStack = Math.max(0, 2 + Math.floor((self.Attrs.int - 80) / 66.5));
            for (const ally of team) {
                ally.addHook('受伤时', '同仇敌忾受伤叠层', (_attacker, _info, _skill, damage) => {
                    if (damage <= 0) return;
                    for (const adjacent of team) {
                        if (adjacent === ally || adjacent.Arms <= 0 || Math.abs(adjacent.Index - ally.Index) !== 1) continue;
                        adjacent.Storage.rusuTongchou ||= [];
                        let effect = adjacent.Storage.rusuTongchou.find(entry => entry.source === self);
                        if (!effect) {
                            effect = { source: self, stacks: 0, perStack };
                            adjacent.Storage.rusuTongchou.push(effect);
                        }
                        if (effect.stacks >= 8) continue;
                        effect.stacks++;
                        self.Manger.Record.pushRecord(adjacent,
                            `的【同仇敌忾】叠加至${effect.stacks}/8层：受到伤害降低、造成所有伤害提高${effect.stacks * perStack}%`, 1);
                    }
                }, this, self, 'buff', false);
            }
            return true;
        }
    },
    {
        id: 1102, name: '火烧连营',
        desc: '准备1回合，使敌军全体围困1回合；随后对敌军单体发动3次火攻（伤害率50%，受谋略影响），每次独立选择目标，并使其受到的火攻与持续伤害提高5%，可叠加至战斗结束；最后使敌军全体燃烧1回合（伤害率120%，受谋略影响）。陆逊发动时改为恐慌',
        level: 'S', type: 2, target: 3, target_type: 'enemy', limit: 5, rate: 35, study: true, ready: true,
        callskill: function (self, currentRate) {
            if (!getRandomBool(currentRate)) return false;
            return self.addReadySkill(this, 1, () => {
                const enemies = self.getTarget(this.limit, 3);
                for (const enemy of enemies) {
                    if (!enemy.tryQiqinDefense?.('控制', self) && applyNoRecover(enemy, self.Manger.Round + 2, self, this)) {
                        self.Manger.Record.pushRecord(enemy, '受到【火烧连营】围困，持续1回合', 1);
                    }
                }
                const fireRate = clacSkillAdditionRate(50, 0.5, self.Attrs.int);
                const bonus = clacSkillAdditionRate(5, 0.05, self.Attrs.int);
                for (let hit = 0; hit < 3; hit++) {
                    const target = self.getTarget(this.limit, 1)[0];
                    if (!target || self.Manger.Over) break;
                    target.beHurt(self, { type: 2, rate: fireRate, kind: '火攻', huoshaolianying: true }, this);
                    target.Storage.huoshaoLianyingBonus = (target.Storage.huoshaoLianyingBonus || 0) + bonus;
                    self.Manger.Record.pushRecord(target, `受到火攻与持续伤害提高${bonus}%（累计${target.Storage.huoshaoLianyingBonus}%）`, 1);
                }
                const kind = [1013, 1042].includes(self.Id) ? '恐慌' : '燃烧';
                const curseRate = clacSkillAdditionRate(120, 1.2, self.Attrs.int);
                for (const enemy of enemies) {
                    if (enemy.Arms > 0) enemy.applyContinuousDamage(kind, self, this, curseRate, 1);
                }
            });
        }
    },
    {
        id: 1101, name: '疲兵沮意',
        desc: '每回合开始时，为我军随机2名武将各叠加2层避锐；受到伤害前消耗1层，使该次伤害降低10%（受谋略影响）。避锐生效后有50%几率使敌军单体燃烧1回合（伤害率150%，受谋略影响）；后续受到本战法燃烧的伤害率提高80%，可叠加至战斗结束',
        level: 'S', type: 1, target: 2, target_type: 'friend', limit: 5, rate: 100, study: false,
        callskill: function (self) {
            self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
            const grant = () => {
                const reduction = clacSkillAdditionRate(10, 0.1, self.Attrs.int);
                for (const ally of effectTargets(self, 5, 2, 2, this)) {
                    (ally.Storage.xpLuxunBirui ||= []).push({ source: self, skill: this, reduction });
                    (ally.Storage.xpLuxunBirui ||= []).push({ source: self, skill: this, reduction });
                    self.Manger.Record.pushRecord(ally, `获得【疲兵沮意】2层避锐（共${ally.Storage.xpLuxunBirui.length}层）`, 1);
                }
            };
            self.addHook('回合开始时', '疲兵沮意叠加避锐', grant, this, self);
            return true;
        }
    },
    {
        id: 1105, name: '世仇',
        desc: '普攻后有机会追击同一目标，造成受谋略影响的策略伤害，并使存活目标两回合不能恢复兵力。80 谋略时伤害率为 233%，每额外 10 点谋略提高 21 个百分点。',
        level: 'A', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 60, study: false,
        causesStrategyDamage: true,
        callskill: function (self, target) {
            if (!target || target.Arms <= 0) return;
            const rate = clacSkillAdditionRate(233, 2.1, self.Attrs.int);
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】（策略伤害率 ${rate}%）`);
            target.beHurt(self, { type: 2, rate }, this);
            if (target.Arms > 0 && !target.tryQiqinDefense('控制', self) &&
                applyNoRecover(target, self.Manger.Round + 2, self, this)) {
                self.Manger.Record.pushRecord(target, '陷入围困，2 回合内无法恢复兵力', 1);
            }
        }
    },
    {
        id: 1106, name: '文伐',
        desc: '普攻后有机会对同一目标造成策略伤害。随后目标受到的下一次直接策略攻击在增减伤区加 20 个百分点。80 谋略时伤害率为 228%，每额外 10 点谋略提高 21 个百分点。',
        level: 'B', type: 3, target: 1, target_type: 'enemy', limit: 0, rate: 40, study: true,
        causesStrategyDamage: true,
        callskill: function (self, target) {
            if (!target || target.Arms <= 0) return;
            const rate = clacSkillAdditionRate(228, 2.1, self.Attrs.int);
            self.Manger.Record.pushRecord(self, `的攻击发动【${this.name}】（策略伤害率 ${rate}%）`);
            target.beHurt(self, { type: 2, rate }, this);
            if (target.Arms > 0) {
                target.State.wenfaSource = self;
                self.Manger.Record.pushRecord(target, '的【文伐】使下一次受到的策略攻击伤害提高20%', 1);
            }
        }
    },
    ...STRATEGY_ACTIVE_SKILLS.map(config => ({
        id: config.id, name: config.name,
        desc: config.desc,
        level: config.level ?? 'A', type: 2, target: config.targets, target_type: 'enemy', causesStrategyDamage: true,
        limit: config.limit ?? (config.name === '伐谋' || config.name === '溃堤' ? 3 : config.name === '毒泉' ? 5 : 4),
        rate: config.rate, study: config.study ?? true, ready: !!config.ready,
        ...(config.armies && { armies: config.armies }),
        describeEffect() {
            const level = this.battleLevel ?? 10;
            const targets = Array.isArray(this.target) ? this.target.join('至') : this.target;
            const prefix = (this.ready ? '准备1回合，' : '') + `对${targets}名敌军`;
            const base = strategyBaseAtLevel(config, level);
            if (config.effect === 'panic') {
                const extra = config.strategyVulnerability
                    ? `，受到的策略伤害提高${levelValue(level, config.strategyVulnerability)}%` : '';
                return `${prefix}施加恐慌2回合，每回合基础伤害率${base}%${extra}，受谋略影响。`;
            }
            let result = `${prefix}发动策略攻击，基础伤害率${base}%，受谋略影响。`;
            if (config.effect === 'rage') result += '使目标暴走1回合。';
            if (config.effect === 'burn') result += '使目标燃烧1回合，伤害率相同。';
            if (config.effect === 'attackDown' || config.effect === 'attackIntelDown') {
                const label = config.effect === 'attackDown' ? '攻击' : '攻击和谋略各';
                result += `使目标${label}降低${keepTwoDecimal(strategyReductionAtLevel(config.effect, level))}点（受谋略影响），持续2回合。`;
            }
            return result;
        },
        callskill: function (self, currentRate, forced = false, range = this.limit) {
            if (!forced && !getRandomBool(currentRate)) return false;
            const execute = () => {
                const count = Array.isArray(this.target) ? getRandomInt(...this.target) : this.target;
                const targets = self.getTarget(range, count);
                const skillLevel = this.battleLevel ?? 10;
                const damageLevel = this.damageLevel ?? skillLevel;
                const baseAtLevel = strategyBaseAtLevel(config, damageLevel);
                const damageRate = baseAtLevel === config.base
                    ? clacSkillAdditionRate(config.base, config.grow, self.Attrs.int, config.roundDamage)
                    : clacSkillAdditionRate(baseAtLevel, config.fixedGrowth ? config.grow : config.grow * baseAtLevel / config.base,
                        self.Attrs.int, keepTwoDecimal);
                const attackGroup = {};
                for (const target of targets) {
                    if (config.effect !== 'panic') target.beHurt(self, { attackGroup, type: 2, rate: damageRate }, this);
                    if (target.Arms <= 0) continue;
                    if (config.effect === 'rage') {
                        if (target.applyControl('rage', 1, this, self)) {
                            self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`, '陷入暴走，持续1回合', 1);
                        }
                    } else if (config.effect === 'attackDown' || config.effect === 'attackIntelDown') {
                        const base = strategyReductionAtLevel(config.effect, skillLevel);
                        const round = skillLevel < 10 ? keepTwoDecimal : Math.round;
                        const reduction = clacSkillAdditionRate(base, base / 150, self.Attrs.int, round);
                        reduceAttributesTemporarily(target, self, this,
                            config.effect === 'attackDown' ? { atk: reduction } : { atk: reduction, int: reduction }, 2);
                        const attributeLabel = config.effect === 'attackDown' ? '攻击' : '攻击和谋略各';
                        self.Manger.Record.pushActionRecord(self, target, `的【${this.name}】使`,
                            `${attributeLabel}降低${reduction}点，持续2回合`, 1);
                    } else if (config.effect === 'burn') {
                        target.applyContinuousDamage('燃烧', self, this, damageRate, 1);
                    } else if (config.effect === 'panic') {
                        target.applyContinuousDamage('恐慌', self, this, damageRate, 2);
                        if (config.strategyVulnerability) {
                            const base = levelValue(skillLevel, config.strategyVulnerability);
                            const bonus = clacSkillAdditionRate(base, base / 150, self.Attrs.int, keepTwoDecimal);
                            target.addState('beInteDamageAdd', bonus, 2, this, self);
                        }
                    }
                }
            };
            if (forced || !config.ready) {
                self.Manger.Record.pushRecord(self, `发动【${this.name}】`);
                execute();
                return true;
            }
            return self.addReadySkill(this, 1, execute);
        }
    }))
]

// 可觉醒战法的两种版本由同一工厂创建，普通版也显式带有 awakened: false。
const awakenableIds = new Set(__SKILLS__.filter(skill => typeof skill.awakened === 'boolean').map(skill => skill.id));
export const conflictsWithAwakening = (first, second) =>
    awakenableIds.has(Number(first)) && awakenableIds.has(Number(second));
export const hasAwakeningConflict = build =>
    build.heros.some(hero => conflictsWithAwakening(...(hero.equipskill ?? [])));
