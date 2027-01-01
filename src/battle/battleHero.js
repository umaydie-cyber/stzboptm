import { random, debug } from './runtime';
import { appendCommandReductions, availableReduction, damageReductionSource, reductionApplies } from './damageReduction';
/**
 * 战斗时的武将对象
 */

import { __HEROS__ } from "./heros";
import { peachGardenTitle } from './teamTitles';
import { treasureSpecs, hasTreasureForge } from './treasures';
import { attackRange } from './armys';
import { __SKILLS__ } from "./skills"
import { infantryTypesForHero, RATTAN_INFANTRY, WHITE_CLOAK_INFANTRY, ZHONGYUAN_INFANTRY } from './infantryTypes';
import { cavalryTypesForHero, ELEPHANT_CAVALRY, FULONG_CAVALRY } from './cavalryTypes';
import { HERO_TRAITS, heroAttributesAtLevel, isHeroTrait, resolveLandGuardSkills } from '../heroPool';
import { getEquippedSkillLevel, skillForBattle, supportsEquippedSkillLevel } from './equippedSkillLevels';
import { keepTwoDecimal, makeSkillTag, roundEightNine } from "../uilts"
import { clacAttackDamage, getRandomBool, clacInteDamage, clacInte2Damage, getDamageAddition, calcRecover, clacSkillAdditionRate, moraleRateModifier, LARGE_DAMAGE_REDUCTION } from "./battleCalcFunc"

// Static definitions only. Lazy initialization handles the skills / hero import cycle.
let heroIndex, skillIndex;
const indexById = items => Object.fromEntries(items.map(item => [item.id, item]));

const LOUYING_CHUANYING = { id: 'louying-chuanying', name: '镂影·穿影', type: 4 };
const CONTROL_NAMES = { confusion: '混乱', rage: '暴走', attackLimit: '怯战', activeLimit: '犹豫' };
const INSIGHT_CONTROL_STATES = ['confusion', 'activeLimit', 'attackLimit', 'rage', 'taunt'];
const ACTIVE_CLEANSE_TYPES = [2, 3];
const NEXT_DAMAGE_ADD = ['attackDamageAdd', 'inteDamageAdd'];
const NEXT_DAMAGE_SUB = ['attackDamageSub', 'inteDamageSub'];
const NEXT_DAMAGE_STATES = [...NEXT_DAMAGE_ADD, ...NEXT_DAMAGE_SUB];
const controlSourceType = from => from?.skill?.type ?? from?.hero?.Skills?.[from.skill]?.type ??
    skillIndex?.[from?.skill]?.type;
export function pickRandomTargets(candidates, count) {
    if (candidates.length >= count) {
        const available = candidates.slice();
        const selected = [];
        while (selected.length < count) {
            const index = Math.floor(random() * available.length);
            selected.push(available.splice(index, 1)[0]);
        }
        return selected;
    }
    return candidates;
}

function isAttackClassSkill(skill) {
    if (![2, 3].includes(skill?.type)) return false;
    if (skill.causesAttackDamage != null) return skill.causesAttackDamage;
    if (skill.causesStrategyDamage) return false;
    const description = (skill.desc || '').replaceAll('策略攻击', '策略伤害');
    return /(?:发动|造成).{0,12}攻击|攻击伤害|猛攻/.test(description);
}

export class BattleHero {
    /*
        args: 
            config: 武将配置 
            example: {
                id: 1001,//武将Id
                level: 40,//武将等级
                extraAttrsAlloc: {//属性分配
                        atk: 40,
                        def: 0,
                        int: 0,
                        spd: 0,
                }
            }

    */
    constructor(config, battlecamp, Manger, morale) {

        this.HOOKS = {
            ON_HURT: {}, //受击时执行堆
            AFTER_HURT: {},
            BEFORE_ATTRIBUTE: {},
            AFTER_RECOVERY: {},
            BEFORE_BASEATK: {}, //普通攻击前执行堆
            AFTER_BASEATK: {}, //普通攻击后执行堆
            ACTION_START: {}, // 本人行动开始，先于燃烧等持续伤害结算
            ON_ACTION: {}, //行动时
            ACTION_CLEANUP: {}, // 先清理持续到本次行动的效果，再执行行动前战法
            BEFORE_ACTION: {}, //行动前
            BEFORE_ROUND_RESOLUTION: {},
            ROUND_START: {}, //回合开始时
            ROUND_END: {}, //回合结束时
            BEFORE_ROUND_SORT: {}, //回合速度排序前
            BEFORE_ATK: {}, //攻击前
            AFTER_ATK: {}, //攻击后
            ON_DAMAGE: {}, //造成伤害时
            AFTER_DAMAGE: {}, //造成伤害后
            AFTER_STRATEGY_DAMAGE: {},
            STRATEGY_SPLASH: {},
            START_READY_SKILL: {},//开始准备战法时
            BEFORE_SKILL_ATTEMPT: {}, //尝试发动主动或追击战法前
            AFTER_SKILL_ACTIVATED: {}, //主动或追击战法成功发动后
            AFTER_ACTIVE_REPEAT: {}, //主动战法再次发动后，不递归触发再次发动
            AFTER_MAIN_ACTIVE_ACTIVATED: {},
            ADD_CONTINUOUS_DAMAGE:{} //被施加持续伤害时
        }

        //准备中的战法
        this.IN_READY_SKILL = []

        //计数器
        this.Counter = {};
        //存储
        this.Storage = {};
        //发动率增减效果
        this.RATE_VAL = {};
        //准备战法回合增减
        this.READY_VAL = {};
        //属性增减
        this.ATTR_CALC = {
            system: [] //不会冲突的 来自四大营或者兵种特性等待
        };

        //一些效果已执行的标记
        this.StateFlag = {
            confusion: false,
            attackLimit: false,
            rage: false,
            taunt: false
        }
        //战斗时状态
        this.State = {
            attackNum: 0,//已攻击次数

            // rage: [],//暴走 无差别攻击
            // attackLimit:[],//怯战 无法普攻
            // skillLimit:[],//犹豫 无法发动主动战法
            // attackHurtRate:[],//受到的攻击伤害加减百分比
            // skillHurtRate:[],//受到的谋略伤害加成
            // attackdamageRate:[],//造成的攻击伤害加成
            // skilldamageRate:[],//造成的谋略伤害加成

            // 先手
            firstAction: {
                rounds: 0,
                from: {
                    hero: null,
                    skill: 0
                }
            },

            // 连击 任意类型不叠加
            doubleAttack: {
                rounds: 0,
                from: {
                    hero: null,
                    skill: 0
                }
            },

            // 混乱 任意类型不叠加
            confusion: {
                rounds: 0,
                from: {
                    hero: null,
                    skill: 0
                }
            },

            rage: {
                rounds: 0,
                from: { hero: null, skill: 0 }
            },

            taunt: {
                rounds: 0,
                from: { hero: null, skill: 0 }
            },

            continuousDamage: {},
            splitAttack: null,

            // 犹豫 任意类型不叠加
            activeLimit: {
                rounds: 0,
                from: {
                    hero: null,
                    skill: 0
                }
            },

            // 怯战 任意类型不叠加
            attackLimit: {
                rounds: 0,
                from: {
                    hero: null,
                    skill: 0
                }
            },

            // 造成的攻击伤害加成
            attackDamageAdd: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 造成的策略伤害加成
            inteDamageAdd: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 造成的攻击伤害减少
            attackDamageSub: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 造成的策略伤害减少
            inteDamageSub: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 受到的攻击伤害加成
            beAttackDamageAdd: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 受到的策略伤害加成
            beInteDamageAdd: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 受到的攻击伤害减少
            beAttackDamageSub: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 受到的策略伤害减少
            beInteDamageSub: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 造成的主动战法伤害加成
            activeDamageAdd: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            activePursuitDamageAdd: {},

            // 造成的主动战法伤害减少
            activeDamageSub: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            pursuitDamageSub: {},
            allDamageSub: {},

            // 受到的主动战法伤害加成
            beActiveDamageAdd: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

            // 受到的主动战法伤害减少
            beActiveDamageSub: {
                passive: null,
                command: null,
                active: null,
                passive: null
            },

        },

        this.Manger = Manger;
        this.BattleCamp = battlecamp;
        this.Morale = morale;
        this.Treasure = Object.hasOwn(treasureSpecs, config.treasure?.id) ? config.treasure : null;
        // 统一拦截直接赋值的混乱、暴走、怯战与犹豫状态。
        this.State = new Proxy(this.State, {
            set: (states, name, value) => {
                // 在免疫判定、宝物延长和消耗次数等副作用之前拒绝重复控制。
                if (CONTROL_NAMES[name] && value?.rounds > 0 && states[name]?.rounds > 0) {
                    this.recordEffectConflict(CONTROL_NAMES[name], value.from, states[name].from);
                    return true;
                }
                if ((this.CommandImmune || this.EnemyCommandImmune) && value?.rounds > 0) {
                    const from = value.from;
                    const skill = typeof from?.skill === 'object' ? from.skill : from?.hero?.Skills?.[from.skill];
                    if (this.blocksCommandEffect(skill, from?.hero)) return true;
                }
                if (name === 'attackLimit' && value?.rounds > 0 &&
                    this.Manger.Round <= this.Storage.danqiAttackLimitImmuneUntil) {
                    this.Manger.Record.pushRecord(this, '的【单骑救主】免疫怯战', 1);
                    return true;
                }
                if (name === 'attackLimit' && value?.rounds > 0 && this.Manger.Round < this.Storage.weiwuZhize?.endRound) {
                    this.Manger.Record.pushRecord(this, '的【魏武之泽】免疫怯战', 1);
                    return true;
                }
                const insight = this.Storage.insight;
                if (insight && this.Manger.Round <= insight.untilRound && value?.rounds > 0 &&
                    INSIGHT_CONTROL_STATES.includes(name)) {
                    this.Manger.Record.pushRecord(this, `的【${insight.skill.name}】洞察免疫控制`, 1);
                    return true;
                }
                if (['confusion', 'rage', 'attackLimit', 'activeLimit', 'taunt'].includes(name) && value?.rounds > 0 &&
                    this.tryChengyuDebuff('defense', value.from?.hero)) return true;
                if (['confusion', 'rage', 'attackLimit', 'taunt'].includes(name) && value?.rounds > 0 &&
                    this.Storage.xiaoxiongInsightRound === this.Manger.Round) {
                    this.Manger.Record.pushRecord(this, '的【枭雄】洞察免疫控制', 1);
                    return true;
                }
                if (name === 'attackLimit' && value?.rounds > 0 &&
                    this.Storage.weizhenJiangzuoImmuneRound === this.Manger.Round) {
                    this.Manger.Record.pushRecord(this, '的【威震江左】免疫怯战', 1);
                    return true;
                }
                if (name === 'attackLimit' && value?.rounds > 0 &&
                    this.Storage.jizhanAttackLimitImmuneRound === this.Manger.Round) {
                    this.Manger.Record.pushRecord(this, '的【疾战】免疫怯战', 1);
                    return true;
                }
                if (['confusion', 'rage', 'attackLimit', 'activeLimit', 'taunt'].includes(name) && value?.rounds > 0 &&
                    this.Storage.strategyCampInsight && this.Manger.Round <= 1) {
                    this.Manger.Record.pushRecord(this, `的【军机营】洞察免疫控制（${CONTROL_NAMES[name] ?? '挑衅'}）`, 1);
                    return true;
                }
                if (['confusion', 'rage', 'attackLimit', 'activeLimit', 'taunt'].includes(name) && value?.rounds > 0 &&
                    ['fenran', 'louying', 'taie', 'dajiang', 'renfeng', 'bolang', 'bieming'].includes(this.Treasure?.id) && this.Treasure.forge === 'qingyi' &&
                    this.Manger.Round >= 5 && this.Manger.Round <= this.Treasure.forgeValue) {
                    this.Manger.Record.pushRecord(this, `的【${{ louying: '镂影', taie: '泰阿', dajiang: '大将', renfeng: '仁风', bolang: '博浪', bieming: '别鸣' }[this.Treasure.id] || '奋髯'}·清毅】洞察免疫控制`, 1);
                    return true;
                }
                if (['confusion', 'rage'].includes(name) && value?.rounds > 0 &&
                    ['yuanrong', 'shanjun', 'shenfeng', 'xiuni', 'longlin', 'shaofu', 'qi', 'qulu', 'zhengjiaoqiang'].includes(this.Treasure?.id) && this.Treasure.forge === 'jianyi' &&
                    this.Manger.Round >= 1 && this.Manger.Round <= this.Treasure.forgeValue) {
                    this.Manger.Record.pushRecord(this, `的【${{ yuanrong: '元戎', shanjun: '山君', shenfeng: '神锋', xiuni: '貅猊', longlin: '龙鳞', shaofu: '少府', qi: '戚', qulu: '屈卢', zhengjiaoqiang: '狰角枪' }[this.Treasure.id]}·坚毅】免疫${name === 'confusion' ? '混乱' : '暴走'}`, 1);
                    return true;
                }
                if (['confusion', 'rage', 'attackLimit', 'activeLimit', 'taunt'].includes(name) &&
                    value?.rounds > 0 && value.from?.hero?.BattleCamp !== undefined &&
                    this.tryQiqinDefense('控制', value.from.hero)) return true;
                if (['confusion', 'rage', 'attackLimit', 'activeLimit'].includes(name) && value?.rounds > 0) {
                    const source = value.from?.hero;
                    const sourceSkillId = value.from?.skill?.id ?? value.from?.skill;
                    const sourceSkill = source?.Skills?.[sourceSkillId];
                    if (source?.Treasure?.id === 'longlin' && sourceSkillId === source.Skill && sourceSkill?.type === 3) {
                        value.rounds += 1;
                        source.Manger.Record.pushRecord(source, `的【龙鳞·慎心】使主战法施加的控制效果额外持续1回合（共${value.rounds}回合）`, 1);
                    }
                    if (hasTreasureForge(source?.Treasure, 'huoyan') &&
                        source.Manger.Round >= 1 && sourceSkillId === source.Skill &&
                        (source.Storage.qianjunHuoyanCount || 0) < source.Treasure.forgeValue) {
                        source.Storage.qianjunHuoyanCount = (source.Storage.qianjunHuoyanCount || 0) + 1;
                        value.rounds += 1;
                        source.Manger.Record.pushRecord(source, `的【${treasureSpecs[source.Treasure.id].name}·惑言】第${source.Storage.qianjunHuoyanCount}个主战法控制效果额外持续1回合（共${value.rounds}回合）`, 1);
                    }
                }
                if (name === 'activeLimit' && value?.rounds > 0) {
                    const source = value.from?.hero;
                    const sourceSkillId = value.from?.skill?.id ?? value.from?.skill;
                    const firstCast = source?.Storage.tianwenFirstMainCast;
                    const preparedFirst = !!source && source.Storage.tianwenFirstMainPreparedSkillId === sourceSkillId &&
                        (source.Storage.tianwenFirstMainPreparedResolutionRound == null ||
                            source.Storage.tianwenFirstMainPreparedResolutionRound === source.Manger.Round);
                    if (source?.Treasure?.id === 'tianwen' && sourceSkillId === source.Skill &&
                        (firstCast?.id === sourceSkillId || preparedFirst || source.Storage.tianwenFirstMainCommandSkillId === sourceSkillId)) {
                        if (firstCast) firstCast.applied = true;
                        if (preparedFirst) source.Storage.tianwenFirstMainPreparedResolutionRound = source.Manger.Round;
                        const extended = getRandomBool(40);
                        if (extended) value.rounds += 1;
                        source.Manger.Record.pushRecord(source, `的【天问·观星】首次主战法犹豫延长判定（40%）：${extended ? `成功，持续${value.rounds}回合` : '未触发'}`, 1);
                    }
                }
                if (CONTROL_NAMES[name]) this.StateFlag[name] = false;
                states[name] = value;
                return true;
            }
        });

        //初始化属性值
        this.initAttrs(config);
        //初始化技能
        this.initSkills(config);
    }

    initAttrs(config) {
        let id = config.id;
        let level = config.level;
        const hero = (heroIndex ??= indexById(__HEROS__))[id];
        if (hero.landGuard?.troops) config = { ...config, ...hero.landGuard.troops };

        // 等级成长与加点后的属性是准备回合百分比加减的共同基数。
        // Attrs 是当前面板，OriginAttrs 还会计入宝物、设施和队伍等常驻加成。
        this.BaseAttrs = heroAttributesAtLevel(hero, level, config.extraAttrsAlloc);
        this.HeroTrait = !hero.landGuard && isHeroTrait(config.heroTrait) ? HERO_TRAITS[config.heroTrait] : null;
        this.Attrs = { ...this.BaseAttrs };

        // 战斗开始时的属性不会变动
        this.OriginAttrs = {
            atk: 0,
            def: 0,
            int: 0,
            spd: 0,
            arms: 0
        }

        this.Id = id;
        this.Name = hero.name;
        this.IsFemale = hero.female === true;
        this.LandGuard = hero.landGuard;
        this.Cost = hero.cost;
        this.Up = config.up;
        this.Animation = config?.animation == true;
        // this.Camp = ['蜀', '魏', '吴', '汉', '群','晋'][hero.camp-1]
        this.Camp = hero.camp;
        const range = attackRange(hero, config);
        this.BisicArm = range.army;
        this.BowType = this.BisicArm === 1 ? (config.bowType || 'basic') : 'basic';
        this.BowTraits = this.BisicArm === 1 && this.BowType !== 'basic' ? (config.bowTraits || []).slice(0, 2) : [];
        this.BasicLimit = range.basic;
        const infantryType = config.infantryType || 'basic';
        const canUseInfantryType = infantryTypesForHero(hero.id).some(type => type.id === infantryType);
        this.InfantryType = this.BisicArm === 2 && canUseInfantryType ? infantryType : 'basic';
        this.InfantryTraits = this.InfantryType !== 'basic' ? (config.infantryTraits || []).slice(0, 2) : [];
        this.CavalryType = this.BisicArm === 3 && cavalryTypesForHero(hero.id, level).some(type => type.id === config.cavalryType)
            ? config.cavalryType : 'basic';
        this.CommandImmune = this.CavalryType === ELEPHANT_CAVALRY.id;
        this.CavalryTraits = this.CavalryType !== 'basic' ? (config.cavalryTraits || []).slice(0, 2) : [];
        this.Skill = hero.skill;
        this.CommandPriority = hero.commandPriority || 0;
        this.Level = level;
        this.Arms = Math.max(1, Math.floor(Number(config.arms) || 10000));
        this.HurtArms = 0;
        this.Limit = range.total;

        // 同属性的百分比词条相加，不放大固定值或彼此连乘。
        const treasureRates = { atk: 0, def: 0, int: 0, spd: 0 };
        if (this.Treasure?.forge === 'xiaorui') treasureRates.atk += Number(this.Treasure.forgeValue);

        if (['tongsu', 'fenran', 'chengying'].includes(this.Treasure?.id)) this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2.5);
        if (['zhengang', 'zhengjiaoqiang'].includes(this.Treasure?.id)) this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 3);
        if (this.Treasure?.id === 'qulu') this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2);
        if (this.Treasure?.id === 'mingshangouyue') {
            this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
            treasureRates.atk += 8;
        }
        if (this.Treasure?.id === 'jingni') {
            treasureRates.atk += 6;
            treasureRates.def += 6;
        }
        if (this.Treasure?.id === 'chengying') this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.tianzi * 2.5);
        if (this.Treasure?.id === 'jingyangwanren') this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
        if (this.Treasure?.id === 'kunwu') {
            this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 2);
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + 8);
            this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + 8);
        }
        if (this.Treasure?.id === 'minghong') {
            this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.yingcai * 1.5);
        }
        if (this.Treasure?.id === 'bieming') this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
        if (this.Treasure?.id === 'qi') {
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2);
            this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
        }
        if (this.Treasure?.id === 'xuanyi') {
            treasureRates.def += this.Treasure.wengu * 1.5;
            treasureRates.atk += Number(this.Treasure.xiaorui);
        }
        if (this.Treasure?.id === 'taie') {
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2);
            this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.mingjing * 2);
            // 武将数据将统率存为十倍值（如 2.5 存为 25）。
            if (this.Cost < 30) this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.mingjing * 1.5);
        }
        if (this.Treasure?.id === 'xiuni') this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2);
        if (this.Treasure?.id === 'shaofu') this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2);
        if (this.Treasure?.id === 'weizhisan_gong') this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
        if (this.Treasure?.id === 'qianjun') this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 3);
        if (this.Treasure?.id === 'canghai') this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 2.5);
        if (this.Treasure?.id === 'yanri') this.Attrs.def = keepTwoDecimal(this.Attrs.def + this.Treasure.wengu * 1.5);
        if (this.Treasure?.id === 'xinghan') treasureRates.def += Number(this.Treasure.wengu);
        if (this.Treasure?.id === 'renfeng') treasureRates.int += 8;
        if (this.Treasure?.id === 'bieming') {
            treasureRates.int += 5;
            treasureRates.spd += 5;
        }
        if (this.Treasure?.id === 'dajiang') treasureRates.def += Number(this.Treasure.wengu);
        if (hasTreasureForge(this.Treasure, 'wengu')) {
            treasureRates.def += Number(this.Treasure.forgeValue);
        }
        if (hasTreasureForge(this.Treasure, 'genzhi')) {
            this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.forgeValue);
        }
        if (this.Treasure?.id === 'shanjun') treasureRates.atk += Number(this.Treasure.xiaorui);
        if (['yuanrong', 'youpiao', 'wuhao', 'xushibishou', 'louying', 'tianwen', 'jinjiu', 'weizhisan_gong', 'shenfeng', 'xiuni', 'longlin', 'tengshe', 'jushu', 'yanri', 'chengying', 'jingyangwanren', 'xuanyi', 'kunwu', 'minghong'].includes(this.Treasure?.id) && this.Treasure.forge === 'tianzi') {
            treasureRates.int += Number(this.Treasure.forgeValue);
            this.Storage.tianziRate = Number(this.Treasure.forgeValue);
        }
        if (this.Treasure?.id === 'kunwu') this.Attrs.int = keepTwoDecimal(this.Attrs.int + 8);
        if (this.Treasure?.id === 'minghong') this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.yingcai * 1.5);
        if (['youpiao', 'renfeng', 'bolang', 'chengying', 'jingyangwanren', 'bieming'].includes(this.Treasure?.id) && this.Treasure.forge === 'lingdong') {
            this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.forgeValue);
        }
        if (['qianjun', 'taie', 'dajiang'].includes(this.Treasure?.id) && this.Treasure.forge === 'lingdong') {
            this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.forgeValue);
        }
        if (this.Treasure?.id === 'wuhao') this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.lingdong * 1.5);
        if (this.Treasure?.id === 'renfeng') this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.lingdong * 2);
        if (this.Treasure?.id === 'jushu') this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.lingdong);
        if (this.Treasure?.id === 'tengshe') {
            this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.lingdong);
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.xiaorui * 2);
        }
        if (this.Treasure?.id === 'longlin') this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.lingdong * 1.5);
        if (this.Treasure?.id === 'xushibishou') {
            this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + this.Treasure.lingdong * 1.5);
            treasureRates.atk += 5;
            treasureRates.int += 5;
        }
        if (this.Treasure?.id === 'louying') {
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.yingcai);
            this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.yingcai);
        }
        if (this.Treasure?.id === 'shenfeng') {
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + this.Treasure.yingcai * 1.5);
            this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.yingcai * 1.5);
        }
        if (this.Treasure?.id === 'tianwen') this.Attrs.int = keepTwoDecimal(this.Attrs.int + this.Treasure.tianzi * 2.5);
        for (const key in treasureRates) {
            if (treasureRates[key]) this.Attrs[key] = keepTwoDecimal(this.Attrs[key] + this.BaseAttrs[key] * treasureRates[key] / 100);
        }
        if (this.CavalryType === 'light') this.Attrs.spd = keepTwoDecimal(this.Attrs.spd + 15);
        if (this.BowType === 'deadly') {
            for (const attr of ['atk', 'def', 'int']) this.Attrs[attr] = keepTwoDecimal(this.Attrs[attr] + 18);
        }
        if (this.BowType === 'longbow') {
            this.State.firstAction = { rounds: 2, from: { hero: this, skill: { name: '长弓兵', type: 4 } } };
        }
        if (this.CavalryTraits.includes('swift')) {
            this.State.firstAction = { rounds: 3, from: { hero: this, skill: { name: '骑兵·疾行', type: 4 } } };
        }

        //保存此时的属性
        this.OriginAttrs.atk = this.Attrs.atk;
        this.OriginAttrs.def = this.Attrs.def;
        this.OriginAttrs.int = this.Attrs.int;
        this.OriginAttrs.spd = this.Attrs.spd;
        this.OriginAttrs.arms = this.Arms;
        if (this.InfantryType === 'heavy') {
            this.addHook('速度排序前', '重步兵战斗速度降低', () => {
                if (this.Manger.Round !== 1 || this.Storage.heavyInfantrySpeedApplied) return;
                this.Storage.heavyInfantrySpeedApplied = true;
                this.Attrs.spd = keepTwoDecimal(this.Attrs.spd - 15);
                this.Manger.Record.pushRecord(this, `的【重步兵】战斗中速度降低15(${this.Attrs.spd})`, 1);
            }, { name: '重步兵', type: 4 }, this);
            this.addHook('行动前', '重步兵逐回合减伤', () => {
                this.Storage.heavyInfantryActions = (this.Storage.heavyInfantryActions || 0) + 1;
                this.Manger.Record.pushRecord(this, `的【重步兵】受到主动战法伤害额外降低${this.Storage.heavyInfantryActions * 8}%`, 1);
            }, { name: '重步兵', type: 4 }, this);
        }
        if (this.CavalryType === 'light') {
            this.addHook('造成伤害后', '轻骑兵伤害次数', (_attacker, _target, info, _skill, damage) => {
                if (damage > 0 && !info.lightCavalryCounted) this.consumeLightCavalryHit(info.attackGroup);
            }, { name: '轻骑兵', type: 4 }, this);
        }
        if (this.CavalryType === FULONG_CAVALRY.id) {
            const troop = { name: FULONG_CAVALRY.name, type: 4 };
            this.addHook('速度排序前', '勃发', () => {
                const round = this.Manger.Round;
                if (this.Arms <= 0 || round < 1 || round > FULONG_CAVALRY.maxStacks ||
                    this.Storage.fulongBofaRound === round) return;
                const percent = round * FULONG_CAVALRY.intelligencePerStack;
                const bonus = keepTwoDecimal(this.OriginAttrs.int * percent / 100);
                this.applyAttributeDelta('int', bonus - (this.Storage.fulongBofaBonus || 0));
                this.Storage.fulongBofaRound = round;
                this.Storage.fulongBofaBonus = bonus;
                this.Manger.Record.pushRecord(this, `的【伏龙军·勃发】叠加至${round}层，谋略提高${percent}%（${this.Attrs.int}）`, 1);
            }, troop, this);
            this.addHook('战法成功发动后', '奇正', skill => {
                if (this.Arms <= 0 || this.Manger.Round < 1 || ![2, 3].includes(skill?.type)) return;
                const enemyTeam = this.BattleCamp === 'blue' ? this.Manger.RedTeam : this.Manger.BlueTeam;
                const [target] = pickRandomTargets(enemyTeam.hero.filter(hero => hero.Arms > 0), 1);
                if (!target) return;
                target.Storage.fulongQizheng = { source: this };
                this.Manger.Record.pushActionRecord(this, target, '的【伏龙军·奇正】使',
                    `下次受到的策略伤害提高${FULONG_CAVALRY.strategyDamageBonus}%`, 1);
            }, troop, this);
        }
    }

    applyBowTraitPositionBonuses() {
        if (!this.BowTraits.includes('terrain')) return;
        const bonuses = this.Posname === '前锋' ? { def: 24 }
            : this.Posname === '中军' ? { def: 10, int: 10 }
            : { atk: 6, def: 6, int: 6 };
        for (const [attr, value] of Object.entries(bonuses)) {
            this.Attrs[attr] = keepTwoDecimal(this.Attrs[attr] + value);
            this.OriginAttrs[attr] = keepTwoDecimal(this.OriginAttrs[attr] + value);
        }
        this.Manger.Record.pushRecord(this, `的【弓兵·地利】${this.Posname}位置属性加成生效`, 1);
    }

    initSkills(config) {
        const SKILLS = skillIndex ??= indexById(__SKILLS__);
        this.Skills = {};
        this.SkillsOrder = [];
        const mainSkill = SKILLS[this.Skill];
        this.EnemyCommandImmune = mainSkill?.ignoresEnemyCommands === true;
        const guardSkillLevel = this.LandGuard?.skillLevel;
        const cavalryRange = this.CavalryType === 'archer' ? 1 : 0;
        const mainRange = cavalryRange + (this.Treasure?.id === 'tengshe' && mainSkill?.type === 2 ? 1 : 0);
        this.Skills[this.Skill] = skillForBattle(mainSkill, guardSkillLevel, mainRange);
        this.SkillsOrder.push(this.Skill);
        const equippedSkills = this.LandGuard ? resolveLandGuardSkills(this.LandGuard, config.equipskill) : config.equipskill ?? [];
        for (const id of equippedSkills) {
            const battleLevel = guardSkillLevel ?? (supportsEquippedSkillLevel(id) ? getEquippedSkillLevel(config, id) : undefined);
            this.Skills[id] = skillForBattle(SKILLS[id], battleLevel, cavalryRange);
            this.SkillsOrder.push(id);
        }
        if (this.InfantryTraits.includes('sharp')) {
            const count = this.SkillsOrder.filter(id => this.Skills[id] && this.Skills[id].type !== 2).length;
            const bonus = count * 22;
            this.Attrs.atk = keepTwoDecimal(this.Attrs.atk + bonus);
            this.OriginAttrs.atk = keepTwoDecimal(this.OriginAttrs.atk + bonus);
        }
        // console.log(SKILLS, this.Skills);
    }
    //执行被动技能
    callPassiveSkill() {
        this.SkillsOrder.forEach(e => {
            if (!e) return;
            let skill = this.Skills[e];
            try {
                if (skill.type == 4) {
                    skill.callskill(this);
                }
            } catch (error) {
                if (this.Manger.StrictErrors) throw error;
                debug?.(this);
            }
        });
    }
    //执行指挥技能
    callCommandSkill() {
        this.SkillsOrder.forEach(e => {
            if (!e) return;
            let skill = this.Skills[e];
            if (skill.type == 1) {
                if (this.Treasure?.id === 'tianwen' && e === this.Skill && !this.Storage.tianwenFirstMainUsed) {
                    this.Storage.tianwenFirstMainUsed = true;
                    this.Storage.tianwenFirstMainCommandSkillId = skill.id;
                }
                skill.callskill(this);
            }
        });
    }
    getTreasureMainRateBonus(skill) {
        if (skill.id !== this.Skill) return 0;
        if (hasTreasureForge(this.Treasure, 'jimin') && [2, 3].includes(skill.type)) return this.Treasure.forgeValue;
        if (this.Treasure?.id === 'tianwen' && this.Treasure.forge === 'shulv' && skill.type === 2 && skill.ready) return this.Treasure.forgeValue;
        if (['wuhao', 'jinjiu', 'weizhisan_gong', 'tengshe', 'jushu', 'yanri'].includes(this.Treasure?.id) && this.Treasure.forge === 'shulv' &&
            skill.type === 2 && skill.ready) return this.Treasure.forgeValue;
        if (['youpiao', 'xushibishou', 'chengying', 'jingyangwanren', 'xuanyi', 'kunwu', 'minghong'].includes(this.Treasure?.id) && this.Treasure.forge === 'chousuan' &&
            (skill.causesStrategyDamage || /策略攻击|策略伤害|火攻|燃烧|恐慌|妖术/.test(skill.desc || ''))) return this.Treasure.forgeValue;
        if (!/造成.*攻击|发动.*攻击|攻击伤害/.test(skill.desc || '')) return 0;
        if (this.Treasure?.forge === 'yingyong') return this.Treasure.forgeValue;
        if (this.Treasure?.forge === 'shanmou' && [4, 6].includes(this.Manger.Round)) return this.Treasure.forgeValue;
        return 0;
    }
    notifyMainActiveSkillActivated(skill) {
        if (skill.type === 2 && skill.id === this.Skill && this.Arms > 0 && !this.Manger.Over) {
            this.callHook('主动主战法发动后', skill);
        }
    }

    repeatActiveSkill(skill) {
        if (skill.callskill(this, 100) !== true) return;
        this.notifyMainActiveSkillActivated(skill);
        this.callHook('主动战法再次发动后', skill);
    }

    getTianfengBonus(skill) {
        return this.Storage.tianfengActive?.find(bonus =>
            bonus.round === this.Manger.Round && bonus.skillId === skill?.id);
    }

    getDingjunshanRateBonus(skill) {
        return this.Storage.dingjunshanRate && isAttackClassSkill(skill)
            ? this.Storage.dingjunshanRate.value : 0;
    }

    consumeDingjunshanRate(skill, baseRate = skill.rate) {
        const bonus = this.getDingjunshanRateBonus(skill);
        if (!bonus) return;
        delete this.Storage.dingjunshanRate;
        this.Manger.Record.pushRecord(this,
            `的【定军山】使【${skill.name}】基础发动率提升至${baseRate + bonus}%，士气修正后为${this.getRealSkillRate(baseRate + bonus)}%`, 1);
    }

    getTianzizhaolingTarget(kind) {
        const aim = this.Storage.tianzizhaolingAim;
        if (!aim || aim.round !== this.Manger.Round) return null;
        delete this.Storage.tianzizhaolingAim;
        if (aim.target.Arms <= 0 || !getRandomBool(aim.chance)) return null;
        this.Manger.Record.pushActionRecord(this, aim.target, '因【天子诏令】将' + kind + '集中于', '，无视距离', 1);
        return aim.target;
    }

    resolveDingjunshanAim(target, kind) {
        const aim = this.Storage.dingjunshanAim;
        if (!aim || !target) return target;
        delete this.Storage.dingjunshanAim;
        const enemies = this.BattleCamp === 'blue' ? this.Manger.RedTeam.hero : this.Manger.BlueTeam.hero;
        const camp = enemies[0];
        const hit = camp?.Arms > 0 && getRandomBool(aim.chance);
        this.Manger.Record.pushRecord(this,
            `的【定军山】${kind}选中敌军大营判定（${aim.chance}%）：${hit ? '成功' : '失败'}`, 1);
        return hit ? camp : target;
    }

    callSubSkill(parent, skill, range) {
        // 保留子战法的战报来源，只在这次结算中记录其所属战法。
        const previous = this.Storage.activeSubSkill;
        this.Storage.activeSubSkill = { parent, skill };
        try {
            return skill.callskill(this, 100, true, range);
        } finally {
            this.Storage.activeSubSkill = previous;
        }
    }

    getDamageSourceSkill(skill) {
        const subSkill = this.Storage.activeSubSkill;
        return subSkill && subSkill.skill === skill ? subSkill.parent : skill;
    }

    registerJinjiuMainActivation(skill) {
        if (this.Treasure?.id !== 'jinjiu' || skill?.id !== this.Skill || skill.type !== 2) return;
        // 准备阶段尚未真正发动；仅在实际结算后叠加一次。
        if (this.IN_READY_SKILL.some(entry => entry?.from === skill)) return;
        this.Storage.jinjiuYouyouStacks = (this.Storage.jinjiuYouyouStacks || 0) + 1;
        this.Manger.Record.pushRecord(this,
            `的【金鸠·鸠佑】主战法发动${this.Storage.jinjiuYouyouStacks}次，之后造成的攻击伤害提高${this.Storage.jinjiuYouyouStacks * 6}%`, 1);
    }
    getNanzhiRuyin(skill) {
        const effect = this.Storage.nanzhiRuyin;
        if (effect?.round === this.Manger.Round && skill.id === this.Skill && skill.type === 2) return effect;
    }
    //执行主动技能
    callActiveSkill() {
        if (this.Storage.cijianDisabled || this.Skills[this.Skill]?.preventsActiveSkills) return;
        const protection = this.getYibingBizhanProtection();
        if (protection) {
            this.Manger.Record.pushRecord(this, `的【${protection.name}】使其无法发动主动战法`, 1);
            return;
        }
        if (this.Storage.jiedaoActiveLockRound === this.Manger.Round) {
            this.Manger.Record.pushRecord(this, '的【借刀斩叛】使本回合无法发动主动战法', 1);
            return;
        }
        if (this.Storage.xiaoxiongInsightRound === this.Manger.Round) {
            this.Manger.Record.pushRecord(this, '的【枭雄】洞察期间无法发动主动战法', 1);
            return;
        }
        if (!this.isActiveLimit()) {
            this.SkillsOrder.forEach(e => {
                if (!e) return;
                let skill = this.Skills[e];
                if (skill.type == 2) {
                    debug?.(this.RATE_VAL);
                    const lingwuBonus = this.Storage.lingwukongxuanRateRound === this.Manger.Round &&
                        /伤害率|造成.*伤害|发动.*攻击/.test(skill.desc || '') ? 10 : 0;
                    const tianfengBonus = this.getTianfengBonus(skill) ? 10 : 0;
                    const dingjunshanBonus = this.getDingjunshanRateBonus(skill);
                    const qinlueBonus = this.Storage.qinlueRuhuo && isAttackClassSkill(skill)
                        ? this.Storage.qinlueRuhuo.rateBonus : 0;
                    const baseRate = skill.rate + lingwuBonus + tianfengBonus + qinlueBonus;
                    let currentRate = this.getRealSkillRate(baseRate + dingjunshanBonus) + (this.RATE_VAL[skill.id] ? this.RATE_VAL[skill.id].value : 0);
                    currentRate += this.getTreasureMainRateBonus(skill);
                    if (skill.id === this.Skill) currentRate += this.Storage.xingbingZhiji?.rateBonus ?? 0;
                    currentRate += this.getNanzhiRuyin(skill)?.bonus ?? 0;
                    debug?.(this.canAddReadySkill(skill));
                    if (this.canAddReadySkill(skill)) {
                        this.callHook("尝试发动战法前", skill);
                        if (this.Manger.Over || this.Arms <= 0) return;
                        const treasureBonus = this.getTreasureMainRateBonus(skill);
                        const moraleBonus = this.getRealSkillRate(skill.rate) - skill.rate;
                        const rateTreasureName = ['chengying', 'jingyangwanren', 'xuanyi', 'kunwu', 'minghong'].includes(this.Treasure?.id) && this.Treasure.forge === 'chousuan'
                            ? `${{ chengying: '承影', jingyangwanren: '旌阳万仞', xuanyi: '悬翳', kunwu: '锟铻', minghong: '铭鸿' }[this.Treasure.id]}·筹算`
                            : hasTreasureForge(this.Treasure, 'jimin') ? treasureSpecs[this.Treasure.id].name + '·机敏'
                            : this.Treasure?.id === 'youpiao' && this.Treasure.forge === 'chousuan' ? '游飘·筹算'
                            : this.Treasure?.id === 'xushibishou' && this.Treasure.forge === 'chousuan' ? '徐氏匕首·筹算'
                            : this.Treasure?.id === 'wuhao' && this.Treasure.forge === 'shulv' ? '乌号·熟虑'
                            : this.Treasure?.id === 'jinjiu' && this.Treasure.forge === 'shulv' ? '金鸠·熟虑'
                            : this.Treasure?.id === 'weizhisan_gong' && this.Treasure.forge === 'shulv' ? '位至三公·熟虑'
                            : this.Treasure?.id === 'tengshe' && this.Treasure.forge === 'shulv' ? '螣蛇·熟虑'
                            : this.Treasure?.id === 'jushu' && this.Treasure.forge === 'shulv' ? '钜黍·熟虑'
                            : this.Treasure?.id === 'yanri' && this.Treasure.forge === 'shulv' ? '掩日·熟虑'
                            : this.Treasure?.id === 'tianwen' && this.Treasure.forge === 'shulv' ? '天问·熟虑' : '';
                        const rateDetail = rateTreasureName && treasureBonus
                            ? `（基础${skill.rate}%，士气修正${moraleBonus >= 0 ? '+' : ''}${moraleBonus}%，${rateTreasureName}+${treasureBonus}%）` : '';
                        if (lingwuBonus) this.Manger.Record.pushRecord(this, `的【令无空悬】使【${skill.name}】基础发动率提升至${skill.rate + lingwuBonus}%，士气修正后为${this.getRealSkillRate(skill.rate + lingwuBonus)}%`, 1);
                        if (tianfengBonus) this.Manger.Record.pushRecord(this, `的【尽言直谏】使【${skill.name}】基础发动率提升至${skill.rate + lingwuBonus + tianfengBonus}%，士气修正后为${this.getRealSkillRate(skill.rate + lingwuBonus + tianfengBonus)}%`, 1);
                        if (dingjunshanBonus) this.consumeDingjunshanRate(skill, baseRate);
                        this.Manger.Record.pushRecord(this, `的【${skill.name}】发动率为${currentRate}%${rateDetail}`)
                        this.Storage.weiyuBuff?.strategyDamageSkills?.delete(skill);
                        const firstMainCast = this.Treasure?.id === 'tianwen' && e === this.Skill && !this.Storage.tianwenFirstMainUsed
                            ? { id: skill.id, applied: false } : null;
                        if (firstMainCast) this.Storage.tianwenFirstMainCast = firstMainCast;
                        let ret;
                        try {
                            ret = skill.callskill(this, currentRate);
                        } finally {
                            if (firstMainCast) {
                                if (ret === true || firstMainCast.applied) this.Storage.tianwenFirstMainUsed = true;
                                if (ret === true && skill.ready) this.Storage.tianwenFirstMainPreparedSkillId = skill.id;
                                delete this.Storage.tianwenFirstMainCast;
                            }
                        }
                        if (ret !== true) this.Manger.Record.pushRecord(this, `的【${skill.name}】未发动`);
                        else if (this.canAddReadySkill(skill)) {
                            this.notifyMainActiveSkillActivated(skill);
                            this.callHook("战法成功发动后", skill);
                            this.registerJinjiuMainActivation(skill);
                        }
                    } else {
                        this.subReadySkillRound(skill);
                    }
                }
            });
        } else {
            this.skipAttackByActiveLimit();
        }
    }

    getPursuitSkillRate(skill) {
        if (skill.fixedPursuitRate) {
            this.Manger.Record.pushRecord(this, `的【${skill.name}】发动率为${skill.rate}%`, 1);
            return skill.rate;
        }
        const treasureRate = ['yuanrong', 'shanjun', 'shenfeng', 'xiuni', 'longlin', 'shaofu', 'qi', 'qulu', 'zhengjiaoqiang'].includes(this.Treasure?.id) && this.Treasure.forge === 'benxi'
            ? this.Treasure.forgeValue : 0;
        const mainBonus = this.getTreasureMainRateBonus(skill);
        const huxiaoBase = this.Treasure?.id === 'shanjun' && this.Storage.shanjunHuxiaoRound === this.Manger.Round
            ? this.Storage.shanjunHuxiaoRate : 0;
        const dingjunshanBonus = this.getDingjunshanRateBonus(skill);
        const moraleRate = this.getRealSkillRate(skill.rate + huxiaoBase + dingjunshanBonus);
        const formationBonus = skill.id === this.Skill ? this.Storage.xingbingZhiji?.rateBonus ?? 0 : 0;
        const skillBonus = this.RATE_VAL[skill.id]?.value ?? 0;
        const rawRate = moraleRate + mainBonus + treasureRate + formationBonus + skillBonus;
        const currentRate = Math.min(100, rawRate);
        if (dingjunshanBonus) this.consumeDingjunshanRate(skill, skill.rate + huxiaoBase);
        if (this.Manger.CollectRecords !== false && (rawRate > 100 || huxiaoBase || mainBonus || treasureRate || formationBonus || skillBonus)) {
            const bonuses = [`基础${skill.rate}%`];
            if (huxiaoBase) {
                const increase = moraleRate - this.getRealSkillRate(skill.rate + dingjunshanBonus);
                bonuses.push(`山君·虎啸+${huxiaoBase}%受士气修正后增加${increase}%`);
            }
            if (dingjunshanBonus) bonuses.push(`定军山+${dingjunshanBonus}%`);
            const moraleBonus = moraleRate - skill.rate - huxiaoBase - dingjunshanBonus;
            bonuses.push(`士气修正${moraleBonus >= 0 ? '+' : ''}${moraleBonus}%`);
            if (mainBonus || treasureRate) {
                const spec = treasureSpecs[this.Treasure.id];
                const forge = spec?.forgeOptions.find(option => option.id === this.Treasure.forge);
                if (forge) bonuses.push(`${spec.name}·${forge.name}+${mainBonus + treasureRate}%`);
            }
            if (formationBonus) bonuses.push(`形兵之极+${formationBonus}个百分点`);
            if (skillBonus) bonuses.push(`自身累计+${skillBonus}个百分点`);
            if (rawRate > 100) bonuses.push('上限100%');
            this.Manger.Record.pushRecord(this, `的【${skill.name}】发动率为${currentRate}%（${bonuses.join('，')}）`, 1);
        }
        return currentRate;
    }

    //执行追击技能
    callPursuitSkill(target) {
        this.SkillsOrder.forEach(e => {
            if (!e) return;
            let skill = this.Skills[e];
            if (skill.type == 3) {
                this.triggerPursuitCurses();
                if (this.Arms <= 0 || (!target.Arms && !skill.randomTargets)) return;
                this.callHook("尝试发动战法前", skill);
                if (this.Manger.Over || this.Arms <= 0 || (!target.Arms && !skill.randomTargets)) return;
                const currentRate = this.getPursuitSkillRate(skill);
                if (getRandomBool(currentRate)) {
                    const burst = this.Treasure?.id === 'yuanrong' && e === this.Skill &&
                        !this.Storage.yuanrongBurstUsed;
                    if (burst) this.Storage.yuanrongBurstUsed = true;
                    const firstMainCast = this.Treasure?.id === 'tianwen' && e === this.Skill && !this.Storage.tianwenFirstMainUsed
                        ? { id: skill.id, applied: false } : null;
                    if (firstMainCast) this.Storage.tianwenFirstMainCast = firstMainCast;
                    try {
                        this.executePursuitSkill(skill, target);
                    } finally {
                        if (firstMainCast) {
                            this.Storage.tianwenFirstMainUsed = true;
                            delete this.Storage.tianwenFirstMainCast;
                        }
                    }
                    if (burst && !this.Manger.Over && this.Arms > 0) {
                        // 按首次追击结算后的存活队列重新选敌，原目标仍可入选。
                        const enemies = this.BattleCamp === 'blue' ? this.Manger.RedTeam.hero : this.Manger.BlueTeam.hero;
                        const inRange = this.getTarget(this.Limit, Infinity);
                        const [extra] = pickRandomTargets(enemies.filter(hero => inRange.includes(hero)), 1);
                        if (extra) {
                            const selection = skill.randomTargets ? '' : `，选取${extra.Name}${extra === target ? '（原目标）' : ''}`;
                            this.Manger.Record.pushRecord(this, `的【元戎·迸发】使【${skill.name}】额外触发一次${selection}`, 1);
                            // 迸发不重掷追击发动率，但会独立触发一次势无虚动。
                            this.Storage.shiwuOnAttempt?.(skill);
                            this.executePursuitSkill(skill, extra);
                        }
                    }
                    this.callHook("战法成功发动后", skill, target);
                }
            }
        });
    }

    executePursuitSkill(skill, target) {
        const stacks = this.Storage.shiwuStacks || 0;
        if (!stacks) return skill.callskill(this, target);
        this.Storage.shiwuPursuitBonus = stacks * 40;
        this.Manger.Record.pushRecord(this, `【势无虚动】本次【${skill.name}】追击伤害提高${stacks * 40}%`, 1);
        try {
            return skill.callskill(this, target);
        } finally {
            this.Storage.shiwuStacks = 0;
            this.Storage.shiwuPursuitBonus = 0;
        }
    }

    //获取一个攻击目标
    getAttackTarget() {
        let canAtk = [];

        // 先按距离顺序排列武将 这里需要颠倒红队顺序来排列 因为红队大营是RedTeam的第一个武将
        let heros = [...this.Manger.BlueTeam.hero, ...[...this.Manger.RedTeam.hero].reverse()].filter((e) => {
            return e.Arms > 0;
        });

        // console.log(heros);

        // 然后获取自身位置
        let selfindex = null;
        heros.forEach((e, i) => {
            if (e == this) {
                selfindex = (i + 1);
            }
        })

        // 获取可攻击目标
        heros.forEach((e, i) => {
            // 判断距离是否足够 且目标没有阵亡
            if (e != this && Math.abs(selfindex - (i + 1)) <= this.Limit && e.Arms > 0) {
                if (!this.isRage() && e.BattleCamp == this.BattleCamp) {
                    return
                }
                canAtk.push(e);
            }
        })

        if (canAtk.length == 0) { // 如果没有目标
            return false;
        } else if (canAtk.length == 1) {// 如果只有一个目标直接返回
            return canAtk[0];
        } else {// 如果大于一个目标 进行随机选择
            let randtarget = canAtk[Math.floor(random() * canAtk.length)];
            return randtarget;
        }
    }

    blocksCommandEffect(skill, source = this) {
        if (skill?.type !== 1) return false;
        const protection = this.CommandImmune ? '象兵·野性'
            : this.EnemyCommandImmune && source?.BattleCamp && source.BattleCamp !== this.BattleCamp ? '藤甲突击' : null;
        if (!protection) return false;
        this.Manger.Record.pushRecord(this, `因【${protection}】不受指挥战法【${skill.name}】影响`, 1);
        return true;
    }

    grantInsight(skill, untilRound) {
        if ((this.Storage.insight?.untilRound ?? 0) > untilRound) return;
        this.Storage.insight = { skill, untilRound };
        for (const control of INSIGHT_CONTROL_STATES) {
            if (this.State[control].rounds <= 0) continue;
            this.State[control] = { rounds: 0, from: { hero: null, skill: 0 } };
            this.StateFlag[control] = false;
        }
    }

    //获取目标
    /* 
        type 1 选敌军
        type 2 选我军
        type 3 选友军
    */
    getTarget(range, num, type = 1, { nearest = false, farthest = false } = {}) {
        let canAtk = [];

        // 先按距离顺序排列武将 这里需要颠倒红队顺序来排列 因为红队大营是RedTeam的第一个武将
        let heros = [...this.Manger.BlueTeam.hero, ...[...this.Manger.RedTeam.hero].reverse()].filter((e) => {
            return e.Arms > 0;
        });

        // 然后获取自身位置
        let selfindex = null;
        heros.forEach((e, i) => {
            if (e == this) {
                selfindex = (i + 1);
            }
        })

        // 获取可攻击目标
        heros.forEach((e, i) => {
            // 判断距离是否足够 且目标没有阵亡
            if (type == 1) {
                //距离够且不是同一阵营
                if (e != this && Math.abs(selfindex - (i + 1)) <= range && e.Arms > 0 && (this.isRage() || e.BattleCamp != this.BattleCamp)) {
                    canAtk.push(e);
                }
            } else if (type == 2) {
                //距离感且是同一个阵营
                if (Math.abs(selfindex - (i + 1)) <= range && e.Arms > 0 && e.BattleCamp == this.BattleCamp) {
                    canAtk.push(e);
                }
            } else {
                //距离够且是同一个阵营但不是自己
                if (e != this && Math.abs(selfindex - (i + 1)) <= range && e.Arms > 0 && e.BattleCamp == this.BattleCamp) {
                    canAtk.push(e);
                }
            }
        })

        if ((nearest || farthest) && canAtk.length > 1) {
            const distance = hero => Math.abs(selfindex - (heros.indexOf(hero) + 1));
            const preferredDistance = (farthest ? Math.max : Math.min)(...canAtk.map(distance));
            canAtk = canAtk.filter(hero => distance(hero) === preferredDistance);
        }
        return pickRandomTargets(canAtk, num);
    }

    getRecoveryTargets(range, count, type = 2) {
        const candidates = this.getTarget(range, Infinity, type);
        const wounded = candidates.filter(target => target.HurtArms > 0);
        if (wounded.length >= count) return pickRandomTargets(wounded, count);
        const others = candidates.filter(target => !(target.HurtArms > 0));
        if (candidates.length < count) return [...wounded, ...others];
        const selected = pickRandomTargets(wounded, wounded.length);
        return [...selected, ...pickRandomTargets(others, count - selected.length)];
    }

    getLowestRecoveryTarget(range) {
        return this.getTarget(range, 3, 2).sort((a, b) =>
            Number(b.HurtArms > 0) - Number(a.HurtArms > 0) || a.Arms - b.Arms
        )[0];
    }

    getYibingBizhanProtection() {
        return this.Manger.Round >= 1 && this.Manger.Round <= 2 ? this.Storage.yibingBizhan : null;
    }

    getBasicAttackBlockingSkill() {
        const mainSkill = this.Skills[this.Skill];
        return this.getYibingBizhanProtection() ?? this.Storage.basicAttackBlockingSkill ??
            (mainSkill?.preventsBasicAttack ? mainSkill : null);
    }

    callAttack() {
        if (this.getBasicAttackBlockingSkill()) return;
        if (hasTreasureForge(this.Treasure, 'genzhi')) return;
        if (this.Storage.cijianDisabled) return;
        if (this.Treasure?.id === 'shenfeng' && this.Manger.Round === 1) return;
        const taunter = this.StateFlag.taunt && this.State.taunt.rounds > 0 ? this.State.taunt.from.hero : null;
        const forcedTarget = taunter?.Arms > 0 ? taunter : null;
        if (!forcedTarget && this.Treasure?.id === 'shenfeng' && this.Manger.Round >= 2 && !this.Storage.shenfengVolleyUsed) {
            const enemies = this.BattleCamp === 'blue' ? this.Manger.RedTeam.hero : this.Manger.BlueTeam.hero;
            const targets = enemies.filter(hero => hero.Arms > 0 && Math.abs(this.Index - hero.Index) <= this.Limit);
            if (targets.length) {
                this.Storage.shenfengVolleyUsed = true;
                this.Manger.Record.pushRecord(this, `的【神锋·劲弩】首次普攻对攻击距离内${targets.length}名敌军各发动一次普通攻击`, 1);
                for (const target of targets) {
                    if (this.Manger.Over || this.Arms <= 0) break;
                    if (target.Arms > 0) this.basicAttack(target);
                }
                this.State.attackNum++;
                if (!this.Manger.Over && this.Arms > 0 && this.State.doubleAttack.rounds !== 0 && this.State.attackNum < 2) this.callAttack();
                return;
            }
        }
        const target = forcedTarget || this.getAttackTarget();
        if (this.basicAttack(target) !== false) {
            this.State.attackNum++;

            //连击判断
            if (this.State.doubleAttack.rounds != 0) {
                if (this.State.attackNum < 2) {
                    this.callAttack();
                }
            }
        }
    }

    //普通攻击
    basicAttack(target) {
        target = this.getTianzizhaolingTarget('首次普通攻击') || this.resolveDingjunshanAim(target, '首次普通攻击');
        if (!target) return false;
        target = this.resolveBasicAttackGuard(target);
        const scatter = this.BowTraits.includes('scatter') && !this.Storage.bowScatterUsed;
        const scatterTargets = scatter ? this.getAdjacentEnemyTargets(target) : [];
        if (scatter) this.Storage.bowScatterUsed = true;
        if (this.Treasure?.id === 'fenran') {
            this.Storage.fenranAttackedThisRound = true;
            this.Storage.fenranCangfengCurrentAttack = this.Treasure.forge === 'cangfeng' && !!this.Storage.fenranCangfengReady;
            this.Storage.fenranCangfengReady = false;
        }
        // 在普攻结算前确定相邻位置，避免目标阵亡后队列收缩改变分兵目标。
        const splitTargets = this.getSplitAttackTargets(target);
        this.Manger.Record.pushActionRecord(this, target, '对', '发动普通攻击');
        target.beHurt(this, {
            type: 1,
            rate: 100,
            isBasicAttack: true
        });
        this.triggerWeizhenShaken(target);
        this.triggerWeizhenShaken(this);
        if (scatter && !this.Manger.Over && this.Arms > 0) {
            for (const adjacent of scatterTargets) {
                if (adjacent.Arms <= 0 || this.Manger.Over) continue;
                this.Manger.Record.pushRecord(this, `的【弓兵·散射】对${adjacent.Name}造成相邻伤害`, 1);
                adjacent.beHurt(this, { type: 1, rate: 40, isBasicAttack: true, isSplitAttack: true },
                    { id: 'bow-scatter', name: '弓兵·散射', type: 4 });
            }
        }
        if (this.Storage.madaiAttackStacks) this.Storage.madaiAttackStacks = 0;
        this.callHook('普通攻击后', target);
        if (this.Treasure?.id === 'qianjun' && target.Arms > 0) target.clearOneActiveBuff(this);
        this.registerYuanrongBasicAttack();
        if (this.Manger.Over == true) return;
        this.performSplitAttack(splitTargets);
        if (this.State.splitAttack?.singleUse) this.State.splitAttack = null;
        this.Storage.fenranCangfengCurrentAttack = false;
        if (this.Manger.Over || this.Arms <= 0) return;
        this.callPursuitSkill(target);
    }

    triggerWeizhenShaken(target) {
        const effect = target.Storage?.weizhenShaken;
        if (!effect?.remaining || effect.expiresRound <= this.Manger.Round || target.Arms <= 0 || this.Manger.Over) return;
        effect.remaining--;
        target.beHurtByNum(effect.source, effect.info, effect.skill, effect.damage, loss => {
            this.Manger.Record.pushRecord(target, `因【${effect.skill.name}】动摇产生 ${loss} 逃兵（剩余${effect.remaining}次）`, 1);
        });
    }

    resolveBasicAttackGuard(target) {
        const round = this.Manger.Round;
        if (round < 1 || target.Arms <= 0) return target;
        const team = target.BattleCamp === 'blue' ? this.Manger.BlueTeam.hero : this.Manger.RedTeam.hero;
        if (round <= 2) {
            const guard = team.find(hero => hero !== target && hero.Arms > 0 && hero.Storage.yifudangguan?.allies.includes(target));
            if (guard && !target.blocksCommandEffect(guard.Storage.yifudangguan.skill, guard)) {
                this.Manger.Record.pushRecord(guard, `的【一夫当关】援护${target.Name}，代其承受普通攻击`, 1);
                return guard;
            }
        }
        for (const hero of team) {
            if (hero.Arms <= 0) continue;
            const effect = [hero.Storage.fenbugushenGuard, hero.Storage.baierQinbingGuard]
                .find(guard => guard?.ally === target && round < guard.endRound);
            const groupGuard = hero.Storage.yihuaJiemuGuard;
            const guard = effect ?? (round < groupGuard?.endRound && groupGuard.allies.includes(target) ? groupGuard : null);
            if (!guard) continue;
            this.Manger.Record.pushRecord(hero, `的【${guard.skill.name}】援护${target.Name}，代其承受普通攻击`, 1);
            return hero;
        }
        const manwang = target.Storage.manwangGuard;
        if (manwang?.source.Arms > 0 && round <= manwang.rounds) {
            this.Manger.Record.pushRecord(manwang.source, `的【${manwang.skill.name}】援护${target.Name}，代其承受普通攻击`, 1);
            return manwang.source;
        }
        const taoyuan = team.find(hero => hero !== target && hero.Arms > 0 && hero.Storage.taoyuanGuard?.round === round);
        if (taoyuan) {
            const { skill, source } = taoyuan.Storage.taoyuanGuard;
            if (!target.blocksCommandEffect(skill, source)) {
                this.Manger.Record.pushRecord(taoyuan, `的【${skill.name}】援护${target.Name}，代其承受普通攻击`, 1);
                return taoyuan;
            }
        }
        const leishi = team.find(hero => hero !== target && hero.Arms > 0 && hero.Storage.leishiGuard?.round === round);
        const guard = leishi ?? (round <= 2 && target.Posname === '大营'
            ? team.find(hero => hero !== target && hero.Arms > 0 && hero.Treasure?.id === 'dajiang')
            : null);
        if (!guard) return target;
        const skillName = leishi ? leishi.Storage.leishiGuard.skill.name : '大将·护主';
        this.Manger.Record.pushRecord(guard, `的【${skillName}】援护${target.Name}，代其承受普通攻击`, 1);
        return guard;
    }

    registerYuanrongBasicAttack() {
        if (!['yuanrong', 'shanjun', 'shenfeng', 'xiuni', 'longlin'].includes(this.Treasure?.id)) return;
        // 分兵也视为普通攻击：陷阵加成、选锋触发和蓄锐计次均适用。
        if (this.Treasure.forge === 'xuanfeng') this.Storage.yuanrongXuanfengReady = true;
        if (this.Treasure.forge === 'xurui') {
            this.Storage.yuanrongBasicAttacks = (this.Storage.yuanrongBasicAttacks || 0) + 1;
            if (this.Storage.yuanrongBasicAttacks % 2 === 0) {
                this.Storage.yuanrongXuruiStacks = (this.Storage.yuanrongXuruiStacks || 0) + 1;
                this.Manger.Record.pushRecord(this, `的【${{ yuanrong: '元戎', shanjun: '山君', shenfeng: '神锋', xiuni: '貅猊', longlin: '龙鳞' }[this.Treasure.id]}·蓄锐】累积${this.Storage.yuanrongXuruiStacks}层`, 1);
            }
        }
    }

    applySplitAttack(rate, rounds, skill, source) {
        if (this.blocksCommandEffect(skill, source)) return false;
        if (this.State.splitAttack) {
            this.Manger.Record.pushRecord(this, '已存在分兵状态，分兵效果冲突', 1);
            return false;
        }
        this.State.splitAttack = { rate, skill, source, expiresRound: this.Manger.Round + rounds - 1 };
        const duration = rounds === Infinity ? '持续至战斗结束' : `持续${rounds}回合`;
        this.Manger.Record.pushRecord(this, `进入分兵状态（伤害率${rate}%），${duration}`, 1);
        return true;
    }

    getSplitAttackTargets(target) {
        if (!this.State.splitAttack) return [];
        const line = [...this.Manger.BlueTeam.hero, ...[...this.Manger.RedTeam.hero].reverse()].filter(h => h.Arms > 0);
        const index = line.indexOf(target);
        const targets = line.filter((h, i) => Math.abs(i - index) === 1 && (this.isRage() || h.BattleCamp !== this.BattleCamp));
        // 从攻击方看先近后远。守方打中军时也是先前锋再大营。
        return this.BattleCamp === 'red' ? targets.reverse() : targets;
    }

    getAdjacentEnemyTargets(target) {
        const line = [...this.Manger.BlueTeam.hero, ...[...this.Manger.RedTeam.hero].reverse()];
        const index = line.indexOf(target);
        return index < 0 ? [] : line.filter((hero, i) => hero !== target && hero.Arms > 0 &&
            hero.BattleCamp === target.BattleCamp && Math.abs(i - index) === 1);
    }

    performSplitAttack(targets) {
        const split = this.State.splitAttack;
        if (!split) return;
        for (const originalTarget of targets) {
            if (this.Manger.Over || this.Arms <= 0) break;
            const target = this.resolveBasicAttackGuard(originalTarget);
            if (target.Arms <= 0) continue;
            this.Manger.Record.pushActionRecord(this, target, '的分兵对', '造成伤害');
            target.beHurt(this, { type: 1, rate: split.rate, isBasicAttack: true, isSplitAttack: true }, split.skill);
            if (this.Treasure?.id === 'qianjun' && target.Arms > 0) target.clearOneActiveBuff(this);
            this.registerYuanrongBasicAttack();
        }
    }

    finishRound() {
        if (this.Treasure?.id === 'fenran' && this.Treasure.forge === 'cangfeng' && this.Manger.Round >= 1) {
            this.Storage.fenranCangfengReady = !this.Storage.fenranAttackedThisRound;
            this.Storage.fenranAttackedThisRound = false;
        }
        if (this.State.splitAttack && this.State.splitAttack.expiresRound <= this.Manger.Round) {
            this.State.splitAttack = null;
            this.Manger.Record.pushRecord(this, '分兵状态在回合结束时消失', 1);
        }
    }

    applyTreasureRoundStart() {
        if (this.Treasure?.id === 'shaofu' && this.Manger.Round === 5 && this.Arms > 0) {
            const rate = this.getRealSkillRate(50);
            const success = getRandomBool(rate);
            this.Manger.Record.pushRecord(this, `的【少府·再战】连击判定：基础50%，士气修正${rate - 50 >= 0 ? '+' : ''}${rate - 50}%，实际${rate}%：${success ? '成功' : '失败'}`, 1);
            if (success && this.State.doubleAttack.rounds <= 0) {
                this.State.doubleAttack = { rounds: 1, from: { hero: this, skill: { name: '少府·再战', type: 4 } } };
                this.Manger.Record.pushRecord(this, '的【少府·再战】获得本回合连击', 1);
            }
        }
        if (!['fenran', 'louying', 'taie', 'dajiang', 'renfeng', 'bolang', 'bieming'].includes(this.Treasure?.id) || this.Treasure.forge !== 'qingyi' ||
            this.Manger.Round < 5 || this.Manger.Round > this.Treasure.forgeValue) return;
        const cleared = [];
        for (const [key, label] of [['confusion', '混乱'], ['rage', '暴走'],
            ['attackLimit', '怯战'], ['activeLimit', '犹豫'], ['taunt', '挑衅']]) {
            if (this.State[key].rounds > 0) {
                this.State[key].rounds = 0;
                cleared.push(label);
            }
        }
        if (cleared.length) this.Manger.Record.pushRecord(this, `的【${{ louying: '镂影', taie: '泰阿', dajiang: '大将', renfeng: '仁风', bolang: '博浪', bieming: '别鸣' }[this.Treasure.id] || '奋髯'}·清毅】洞察解除${cleared.join('、')}`, 1);
    }

    registerLouyingDamage(target, damageInfo, realDamage) {
        if (this.Treasure?.id !== 'louying' || realDamage <= 0) return;
        if (damageInfo.type === 1 && target.BattleCamp !== this.BattleCamp) {
            const hits = (this.Storage.louyingAttackHits || 0) + 1;
            this.Storage.louyingAttackHits = hits;
            if (hits % 4 === 0) {
                this.Storage.louyingPending = (this.Storage.louyingPending || 0) + 1;
                this.Manger.Record.pushRecord(this, `的【镂影·穿影】累计${hits}次攻击伤害，下次行动前追加攻击`, 1);
            }
        }
        if (this.Treasure.forge === 'shanzhan' && [1, 2, 4].includes(damageInfo.type)) {
            const previous = this.Storage.louyingShanzhanStacks || 0;
            const next = Math.min(this.Treasure.forgeValue, previous + 1);
            this.Storage.louyingShanzhanStacks = next;
            if (next > previous) this.Manger.Record.pushRecord(this, `的【镂影·善战】叠加至${next}层，攻击与策略伤害提高${next * 2}%`, 1);
        }
    }

    applyTreasureBeforeAction() {
        if (this.Treasure?.id === 'shanjun') {
            const ownMainBonus = Object.values(this.State.attackDamageAdd).filter(state =>
                state?.hero === this && state?.from?.id === this.Skill && Number.isFinite(state.value) && state.value > 0)
                .reduce((sum, state) => sum + state.value, 0);
            this.Storage.shanjunHuxiaoRate = Math.floor(ownMainBonus / 30);
            this.Storage.shanjunHuxiaoRound = this.Manger.Round;
            if (this.Storage.shanjunHuxiaoRate) this.Manger.Record.pushRecord(this,
                `的【山君·虎啸】自身主战法提供攻击增伤${ownMainBonus}%，本回合追击发动率基础提高${this.Storage.shanjunHuxiaoRate}%（受士气影响）`, 1);
        }
        if (this.Treasure?.id !== 'louying') return;
        const pending = this.Storage.louyingPending || 0;
        this.Storage.louyingPending = 0;
        for (let i = 0; i < pending && this.Arms > 0 && !this.Manger.Over; i++) {
            const enemies = this.BattleCamp === 'blue' ? this.Manger.RedTeam.hero : this.Manger.BlueTeam.hero;
            const eligible = enemies.filter(hero => hero.Arms > 0 && Math.abs(this.Index - hero.Index) <= 3);
            if (!eligible.length) {
                this.Manger.Record.pushRecord(this, '的【镂影·穿影】因3距离内没有敌军而未触发', 1);
                break;
            }
            const target = eligible[Math.floor(random() * eligible.length)];
            this.Manger.Record.pushActionRecord(this, target, '的【镂影·穿影】对', '发动攻击（伤害率20%）', 1);
            target.beHurt(this, { type: 1, rate: 20 }, LOUYING_CHUANYING);
        }
    }

    activateMaliangRound() {
        if (!this.Storage.maliangCommand || ![3, 5, 7].includes(this.Manger.Round) || this.Arms <= 0) return;
        const allies = this.BattleCamp === 'blue' ? this.Manger.BlueTeam.hero : this.Manger.RedTeam.hero;
        const reduction = keepTwoDecimal(24 * (1 + (this.Attrs.int - 80) / 156.96));
        for (const ally of allies) {
            if (ally.Arms <= 0 || ally.blocksCommandEffect(this.Storage.maliangCommand)) continue;
            ally.Storage.maliangSharedRound = this.Manger.Round;
            const reductionScope = availableReduction(ally, this.Storage.maliangCommand, this);
            if (!reductionScope) {
                this.Manger.Record.pushRecord(ally, '的【雅虑适时】同心仍生效', 1);
                continue;
            }
            ally.Storage.maliangReduction = { appliedRound: this.Manger.Round, value: reduction, source: this, skill: this.Storage.maliangCommand, reductionScope };
            this.Manger.Record.pushRecord(ally, `的【雅虑适时】进入同心状态，${reductionScope.label}${reduction}%，持续1回合`, 1);
        }
    }

    tryChengyuDebuff(kind, source) {
        if (!source || source.BattleCamp === this.BattleCamp || this.Arms <= 0) return false;
        if (kind === 'defense' || kind === 'siege') {
            const effect = this.Storage.chengyuDefense;
            if (!effect?.source || effect.source.Arms <= 0) return false;
            const chance = effect.source.getRealSkillRate(50);
            if (!getRandomBool(chance)) return false;
            this.Manger.Record.pushRecord(this, `的【审时定计】抵御了${kind === 'siege' ? '围困' : '控制'}效果`, 1);
            return true;
        }
        if (kind !== 'special') return false;
        const effect = this.Storage.chengyuOffense;
        const chengyu = effect?.source;
        if (!chengyu || chengyu.Arms <= 0 || chengyu.BattleCamp === this.BattleCamp) return false;
        const chance = chengyu.getRealSkillRate(50);
        if (!getRandomBool(chance)) return false;
        const bonus = keepTwoDecimal(30 + (chengyu.Attrs.int - 80) * 0.15);
        this.Storage.chengyuDamageTaken = { round: this.Manger.Round, value: bonus, source: chengyu };
        this.Manger.Record.pushActionRecord(chengyu, this, '的【审时定计】使', `本回合受到所有伤害提高${bonus}%`, 1);
        const target = chengyu.getRecoveryTargets(5, 1, chengyu.isRage() ? 1 : 2)[0];
        if (target) target.revocer(calcRecover(chengyu, 65, 0.325, 2), chengyu, '审时定计');
        return true;
    }

    applyTaunt(source, skill, rounds = 1) {
        this.tryChengyuDebuff('special', source);
        const current = this.State.taunt;
        if (current.rounds > 0 && current.from.hero !== source) return;
        // 刷新时保留已经开始的行动，再计算后续受挑衅影响的行动。
        const currentAction = Number(this.StateFlag.taunt && current.rounds > 0);
        const taunt = { rounds: Math.max(current.rounds, rounds + currentAction), from: { hero: source, skill } };
        this.State.taunt = taunt;
        if (this.State.taunt === taunt) {
            this.Manger.Record.pushActionRecord(source, this, `的【${skill.name}】使`, `陷入挑衅，持续${taunt.rounds - currentAction}回合`, 1);
        }
    }

    applyNoRecoverUntil(until, source, skill) {
        if (this.blocksCommandEffect(skill, source)) return false;
        if (this.Storage.lianzhongSiegeImmunityUntil > this.Manger.Round) {
            this.Manger.Record.pushRecord(this, '的【敛众定气】免疫了本次围困', 1);
            return false;
        }
        if (this.tryChengyuDebuff('siege', source)) return false;
        const type = skill?.type ?? 0;
        if (this.State.noRecoverUntil <= this.Manger.Round) this.Storage.siegeBySourceType = {};
        const siege = this.Storage.siegeBySourceType ??= { 0: this.State.noRecoverUntil || 0 };
        siege[type] = Math.max(siege[type] || 0, until);
        this.State.noRecoverUntil = Math.max(this.State.noRecoverUntil || 0, until);
        return true;
    }

    tryQiqinDefense(kind, attacker) {
        const effect = this.Storage.qiqinQizong;
        if (!effect || effect.completed || this.Manger.Round < 1 || !attacker) return false;
        effect.count++;
        const chance = effect.source.getRealSkillRate(effect.skill.defenseRate);
        const blocked = getRandomBool(chance);
        this.Manger.Record.pushRecord(this,
            `的【${effect.skill.name}】第${effect.count}/7次${kind}判定（${chance}%）：${blocked ? (kind === '伤害' ? '规避' : '抵御') : '未触发'}`, 1);
        if (effect.count === 7) {
            effect.completed = true;
            effect.pendingRound = this.Manger.Round + 1;
            this.Manger.Record.pushRecord(effect.source,
                `的【${effect.skill.name}】7次判定结束，最终效果将在第${effect.pendingRound}回合开始时判定`, 1);
        }
        return blocked;
    }

    resolveQiqinQizong() {
        const effect = this.Storage.qiqinQizong;
        if (!effect?.completed || effect.resolved || effect.pendingRound !== this.Manger.Round) return;
        effect.resolved = true;
        const chance = effect.source.getRealSkillRate(effect.skill.finalRate);
        if (!getRandomBool(chance)) {
            this.Manger.Record.pushRecord(effect.source, `的【${effect.skill.name}】最终判定（${chance}%）：未触发`, 1);
            return;
        }
        const enemies = effect.source.BattleCamp === 'blue' ? this.Manger.RedTeam.hero : this.Manger.BlueTeam.hero;
        const living = enemies.filter(hero => hero.Arms > 0);
        const damage = hero => Object.entries(this.Manger.Stats[hero.BattleCamp] || {})
            .filter(([key]) => key.startsWith(`${hero.Index}:`))
            .reduce((sum, [, entry]) => sum + entry.damage, 0);
        const target = living.sort((a, b) => damage(b) - damage(a))[0];
        if (!target) return;
        if (target.blocksCommandEffect(effect.skill, effect.source)) return;
        target.Storage.qiqinAllDamageSub = { round: this.Manger.Round, value: 9999, source: effect.source };
        this.Manger.Record.pushActionRecord(effect.source, target, `的【${effect.skill.name}】使`,
            `本回合造成所有伤害降低9999%（${chance}%判定成功）`, 1);
    }

    absorbYuxiDamage(damage) {
        const seal = this.Storage.yuxi;
        if (!seal || damage <= 0 || seal.source.Arms <= 0) return damage;
        const absorbed = Math.min(damage, Math.round(damage * seal.rate / 100));
        seal.source.Storage.yuxiAbsorbed = (seal.source.Storage.yuxiAbsorbed || 0) + absorbed;
        this.Manger.Record.pushActionRecord(seal.source, this, '的【玉玺】效果为',
            `承担了${absorbed}兵力的伤害(${seal.source.Storage.yuxiAbsorbed})，剩余${damage - absorbed}伤害`, 1);
        return damage - absorbed;
    }

    settleYuxiDamage(source, skill, damage, damageInfo) {
        if (this.Manger.Over || this.Arms <= 0 || damage <= 0) return;
        // 本次只承担一次，重新承担的部分累计到下一回合。玉玺无视规避与增减伤。
        this.Manger.Record.pushActionRecord(null, this, '【玉玺】对', `发动策略攻击（${damage}伤害）`, 1);
        const remaining = this.absorbYuxiDamage(damage);
        const loss = Math.min(this.Arms, remaining);
        this.Arms -= loss;
        this.HurtArms += Math.floor(loss * 0.95);
        if (this.Arms === 0) this.HurtArms = Math.floor(this.HurtArms * 0.6);
        this.Manger.addStat(source, skill, loss, 0);
        this.Manger.Record.pushActionRecord(source, this, '【玉玺】的效果使', `损失了${loss}兵力(${this.Arms})`, 1);
        if (this.Posname === '大营' && this.Arms === 0) this.Manger.Over = true;
        if (loss > 0) this.callHook('实际受伤后', loss, damageInfo, source);
    }

    // 仅在效果确认施加后、属性写入前调用。到期、净化和撤销不属于新效果。
    beforeAttributeChange(attribute, delta) {
        if (this.Manger.Round >= 1 && delta && this.Arms > 0) {
            this.callHook('属性施加前', attribute, delta > 0);
        }
    }

    applyAttributeDelta(attribute, delta, { exact = false } = {}) {
        this.beforeAttributeChange(attribute, delta);
        const before = this.Attrs[attribute];
        // 需要按原值撤销的临时效果保留精度，撤销本身不触发属性效果。
        this.Attrs[attribute] = exact ? before + delta : keepTwoDecimal(before + delta);
        if (delta < 0 && this.Attrs[attribute] < before) this.triggerAttributePanic(attribute);
    }

    triggerAttributePanic(attribute) {
        const panic = this.State.continuousDamage['恐慌'];
        const remaining = panic?.attributeRemaining;
        if (!(remaining?.[attribute] > 0) || this.Arms <= 0 || this.Manger.Over) return;
        // 先扣次数，避免受伤事件嵌套时重复使用最后一次。
        remaining[attribute]--;
        const label = { atk: '攻击', def: '防御', int: '谋略', spd: '速度' }[attribute];
        this.Manger.Record.pushRecord(this,
            `因${label}降低触发【${panic.skill.name}】恐慌（该属性剩余${remaining[attribute]}次）`, 1);
        this.dealContinuousDamage('恐慌', panic);
        if (this.State.continuousDamage['恐慌'] === panic && Object.values(remaining).every(n => n === 0)) {
            delete this.State.continuousDamage['恐慌'];
        }
    }

    applyAttributeIncrease(skill, values, { origin = false, refresh = false, stack = false } = {}) {
        const increases = this.Storage.attributeIncreases ??= new Map();
        const applied = [];
        for (const [attribute, value] of Object.entries(values)) {
            if (!Number.isFinite(value) || value <= 0) continue;
            const key = stack ? Symbol(attribute) : `${skill.type}:${attribute}`;
            const current = increases.get(key);
            if (current && (current.value > value ||
                (current.value === value && !(refresh && current.skillId === skill.id)))) continue;
            this.beforeAttributeChange(attribute, value);
            const effect = { value, origin, skillId: skill.id };
            this.Attrs[attribute] = keepTwoDecimal(this.Attrs[attribute] + value - (current?.value ?? 0));
            const originDelta = (origin ? value : 0) - (current?.origin ? current.value : 0);
            if (originDelta) this.OriginAttrs[attribute] = keepTwoDecimal(this.OriginAttrs[attribute] + originDelta);
            increases.set(key, effect);
            applied.push([key, attribute, effect]);
        }
        if (!applied.length) return;
        return () => {
            for (const [key, attribute, effect] of applied) {
                if (increases.get(key) !== effect) continue;
                this.Attrs[attribute] = keepTwoDecimal(this.Attrs[attribute] - effect.value);
                if (effect.origin) this.OriginAttrs[attribute] = keepTwoDecimal(this.OriginAttrs[attribute] - effect.value);
                increases.delete(key);
            }
        };
    }

    applyChijieStack(attribute) {
        const effect = this.Storage.chijieZhenxi;
        if (!effect || this.Arms <= 0 || effect.stacks[attribute] >= 4) return;
        const label = { atk: '攻击', int: '谋略', def: '防御' }[attribute];
        const bonus = effect.perStack[attribute];
        effect.stacks[attribute]++;
        const remove = this.applyAttributeIncrease(effect.skill, { [attribute]: bonus * effect.stacks[attribute] });
        if (!remove) return;
        effect.remove[attribute] = remove;
        this.Manger.Record.pushActionRecord(effect.source, this, `的【${effect.skill.name}】使`,
            `${label}提高${bonus}（当前${effect.stacks[attribute]}/4层）`, 1);
    }

    // 满级铁壁营和单骑预备可能同时命中，先分别判定，再统一记录一次零兵损。
    resolvePreparedEvasion(key, iron = false) {
        const pending = this.Storage[key];
        const panzhen = key === 'panzhenEvasion';
        const name = panzhen ? '磐阵善守' : '单骑救主';
        const { Record } = this.Manger;
        if (iron) {
            this.Storage.ironCampFirstDamageImmunity = false;
            Record.pushRecord(this, '的【铁壁营】免疫了首次受到的伤害', 1);
        }
        let evaded = iron;
        if (pending) {
            this.Storage[key] = panzhen ? null : false;
            const chance = pending.chance ?? 100;
            Record.pushRecord(this, `的【${name}】规避当前生效几率为${chance}%`, 1);
            // 保留两种战法原有的随机数消耗，铁壁营成功也要判定单骑。
            if ((!panzhen && chance >= 100) || getRandomBool(chance)) {
                evaded = true;
                Record.pushRecord(this, `的【${name}】规避了本次伤害`, 1);
            } else {
                Record.pushRecord(this, `的【${name}】规避未生效`, 1);
            }
        }
        if (evaded) Record.pushRecord(this, `损失 0 兵力(${this.Arms})`, 1);
        if (iron) Record.pushRecord(this, '的【铁壁营】规避(设施)效果消失了', 1);
        if (pending) Record.pushRecord(this, `的【${name}】规避(预备)效果消失了`, 1);
        return evaded;
    }

    //受到伤害
    /*
        damageInfo {
            rate //伤害率
            type //伤害类型 暂定 1物理 2谋略
        }
    */
    beHurt(attacker, damageInfo, skill = null, num = null, record = false) {
        if(this.Manger.Over == true)return;
        const commandSnapshot = num != null && damageInfo.commandSnapshot;
        const passiveReductionOnly = commandSnapshot && damageInfo.passiveReductionOnly;
        if (!damageInfo.activeTargetRedirected && !damageInfo.dianweiRedirected && skill?.type === 2 &&
            !damageInfo.isCounterattack && !damageInfo.isSplitAttack) {
            const chosen = attacker.getTianzizhaolingTarget('主动战法首次伤害') ||
                ([1, 2].includes(damageInfo.type) ? attacker.resolveDingjunshanAim(this, '主动战法首次伤害') : this);
            if (chosen !== this) return chosen.beHurt(attacker, { ...damageInfo, activeTargetRedirected: true }, skill, num, record);
        }
        if (this.blocksCommandEffect(skill, attacker)) return;
        if (damageInfo.type === 1 && this.Manger.Round >= 1 && this.Manger.Round <= 3 &&
            attacker.BattleCamp !== this.BattleCamp && !damageInfo.dianweiRedirected) {
            const allies = this.BattleCamp === 'blue' ? this.Manger.BlueTeam.hero : this.Manger.RedTeam.hero;
            const dianwei = allies.find(hero => hero !== this && hero.Arms > 0 && hero.Storage.dianweiGuard);
            if (dianwei) {
                this.Manger.Record.pushActionRecord(dianwei, this, '的【舍身卫主】替', '承担攻击伤害', 1);
                return dianwei.beHurt(attacker, { ...damageInfo, dianweiRedirected: true }, skill, num, record);
            }
        }
        if (damageInfo.yuxiSettlement) return this.settleYuxiDamage(attacker, skill, num, damageInfo);
        // 白衣、匠心及势无加持的烈火已在施加时标记无视规避，不能消耗铁壁营的首次规避。
        const liehuoSnapshot = skill?.id === 1071 && damageInfo.type === 4;
        // 仅手动引爆按旧火保存的单跳值逐次结算。保留规避、分摊、实际兵损及受伤响应。
        const detonation = liehuoSnapshot && damageInfo.detonate && num != null;
        const useLiveModifiers = !commandSnapshot && !detonation;
        const skipHitBonuses = passiveReductionOnly || detonation;
        const bypassEvasion = (commandSnapshot || liehuoSnapshot) && damageInfo.ignoreEvasion;
        const guoshiActive = this.Manger.Round >= 1 && this.Manger.Round <= attacker.Storage.guoshiIgnoreEvasionUntil;
        if (attacker.Storage.jixianIgnoreEvasion || guoshiActive) damageInfo = { ...damageInfo, ignoreEvasion: true };
        if (['xushibishou', 'xuanyi', 'kunwu', 'minghong'].includes(attacker.Treasure?.id) && attacker.Treasure.forge === 'shipo' &&
            this.Manger.Round >= 1 && this.Manger.Round <= attacker.Treasure.forgeValue &&
            skill?.id === attacker.Skill && [2, 3].includes(skill.type)) {
            damageInfo = { ...damageInfo, ignoreEvasion: true };
        }
        if (attacker.Treasure?.id === 'fenran' && damageInfo.isBasicAttack) {
            getDamageAddition(attacker, this, damageInfo, skill);
            const bonus = damageInfo.damageModifiers.entries
                .filter(entry => entry.hero === attacker.Name && entry.value > 0)
                .reduce((sum, entry) => sum + entry.value, 0);
            if (bonus > 250) {
                damageInfo.ignoreEvasion = true;
                attacker.Manger.Record.pushRecord(attacker, `的【奋髯·奋武】增伤累计${bonus}%，本次普攻无视规避`, 1);
            }
        }
        if (!commandSnapshot && !liehuoSnapshot && attacker.Storage.shiwuIgnoreNextDamage) {
            damageInfo = { ...damageInfo, ignoreEvasion: true };
            attacker.Storage.shiwuIgnoreNextDamage = false;
            attacker.Manger.Record.pushRecord(attacker, '的【势无虚动】使本次伤害无视规避', 1);
        }
        if (this.Storage.ironCampFirstDamageImmunity && !damageInfo.ignoreEvasion) {
            this.resolvePreparedEvasion('danqiEvasion', true);
            return;
        }
        if (useLiveModifiers && attacker.Storage.martialCampIgnoreFirstCounter && [1, 2, 3, 4].includes(damageInfo.type)) {
            damageInfo = { ...damageInfo, ignoreTroopCounter: true };
            attacker.Storage.martialCampIgnoreFirstCounter = false;
            attacker.Manger.Record.pushRecord(attacker, '的【尚武营】使首次攻击无视兵种相克', 1);
        }
        const muyi = this.Storage.muyiEvasion;
        if (muyi && !bypassEvasion && [1, 2].includes(damageInfo.type)) {
            delete this.Storage.muyiEvasion;
            this.Manger.Record.pushRecord(this, damageInfo.ignoreEvasion
                ? `的【${muyi.skill.name}】首次规避被无视`
                : `的【${muyi.skill.name}】规避了首次攻击`, 1);
            if (!damageInfo.ignoreEvasion) return;
        }
        const zhongyuan = this.InfantryType === ZHONGYUAN_INFANTRY.id;
        if (zhongyuan && !damageInfo.ignoreEvasion && this.Manger.Round >= 1 &&
            this.Manger.Round <= ZHONGYUAN_INFANTRY.evasionRounds) {
            const chance = ZHONGYUAN_INFANTRY.evasionChance;
            const evaded = getRandomBool(chance);
            this.Manger.Record.pushRecord(this,
                `的【重垣军·止戈】规避判定（${chance}%）：${evaded ? '免疫本次伤害' : '未触发'}`, 1);
            if (evaded) return;
        }
        const kongchengChance = this.Storage.kongchengEvasionChance;
        if (kongchengChance && !damageInfo.ignoreEvasion && this.Manger.Round >= 1 && this.Manger.Round <= 2) {
            const evaded = getRandomBool(kongchengChance);
            this.Manger.Record.pushRecord(this,
                `的【空城】规避判定（${kongchengChance.toFixed(1)}%）：${evaded ? '进入规避状态，免疫本次伤害' : '未触发'}`, 1);
            if (evaded) return;
        }
        if (!damageInfo.ignoreEvasion && this.tryQiqinDefense('伤害', attacker)) return;
        // 磐阵的单次规避按受击消耗，登记回合只用于追溯，和本回合的首击减伤独立。
        if (!commandSnapshot && !damageInfo.ignoreEvasion && this.Storage.panzhenEvasion &&
            this.resolvePreparedEvasion('panzhenEvasion')) return;
        if (this.Storage.jiuxiHuanglongEvades > 0 && !damageInfo.ignoreEvasion) {
            this.Storage.jiuxiHuanglongEvades--;
            this.Manger.Record.pushRecord(this, `的【九锡黄龙】规避了本次伤害（剩余${this.Storage.jiuxiHuanglongEvades}次）`, 1);
            return;
        }
        if (this.Storage.cunsiEvasion && !damageInfo.ignoreEvasion && [1, 2].includes(damageInfo.type)) {
            delete this.Storage.cunsiEvasion;
            this.Manger.Record.pushRecord(this, '的【存嗣流愿】规避了本次伤害', 1);
            return;
        }
        if (this.Storage.evadeNextDamage && !damageInfo.ignoreEvasion) {
            const evasion = this.Storage.evadeNextDamage.skill;
            this.Storage.evadeNextDamage = false;
            const source = damageInfo.kind || skill?.name;
            this.Manger.Record.pushRecord(this, evasion
                ? `的【${evasion.name}】规避了本次伤害${source ? `（${source}）` : ''}`
                : '规避了本次伤害', 1);
            return;
        }
        if (this.Storage.weiciEvasionRound === this.Manger.Round && !damageInfo.ignoreEvasion) {
            delete this.Storage.weiciEvasionRound;
            this.Manger.Record.pushRecord(this, '的【伪刺】规避了本次伤害', 1);
            return;
        }
        if (this.Storage.danqiEvasion && !damageInfo.ignoreEvasion &&
            this.resolvePreparedEvasion('danqiEvasion')) return;
        if (this.Storage.daluEvadeNextDamage && !damageInfo.ignoreEvasion) {
            this.Storage.daluEvadeNextDamage = false;
            this.Manger.Record.pushRecord(this, '的【大橹·避险】规避了本次伤害', 1);
            return;
        }
        if (this.Storage.lieyingEvades > 0 && !damageInfo.ignoreEvasion) {
            const remaining = --this.Storage.lieyingEvades;
            const evaded = getRandomBool(50);
            this.Manger.Record.pushRecord(this,
                `的【列营守险】规避判定：${evaded ? '成功' : '失败'}（剩余${remaining}次）`, 1);
            if (evaded) return;
        }
        if ([1, 2, 3, 4].includes(damageInfo.type)) {
            this.applyChijieStack('def');
            // 匠心不竭只在准备回合预计算时叠谋略，后续三种持续伤害只结算快照。
            const yueyingTick = damageInfo.commandSnapshot && skill?.id === 1140;
            if (num != null && !yueyingTick && damageInfo.chijieSnapshotRound !== this.Manger.Round) {
                attacker.applyChijieStack?.([1, 3].includes(damageInfo.type) ? 'atk' : 'int');
            }
        }
        // 健卒不殆每次受伤独立判定；士气使用受伤者当前值。
        const jianzu = !detonation && this.Storage.jianzuBudai;
        const jianzuScale = jianzu ? 1 + ((jianzu.battleLevel ?? 10) - 1) / 9 : 0;
        const jianzuReduction = Math.round(25 * jianzuScale * 10) / 10;
        const reductionRate = jianzu ? this.getRealSkillRate(50) : 0;
        const jianzuTriggered = jianzu && getRandomBool(reductionRate);
        const jishiCharges = useLiveModifiers ? this.Storage.xinghanJishiCharges || [] : [];
        const jishiReduction = jishiCharges.reduce((sum, charge) => sum + charge.value, 0);
        const jishiReductions = Object.entries(jishiCharges.reduce((groups, charge) => {
            const name = treasureSpecs[charge.source?.Treasure?.id]?.name || '星汉';
            groups[`${name}·济世`] = (groups[`${name}·济世`] || 0) + charge.value;
            return groups;
        }, {})).map(([name, value]) => ({ name, value }));
        const buquStacks = this.Storage.xinghanBuquRound === this.Manger.Round
            ? this.Storage.xinghanBuquStacks || 0 : 0;
        const buquReduction = hasTreasureForge(this.Treasure, 'buqu')
            ? buquStacks * this.Treasure.forgeValue : 0;
        const weishiReduction = hasTreasureForge(this.Treasure, 'weishi') &&
            attacker.Cost < this.Cost ? this.Treasure.forgeValue : 0;
        const xinghanDynamicReduction = jishiReduction + buquReduction + weishiReduction;
        const taieFirstReduction = useLiveModifiers && this.Treasure?.id === 'taie' && this.Manger.Round >= 1 &&
            this.Storage.taieFirstDamageRound !== this.Manger.Round ? 20 : 0;
        const panzhen = !passiveReductionOnly && this.Storage.panzhenProtection;
        const panzhenReduction = panzhen?.round === this.Manger.Round && [1, 2].includes(damageInfo.type) &&
            !panzhen.attackUsed && !panzhen.strategyUsed
            ? LARGE_DAMAGE_REDUCTION : 0;
        const jixianFront = !passiveReductionOnly && this.Storage.jixianFront;
        const jixianReduction = jixianFront?.round === this.Manger.Round && !jixianFront.used && [1, 2].includes(damageInfo.type) ? 50 : 0;
        // 同一段群攻共用 attackGroup。首个有效目标消耗次数，后续目标只复用本段的次数效果。
        // 各目标的防御、规避、受伤事件仍独立结算，追加攻击另建一组。
        const group = damageInfo.attackGroup;
        const bonuses = group?.spent ?? attacker.Storage;
        const shengbingBonus = skill?.type === 2 && bonuses.shengbingStacks &&
            (attacker.LandGuard ? attacker.Skills[skill.id] === skill : skill.id === attacker.Skill)
            ? keepTwoDecimal(bonuses.shengbingStacks * attacker.Storage.shengbingPerStack) : 0;
        const wenfaSource = !passiveReductionOnly && damageInfo.type === 2 ? this.State.wenfaSource : null;
        const danqiReduction = attacker.getState('allDamageSub', 1, true);
        const qizheng = useLiveModifiers && [2, 4].includes(damageInfo.type) ? this.Storage.fulongQizheng : null;
        const hitModifiers = [];
        const activeHit = !commandSnapshot && skill?.type === 2 && [1, 2, 3, 4].includes(damageInfo.type);
        const jihuo = activeHit && this.Storage.jihuoVulnerability;
        const protection = activeHit && this.Storage.fuwangProtection;
        if (protection) hitModifiers.push({ name: protection.skill.name, value: -protection.value, hero: protection.source });
        if (jihuo) hitModifiers.push({ name: jihuo.skill.name, value: jihuo.value, hero: jihuo.source });
        const passiveHitModifiers = commandSnapshot ? [] : hitModifiers;
        const rattanArmor = this.InfantryType === RATTAN_INFANTRY.id;
        const fireDamage = rattanArmor && (damageInfo.type === 4 && /燃烧|焚烧|火攻/.test(damageInfo.kind || '') ||
            damageInfo.type === 2 && (damageInfo.kind === '火攻' || /火攻|火辎|火势风威/.test(skill?.name || '')));
        let jiezhong, firstDamageBonus;
        // 白衣、匠心已在指挥阶段确定增减伤，命中时不读取或消耗其他临时效果。
        if (!skipHitBonuses) {
            // 阵舞随实际控制生效和消失。命中时再判断，避免预存的持续伤害锁定增伤。
            const dancer = this.getZhangriSource();
            if (dancer) passiveHitModifiers.push({ name: '障日·阵舞', value: 24, hero: dancer });
            // 只在命中时结算次数增伤，避免持续伤害在施加时锁定全部跳数的增伤。
            jiezhong = [2, 4].includes(damageInfo.type) && bonuses.jiezhongBonus;
            if (jiezhong) passiveHitModifiers.push({ name: jiezhong.skill.name, value: jiezhong.value, hero: jiezhong.source });
            const huiyan = attacker.Storage.huiyanLongfeng;
            if (huiyan?.bonus) passiveHitModifiers.push({ name: '徽言龙凤', value: huiyan.bonus, hero: huiyan.source });
            if (this.Storage.peachGardenStacks > 0) {
                passiveHitModifiers.push({ name: '称号·桃园结义',
                    value: -this.Storage.peachGardenStacks * peachGardenTitle.reductionPerStack });
            }
            if (zhongyuan && this.BattleCamp === 'red' && [1, 2, 3, 4].includes(damageInfo.type)) {
                passiveHitModifiers.push(ZHONGYUAN_INFANTRY.defenseReduction);
            }
            if (rattanArmor && !fireDamage && [1, 2, 3, 4].includes(damageInfo.type)) {
                passiveHitModifiers.push({ name: '藤甲兵·藤甲', value: -RATTAN_INFANTRY.reduction });
            }
            if ([1, 2, 3, 4].includes(damageInfo.type)) {
                appendCommandReductions(this, damageInfo.type, passiveHitModifiers);
                const vulnerability = this.Storage.dangdiZhijueVulnerability;
                if (vulnerability) passiveHitModifiers.push(...vulnerability.values());
                const penalty = attacker.Storage.jiuchiRoulin;
                const round = this.Manger.Round;
                if (penalty && round === 3) {
                    passiveHitModifiers.push({ name: penalty.skill.name, value: -LARGE_DAMAGE_REDUCTION, hero: penalty.source });
                }
                const middle = attacker.Storage.xingbingZhiji;
                if (round >= 1 && round <= 4 && middle?.firstDamageBonus && (group?.spent?.firstDamageBonus || middle.usedRound !== round)) {
                    firstDamageBonus = middle;
                    passiveHitModifiers.push({ name: middle.name, value: middle.firstDamageBonus, hero: middle.hero });
                }
            }
        }
        if (qizheng) {
            hitModifiers.push({ name: '伏龙军·奇正', value: FULONG_CAVALRY.strategyDamageBonus, hero: qizheng.source });
        }
        if (this.CommandImmune && !liehuoSnapshot) hitModifiers.push({ name: '象兵·野性', value: -10 });
        if (this.Storage.duanshouReduction && reductionApplies(this.Storage.duanshouEffect, damageInfo.type)) {
            passiveHitModifiers.push({ name: '断首何怒', value: -this.Storage.duanshouReduction });
        }
        const manwang = this.Storage.manwangReduction;
        const manwangActive = reductionApplies(manwang, damageInfo.type);
        if (manwangActive) passiveHitModifiers.push(manwang);
        if (reductionApplies(this.Storage.bubuWeiying, damageInfo.type)) passiveHitModifiers.push(this.Storage.bubuWeiying);
        const duanshou = (damageInfo.type === 1 || damageInfo.type === 2) && attacker.Storage.duanshouNextAttack;
        if (duanshou) passiveHitModifiers.push({ name: '断首何怒', value: -duanshou.value, hero: duanshou.source });
        const rattanAssault = (damageInfo.type === 1 || damageInfo.type === 2) && attacker.Storage.rattanAssault;
        if (rattanAssault) {
            passiveHitModifiers.push({ name: rattanAssault.skill.name, value: -rattanAssault.value, hero: rattanAssault.source });
        }
        const physicalDamage = damageInfo.type === 1 || damageInfo.type === 3;
        // 始计和青丘媚祸在命中时取值。同段群攻共享首个有效目标的效果，途中新增的层数留给下一段。
        const nextDamage = !skipHitBonuses && [1, 2, 3, 4].includes(damageInfo.type) &&
            (group?.spent ? group.spent.nextDamage : attacker.nextDamageStates());
        if (nextDamage) {
            const bonus = nextDamage[physicalDamage ? 'attackDamageAdd' : 'inteDamageAdd'];
            const penalty = nextDamage[physicalDamage ? 'attackDamageSub' : 'inteDamageSub'];
            if (bonus) passiveHitModifiers.push({ name: bonus.from.name, value: bonus.value, hero: bonus.hero });
            if (penalty) passiveHitModifiers.push({ name: penalty.from.name, value: -penalty.value, hero: penalty.hero });
        }
        // 概率降伤在命中时判定，同一段群攻共用结果，不提前写入持续伤害快照。
        const outgoing = attacker.State[physicalDamage ? 'attackDamageSub' : 'inteDamageSub'].command;
        if (!skipHitBonuses && outgoing?.from?.hitReductionChance && [1, 2, 3, 4].includes(damageInfo.type)) {
            const chance = outgoing.hero.getRealSkillRate(outgoing.from.hitReductionChance);
            const reduced = group?.outgoingReduced ?? getRandomBool(chance);
            if (group) group.outgoingReduced = reduced;
            if (reduced) passiveHitModifiers.push({ name: outgoing.from.name, value: -outgoing.value, hero: outgoing.hero });
            this.Manger.Record.pushRecord(attacker,
                `受【${outgoing.from.name}】影响（${chance}%），对${this.Name}的本次伤害${reduced ? `降低${outgoing.value}%` : '未降低'}`, 1);
        }
        const qinlue = !commandSnapshot && physicalDamage && attacker.Storage.qinlueRuhuo;
        if (qinlue && getRandomBool(attacker.getRealSkillRate(30))) {
            hitModifiers.push({ name: qinlue.skill.name, value: qinlue.damageBonus, hero: attacker });
        }
        // 闪击只影响下一次直接攻击。同一段群攻共享降幅，动摇等持续伤害不消耗次数。
        const shanji = !commandSnapshot && damageInfo.type === 1 && bonuses.shanjiNextAttack;
        if (shanji) hitModifiers.push({ name: shanji.skill.name, value: -LARGE_DAMAGE_REDUCTION, hero: shanji.source });
        const zhanshang = this.Storage.zhanshangWuwei;
        if (zhanshang && physicalDamage) {
            const reduced = getRandomBool(30);
            if (reduced) passiveHitModifiers.push({ name: zhanshang.skill.name, value: -zhanshang.reduction });
            this.Manger.Record.pushRecord(this,
                `的【${zhanshang.skill.name}】减伤判定（30%）：${reduced ? `成功，本次伤害降低${zhanshang.reduction}%` : '未触发'}`, 1);
        }
        if (!detonation && this.Storage.chanceDamageReductions && [1, 2, 3, 4].includes(damageInfo.type)) {
            for (const effect of Object.values(this.Storage.chanceDamageReductions)) {
                const chance = this.getRealSkillRate(effect.chance);
                const reduced = getRandomBool(chance);
                if (reduced) passiveHitModifiers.push({ name: effect.name, value: -effect.reduction });
                this.Manger.Record.pushRecord(this,
                    `的【${effect.name}】减伤判定（${chance}%）：${reduced ? `成功，本次伤害降低${effect.reduction}%` : '未触发'}`, 1);
            }
        }
        const whiteCloakHit = useLiveModifiers && this.InfantryType === WHITE_CLOAK_INFANTRY.id && this.Manger.Round >= 1 &&
            [1, 2, 3, 4].includes(damageInfo.type);
        const firstWhiteCloakHit = whiteCloakHit && !this.Storage.whiteCloakFirstHitTaken;
        if (whiteCloakHit && this.Manger.Round <= WHITE_CLOAK_INFANTRY.firstActionRounds) {
            hitModifiers.push(WHITE_CLOAK_INFANTRY.raidReduction);
        }
        if (firstWhiteCloakHit) hitModifiers.push(WHITE_CLOAK_INFANTRY.ambushReduction);
        const baizhan = this.Storage.baizhanWuqie;
        const baizhanActive = baizhan?.stacks > 0 && [1, 2, 3, 4].includes(damageInfo.type);
        if (baizhanActive) {
            passiveHitModifiers.push({ name: baizhan.name, value: -baizhan.stacks * baizhan.reductionPerStack });
        }
        // 已生效的同类被动减伤优先。按本次伤害类型和友军当前状态判断，保留健卒的反击。
        // 百战的层数在受伤后才消耗，最后一层仍占用本次被动减伤。
        const jianzuConflict = jianzuTriggered && (manwangActive ? manwang :
            baizhanActive && { skill: baizhan, hero: this });
        const reduceThisHit = jianzuTriggered && !jianzuConflict;
        const bingwu = this.Storage.bingwuReduction;
        if (reductionApplies(bingwu, damageInfo.type)) passiveHitModifiers.push(bingwu);
        const resolvedInfo = { ...damageInfo, ...(reduceThisHit ? { jianzuReduction } : {}),
            treasureJishiReductions: jishiReductions, xinghanBuquReduction: buquReduction,
            xinghanWeishiReduction: weishiReduction, taieFirstReduction, panzhenReduction, jixianReduction,
            shengbingBonus: num == null ? shengbingBonus : 0,
            danqiReduction: num == null ? danqiReduction : null,
            hitModifiers: num == null ? hitModifiers : null,
            wenfaSource: num == null ? wenfaSource : null };
        const qiqinActive = attacker.Storage.qiqinAllDamageSub?.round === this.Manger.Round;
        const qiqinInSnapshot = damageInfo.damageModifiers?.entries?.some(entry => entry.name === '七擒七纵');
        const applyQiqinToSnapshot = num != null && qiqinActive && !qiqinInSnapshot;
        if (jianzuConflict) {
            this.recordEffectConflict(physicalDamage ? '受到攻击伤害降低' : '受到策略攻击伤害降低',
                { skill: jianzu, hero: this }, jianzuConflict);
        } else if (jianzu) this.Manger.Record.pushRecord(this,
            `的【健卒不殆】减伤判定（${reductionRate}%）：${reduceThisHit ? `成功，本次伤害降低${jianzuReduction}%` : '未触发'}`, 1);
        const taoyuan = !passiveReductionOnly && this.Storage.taoyuanStrategyReduction;
        if (taoyuan && this.Manger.Round >= 1 && this.Manger.Round <= 3 && taoyuan.round !== this.Manger.Round) {
            taoyuan.round = this.Manger.Round;
            taoyuan.remaining = 2;
        }
        const taoyuanActive = damageInfo.type === 2 && taoyuan &&
            this.Manger.Round >= 1 && this.Manger.Round <= 3 && taoyuan.remaining > 0;
        const taoyuanInSnapshot = damageInfo.damageModifiers?.entries?.some(entry => entry.name === '桃源问津');
        const applyTaoyuanToSnapshot = num != null && taoyuanActive && !taoyuanInSnapshot;
        attacker.callHook("攻击前");
        if (num != null && !resolvedInfo.damageModifiers) getDamageAddition(attacker, this, resolvedInfo, skill);
        let realDamage = 0;
        let damage;
        let wenfaAppliedToSnapshot = false;
        if (detonation) {
            damage = num;
        } else if (commandSnapshot) {
            if (reduceThisHit) passiveHitModifiers.push({ name: '健卒不殆', value: -jianzuReduction });
            const result = this.resolveCommandDamageSnapshot(attacker, damageInfo, passiveHitModifiers);
            damage = result.damage;
            resolvedInfo.damageModifiers = result.damageModifiers;
        } else if (num != null) {
            damage = num;
            if ((reduceThisHit || applyQiqinToSnapshot || applyTaoyuanToSnapshot || xinghanDynamicReduction || taieFirstReduction || panzhenReduction || jixianReduction) && [1, 2, 3, 4].includes(damageInfo.type)) {
                // 指挥和持续伤害可能预先算好数值；只折减非兵力基础部分。
                const base = damageInfo.troopBaseDamage ?? (physicalDamage
                    ? attacker.Arms * 373 / (7700 + attacker.Arms)
                    : attacker.Arms * 178 / (6459 + attacker.Arms) / (damageInfo.type === 4 ? 3 : 1));
                const beforeInfo = { ...damageInfo, ignoreQiqin: applyQiqinToSnapshot,
                    ignoreTaoyuan: applyTaoyuanToSnapshot, jianzuReduction: false };
                const before = getDamageAddition(attacker, this, beforeInfo, skill);
                if (wenfaSource) {
                    resolvedInfo.wenfaSource = wenfaSource;
                    wenfaAppliedToSnapshot = true;
                }
                const after = getDamageAddition(attacker, this, resolvedInfo, skill);
                const adjusted = Math.round(base + Math.max(0, num - base) * after / before);
                damage = wenfaAppliedToSnapshot ? adjusted : Math.min(num, adjusted);
            }
            // 指挥战法可能在战前缓存伤害；第三次策略命中不能继续沿用机先的快照增伤。
            if (attacker.Treasure?.id === 'chengying' && [2, 4].includes(damageInfo.type) &&
                (bonuses.chengyingStrategyHits || 0) >= 2 &&
                damageInfo.damageModifiers?.entries?.some(entry => entry.name === '承影·机先')) {
                const base = damageInfo.troopBaseDamage ?? (damageInfo.type === 2
                    ? attacker.Arms * 178 / (6459 + attacker.Arms)
                    : attacker.Arms * 178 / (6459 + attacker.Arms) / 3);
                const before = 100 + damageInfo.damageModifiers.total;
                const after = Math.max(10, before - 20);
                damage += Math.round(Math.max(0, damage - base) * (after / before - 1));
                resolvedInfo.damageModifiers = {
                    ...damageInfo.damageModifiers,
                    total: damageInfo.damageModifiers.total - 20,
                    entries: damageInfo.damageModifiers.entries.filter(entry => entry.name !== '承影·机先')
                };
            }
        } else {
            if (physicalDamage) {
                //物理伤害
                damage = clacAttackDamage(attacker, this, resolvedInfo, skill);
            } else if (damageInfo.type == 2) {
                //策略/火攻伤害
                damage = clacInteDamage(attacker, this, resolvedInfo, skill);
            } else if (damageInfo.type == 4){
                //燃烧/恐慌/妖术伤害
                damage = clacInte2Damage(attacker, this, resolvedInfo, skill);
            }
        }

        // 命中时才生效的增减伤使用快照的兵力基础伤害和增减伤区。
        const snapshotWenfa = num != null && !wenfaAppliedToSnapshot ? wenfaSource : null;
        if (useLiveModifiers && num != null && (shengbingBonus || snapshotWenfa || danqiReduction || hitModifiers.length) && [1, 2, 3, 4].includes(damageInfo.type)) {
            const modifiers = resolvedInfo.damageModifiers;
            const floor = modifiers.entries.find(entry => entry.name === '增减伤下限')?.value || 0;
            const before = 100 + modifiers.total;
            const added = shengbingBonus + (snapshotWenfa ? 20 : 0) - (danqiReduction?.value || 0) +
                hitModifiers.reduce((sum, modifier) => sum + modifier.value, 0);
            const after = Math.max(10, before - floor + added);
            const base = damageInfo.troopBaseDamage ?? (physicalDamage
                ? attacker.Arms * 373 / (7700 + attacker.Arms)
                : attacker.Arms * 178 / (6459 + attacker.Arms) / (damageInfo.type === 4 ? 3 : 1));
            damage += Math.round(Math.max(0, damage - base) * (after / before - 1));
            const entries = modifiers.entries.filter(entry => entry.name !== '增减伤下限');
            if (shengbingBonus) entries.push({ name: '胜兵求战', hero: attacker.Name, value: shengbingBonus });
            if (snapshotWenfa) entries.push({ name: '文伐', hero: snapshotWenfa.Name, value: 20 });
            if (danqiReduction) entries.push({ name: danqiReduction.from.name, hero: danqiReduction.hero.Name, value: -danqiReduction.value });
            for (const { name, value, hero } of hitModifiers) entries.push({ name, value, hero: hero?.Name ?? this.Name });
            const newFloor = after - (before - floor + added);
            if (newFloor) entries.push({ name: '增减伤下限', hero: '', value: newFloor });
            resolvedInfo.damageModifiers = { total: after - 100, entries };
        }

        const weiyuRepeat = attacker.Storage.weiyuRepeat;
        if (!detonation && (attacker.Storage.cijianRepeat?.skill === skill ||
            (weiyuRepeat && weiyuRepeat.skill === attacker.getDamageSourceSkill(skill)))) damage = Math.floor(damage * 0.5);
        const biruiIndex = this.Storage.xpLuxunBirui?.findIndex(layer => layer.source?.BattleCamp === this.BattleCamp) ?? -1;
        if (useLiveModifiers && biruiIndex >= 0 && damage > 0) {
            const [layer] = this.Storage.xpLuxunBirui.splice(biruiIndex, 1);
            damage = Math.max(0, Math.round(damage * (1 - layer.reduction / 100)));
            this.Manger.Record.pushRecord(this, `的【疲兵沮意】避锐使本次伤害降低${layer.reduction}%（剩余${this.Storage.xpLuxunBirui.length}层）`, 1);
            if (getRandomBool(50)) {
                const target = layer.source.getTarget(5, 1)[0];
                if (target) {
                    const baseRate = clacSkillAdditionRate(150, 1.5, layer.source.Attrs.int);
                    target.applyContinuousDamage('疲兵沮意燃烧', layer.source, layer.skill, baseRate, 1);
                }
            }
        }
        if (!skipHitBonuses && this.Storage.tianzizhaolingDamageTaken) {
            damage = Math.round(damage * (1 + this.Storage.tianzizhaolingDamageTaken / 100));
        }
        // A negative damage modifier must never mint troops or consume negative
        // wounded soldiers. Healing is handled separately by the recovery path.
        damage = this.absorbYuxiDamage(Math.max(0, damage));
        // 同心分担以本次结算后的实际伤害为基数，不再经过各分担者的增减伤计算。
        const sharedAllies = !commandSnapshot && this.Storage.maliangSharedRound === this.Manger.Round
            ? (this.BattleCamp === 'blue' ? this.Manger.BlueTeam.hero : this.Manger.RedTeam.hero)
                .filter(hero => hero !== this && hero.Arms > 0 && hero.Storage.maliangSharedRound === this.Manger.Round)
            : [];
        const sharedAmount = sharedAllies.length ? Math.floor(Math.min(Math.max(0, damage), this.Arms) * 0.15) : 0;
        if (sharedAmount) damage = Math.max(0, damage - sharedAmount * sharedAllies.length);
        if (!passiveReductionOnly && damageInfo.type == 2) this.State.nextInteDamageSub = null;
        const armsBeforeHit = this.Arms;
        if (damage >= this.Arms) {
            // 如果伤害大于剩余的兵力 将兵力改为0
            realDamage = this.Arms
            this.Arms = 0;
        } else {
            realDamage = damage;
            this.Arms -= damage;
        }

        const consumeBonus = !detonation && realDamage > 0 && !group?.spent;
        if (group && consumeBonus) {
            const { lightCavalryHits, chengyingStrategyHits, wentaoUsedRound, shengbingStacks,
                lingwukongxuanStacks, jingbianAttackBonus, quanjunAttackBonus } = attacker.Storage;
            group.spent = { lightCavalryHits, chengyingStrategyHits, wentaoUsedRound, shengbingStacks,
                lingwukongxuanStacks, firstDamageBonus: !!firstDamageBonus, quanjunAttackBonus,
                shanjiNextAttack: shanji, nextDamage,
                jiezhongBonus: attacker.Storage.jiezhongBonus,
                jingbianAttackBonus: jingbianAttackBonus && { ...jingbianAttackBonus } };
        }
        if (consumeBonus && firstDamageBonus) firstDamageBonus.usedRound = this.Manger.Round;
        if (consumeBonus && nextDamage) {
            for (const [name, state] of Object.entries(nextDamage)) {
                if (attacker.State[name].command === state) attacker.delState(name, state.from, 1);
            }
        }
        if (realDamage > 0 && jihuo && this.Storage.jihuoVulnerability === jihuo) delete this.Storage.jihuoVulnerability;
        if (realDamage > 0 && protection && --protection.remaining === 0) delete this.Storage.fuwangProtection;
        if (realDamage > 0 && wenfaSource) this.State.wenfaSource = null;
        if (realDamage > 0 && qizheng && this.Storage.fulongQizheng === qizheng) delete this.Storage.fulongQizheng;
        if (consumeBonus && shanji && attacker.Storage.shanjiNextAttack === shanji) {
            delete attacker.Storage.shanjiNextAttack;
            this.Manger.Record.pushRecord(attacker, `受【${shanji.skill.name}】影响，本次攻击伤害大幅降低，效果已消耗`, 1);
        }
        if (realDamage > 0 && duanshou && attacker.Storage.duanshouNextAttack === duanshou) {
            delete attacker.Storage.duanshouNextAttack;
        }
        const huoshou = attacker.Storage.huoshouChongfeng;
        if (realDamage > 0 && huoshou?.nextBonus && damageInfo.isBasicAttack &&
            !damageInfo.isSplitAttack && !damageInfo.isCounterattack) {
            huoshou.nextBonus = 0;
        }
        if (realDamage > 0 && rattanAssault && attacker.Storage.rattanAssault === rattanAssault) {
            delete attacker.Storage.rattanAssault;
        }
        if (consumeBonus && jiezhong && --jiezhong.remaining === 0) {
            delete attacker.Storage.jiezhongBonus;
            this.Manger.Record.pushRecord(attacker, `的【${jiezhong.skill.name}】策略增伤次数已用尽`, 1);
        }
        const quanjunBonus = damageInfo.type === 1 && attacker.Storage.quanjunAttackBonus;
        if (consumeBonus && quanjunBonus && --quanjunBonus.remaining === 0) {
            delete attacker.Storage.quanjunAttackBonus;
        }
        const jingbian = [1, 3].includes(damageInfo.type) && attacker.Storage.jingbianAttackBonus;
        if (consumeBonus && jingbian && --jingbian.remaining === 0) {
            delete attacker.Storage.jingbianAttackBonus;
            this.Manger.Record.pushRecord(attacker, `的【${jingbian.skill.name}】攻击增伤次数已用尽`, 1);
        }
        this.Manger.addStat(attacker, skill, realDamage, 0);
        for (const ally of sharedAllies) {
            const loss = Math.min(ally.absorbYuxiDamage(sharedAmount), ally.Arms);
            if (!loss) continue;
            ally.Arms -= loss;
            ally.HurtArms += Math.floor(loss * 0.95);
            if (ally.Arms === 0) ally.HurtArms = Math.floor(ally.HurtArms * 0.6);
            this.Manger.addStat(attacker, skill, loss, 0);
            this.Manger.Record.pushRecord(ally, `的【雅虑适时·同心】分担${[1, 3].includes(damageInfo.type) ? '攻击' : '策略'}伤害，损失 ${loss} 兵力(${ally.Arms})（不受增减伤影响，不再分摊）`, 1);
            if (ally.Posname === '大营' && ally.Arms <= 0) this.Manger.Over = true;
            ally.callHook('实际受伤后', loss, damageInfo.skipHuanshiXuchi ? { skipHuanshiXuchi: true } : null, attacker);
        }
        if (!commandSnapshot && consumeBonus && attacker.InfantryTraits?.includes('strategy') &&
            [2, 4].includes(damageInfo.type) && attacker.Manger.Round >= 3 &&
            attacker.Storage.wentaoUsedRound !== attacker.Manger.Round) {
            attacker.Storage.wentaoUsedRound = attacker.Manger.Round;
            attacker.Manger.Record.pushRecord(attacker, '的【步兵·文韬】本回合首次策略伤害已触发', 1);
        }
        if (!attacker.LandGuard && consumeBonus && shengbingBonus && [1, 2, 4].includes(damageInfo.type)) {
            attacker.Storage.shengbingStacks = 0;
            attacker.Manger.Record.pushRecord(attacker, '的【胜兵求战】下次主动主战法伤害加成已消耗', 1);
        }
        if (consumeBonus && [1, 2].includes(damageInfo.type) && skill?.type === 2 && attacker.Storage.lingwukongxuanStacks) {
            attacker.Storage.lingwukongxuanStacks = 0;
            attacker.Manger.Record.pushRecord(attacker, '的【令无空悬】下次主动战法伤害加成已消耗', 1);
        }
        // 磐阵的攻击与策略减伤共用一次保护，规避或零兵损不消耗。
        if (realDamage > 0 && panzhenReduction) {
            panzhen.attackUsed = true;
            panzhen.strategyUsed = true;
        }
        if (realDamage > 0 && jixianReduction) jixianFront.used = true;
        if (realDamage > 0 && firstWhiteCloakHit) this.Storage.whiteCloakFirstHitTaken = true;
        if (!skipHitBonuses && realDamage > 0 && this.Storage.madaiDefenseStacks) this.Storage.madaiDefenseStacks = 0;
        if (!passiveReductionOnly && consumeBonus && attacker.Treasure?.id === 'chengying' && [2, 4].includes(damageInfo.type) &&
            this.Manger.Round >= 1 && (attacker.Storage.chengyingStrategyHits || 0) < 2) {
            attacker.Storage.chengyingStrategyHits = (attacker.Storage.chengyingStrategyHits || 0) + 1;
            this.Manger.Record.pushRecord(attacker, `的【承影·机先】已造成${attacker.Storage.chengyingStrategyHits}/2次策略伤害`, 1);
        }
        const jishiUsed = realDamage > 0 ? jishiCharges.length : 0;
        let buquNewStacks = 0;
        let canghaiNewStacks = 0;
        let daluNewEvasion = false;
        if (realDamage > 0) {
            if (taieFirstReduction) this.Storage.taieFirstDamageRound = this.Manger.Round;
            if (jishiCharges.length) {
                this.Storage.xinghanJishiCharges = [];
            }
            if (hasTreasureForge(this.Treasure, 'buqu') && this.Manger.Round >= 1) {
                this.Storage.xinghanBuquRound = this.Manger.Round;
                buquNewStacks = this.Storage.xinghanBuquStacks = buquStacks + 1;
            }
            if (this.Treasure?.id === 'canghai' && this.Manger.Round >= 1) {
                const oldStacks = this.Storage.canghaiPolangRound === this.Manger.Round ? this.Storage.canghaiPolangStacks || 0 : 0;
                this.Storage.canghaiPolangRound = this.Manger.Round;
                this.Storage.canghaiPolangStacks = Math.min(10, oldStacks + 1);
                if (oldStacks < 10) canghaiNewStacks = this.Storage.canghaiPolangStacks;
            }
            if (this.Treasure?.id === 'dalu' && !this.Storage.daluFirstDamageTaken) {
                this.Storage.daluFirstDamageTaken = true;
                this.Storage.daluEvadeNextDamage = true;
                daluNewEvasion = true;
            }
        }
        if (realDamage > 0 && resolvedInfo.yuanrongXuanfengApplied) {
            attacker.Storage.yuanrongXuanfengReady = false;
        }
        if (damageInfo.type == 2 && taoyuan && this.Manger.Round >= 1 && this.Manger.Round <= 3 && taoyuan.remaining > 0) {
            taoyuan.remaining--;
        }

        const recordStart = this.Manger.Record.Records.length;
        if(record){
            record(realDamage, this);
        }else{
            this.Manger.Record.pushRecord(this, `损失 ${realDamage} 兵力(${this.Arms})`, 1)
        }
        if (this.Manger.Record.Records.length > recordStart) {
            const modifiers = resolvedInfo.damageModifiers || (getDamageAddition(attacker, this, resolvedInfo, skill), resolvedInfo.damageModifiers);
            this.Manger.Record.Records.at(-1).damageModifiers = modifiers;
        }
        if (realDamage > 0 && panzhenReduction) {
            this.Manger.Record.pushRecord(this, '的【磐阵善守】受到攻击伤害降低效果消失了', 1);
            this.Manger.Record.pushRecord(this, '的【磐阵善守】受到策略攻击伤害降低效果消失了', 1);
        }
        if (jishiUsed) this.Manger.Record.pushRecord(this,
            `的【${jishiReductions.map(entry => entry.name).join('、')}】${jishiUsed}层减伤已用于本次伤害`, 1);
        if (daluNewEvasion) this.Manger.Record.pushRecord(this, '的【大橹·避险】首次受伤后获得1次规避', 1);
        if (buquNewStacks) this.Manger.Record.pushRecord(this,
            `的【${treasureSpecs[this.Treasure.id]?.name || '星汉'}·不屈】本回合叠加至${buquNewStacks}层，后续受到的所有伤害降低${buquNewStacks * this.Treasure.forgeValue}%`, 1);
        if (canghaiNewStacks) this.Manger.Record.pushRecord(this,
            `的【沧海·破浪】本回合叠加至${canghaiNewStacks}/10层，造成的所有伤害提高${canghaiNewStacks * 10}%`, 1);
        if (this.Arms === 0 && realDamage > 0) this.Manger.Record.pushRecord(this, '无法再战', 1);
        if (this.Posname == '大营' && this.Arms <= 0) this.Manger.Over = true;
        attacker.callHook("攻击后", attacker, this);
        attacker.registerLouyingDamage(this, damageInfo, realDamage);
        attacker.callHook("造成伤害后", attacker, this, damageInfo, skill, realDamage);
        attacker.triggerWeizhisanGongHeal(damageInfo, realDamage);

        // 受到伤害后 获得此次伤害95%的伤兵
        this.HurtArms += Math.floor(realDamage * 0.95);
        debug?.(this.Name, this.Manger.Round, `受伤获得伤兵${Math.floor(realDamage * 0.95)}`, this.HurtArms);
        // 如果因此次伤害阵亡 伤兵数量减少到60%
        if (this.Arms == 0) {
            debug?.(this.Name, this.Manger.Round, ` 因阵亡伤兵减少到60%`, Math.floor(this.HurtArms * 0.6));
            this.HurtArms = Math.floor(this.HurtArms * 0.6);
        }

        // 反击是普通攻击类型伤害，但不再次触发受击事件或反击链。
        const canTriggerCounter = damageInfo.isBasicAttack && !damageInfo.isSplitAttack && !damageInfo.isCounterattack &&
            !(hasTreasureForge(attacker.Treasure, 'qiangji') &&
                this.Manger.Round >= 1 && this.Manger.Round <= attacker.Treasure.forgeValue);
        if (!damageInfo.isCounterattack) this.callHook('受伤时', attacker, resolvedInfo, skill, realDamage);
        if (realDamage > 0 && fireDamage && this.Arms > 0) {
            const rage = this.applyControl('rage', RATTAN_INFANTRY.fireRageRounds, RATTAN_INFANTRY, this);
            if (rage) this.Manger.Record.pushRecord(this, `因【藤甲兵·惧火】陷入暴走${rage.rounds}回合`, 1);
        }
        if (realDamage > 0) {
            this.callHook('实际受伤后', realDamage, resolvedInfo, attacker);
            // 单骑救主等受伤响应先完整结算，反击不能再触发反击。
            if (this.CavalryType === 'heavy' && this.Manger.Round >= 1 && this.Manger.Round <= 2 &&
                canTriggerCounter && this.canCounterTarget(attacker, '重骑兵')) {
                this.Manger.Record.pushRecord(this, '的【重骑兵】受到普通攻击，发动反击（伤害率75%）', 1);
                attacker.beHurt(this, { type: 1, rate: 75, isCounterattack: true, counterArms: armsBeforeHit },
                    { id: 'heavy-cavalry-counter', name: '重骑兵反击', type: 4 });
            }
            // 每段策略伤害先让受击方响应，再结算攻方叠层，最后逐个处理相邻目标。
            if (damageInfo.type === 2 || damageInfo.type === 4) {
                attacker.callHook('造成策略伤害后', attacker, this, damageInfo, skill, realDamage);
                if (!damageInfo.isStrategySplash) {
                    attacker.callHook('策略分兵', attacker, this, damageInfo, skill, realDamage);
                }
            }
        }
        const bajianCounter = this.Storage.bajianHuzhu;
        const commandCounter = this.Storage.commandCounter;
        const xiandengCounter = this.Storage.xiandengCounter;
        const counterEffect = this.Storage.tianxiaWushuangCounter ??
            (xiandengCounter?.endRound > this.Manger.Round ? xiandengCounter : null) ??
            (bajianCounter?.endRound > this.Manger.Round ? bajianCounter :
                this.Storage.yizhiCounter ?? zhanshang ?? this.Storage.huimaCounter ??
                (commandCounter?.round === this.Manger.Round ? commandCounter : null));
        const counterSkill = counterEffect?.skill ?? jianzu;
        if (counterSkill && canTriggerCounter && this.canCounterTarget(attacker, counterSkill.name)) {
            this.Manger.Record.pushActionRecord(this, attacker, '对', `发动【${counterSkill.name}】反击`);
            const rate = counterEffect?.counterRate ?? Math.round(20 * jianzuScale * 10) / 10;
            attacker.beHurt(this, { type: 1, rate, isCounterattack: true }, counterSkill);
        }
        return realDamage;
    }

    canCounterTarget(attacker, name) {
        if (this.Arms <= 0 || attacker.Arms <= 0 || this.Manger.Over ||
            this.State.confusion.rounds > 0 || this.isAttackLimit() ||
            attacker.BattleCamp === this.BattleCamp) return false;
        const line = [...this.Manger.BlueTeam.hero, ...[...this.Manger.RedTeam.hero].reverse()].filter(hero => hero.Arms > 0);
        if (Math.abs(line.indexOf(this) - line.indexOf(attacker)) <= this.Limit) return true;
        this.Manger.Record.pushRecord(this, `的【${name}】因攻击距离不足未能反击`, 1);
        return false;
    }

    //受到伤害,不计算伤害,使用传入的值作为伤害值。 给类似【白衣渡江】这种指挥阶段就确定伤害的战法使用
    beHurtByNum(attacker, damageInfo, skill, num, record = false) {
        this.beHurt(attacker, damageInfo, skill, num, record);
    }

    //受到恢复
    revocer(recoverNum, source, name, sourceSkill = null) {
        if (this.CommandImmune && this.blocksCommandEffect(__SKILLS__.find(skill => skill.name === name && skill.type === 1))) return 0;
        // 直接传入的恢复量也只能把伤兵转为兵力。零恢复沿用原有战报和触发判断。
        recoverNum = Math.max(0, recoverNum);
        if (source?.Storage.cijianRepeat?.skill?.name === name || source?.Storage.weiyuRepeat?.skill?.name === name) recoverNum = Math.floor(recoverNum * 0.5);
        if (this.Arms == 0) return 0;
        if (this.Storage.yizhiCounter || this.Storage.dilinHuiguangNoRecovery ||
            this.State.attackDamageAdd.active?.blocksRecovery || this.State.noRecoverUntil > this.Manger.Round) {
            this.Manger.Record.pushRecord(this, `受到【${name}】的恢复被禁疗阻止`, 1);
            return 0;
        }
        const recoveryBonuses = Object.values(this.Storage.recoveryBonuses || {})
            .filter(bonus => Number.isFinite(bonus?.value) && bonus.value > 0)
            .map(bonus => ({ name: bonus.name || '恢复加成', value: bonus.value }));
        if (['tianwen', 'renfeng', 'bolang', 'bieming'].includes(source?.Treasure?.id) && source.Treasure.forge === 'renxin') {
            recoveryBonuses.push({ name: `${{ renfeng: '仁风', bolang: '博浪', bieming: '别鸣' }[source.Treasure.id] || '天问'}·仁心`, value: source.Treasure.forgeValue });
        }
        if (this.Treasure?.id === 'bolang') recoveryBonuses.push({ name: '博浪·抖擞', value: 25 });
        if (['louying', 'xinghan', 'canghai'].includes(this.Treasure?.id) && this.Treasure.forge === 'buxie') {
            const lost = Math.max(0, this.OriginAttrs.arms - this.Arms);
            const tiers = Math.floor(lost / (this.OriginAttrs.arms * 0.15) + 1e-9);
            if (tiers > 0) recoveryBonuses.push({ name: `${{ xinghan: '星汉', canghai: '沧海', louying: '镂影' }[this.Treasure.id]}·不懈（${tiers}层）`, value: tiers * this.Treasure.forgeValue });
        }
        if (recoverNum > 0 && this.HurtArms > 0 && recoveryBonuses.length) {
            const before = recoverNum;
            const total = recoveryBonuses.reduce((sum, bonus) => sum + bonus.value, 0);
            recoverNum = Math.floor(recoverNum * (100 + total) / 100);
            this.Manger.Record.pushRecord(this, `受到【${name}】的恢复加成：${recoveryBonuses.map(bonus => `${bonus.name}+${bonus.value}%`).join('、')}，合计+${total}%（${before}→${recoverNum}）`, 1);
        }
        if (this.HurtArms == 0) recoverNum = 0;
        if (recoverNum >= this.HurtArms) {
            recoverNum = this.HurtArms;
            this.HurtArms = 0;
        } else {
            this.HurtArms -= recoverNum;
        }
        this.Arms += recoverNum;
        if (recoverNum > 0 && hasTreasureForge(source?.Treasure, 'jishi') &&
            source.Skills?.[source.Skill]?.name === name) {
            this.Storage.xinghanJishiCharges ||= [];
            this.Storage.xinghanJishiCharges.push({ source, value: source.Treasure.forgeValue });
            const total = this.Storage.xinghanJishiCharges.reduce((sum, charge) => sum + charge.value, 0);
            this.Manger.Record.pushRecord(this, `的【${treasureSpecs[source.Treasure.id]?.name || '星汉'}·济世】因【${name}】恢复获得${this.Storage.xinghanJishiCharges.length}层，下次受到伤害降低${total}%`, 1);
        }
        // 受其他武将的战法驱动时，执行者的战法列表里可能没有该战法。
        const skill = sourceSkill ?? Object.values(source?.Skills || {}).find(e => e?.name === name);
        this.Manger.addStat(source, skill || { id: name, name }, 0, recoverNum);
        this.Manger.Record.pushActionRecord(source, this, `【${name}】的效果使`, `恢复了${recoverNum}兵力(${this.Arms})`, 1);
        const shoujing = this.Storage.shoujingQuedi;
        if (recoverNum > 0 && shoujing && shoujing.stacks < 15) {
            shoujing.stacks++;
            this.Manger.Record.pushRecord(this,
                `的【守静却敌】增伤叠加至${shoujing.stacks}层，累计提高${keepTwoDecimal(shoujing.stacks * shoujing.perStack)}%`, 1);
        }
        if (recoverNum > 0 && this.Storage.peachGardenStacks != null &&
            this.Storage.peachGardenStacks < peachGardenTitle.maxStacks) {
            const stacks = ++this.Storage.peachGardenStacks;
            this.Manger.Record.pushRecord(this,
                `的称号【桃园结义】叠加至${stacks}层，受到的所有伤害降低${stacks * peachGardenTitle.reductionPerStack}%`, 1);
        }
        if (recoverNum > 0) this.callHook('受到恢复后', recoverNum, source, name);
        return recoverNum;
    }

    getDamageStateValue(name) {
        let value = 0;
        value += this.getState(name, 1);
        value += this.getState(name, 2);
        value += this.getState(name, 3);
        value += this.getState(name, 4);
        return value;
    }

    consumeLightCavalryHit(group) {
        if (group?.lightUsed || this.Storage.lightCavalryHits >= 4) return;
        if (group) group.lightUsed = true;
        const hits = this.Storage.lightCavalryHits = (this.Storage.lightCavalryHits || 0) + 1;
        this.Manger.Record.pushRecord(this, `的【轻骑兵】已造成${hits}/4次伤害`, 1);
        if (hits === 4) this.Manger.Record.pushRecord(this, '的【冲阵】攻击和策略攻击伤害提高效果消失了', 1);
    }

    // 同类持续伤害保留较强的一份；动摇按来源战法类型分别比较。
    applyContinuousDamage(kind, source, skill, rate, rounds, onPursuit = false, shouldTick = null,
        { atAction = false, commandSnapshot = false, onTick = null, onFinalTick = null, hitModifiers, attributeLimit,
            onActiveAttempt = false, ignoreEvasion = false, alternateKind, canDetonate = false } = {}) {
        if (attributeLimit != null && (!Number.isSafeInteger(attributeLimit) || attributeLimit < 1)) return false;
        if (this.blocksCommandEffect(skill, source)) return false;
        this.tryChengyuDebuff('special', source);
        if (this.tryQiqinDefense('控制', source)) return false;
        const type = kind === '动摇' ? 3 : 4;
        const damageInfo = { type, rate, kind, skipChijieStack: kind === '疲兵沮意燃烧',
            commandSnapshot, ignoreEvasion: commandSnapshot || ignoreEvasion, hitModifiers };
        const calculateDamage = type === 3 ? clacAttackDamage : clacInte2Damage;
        let damage = calculateDamage(source, this, damageInfo, skill);
        const weiyuRepeat = source.Storage.weiyuRepeat;
        if (weiyuRepeat && weiyuRepeat.skill === source.getDamageSourceSkill(skill)) {
            damage = Math.floor(damage * 0.5);
            damageInfo.troopBaseDamage *= 0.5;
        }
        const key = kind === '动摇' ? `${skill.type}·${kind}` : kind;
        // 烈火的普通燃烧与强化焚烧共用一个位置，先比较强度再替换。
        const currentKey = this.State.continuousDamage[key] ? key : alternateKind ?? key;
        const current = this.State.continuousDamage[currentKey];
        const round = this.Manger.Round;
        const hasPendingAction = round > 0 && this.LastActionRound !== round;
        const stillActive = current?.nextTickRound != null ? this.remainingActionTicks(current) > 0 :
            current && (current.expiresRound > round ||
                ((current.atAction || current.attemptTag) && current.expiresRound === round && hasPendingAction));
        const sameStrength = (current?.attributeRemaining || current?.attemptTag) && damage === current.damage;
        if (stillActive && (damage < current.damage || sameStrength)) {
            this.recordEffectConflict(kind, { skill, hero: source }, current, damage < current.damage);
            return false;
        }
        const appliedRound = atAction && hasPendingAction ? round - 1 : round;
        if (current?.attemptTag) this.clearHook('尝试发动战法前', current.attemptTag);
        if (current && currentKey !== key) delete this.State.continuousDamage[currentKey];
        this.State.continuousDamage[key] = {
            damage, source, skill, rate, kind, type, onPursuit, shouldTick, onTick, onFinalTick, atAction,
            ignoreEvasion: damageInfo.ignoreEvasion,
            snapshot: commandSnapshot ? damageInfo : undefined,
            damageModifiers: damageInfo.damageModifiers,
            chijieSnapshotRound: damageInfo.chijieSnapshotRound,
            troopBaseDamage: damageInfo.troopBaseDamage,
            appliedRound,
            expiresRound: appliedRound + rounds
        };
        // 可引爆的效果按实际结算进度计次。进入行动时本轮伤害可能尚未发生。
        if (atAction && canDetonate) this.State.continuousDamage[key].nextTickRound = appliedRound + 1;
        if (onActiveAttempt) {
            const effect = this.State.continuousDamage[key];
            // 记录解除回合，按目标行动计时，没有固定的回合伤害。
            effect.expiresRound = round + rounds + Number(!hasPendingAction);
            effect.snapshot = { ...damageInfo, activeTargetRedirected: true };
            effect.attemptTag = this.addHook('尝试发动战法前', skill.name, attempted => {
                if (attempted?.type !== 2 || this.Arms <= 0) return;
                this.Manger.Record.pushRecord(this, `尝试发动【${attempted.name}】，触发【${skill.name}】妖术诅咒`, 1);
                this.dealContinuousDamage(key, effect);
            }, skill, source, 'debuff', true, () => { delete this.State.continuousDamage[key]; });
            this.Manger.Record.pushRecord(this,
                `受到【${skill.name}】的妖术诅咒，每次尝试发动主动战法时受到伤害（伤害率${rate}%），持续${rounds}回合`, 1);
        } else if (attributeLimit != null) {
            const effect = this.State.continuousDamage[key];
            effect.attributeRemaining = { atk: attributeLimit, def: attributeLimit, int: attributeLimit, spd: attributeLimit };
            // 只标记由降属性触发的伤害。首段主动攻击仍可触发沮授。
            effect.snapshot = { ...damageInfo, skipHuanshiXuchi: true, activeTargetRedirected: true };
            this.Manger.Record.pushRecord(this, `受到【${skill.name}】的${kind}效果，攻、防、谋、速各可触发${attributeLimit}次`, 1);
        } else if (canDetonate) {
            const total = Math.trunc(damageInfo.damageModifiers.total);
            const change = total < 0 ? `降低${-total}%` : `提高${total}%`;
            this.Manger.Record.pushRecord(this,
                `${kind}效果${stillActive ? '已刷新' : '已施加'}，持续${rounds}回合，本次${type === 3 ? '攻击' : '策略'}伤害合计${change}`, 1);
        } else {
            this.Manger.Record.pushRecord(this, `${kind}效果已施加，持续${rounds}回合`, 1);
        }
        // 汜水关的动摇在施加时锁定冲阵。后续多跳或提前引爆均不重复计次。
        if (source.CavalryType === 'light' && (skill?.id === 1372 || skill?.id === 1373)) {
            this.State.continuousDamage[key].lightCavalryCounted = true;
            source.consumeLightCavalryHit();
        }
        this.callHook('被施加持续伤害时', skill, source, damage, damageInfo, kind);
        return true;
    }

    scheduleCommandDamage(kind, source, skill, rate, startRound, { passiveReductionOnly = false } = {}) {
        if (this.blocksCommandEffect(skill, source)) return;
        // 保存施放时的兵力、谋略和非被动增减伤。被动效果在实际受伤时合入。
        const info = { type: 4, kind, rate, commandSnapshot: true, ignoreEvasion: true, passiveReductionOnly };
        const damage = clacInte2Damage(source, this, info, skill);
        (this.Storage.scheduledCommandDamage ||= []).push({ source, skill, info, damage, startRound });
    }

    resolveCommandDamageSnapshot(attacker, info, passiveHitModifiers) {
        const { total, entries: frozenEntries } = info.damageModifiers;
        const entries = frozenEntries.filter(entry => entry.name !== '增减伤下限');
        const passiveEntries = passiveHitModifiers.map(({ name, value, hero }) =>
            ({ name, value, hero: hero?.Name ?? this.Name }));
        if (!info.passiveReductionOnly && attacker.Storage.jiufaZhongyuanBonus) {
            passiveEntries.push({ name: '九伐中原', value: attacker.Storage.jiufaZhongyuanBonus, hero: attacker.Name });
        }
        const damageState = info.type === 3 ? 'attackDamage' : 'inteDamage';
        const receivedState = info.type === 3 ? 'beAttackDamage' : 'beInteDamage';
        for (const [hero, key, sign] of [
            [attacker, `${damageState}Add`, 1], [attacker, `${damageState}Sub`, -1],
            [this, `${receivedState}Add`, 1], [this, `${receivedState}Sub`, -1]
        ]) {
            if (info.passiveReductionOnly && sign > 0) continue;
            const state = hero.getState(key, 4, true);
            if (state) passiveEntries.push({ name: state.from.name, value: sign * state.value, hero: state.hero.Name });
        }
        for (const [hero, sign] of [[attacker, 1], [this, -1]]) {
            if (info.passiveReductionOnly && sign > 0) continue;
            for (const { stacks, perStack, source } of hero.Storage.rusuTongchou || []) {
                passiveEntries.push({ name: '同仇敌忾', value: sign * stacks * perStack, hero: source.Name });
            }
        }
        // 从下限前的快照值开始，加入被动效果后再应用下限。
        const oldFloor = frozenEntries.find(entry => entry.name === '增减伤下限')?.value ?? 0;
        const percent = 100 + total - oldFloor + passiveEntries.reduce((sum, entry) => sum + entry.value, 0);
        const adjusted = Math.max(10, percent);
        entries.push(...passiveEntries);
        if (adjusted > percent) entries.push({ name: '增减伤下限', value: adjusted - percent, hero: '' });
        return {
            damage: Math.round(info.troopBaseDamage + (info.attackDamageBeforeModifiers ?? info.strategyDamageBeforeModifiers) * adjusted / 100),
            damageModifiers: { total: keepTwoDecimal(adjusted - 100), entries }
        };
    }

    activateScheduledCommandDamage() {
        const pending = this.Storage.scheduledCommandDamage;
        for (const effect of pending) {
            if (effect.startRound !== this.Manger.Round) continue;
            const { source, skill, info, damage } = effect;
            const kind = info.kind;
            const key = `指挥·${kind}`;
            const current = this.State.continuousDamage[key];
            if (current?.damage > damage) {
                this.recordEffectConflict(kind, { skill, hero: source }, current, true);
                continue;
            }
            this.State.continuousDamage[key] = {
                source, skill, kind, rate: info.rate, damage, snapshot: info,
                onPursuit: false, appliedRound: this.Manger.Round - 1, expiresRound: Infinity
            };
            this.Manger.Record.pushRecord(this, `受到【${skill.name}】的${kind}效果，持续至战斗结束`, 1);
            this.callHook('被施加持续伤害时', skill, source, damage, info, kind);
        }
        this.Storage.scheduledCommandDamage = pending.filter(effect => effect.startRound > this.Manger.Round);
    }

    remainingActionTicks(effect) {
        const next = Math.max(this.Manger.Round, effect.nextTickRound);
        return Math.max(0, effect.expiresRound - next + 1);
    }

    triggerContinuousDamage(onPursuit = false, actionStart = false) {
        if (!onPursuit && !actionStart && this.Arms > 0 && this.Storage.scheduledCommandDamage?.length) {
            this.activateScheduledCommandDamage();
        }
        for (const [kind, effect] of Object.entries(this.State.continuousDamage)) {
            // 尝试主动战法时才结算，最后一次行动后仍保留至下次行动前。
            if (effect.attemptTag) continue;
            if (effect.expiresRound < this.Manger.Round) {
                delete this.State.continuousDamage[kind];
                continue;
            }
            if (effect.attributeRemaining) continue;
            if (effect.nextTickRound > this.Manger.Round) continue;
            const tickOnAction = effect.atAction || kind === '疲兵沮意燃烧';
            if (effect.onPursuit !== onPursuit || tickOnAction !== actionStart ||
                (!onPursuit && effect.appliedRound >= this.Manger.Round && kind !== '疲兵沮意燃烧') || this.Arms <= 0) continue;
            if (effect.shouldTick && !effect.shouldTick(this)) continue;
            this.dealContinuousDamage(kind, effect);
        }
    }

    dealContinuousDamage(kind, effect, { detonate = false } = {}) {
        if (effect.nextTickRound != null) {
            if (this.State.continuousDamage[kind] !== effect || !this.remainingActionTicks(effect)) return;
            // 先消费本跳，受伤钩子中再触发也只能结算余下的次数。
            effect.nextTickRound = Math.max(this.Manger.Round, effect.nextTickRound) + 1;
        }
        const bonus = kind === '疲兵沮意燃烧' ? (this.Storage.xpLuxunBurnBonus?.[effect.source.Id] || 0) : 0;
        this.beHurtByNum(
            effect.source,
            effect.snapshot ?? { type: effect.type ?? 4, rate: effect.rate + bonus, kind: effect.kind, detonate,
                ignoreEvasion: effect.ignoreEvasion, lightCavalryCounted: effect.lightCavalryCounted,
                ...(kind === '疲兵沮意燃烧' ? {} : { damageModifiers: effect.damageModifiers,
                    troopBaseDamage: effect.troopBaseDamage, chijieSnapshotRound: effect.chijieSnapshotRound }) },
            effect.skill,
            kind === '疲兵沮意燃烧' ? null : effect.damage,
            (realDamage, target) => this.Manger.Record.pushRecord(target,
                `受到【${effect.skill?.name || kind}】的${effect.kind ?? kind}效果，损失 ${realDamage} 兵力(${target.Arms})`, 1)
        );
        if (this.Arms <= 0 && effect.nextTickRound != null && this.State.continuousDamage[kind] === effect) {
            delete this.State.continuousDamage[kind];
        }
        if (!detonate && this.Arms > 0 && !this.Manger.Over && this.State.continuousDamage[kind] === effect) {
            effect.onTick?.();
            if (effect.expiresRound === this.Manger.Round) effect.onFinalTick?.();
        }
        if (kind === '疲兵沮意燃烧') {
            this.Storage.xpLuxunBurnBonus ||= {};
            this.Storage.xpLuxunBurnBonus[effect.source.Id] = bonus + 80;
            delete this.State.continuousDamage[kind];
        }
    }

    triggerWeizhisanGongHeal(damageInfo, realDamage) {
        if (this.Treasure?.id !== 'weizhisan_gong' || this.Manger.Round < 1 || this.Arms <= 0 ||
            realDamage <= 0 || damageInfo.type !== 4 || !/燃烧|焚烧/.test(damageInfo.kind || '') ||
            this.Storage.weizhisan_gongHealRound === this.Manger.Round) return;
        this.Storage.weizhisan_gongHealRound = this.Manger.Round;
        this.Manger.Record.pushRecord(this, '的【位至三公·燮理】本回合首次由自身燃烧造成伤害，触发恢复（恢复率120%）', 1);
        this.revocer(calcRecover(this, 120, 0, 2), this, '位至三公·燮理');
    }

    triggerPursuitCurses() {
        this.triggerContinuousDamage(true);
    }

    recordEffectConflict(label, incoming, current, stronger = false) {
        if (this.Manger.CollectRecords === false) return;
        const source = from => {
            const skill = from?.skill;
            const id = skill?.id ?? skill;
            const name = skill?.name ?? from?.hero?.Skills?.[id]?.name ??
                __SKILLS__.find(item => item.id === id)?.name ?? (id ? '战法' + id : '未知来源');
            return `${from?.hero?.Name ?? from?.source?.Name ?? ''}【${name}】`;
        };
        const existing = stronger ? `已有更强大的${label}效果（${source(current)}）` : `已有${source(current)}的效果`;
        this.Manger.Record.pushRecord(this,
            `的${label}效果冲突，${existing}，${source(incoming)}本次施加无效，原效果不刷新`, 1);
    }

    hasAllReductionConflict(skill, hero) {
        return !availableReduction(this, skill, hero);
    }

    hasStoredConflict(label, skill, hero, effect) {
        if (!effect || (effect.round != null && effect.round !== this.Manger.Round)) return false;
        this.recordEffectConflict(label, { skill, hero }, { skill: effect.skill, hero: effect.source });
        return true;
    }

    getZhangriSource() {
        // 同时受到多个控制时只计一次，净化其中一个不影响其余控制。
        for (const key of INSIGHT_CONTROL_STATES) {
            const control = this.State[key];
            if (!(control?.rounds > 0)) continue;
            const source = control.from?.hero;
            const skill = control.from?.skill;
            if (source?.IsFemale && source.Treasure?.id === 'zhangri' &&
                (skill?.id ?? skill) === source.Skill) return source;
        }
        return null;
    }

    applyControl(name, rounds, skill, hero) {
        const control = { rounds, from: { skill, hero } };
        this.State[name] = control;
        return this.State[name] === control ? control : null;
    }

    markActionControls() {
        // 即使混乱跳过行动，或另有禁止普攻/主动的效果，并存控制也各消耗一次。
        for (const name of Object.keys(CONTROL_NAMES)) {
            if (this.State[name].rounds > 0) this.StateFlag[name] = true;
        }
    }

    // 在受影响武将的下一次行动前清理已完成的持续回合。
    clearStateRounds() {
        const curse = this.State.continuousDamage['妖术'];
        if (curse?.attemptTag && curse.expiresRound <= this.Manger.Round) {
            this.clearHook('尝试发动战法前', curse.attemptTag);
            delete this.State.continuousDamage['妖术'];
        }
        this.callHook('行动状态清理');
        if (this.Manger.Round > 3 && this.Storage.manwangReduction?.source !== this) delete this.Storage.manwangReduction;
        // 这些指挥效果仍使用受击时的动态数值，和普通减伤在同一时点到期。
        if (this.Manger.Round > 2) {
            if (this.Storage.jiuchiRoulin) this.Storage.jiuchiRoulin.protected = false;
            if (this.Storage.yifudangguan) this.Storage.yifudangguan.damageReductionScale = 0;
        }
        if (this.Manger.Round > 4 && this.Storage.xingbingZhiji?.damageReduction) delete this.Storage.xingbingZhiji.damageReduction;
        if (this.Storage.maliangReduction?.appliedRound < this.Manger.Round) delete this.Storage.maliangReduction;
        // 清除混乱
        this.claerSingleActionedStateRounds('confusion');

        this.claerSingleActionedStateRounds('rage');

        this.claerSingleActionedStateRounds('taunt');
        this.StateFlag.taunt = this.State.taunt.rounds > 0;

        // 清除怯战
        this.claerSingleActionedStateRounds('attackLimit');

        // 清除连击
        this.claerSingleSimpleStateRounds('doubleAttack');

        // 清除犹豫
        this.claerSingleActionedStateRounds('activeLimit');
        this.markActionControls();

        // 减少增减伤类型状态回合数
        this.claerDamageStateRounds('attackDamageAdd');
        this.claerDamageStateRounds('inteDamageAdd');
        this.claerDamageStateRounds('activeDamageAdd');
        this.claerDamageStateRounds('activePursuitDamageAdd');
        this.claerDamageStateRounds('attackDamageSub');
        this.claerDamageStateRounds('inteDamageSub');
        this.claerDamageStateRounds('activeDamageSub');
        this.claerDamageStateRounds('pursuitDamageSub');
        this.claerDamageStateRounds('allDamageSub');
        this.claerDamageStateRounds('beAttackDamageAdd');
        this.claerDamageStateRounds('beInteDamageAdd');
        this.claerDamageStateRounds('beActiveDamageAdd');
        this.claerDamageStateRounds('beAttackDamageSub');
        this.claerDamageStateRounds('beInteDamageSub');
        this.claerDamageStateRounds('beActiveDamageSub');
    }

    //减少已执行的效果回合数 如混乱,怯战等 
    //差点忘记为什么这样写了备注一下：如果设计成行动前减1回合，一个慢速武将放了浑水，但被浑水的武将已经行动过了 这样会使效果少1回合。所以弄了个已执行标记 --- TODO 好像可以设计成行动结束时减少1回合 后续优化
    claerSingleActionedStateRounds(name) {
        if (this.StateFlag[name] == true) {
            this.StateFlag[name] = false;
            if (this.State[name].rounds > 0) {
                this.State[name].rounds--;
                if (this.State[name].rounds == 0) {
                    this.State[name].from = { hero: null, skill: 0 }
                }
            }
        }
    }

    //减少一些不需要确保执行的效果回合数 如连击 妖术等
    claerSingleSimpleStateRounds(name) {
        if (this.State[name].rounds > 0) {
            this.State[name].rounds--;

            if (this.State[name].rounds == 0) {
                this.State[name].from = { hero: null, skill: 0 }
            }
        }
    }

    //减少增减伤类型状态回合数
    claerDamageStateRounds(name) {
        for (const key in this.State[name]) {
            if (this.State[name][key] == undefined || !this.State[name][key]) continue;
            // console.log('debug',this.State[name][key]);
            if (this.State[name][key].rounds != -1 && this.State[name][key].rounds > 0 && this.State[name][key].type == 1) {
                const state = this.State[name][key];
                state.rounds--;
                if (state.valueAtAction) {
                    const next = state.valueAtAction(state.rounds);
                    if (next !== state.value) {
                        state.value = next;
                        this.Manger.Record.pushRecord(this, `的【${state.from.name}】效果变化，${this.getStateName(name)}${next}%`, 1);
                    }
                }
            } else if (this.State[name][key].rounds == 0) {
                this.delState(name, this.State[name][key].from)
            }
        }
    }

    //是否处于混乱状态
    isConfusion() {
        if (this.State.confusion.rounds > 0) {
            this.IN_READY_SKILL = [];
            return true
        }
        return false
    }

    //由于处于混乱跳过1个回合()
    isRage() {
        return this.State.rage.rounds > 0;
    }

    skipRoundByConfusion() {
        // this.Manger.pushRecord(`[${this.Name}] 由于受到 [${this.State.confusion.from.hero.Name}] [${SKILLS[this.State.confusion.from.skill].name}]的混乱效果影响 无法行动`);
        this.Manger.Record.pushRecord(this, '陷入混乱无法行动');
        this.StateFlag.confusion = true;
    }

    //是否处于怯战状态
    isAttackLimit() {
        return this.State.attackLimit.rounds > 0 && (this.Storage.jizhanAttackLimitImmuneRound == null ||
            this.Storage.jizhanAttackLimitImmuneRound !== this.Manger.Round);
    }

    //是否处于犹豫状态
    isActiveLimit() {
        if (this.State.activeLimit.rounds > 0) {
            this.IN_READY_SKILL = [];
            return true
        }
        return false
    }

    //由于处于犹豫跳过发动战法()
    skipAttackByActiveLimit() {
        this.Manger.Record.pushRecord(this, '陷入犹豫无法发动战法');
        this.StateFlag.activeLimit = true;
    }

    //由于处于怯战跳过普攻()
    skipAttackByAttackLimit() {
        this.Manger.Record.pushRecord(this, '陷入怯战无法进行攻击');
        this.StateFlag.attackLimit = true;
    }

    // 镇静按负面效果的来源过滤。垒实迎击自身是被动，默认仍只净化主动和追击。
    clearDebuff(skill, hero, types) {
        this.Manger.Record.pushActionRecord(this, hero, "受到了", `【${skill.name}】的镇静`);
        if (!types) return this.clearActiveDebuffs(skill);
        const typeIds = { 指挥: 1, 主动: 2, 追击: 3, 被动: 4 };
        return this.clearAllHarmfulEffects(skill, types.map(type => typeIds[type]));
    }

    clearActiveDebuffs(skill) {
        return this.clearAllHarmfulEffects(skill, ACTIVE_CLEANSE_TYPES);
    }

    clearAllHarmfulEffects(skill, sourceTypes = null) {
        let removed = 0;
        // 主动净化即使调用全量入口，也只能移除主动、追击施加的可净化效果。
        if (skill.type === 2) sourceTypes = sourceTypes?.filter(type => ACTIVE_CLEANSE_TYPES.includes(type)) ?? ACTIVE_CLEANSE_TYPES;
        const canRemove = type => !sourceTypes || sourceTypes.includes(type);
        for (const name of INSIGHT_CONTROL_STATES) {
            const state = this.State[name];
            if (state?.rounds > 0 && canRemove(controlSourceType(state.from))) {
                this.State[name] = { rounds: 0, from: { hero: null, skill: 0 } };
                this.StateFlag[name] = false;
                removed++;
            }
        }
        for (const name of ['attackDamageSub', 'inteDamageSub', 'activeDamageSub', 'pursuitDamageSub', 'allDamageSub',
            'beAttackDamageAdd', 'beInteDamageAdd', 'beActiveDamageAdd']) {
            for (const key of Object.keys(this.State[name])) {
                const state = this.State[name][key];
                if (state && !state.unclearable && canRemove(state.from?.type)) {
                    this.State[name][key] = null;
                    removed++;
                }
            }
        }
        for (const [name, effect] of Object.entries(this.State.continuousDamage)) {
            if (!canRemove(effect.skill?.type)) continue;
            if (effect.attemptTag) this.clearHook('尝试发动战法前', effect.attemptTag);
            delete this.State.continuousDamage[name];
            removed++;
        }
        if (this.State.noRecoverUntil > this.Manger.Round) {
            const siege = this.Storage.siegeBySourceType ?? { 0: this.State.noRecoverUntil };
            for (const [type, until] of Object.entries(siege)) {
                if (!canRemove(Number(type))) continue;
                delete siege[type];
                if (until > this.Manger.Round) removed++;
            }
            this.State.noRecoverUntil = Math.max(0, ...Object.values(siege));
        }
        if (this.State.wenfaSource && canRemove(3)) {
            this.State.wenfaSource = null;
            removed++;
        }
        if (this.Storage.jihuoVulnerability && canRemove(2)) {
            delete this.Storage.jihuoVulnerability;
            removed++;
        }
        if (this.Storage.rattanAssault && canRemove(this.Storage.rattanAssault.skill.type)) {
            delete this.Storage.rattanAssault;
            removed++;
        }
        if (this.Storage.shanjiNextAttack && canRemove(this.Storage.shanjiNextAttack.skill.type)) {
            delete this.Storage.shanjiNextAttack;
            removed++;
        }
        for (const hooks of Object.values(this.HOOKS)) {
            for (const [tag, hook] of Object.entries(hooks)) {
                if (hook.type !== 'debuff' || !canRemove(hook.skill?.type) || (sourceTypes && !hook.canClear)) continue;
                hook.cleanup?.();
                delete hooks[tag];
                removed++;
            }
        }
        this.Manger.Record.pushRecord(this, `的【${skill.name}】移除了${removed}项有害效果`, 1);
        return removed;
    }

    // 驱散主动、追击战法施加的有益效果；指挥与被动效果不受影响。
    clearActiveBuffs() {
        const beneficialStates = [
            'attackDamageAdd', 'inteDamageAdd', 'beAttackDamageSub',
            'beInteDamageSub', 'activeDamageAdd', 'activePursuitDamageAdd', 'beActiveDamageSub'
        ];
        for (const name of beneficialStates) {
            for (const [key, state] of Object.entries(this.State[name])) {
                if (state?.from && [2, 3].includes(state.from.type)) {
                    this.delState(name, state.from);
                }
            }
        }
        for (const name of ['firstAction', 'doubleAttack']) {
            const state = this.State[name];
            if (state?.rounds > 0 && [2, 3].includes(state.from?.skill?.type)) {
                state.rounds = 0;
                state.from = { hero: null, skill: 0 };
            }
        }
        if ([2, 3].includes(this.State.splitAttack?.skill?.type)) this.State.splitAttack = null;
        if ([2, 3].includes(this.State.nextInteDamageSub?.from?.type)) this.State.nextInteDamageSub = null;
        delete this.Storage.quanjunAttackBonus;
        delete this.Storage.jiezhongBonus;
        delete this.Storage.lieyingEvades;
        delete this.Storage.cunsiEvasion;
        for (const hooks of Object.values(this.HOOKS)) {
            for (const [tag, hook] of Object.entries(hooks)) {
                if (hook.type === 'buff' && [2, 3].includes(hook.skill?.type)) {
                    hook.cleanup?.();
                    delete hooks[tag];
                }
            }
        }
    }

    clearOneActiveBuff(source) {
        const candidates = [];
        const beneficialStates = [
            'attackDamageAdd', 'inteDamageAdd', 'beAttackDamageSub',
            'beInteDamageSub', 'activeDamageAdd', 'activePursuitDamageAdd', 'beActiveDamageSub'
        ];
        for (const name of beneficialStates) {
            for (const state of Object.values(this.State[name])) {
                if (state?.from && [2, 3].includes(state.from.type)) {
                    candidates.push({ label: state.from.name || name, remove: () => this.delState(name, state.from) });
                }
            }
        }
        for (const name of ['firstAction', 'doubleAttack']) {
            const state = this.State[name];
            const skill = state?.from?.skill;
            const type = skill?.type ?? state?.from?.hero?.Skills?.[skill]?.type;
            if (state?.rounds > 0 && [2, 3].includes(type)) {
                candidates.push({ label: name === 'doubleAttack' ? '连击' : '先手', remove: () => {
                    state.rounds = 0;
                    state.from = { hero: null, skill: 0 };
                } });
            }
        }
        const split = this.State.splitAttack;
        if (split && [2, 3].includes(split.skill?.type)) {
            candidates.push({ label: '分兵', remove: () => { this.State.splitAttack = null; } });
        }
        const next = this.State.nextInteDamageSub;
        if (next && [2, 3].includes(next.from?.type)) {
            candidates.push({ label: next.from.name || '下次策略减伤', remove: () => { this.State.nextInteDamageSub = null; } });
        }
        const jiezhong = this.Storage.jiezhongBonus;
        if (jiezhong) {
            candidates.push({ label: jiezhong.skill.name, remove: () => { delete this.Storage.jiezhongBonus; } });
        }
        const quanjunBonus = this.Storage.quanjunAttackBonus;
        if (quanjunBonus) {
            candidates.push({ label: quanjunBonus.skill.name, remove: () => { delete this.Storage.quanjunAttackBonus; } });
        }
        if (this.Storage.lieyingEvades > 0) {
            candidates.push({ label: '列营守险·规避', remove: () => { delete this.Storage.lieyingEvades; } });
        }
        if (this.Storage.cunsiEvasion) {
            candidates.push({ label: '存嗣流愿·规避', remove: () => { delete this.Storage.cunsiEvasion; } });
        }
        if (!candidates.length) {
            for (const hooks of Object.values(this.HOOKS)) {
                for (const [tag, hook] of Object.entries(hooks)) {
                    if (hook.type === 'buff' && [2, 3].includes(hook.skill?.type)) {
                        candidates.push({ label: hook.skill.name, remove: () => { hook.cleanup?.(); delete hooks[tag]; } });
                    }
                }
            }
        }
        if (!candidates.length) return false;
        const chosen = candidates[Math.floor(random() * candidates.length)];
        chosen.remove();
        this.Manger.Record.pushRecord(source, `的【千钧·破障】移除了${this.Name}的【${chosen.label}】增益`, 1);
        return true;
    }

    //获取效果对象
    getHookObj(on) {
        let obj;
        switch (on) {
            case "受伤时":
                obj = this.HOOKS.ON_HURT;
                break;
            case '受到恢复后':
                obj = this.HOOKS.AFTER_RECOVERY;
                break;
            case '属性施加前':
                obj = this.HOOKS.BEFORE_ATTRIBUTE;
                break;
            case '实际受伤后':
                obj = this.HOOKS.AFTER_HURT;
                break;
            case "普攻前":
                obj = this.HOOKS.BEFORE_BASEATK;
                break;
            case '行动状态清理':
                obj = this.HOOKS.ACTION_CLEANUP;
                break;
            case "行动前":
                obj = this.HOOKS.BEFORE_ACTION;
                break;
            case '行动开始时':
                obj = this.HOOKS.ACTION_START;
                break;
            case "行动时":
                obj = this.HOOKS.ON_ACTION;
                break;
            case '回合结算前':
                obj = this.HOOKS.BEFORE_ROUND_RESOLUTION;
                break;
            case "回合开始时":
                obj = this.HOOKS.ROUND_START;
                break;
            case "回合结束时":
                obj = this.HOOKS.ROUND_END;
                break;
            case "速度排序前":
                obj = this.HOOKS.BEFORE_ROUND_SORT;
                break;
            case "攻击前":
                obj = this.HOOKS.BEFORE_ATK;
                break;
            case "普通攻击后":
                obj = this.HOOKS.AFTER_BASEATK;
                break;
            case "攻击后":
                obj = this.HOOKS.AFTER_ATK;
            case "造成伤害时":
                obj = this.HOOKS.ON_DAMAGE;
                break;
            case "造成伤害后":
                obj = this.HOOKS.AFTER_DAMAGE;
                break;
            case '造成策略伤害后':
                obj = this.HOOKS.AFTER_STRATEGY_DAMAGE;
                break;
            case '策略分兵':
                obj = this.HOOKS.STRATEGY_SPLASH;
                break;
            case "开始准备战法时":
                obj = this.HOOKS.START_READY_SKILL;
                break;
            case "尝试发动战法前":
                obj = this.HOOKS.BEFORE_SKILL_ATTEMPT;
                break;
            case "战法成功发动后":
                obj = this.HOOKS.AFTER_SKILL_ACTIVATED;
                break;
            case '主动战法再次发动后':
                obj = this.HOOKS.AFTER_ACTIVE_REPEAT;
                break;
            case '主动主战法发动后':
                obj = this.HOOKS.AFTER_MAIN_ACTIVE_ACTIVATED;
                break;
            case "被施加持续伤害时":
                obj = this.HOOKS.ADD_CONTINUOUS_DAMAGE;
                break;
        }
        return obj;
    }
    //添加技能效果
    /* 
        type:
            buff 有益效果&普通效果
            debuff 负面效果
            other 其他 (用于在某个时机清除效果用)
    */
    addHook(on, name, func, skill, hero, type = "buff", canClear = true, cleanup = null) {
        if (this !== hero && this.blocksCommandEffect(skill, hero)) return;
        let obj = this.getHookObj(on);

        let tag = makeSkillTag(hero, skill, name)
        obj[tag] = {
            call: func,
            type: type,
            skill: skill,
            hero: hero,
            canClear,
            cleanup
        }
        return tag;
    }
    //移除技能效果
    clearHook(on, tag) {
        let obj = this.getHookObj(on);
        delete obj[tag]
    }
    //执行技能效果
    callHook(on, ...args) {
        let obj = this.getHookObj(on);
        for (let key in obj) {
            if (on === '行动时' && this.Arms <= 0) break;
            if(this.Manger.Over == false)obj[key].call(...args);
        }
        if (on === '战法成功发动后' && args[0]?.type === 2 && this.Manger.Round >= 1) {
            const allies = this.BattleCamp === 'blue' ? this.Manger.BlueTeam.hero : this.Manger.RedTeam.hero;
            for (const ally of allies) {
                if (ally.Treasure?.id !== 'xinghan' || ally.Arms <= 0) continue;
                ally.Storage.xinghanActiveCasts = (ally.Storage.xinghanActiveCasts || 0) + 1;
                ally.Manger.Record.pushRecord(ally, `的【星汉·归心】我军主动战法累计发动${ally.Storage.xinghanActiveCasts}次`, 1);
                if (ally.Storage.xinghanActiveCasts % 2 === 0) {
                    ally.revocer(calcRecover(ally, 150, 0, 2), ally, '星汉·归心');
                }
            }
        }
    }

    //计数器增加
    countAdd(tag, num = 1) {
        if (this.Counter[tag]) {
            this.Counter[tag]++;
        } else {
            this.Counter[tag] = 1;
        }
    }
    //计数器减少
    countSub(tag, num = 1) {
        if (this.Counter[tag]) {
            this.Counter[tag]--;
        }
    }
    //计数器重置
    countRest(tag) {
        if (this.Counter[tag]) {
            this.Counter[tag] = 0;
        }
    }
    //计数器获取
    countGet(tag) {
        return this.Counter[tag] ? this.Counter[tag] : 0;
    }

    getSkillTypeName(value) {
        let name;
        switch (value) {
            case 1:
                name = "command"
                break;
            case 2:
                name = "active"
                break;
            case 3:
                name = "pursuit"
                break;
            case 4:
                name = "passive"
                break;
        }
        return name;
    }

    getStateName(value) {
        let name;
        switch (value) {
            case "attackDamageAdd":
                name = "造成攻击伤害提高"
                break;
            case "inteDamageAdd":
                name = "造成策略攻击伤害提高"
                break;
            case "allDamageSub":
                return "造成的所有伤害降低";
            case "attackDamageSub":
                name = "造成攻击伤害降低"
                break;
            case "inteDamageSub":
                name = "造成策略攻击伤害降低"
                break;
            case "beAttackDamageAdd":
                name = "受到攻击伤害提高"
                break;
            case "beInteDamageAdd":
                name = "受到策略攻击伤害提高"
                break;
            case "beAttackDamageSub":
                name = "受到攻击伤害降低"
                break;
            case "beInteDamageSub":
                name = "受到策略攻击伤害降低"
                break;
            case "activeDamageAdd":
                name = "造成主动战法伤害提高"
                break;
            case "activePursuitDamageAdd":
                name = "造成主动和追击战法伤害提高"
                break;
            case "activeDamageSub":
                name = "造成主动战法伤害降低"
                break;
            case "pursuitDamageSub":
                name = "造成追击战法伤害降低"
                break;
            case "beActiveDamageAdd":
                name = "受到主动战法伤害提高"
                break;
            case "beActiveDamageSub":
                name = "受到主动战法伤害降低"
                break;
        }
        return name;
    }

    // 按次数消耗的增伤仍由各自的伤害事件扣次，与同类同来源类型的限时效果互斥。
    hasDamageConflict(name, skill, hero) {
        if (name === 'beAttackDamageSub' || name === 'beInteDamageSub') {
            const reduction = damageReductionSource(this, name, skill.type);
            return this.hasStoredConflict(this.getStateName(name), skill, hero, reduction);
        }
        const existing = this.State[name][this.getSkillTypeName(skill.type)];
        let current = existing && { skill: existing.from, hero: existing.hero };
        if (!current && skill.type === 1 && name === 'inteDamageAdd' &&
            this.Storage.lianweiQiongji?.bonus && this.Manger.Round < 7) {
            return this.hasStoredConflict(this.getStateName(name), skill, hero, this.Storage.lianweiQiongji);
        }
        if (!current && skill.type === 1 && name === 'beActiveDamageSub') {
            return this.hasStoredConflict(this.getStateName(name), skill, hero, this.Storage.fuwangProtection);
        }
        if (!current && skill.type === 2) {
            const counted = name === 'attackDamageAdd'
                ? this.Storage.jingbianAttackBonus ?? this.Storage.quanjunAttackBonus
                : name === 'inteDamageAdd' ? this.Storage.jiezhongBonus
                : name === 'attackDamageSub' ? this.Storage.shanjiNextAttack
                : name === 'beActiveDamageAdd' ? this.Storage.jihuoVulnerability : null;
            if (counted) current = { skill: counted.skill, hero: counted.source };
        }
        if (!current) return false;
        this.recordEffectConflict(this.getStateName(name), { skill, hero }, current);
        return true;
    }

    // 攻击和策略分项判定冲突，共享一次消耗。type 2 表示次数，不随行动递减。
    addNextDamageModifier(amount, skill, source, stack = false) {
        if (this.Arms <= 0 || this.blocksCommandEffect(skill, source)) return;
        for (const name of amount > 0 ? NEXT_DAMAGE_ADD : NEXT_DAMAGE_SUB) {
            this.addState(name, Math.abs(amount), 1, skill, source, stack, 2);
        }
    }

    nextDamageStates() {
        let effects;
        for (const name of NEXT_DAMAGE_STATES) {
            const state = this.State[name].command;
            if (state?.type === 2) (effects ??= {})[name] = state;
        }
        return effects;
    }

    addState(name, value, round, from, hero, stack = false, type = 1) {
        if (this.blocksCommandEffect(from, hero)) return;
        const typename = this.getSkillTypeName(from.type);
        let state = this.State[name][typename];
        const canStack = stack && state?.type === type && state.from === from && state.hero === hero;
        if (!canStack && this.hasDamageConflict(name, from, hero)) return;
        if (['attackDamageSub', 'inteDamageSub', 'activeDamageSub', 'pursuitDamageSub', 'allDamageSub', 'beAttackDamageAdd', 'beInteDamageAdd', 'beActiveDamageAdd'].includes(name))
            this.tryChengyuDebuff('special', hero);
        if (canStack) {
            // 小数刻度逐层累加时保持百分比精度，避免战报出现 13.200000000000001%。
            state.value = keepTwoDecimal(state.value + value);
        } else {
            // 当前武将本次行动已扣过持续回合。次数类、永久效果不随行动递减。
            const rounds = type === 1 && round > 0 && this.Manger.ActingHero === this ? round - 1 : round;
            state = { type, value, rounds, from, hero };
            this.State[name][typename] = state;
        }
        const prefix = from.hitReductionChance ? `【${from.name}】有${from.hitReductionChance}%基础几率使本次`
            : type === 2 ? '下一次' : '';
        const msg = `${prefix}${from.damageBonusAgainstOtherCampsOnly ? '对异阵营目标' : ''}${this.getStateName(name)}${state.value}%`;
        if (this.Manger.Round < 1) this.Manger.Record.pushRecord(this, msg, 1);
        else this.Manger.Record.pushActionRecord(hero, this, `【${from.name}】使`, msg);
        return state;
    }
    getState(name, type, returnObj = false) {
        let typename = this.getSkillTypeName(type);
        if (this.State[name][typename] && (this.State[name][typename].value >= 0 || this.State[name][typename].value == -1)) {
            if (returnObj) return this.State[name][typename];
            return this.State[name][typename].value;
        }
        return 0;
    }
    //移除状态
    /* 
        name 类型名称
        from 来源技能
    */
    delState(name, from, recordtab = false) {
        let typename = this.getSkillTypeName(from.type);
        if (this.State[name][typename]) {
            let hero = this.State[name][typename].hero;
            this.State[name][typename].onRemove?.();
            delete this.State[name][typename];
            this.Manger.Record.pushActionRecord(this, hero, `的来自`, `【${from.name}】的${this.getStateName(name)}效果消失了`,recordtab);
        }
    }
    // subStates() {
    //     this
    // }
    // 同一次准备只取最先生效的跳过效果。即使主战法需要准备两回合，也只扣一次。
    resolvePreparationSkip(from, repeat) {
        const ready = this.READY_VAL[from.id];
        if (ready) delete this.READY_VAL[from.id];
        let source = ready?.skip < 0 ? ready.from.name : null;
        const conflict = (blocked, note = '') => {
            this.Manger.Record.pushRecord(this,
                `的【${from.name}】跳过准备效果冲突，已由【${source}】跳过1回合，${blocked}本次跳过准备无效${note}`, 1);
        };

        if (this.Treasure?.id === 'yanri' && from.id === this.Skill && from.type === 2 && from.ready) {
            // 被胜兵拦截时也计入第二次准备，谋断不能顺延。
            this.Storage.yanriMainReadyCount = (this.Storage.yanriMainReadyCount || 0) + 1;
            if (this.Storage.yanriMainReadyCount === 2) {
                if (source) conflict('【掩日·谋断】');
                else {
                    source = '掩日·谋断';
                    this.Manger.Record.pushRecord(this, '的【掩日·谋断】第二次发动准备型主战法，跳过1个准备回合', 1);
                }
            }
        }
        const effect = this.getNanzhiRuyin(from);
        if (effect && !repeat) {
            if (source) conflict('法正【难知如阴】', '，发动率加成仍生效');
            else {
                const skip = getRandomBool(effect.skipRate);
                if (skip) source = '难知如阴';
                this.Manger.Record.pushRecord(this,
                    `的【难知如阴】判定（${effect.skipRate}%），【${from.name}】${skip ? '跳过1回合准备' : '未跳过准备'}`, 1);
            }
        }
        return source !== null;
    }

    //准备技能需被 混乱 犹豫所打断
    //添加准备技能
    addReadySkill(from, round, func) {
        if (this.canAddReadySkill(from)) {
            this.callHook('开始准备战法时', from);
            const repeat = this.Storage.zhengshiRepeat || this.Storage.cijianRepeat || this.Storage.weiyuRepeat;
            if (this.resolvePreparationSkip(from, repeat)) round--;
            if (repeat || round <= 0) {
                this.Manger.Record.pushRecord(this, `发动【${from.name}】`);
                func();
            }else{
                let ready = {
                    from,
                    round,
                    func
                }
                this.IN_READY_SKILL.push(ready);
                this.Manger.Record.pushRecord(this, `的战法【${from.name}】开始准备`);
            }
            return true;
        }
        return false;
    }

    //减少准备技能回合数
    subReadySkillRound(skill) {
        this.IN_READY_SKILL.forEach((e, i) => {
            if (skill == e.from) {
                if (e.round > 0) {
                    e.round -= 1;
                }

                if (e.round <= 0) {
                    this.Manger.Record.pushRecord(this, `发动【${skill.name}】`);
                    this.Storage.weiyuBuff?.strategyDamageSkills?.delete(skill);
                    e.func();
                    delete this.IN_READY_SKILL[i];
                    this.notifyMainActiveSkillActivated(skill);
                    this.callHook('战法成功发动后', skill);
                    this.registerJinjiuMainActivation(skill);
                }
            }
        });
    }

    //获取是否可添加准备战法 因为当同一战法正在准备中 不可再次进行准备
    canAddReadySkill(skill) {
        if (this.Storage.zhengshiRepeat) return true;
        let ret = true;
        this.IN_READY_SKILL.forEach(e => {
            if (e.from == skill) ret = false;
        });
        return ret;
    }

    // //获取增减后的属性
    // getAttr(key) {
    //     let attr = this.Attrs[key];
    //     return attr;
    // }

    // getAttrName(key) {
    //     let attrs = {
    //         atk: "攻击",
    //         def: "防御",
    //         int: "谋略",
    //         spd: "速度",
    //         des: "攻城"
    //     };
    //     return attrs[key] || false;
    // }

    // addMultipleAttrCalc(key = [], value, round, from, hero, ratio = false, stack = false) {
    //     key.forEach(e => {
    //         this.addAttrCalc(e, value, round, from, hero, stack);
    //     });
    // }

    // /* 
    //     key 属性key
    //     value 数值
    //     round 回合数
    //     from 来源技能
    //     hero 来源武将
    //     stack 是否可叠加
    // */
    // addAttrCalc(key, value, round, from, hero, ratio = false, stack = false) {
    //     let typename = this.getSkillTypeName(from.type);
    //     if (this.ATTR_CALC[key][typename]) {
    //         if (from == this.ATTR_CALC[key][typename].from && hero == this.StATTR_CALCate[key][typename].hero && stack) {
    //             this.ATTR_CALC[key][typename].value += value;
    //             if (this.Manger.Round < 1) {
    //                 // this.Manger.Record.pushRecord(this, `${}${this.ATTR_CALC[key][typename].value}%`, 1);
    //                 this.Manger.Record.pushRecord(this, `的${this.getAttrName(key)}属性${value > 0 ? "提高" : "降低"}了${ratio ? ratio + `%(${value})` : value}(${this.getAttr(key)})`, 1);
    //             } else {
    //                 // this.Manger.Record.pushActionRecord(hero, this, `【${from.name}】使`, `${this.getAttrName(key)}${this.ATTR_CALC[key][typename].value}%`);
    //                 this.Manger.Record.pushActionRecord(hero, this, `【${from.name}】的效果使`, `的${this.getAttrName(key)}属性${value > 0 ? "提高" : "降低"}了${value}(${this.getAttr(key)})`, 1);
    //             }
    //             return this.ATTR_CALC[key][typename];
    //         } else if (value > this.ATTR_CALC[key][typename].value) {

    //         } else {
    //             this.Manger.Record.pushRecord(this, `已存在来自【${this.ATTR_CALC[key][typename].from.name}】的${this.getStateName(key)}更强的效果`);
    //         }

    //     } else {
    //         this.ATTR_CALC[key][typename] = {
    //             type: type, //类型
    //             value: value, //数值
    //             rounds: round, //回合数
    //             from: from, //效果来源技能
    //             hero: hero
    //         }
    //         if (this.Manger.Round < 1) {
    //             this.Manger.Record.pushRecord(this, `${this.getStateName(name)}${this.ATTR_CALC[key][typename].value}%`, 1);
    //         } else {
    //             this.Manger.Record.pushActionRecord(hero, this, `【${from.name}】使`, `${this.getStateName(key)}${this.ATTR_CALC[key][typename].value}%`);
    //         }
    //         return this.ATTR_CALC[namekey][typename];
    //     }
    // }

    //获取真实发动率
    getRealSkillRate(rate){
        const adjustedRate = rate * (1 + moraleRateModifier(this.Morale));
        if (!Number.isInteger(rate)) return keepTwoDecimal(adjustedRate);
        // return rate;
        //QUESTION 暂时不确定是8舍9入还是向下取整
        //已测试是向下取整
        return Math.floor(adjustedRate);
    }

    /* //提交持续性伤害
    addContinuousDamage(){
        
    } */
}
