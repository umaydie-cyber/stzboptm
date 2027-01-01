import { random, debug } from './runtime';
/**
 * 战斗管理器
 */

import { BattleHero } from "./battleHero";
import { getLianweiBonus, getLianweiRange } from './battleCalcFunc';
import { treasureSpecs } from './treasures';
import { HERO_ATTRIBUTES } from '../heroPool';
import { Record } from './record';
import { WHITE_CLOAK_INFANTRY } from './infantryTypes';
import { bannerCavalryTitle, hasBannerCavalryTitle, hasSimaFamilyTitle, simaFamilyTitle, hasPeachGardenTitle, peachGardenTitle } from './teamTitles';
import { keepTwoDecimal } from "../uilts";

const noop = () => {};
const silentRecord = Object.freeze({
    Records: Object.freeze([]),
    pushActionRecord: noop, pushRecord: noop, pushSysRecord: noop,
    pushRoundRecord: noop, pushHeroRoundStart: noop
});

const BattleRound = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8];
const TROOP_BONUSES = {
    1: { name: '弓兵', attrs: [['def', '防御'], ['spd', '速度']] },
    2: { name: '步兵', attrs: [['def', '防御'], ['atk', '攻击']] },
    3: { name: '骑兵', attrs: [['atk', '攻击'], ['spd', '速度']] }
};
const CAMP_NAMES = { 1: '蜀', 2: '魏', 3: '吴', 4: '汉', 5: '群', 6: '晋' };
const TEAM_ATTRS = ['atk', 'def', 'int', 'spd'];
const isLandGuardTeam = team => team.hero.length > 0 && team.hero.every(hero => hero.LandGuard);
const FOUR_CAMPS = {
    swift: { name: '疾风营', attr: 'spd', label: '速度' },
    iron: { name: '铁壁营', attr: 'def', label: '防御' },
    strategy: { name: '军机营', attr: 'int', label: '谋略' },
    martial: { name: '尚武营', attr: 'atk', label: '攻击' }
};

export class BattleManger {
    constructor(heroBattleTeam, options = {}){
        this.Stats = { blue: {}, red: {} };
        this.CollectRecords = options.records !== false;
        this.StrictErrors = options.strictErrors === true;
        this.BattleHeros = [];
        //战报详情
        this.Record = this.CollectRecords ? new Record(this) : silentRecord;

        this.Round = null;

        //因为某一方的大营阵亡使战斗结束
        this.Over = false;

        this.BlueTeam = {
            hero:[],
            arms:0,
            hurtArms:0,
            total:0
        };

        this.RedTeam = {
            hero:[],
            arms:0,
            hurtArms:0,
            total:0
        };

        this.SortSpdHeros = [];
        let redindex = heroBattleTeam.blue.heros.length + heroBattleTeam.red.heros.length;
        let blueindex = 1;
        heroBattleTeam.blue.heros.forEach((e,i) => {
            let Posname = '';
            if(heroBattleTeam.blue.heros.length == 2){
                switch (i) {
                    case 0:
                        Posname = '大营';
                    break;
                    case 1:
                        Posname = '中军';
                    break;
                }
            }else if(heroBattleTeam.blue.heros.length == 3){
                switch (i) {
                    case 0:
                        Posname = '大营';
                    break;
                    case 1:
                        Posname = '中军';
                    break;
                    case 2:
                        Posname = '前锋';
                    break;
                }
            }else{
                Posname = '大营'
            }

            let hero = new BattleHero(e,'blue',this,heroBattleTeam.blue.morale);
            hero.Posname = Posname;
            hero.applyBowTraitPositionBonuses();
            hero.Index = blueindex;
            // hero.Name = hero.Name+hero.Index;
            hero.Name = hero.Name;
            blueindex++;
            this.BattleHeros.push(hero);
            this.BlueTeam.hero.push(hero);
            this.BlueTeam.total += hero.Arms;
        });

        heroBattleTeam.red.heros.forEach((e,i) => {
            let Posname = '';
            if(heroBattleTeam.red.heros.length == 2){
                switch (i) {
                    case 0:
                        Posname = '大营';
                    break;
                    case 1:
                        Posname = '中军';
                    break;
                }
            }else if(heroBattleTeam.red.heros.length == 3){
                switch (i) {
                    case 0:
                        Posname = '大营';
                    break;
                    case 1:
                        Posname = '中军';
                    break;
                    case 2:
                        Posname = '前锋';
                    break;
                }
            }else{
                Posname = '大营'
            }

            let hero = new BattleHero(e,'red',this,heroBattleTeam.red.morale);
            hero.Posname = Posname;
            hero.applyBowTraitPositionBonuses();
            hero.Index = redindex;
            // hero.Name = hero.Name+hero.Index;
            hero.Name = hero.Name;
            redindex--;
            this.BattleHeros.push(hero);
            this.RedTeam.hero.push(hero);
            this.RedTeam.total += hero.Arms;
        });

        this.applyTeamBonuses(this.BlueTeam, heroBattleTeam.blue);
        this.applyTeamBonuses(this.RedTeam, heroBattleTeam.red);
        if (this.CollectRecords) {
            this.recordLineups();
            this.Record.pushRoundRecord('准备回合');
            for (const hero of this.BattleHeros) {
                if (hero.Storage.tianziRate) {
                    const name = treasureSpecs[hero.Treasure.id].name;
                    this.Record.pushRecord(hero, `的【${name}·天资】使基础谋略提高${hero.Storage.tianziRate}%（${hero.Attrs.int}）`, 1);
                }
                if (hero.Treasure?.id === 'dajiang' && hero.Posname !== '大营') {
                    const team = hero.BattleCamp === 'blue' ? this.BlueTeam : this.RedTeam;
                    const camp = team.hero.find(ally => ally.Posname === '大营');
                    if (camp) this.Record.pushRecord(hero, `的【大将·护主】前2回合援护${camp.Name}`, 1);
                }
            }
        }
        this.applyHeroTraits(this.BlueTeam);
        this.applyHeroTraits(this.RedTeam);
        this.startBattle();
        this.exitBattle();
    }

    applyHeroTraits(team) {
        for (const hero of team.hero) {
            const trait = hero.HeroTrait;
            if (!trait) continue;
            const key = trait.attr;
            if (key) {
                const bonus = keepTwoDecimal(hero.BaseAttrs[key] * trait.percent / 100);
                hero.Attrs[key] = keepTwoDecimal(hero.Attrs[key] + bonus);
                hero.OriginAttrs[key] = keepTwoDecimal(hero.OriginAttrs[key] + bonus);
                this.Record.pushRecord(hero, `的特性【${trait.name}】使${HERO_ATTRIBUTES[key]}提高${trait.percent}%（+${bonus}，当前${hero.Attrs[key]}）`);
            } else {
                this.Record.pushRecord(hero, `的特性【${trait.name}】生效，正式回合攻击伤害提高${trait.attackDamage}%`);
            }
        }
    }

    applyTeamBonuses(team, config = {}){
        const legacyLevel = typeof config === 'number' ? config : null;
        const generalPlatformLevel = legacyLevel ?? config.generalPlatformLevel;
        this.applyFourCampBaseAttributes(team, legacyLevel == null ? config.fourCampLevels : {}, legacyLevel == null ? 10 : 0);
        team.hero.forEach(hero => {
            hero.TeamBonusBaseAttrs = Object.fromEntries(TEAM_ATTRS.map(key => [key, hero.Attrs[key]]));
            hero.TeamBonusRates = Object.fromEntries(TEAM_ATTRS.map(key => [key, 0]));
        });
        this.applyCampBonus(team, generalPlatformLevel, config.zongheng);
        this.applyTroopBonus(team);
        this.applyDongwuDaduDu(team);
        this.applySimaFamilyTitle(team);
        this.applyPeachGardenTitle(team);
        this.applyBannerCavalryTitle(team);
        this.applyFourCampSpecials(team);
    }

    applyDongwuDaduDu(team){
        const allowed = new Set([1009, 1013, 1014, 1042, 1043]);
        const identities = team.hero.map(hero => hero.Id === 1042 ? 1013 : hero.Id);
        team.dongwuDaduDu = team.hero.length === 3 && !team.hero.some(hero => hero.LandGuard) &&
            identities.every(id => allowed.has(id)) && new Set(identities).size === 3;
        if (!team.dongwuDaduDu) return;
        for (const hero of team.hero) {
            hero.Attrs.int = keepTwoDecimal(hero.Attrs.int + 20);
            hero.Attrs.spd = keepTwoDecimal(hero.Attrs.spd + 19);
            hero.OriginAttrs.int = hero.Attrs.int;
            hero.OriginAttrs.spd = hero.Attrs.spd;
        }
    }

    applySimaFamilyTitle(team){
        team.simaFamilyTitle = !team.hero.some(hero => hero.LandGuard) &&
            hasSimaFamilyTitle(team.hero.map(hero => hero.Name));
        if (!team.simaFamilyTitle) return;
        for (const hero of team.hero) {
            for (const [key, value] of Object.entries(simaFamilyTitle.bonuses)) {
                hero.Attrs[key] = keepTwoDecimal(hero.Attrs[key] + value);
                hero.OriginAttrs[key] = hero.Attrs[key];
            }
        }
    }

    applyPeachGardenTitle(team) {
        team.peachGardenTitle = hasPeachGardenTitle(team.hero.filter(hero => !hero.LandGuard).map(hero => hero.Name));
        if (!team.peachGardenTitle) return;
        for (const hero of team.hero) {
            hero.Attrs.def = keepTwoDecimal(hero.Attrs.def + peachGardenTitle.defense);
            hero.OriginAttrs.def = hero.Attrs.def;
            hero.Storage.peachGardenStacks = 0;
        }
    }

    applyBannerCavalryTitle(team) {
        team.bannerCavalryTitle = hasBannerCavalryTitle(team.hero.map(hero => hero.Name));
        if (!team.bannerCavalryTitle) return;
        for (const hero of team.hero) {
            hero.Attrs.spd = keepTwoDecimal(hero.Attrs.spd + bannerCavalryTitle.speed);
            hero.OriginAttrs.spd = hero.Attrs.spd;
            hero.Limit += bannerCavalryTitle.range;
        }
    }

    normalizeFourCampLevels(levels = {}, fallback = 10){
        return Object.fromEntries(Object.keys(FOUR_CAMPS).map(key => {
            const parsed = Number(levels?.[key] ?? fallback);
            return [key, Number.isFinite(parsed) ? Math.max(0, Math.min(10, Math.round(parsed))) : fallback];
        }));
    }

    applyFourCampBaseAttributes(team, levels, fallback = 10){
        team.fourCampLevels = isLandGuardTeam(team)
            ? this.normalizeFourCampLevels({}, 0)
            : this.normalizeFourCampLevels(levels, fallback);
        team.hero.forEach(hero => {
            if (hero.LandGuard) return;
            hero.BaseAttrs ??= { ...hero.Attrs };
            Object.entries(FOUR_CAMPS).forEach(([key, definition]) => {
                hero.Attrs[definition.attr] = keepTwoDecimal(hero.Attrs[definition.attr] + team.fourCampLevels[key] * 2);
                hero.OriginAttrs[definition.attr] = hero.Attrs[definition.attr];
            });
        });
    }

    applyFourCampSpecials(team){
        team.fourCampSpecials = {};
        const heroes = team.hero.filter(hero => !hero.LandGuard);
        if (!heroes.length) return;
        const randomHero = () => heroes[Math.floor(random() * heroes.length)];
        if (team.fourCampLevels.swift === 10) {
            heroes.forEach(hero => {
                // 疾风营影响准备回合的指挥排序，首回合结束时移除。
                hero.Storage.swiftCampFirstRoundSpeed = 10;
                hero.Attrs.spd = keepTwoDecimal(hero.Attrs.spd + hero.Storage.swiftCampFirstRoundSpeed);
                hero.Storage.swiftCampFirstRoundSpeedActive = true;
            });
            team.fourCampSpecials.swift = true;
        }
        if (team.fourCampLevels.iron === 10) {
            const target = randomHero();
            target.Storage.ironCampFirstDamageImmunity = true;
            team.fourCampSpecials.iron = target;
        }
        if (team.fourCampLevels.strategy === 10) {
            const target = randomHero();
            target.Storage.strategyCampInsight = true;
            team.fourCampSpecials.strategy = target;
        }
        if (team.fourCampLevels.martial === 10) {
            const target = randomHero();
            target.Storage.martialCampIgnoreFirstCounter = true;
            team.fourCampSpecials.martial = target;
        }
    }

    addTeamAttributeBonus(hero, keys, rate){
        hero.TeamBonusBaseAttrs ||= Object.fromEntries(TEAM_ATTRS.map(key => [key, hero.Attrs[key]]));
        hero.TeamBonusRates ||= Object.fromEntries(TEAM_ATTRS.map(key => [key, 0]));
        keys.forEach(key => {
            hero.TeamBonusRates[key] += rate;
            // 保留队伍加成前的固定值，阵营和兵种百分比只乘等级、加点后的基础值。
            const base = (hero.BaseAttrs ?? hero.TeamBonusBaseAttrs)[key];
            hero.Attrs[key] = keepTwoDecimal(hero.TeamBonusBaseAttrs[key] + base * hero.TeamBonusRates[key] / 100);
            hero.OriginAttrs[key] = hero.Attrs[key];
        });
    }

    applyTroopBonus(team){
        const groups = new Map();
        team.hero.forEach(hero => {
            if (hero.LandGuard) return;
            if (!groups.has(hero.BisicArm)) groups.set(hero.BisicArm, []);
            groups.get(hero.BisicArm).push(hero);
        });
        const [army, affectedHeroes = []] = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0] || [];
        const count = affectedHeroes.length >= 3 ? 3 : affectedHeroes.length === 2 ? 2 : 0;
        const definition = TROOP_BONUSES[army];
        team.troopBonus = count && definition
            ? { ...definition, count, rate: count === 3 ? 10 : 5 }
            : null;
        if (!team.troopBonus) return;

        affectedHeroes.forEach(hero => {
            this.addTeamAttributeBonus(hero, team.troopBonus.attrs.map(([key]) => key), team.troopBonus.rate);
        });
    }

    applyCampBonus(team, generalPlatformLevel, zongheng = false){
        if (isLandGuardTeam(team)) {
            team.generalPlatformLevel = 0;
            team.campBonus = null;
            return;
        }
        const heroes = team.hero.filter(hero => !hero.LandGuard);
        const parsedLevel = Number(generalPlatformLevel);
        team.generalPlatformLevel = Number.isFinite(parsedLevel)
            ? Math.max(0, Math.min(10, Math.round(parsedLevel)))
            : 10;
        const disabledBySkill = team.hero.some(hero => hero.SkillsOrder?.includes(1078));
        if (disabledBySkill && !heroes.some(hero => hero.CommandImmune)) {
            team.campBonus = { disabledBySkill: true };
            return;
        }

        const groups = new Map();
        const unified = zongheng === true && heroes.length === 3;
        heroes.forEach(hero => {
            const camp = unified ? null : hero.Camp;
            if (!groups.has(camp)) groups.set(camp, []);
            groups.get(camp).push(hero);
        });
        const [camp, affectedHeroes = []] = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0] || [];
        const count = affectedHeroes.length >= 3 ? 3 : affectedHeroes.length === 2 ? 2 : 0;
        if (!count) {
            team.campBonus = null;
            return;
        }

        const rate = (count === 3 ? 5 : 3) + team.generalPlatformLevel * 0.5;
        const recipients = disabledBySkill ? affectedHeroes.filter(hero => hero.CommandImmune) : affectedHeroes;
        team.campBonus = { camp, count, rate, affectedHeroes: recipients, ...(disabledBySkill && { disabledBySkill }) };
        recipients.forEach(hero => this.addTeamAttributeBonus(hero, TEAM_ATTRS, rate));
    }

    getTroopBonusDescription(team){
        if (isLandGuardTeam(team)) return '兵种加成：守军不适用';
        if (!team.troopBonus) return '兵种加成：未触发（需至少2名同兵种武将）';
        const { count, name, rate, attrs } = team.troopBonus;
        const detail = attrs.map(([, label]) => `${label}+${rate}%`).join('，');
        return `${count}${name}加成：${detail}${count === 2 ? `（仅作用于2名${name}武将）` : ''}`;
    }

    getCampBonusDescription(team){
        if (isLandGuardTeam(team)) return '阵营加成：守军不适用';
        const prefix = `阵营加成（点将台${team.generalPlatformLevel}级）`;
        if (team.campBonus?.disabledBySkill) {
            const { affectedHeroes, rate } = team.campBonus;
            return affectedHeroes?.length
                ? `${prefix}：仅${affectedHeroes.map(hero => hero.Name).join('、')}获得全属性+${rate}%（免疫【合纵连横】）`
                : `${prefix}：受【合纵连横】影响，未生效`;
        }
        if (!team.campBonus) return `${prefix}：未触发（三名武将阵营均不同）`;
        const { camp, count, rate, affectedHeroes } = team.campBonus;
        const scope = count === 2 ? `（仅作用于${affectedHeroes.map(hero => hero.Name).join('、')}）` : '';
        const group = camp === null ? '纵横（三名武将视为同阵营）' : `${count}名${CAMP_NAMES[camp]}阵营武将`;
        return `${prefix}：${group}，攻击、防御、谋略、速度+${rate}%${scope}`;
    }

    getFourCampDescriptions(team){
        const levels = team.fourCampLevels;
        const base = Object.entries(FOUR_CAMPS).map(([key, definition]) =>
            `${definition.name}${levels[key]}级（${definition.label}+${levels[key] * 2}）`
        ).join('，');
        const specials = [];
        if (team.fourCampSpecials.swift) specials.push('疾风营：准备回合至首回合结束全体速度额外+10');
        if (team.fourCampSpecials.iron) specials.push(`铁壁营：${team.fourCampSpecials.iron.Name}免疫首次受到的伤害`);
        if (team.fourCampSpecials.strategy) specials.push(`军机营：${team.fourCampSpecials.strategy.Name}首回合获得洞察，免疫控制`);
        if (team.fourCampSpecials.martial) specials.push(`尚武营：${team.fourCampSpecials.martial.Name}首次攻击无视兵种相克`);
        return [`四大营：${base}`, specials.length ? `10级特殊效果：${specials.join('；')}` : '10级特殊效果：无'];
    }

    recordSettledAttrs(label, team){
        this.Record.pushSysRecord(`【${label}结算后武将属性】`);
        team.hero.forEach(hero => {
            this.Record.pushRecord(hero, `（${hero.Posname}）攻击 ${hero.Attrs.atk}，谋略 ${hero.Attrs.int}，防御 ${hero.Attrs.def}，速度 ${hero.Attrs.spd}`, 1);
        });
    }

    recordLineups(){

        this.Record.pushSysRecord('【攻方阵容】');
        [...this.BlueTeam.hero].forEach(e=>{
            this.Record.pushSysRecord(`(${e.Posname}) 【${e.Name}】 ${e.Level}级 兵力：${e.Arms}`,1);
        })
        this.getFourCampDescriptions(this.BlueTeam).forEach(message => this.Record.pushSysRecord(message, 1));
        this.Record.pushSysRecord(this.getCampBonusDescription(this.BlueTeam),1);
        this.Record.pushSysRecord(this.getTroopBonusDescription(this.BlueTeam),1);
        if (this.BlueTeam.dongwuDaduDu) this.Record.pushSysRecord('称号【东吴大都督】：全队谋略+20、速度+19', 1);
        if (this.BlueTeam.simaFamilyTitle) this.Record.pushSysRecord(simaFamilyTitle.label, 1);
        if (this.BlueTeam.peachGardenTitle) this.Record.pushSysRecord(peachGardenTitle.label, 1);
        if (this.BlueTeam.bannerCavalryTitle) this.Record.pushSysRecord(bannerCavalryTitle.label, 1);
        this.Record.pushSysRecord('【守方阵容】');
        [...this.RedTeam.hero].forEach(e=>{
            this.Record.pushSysRecord(`(${e.Posname}) 【${e.Name}】 ${e.Level}级 兵力：${e.Arms}`,1);
        })
        this.getFourCampDescriptions(this.RedTeam).forEach(message => this.Record.pushSysRecord(message, 1));
        this.Record.pushSysRecord(this.getCampBonusDescription(this.RedTeam),1);
        this.Record.pushSysRecord(this.getTroopBonusDescription(this.RedTeam),1);
        if (this.RedTeam.dongwuDaduDu) this.Record.pushSysRecord('称号【东吴大都督】：全队谋略+20、速度+19', 1);
        if (this.RedTeam.simaFamilyTitle) this.Record.pushSysRecord(simaFamilyTitle.label, 1);
        if (this.RedTeam.peachGardenTitle) this.Record.pushSysRecord(peachGardenTitle.label, 1);
        if (this.RedTeam.bannerCavalryTitle) this.Record.pushSysRecord(bannerCavalryTitle.label, 1);
    }

    startBattle(){
        for (let index = 0; index < BattleRound.length; index++) {
            if(this.Over)break;
            this.Round = BattleRound[index];
            if (this.Round > 0) this.Record.pushRoundRecord(`第${this.Round}回合`);
            if (this.CollectRecords && this.Round === 2) {
                for (const hero of this.BattleHeros) {
                    if (hero.Arms > 0 && hero.CavalryTraits.includes('surprise')) {
                        this.Record.pushRecord(hero, '的【出奇】受到攻击和策略攻击伤害降低效果消失了', 1);
                    }
                }
            }
            if (this.CollectRecords && this.Round === 4) {
                for (const hero of this.BattleHeros) {
                    if (hero.Arms > 0 && hero.BowTraits.includes('volley')) {
                        this.Record.pushRecord(hero, '的【齐射】攻击和策略攻击伤害提高效果消失了', 1);
                    }
                }
            }

            if (this.Round >= 1) {
                this.BattleHeros.forEach(hero => hero.callHook('回合结算前'));
                // 七擒七纵的7次判定结束后，最终效果延迟到下一回合开始时结算。
                this.BattleHeros.forEach(hero => hero.resolveQiqinQizong());
            }

            if (this.Round >= 1) this.BattleHeros.forEach(hero => hero.applyTreasureRoundStart());

            if (this.Round >= 2) {
                for (const hero of this.BattleHeros) {
                    if (this.Over) break;
                    const absorbed = hero.Storage.yuxiAbsorbed || 0;
                    hero.Storage.yuxiAbsorbed = 0;
                    if (!absorbed || hero.Arms <= 0) continue;
                    const ratio = Math.min(100, 50 + (this.Round - 2) * 10);
                    const damage = Math.round(absorbed * ratio / 100);
                    const skill = hero.Skills[1095];
                    this.Record.pushRecord(hero, `的【玉玺】结算上一回合承担的${absorbed}伤害，本回合伤害比例${ratio}%`, 1);
                    hero.beHurt(hero, { type: 5, yuxiSettlement: true, ignoreEvasion: true }, skill, damage);
                }
            }

            this.BattleHeros.forEach(e => e.callHook("速度排序前"));
            if (this.CollectRecords && this.Round >= 2 && this.Round <= 6) {
                for (const hero of this.BattleHeros) {
                    const effect = hero.Storage.lianweiQiongji;
                    if (!effect || hero.Arms <= 0) continue;
                    const [low, high] = getLianweiRange(effect, this.Round);
                    this.Record.pushRecord(hero, `的【敛微穷极】波动范围收敛至${low}%～${high}%`, 1);
                }
            }
            this.sortBattleHerosBySpd();

            // 雅虑适时先于本回合任何持续伤害生效。
            if (this.Round > 0) this.BattleHeros.forEach(hero => hero.activateMaliangRound());
            // 先执行回合开始时的效果
            this.SortSpdHeros.forEach((e) => {
                if(e.Arms > 0 && this.Round > 0){
                    e.triggerContinuousDamage();
                    if (e.Arms <= 0 || this.Over) return;
                    e.callHook("回合开始时");
                }
            });

            // 准备战报的被动按攻、守方分组，各自保留速度顺序。
            // 指挥按两队速度统一排列，司马懿的指挥优先特性只作用于此阶段。
            let actingHeros = this.SortSpdHeros;
            if (this.Round === -1) {
                actingHeros = [...actingHeros].sort((a, b) => (a.BattleCamp === 'red') - (b.BattleCamp === 'red'));
            } else if (this.Round === 0) {
                actingHeros = [...actingHeros].sort((a, b) => b.CommandPriority - a.CommandPriority);
            }

            actingHeros.forEach((e) => {
                // 清除已攻击次数
                e.State.attackNum = 0;
                if(e.Arms > 0){
                    if(this.Round == '-1'){
                        // 执行被动
                        e.callPassiveSkill();
                    }else if(this.Round == '0'){
                        // 执行指挥
                        if (e.CommandPriority > 0 && e.SkillsOrder.some(id => e.Skills[id]?.type === 1)) {
                            this.Record.pushRecord(e, '的指挥优先特性生效，本指挥阶段所有指挥战法最先执行');
                        }
                        e.callCommandSkill()
                    }else{
                        if(this.Over)return;
                        this.ActingHero = e;
                        e.LastActionRound = this.Round;
                        if (this.CollectRecords && this.Round >= 2) {
                            // 疾风营只参与首回合排序，战报在各武将下一次行动前显示到期。
                            if (this.Round === 2 && e.Storage.swiftCampFirstRoundSpeed) {
                                this.Record.pushRecord(e, '的【疾风营】速度提高效果消失了', 1);
                            }
                            if (e.Storage.jishiIgnoreDefenseRound === this.Round - 1) {
                                this.Record.pushRecord(e, '的【击势】无视防御效果消失了', 1);
                            }
                            if (e.Storage.jishiDamageRound === this.Round - 1) {
                                this.Record.pushRecord(e, '的【击势】攻击伤害提高效果消失了', 1);
                            }
                            // 行动阶段的标题之前先报即将清除的预备效果。
                            const { attackLimit, doubleAttack } = e.State;
                            if (e.StateFlag.attackLimit && attackLimit.rounds === 1 && attackLimit.from?.skill?.id === 1021) {
                                this.Record.pushActionRecord(e, attackLimit.from.hero, '的来自', '【白衣渡江】的怯战(预备)效果消失了', 1);
                            }
                            if (this.Round === 4 && e.Storage.xianquAttackExpired) {
                                this.Record.pushRecord(e, '的【先驱突击】攻击属性提高效果消失了', 1);
                                delete e.Storage.xianquAttackExpired;
                            }
                            if (doubleAttack.rounds === 1 && doubleAttack.from?.skill?.id === 1005) {
                                this.Record.pushRecord(e, '的【先驱突击】连击(预备)效果消失了', 1);
                            }
                        }
                        e.Manger.Record.pushHeroRoundStart(e);
                        e.clearStateRounds();
                        if (e.Storage.budongrushan) e.clearAllHarmfulEffects(e.Storage.budongrushan);
                        e.applyTreasureBeforeAction();
                        e.callHook("行动前");
                        this.Record.pushRecord(e,"行动开始");
                        e.callHook('行动开始时');
                        if (e.Arms <= 0 || this.Over) return;
                        e.triggerContinuousDamage(false, true);
                        if (e.Arms <= 0 || this.Over) return;
                        e.callHook("行动时");
                        // 白衣渡江在目标行动时扣兵，阵亡的目标不能继续发动战法或普攻。
                        if (e.Arms <= 0 || this.Over) return;
                        e.markActionControls();
                        // 判断混乱
                        if(e.isConfusion()){
                            e.skipRoundByConfusion();
                            return
                        }
                        // 执行主动
                        e.callActiveSkill();
                        if(this.Over)return;

                        // 判断怯战
                        const blockingSkill = e.getBasicAttackBlockingSkill();
                        if (blockingSkill) {
                            this.Record.pushRecord(e, `的【${blockingSkill.name}】使其无法进行普通攻击`, 1);
                        } else if(e.isAttackLimit()){
                            e.skipAttackByAttackLimit();
                        }else if(e.Treasure?.id === 'shenfeng' && this.Round === 1){
                            this.Record.pushRecord(e, '的【神锋·劲弩】首回合无法发动普通攻击', 1);
                        }else{
                            // 执行普攻
                            e.callHook("普攻前");
                            e.callAttack();
                            if(this.Over)return;
                        }
                    }
                    // e.ActionRecord.forEach(r => {
                    //     this.pushRecord(r.msg,r.sub);
                    // });
                }else{
                    // this.pushRecord(`[${e.Name}] 由于阵亡 跳过回合`);
                }
            });

            this.ActingHero = null;

            if(this.CollectRecords && this.Round == 0){
                this.recordSettledAttrs('攻方', this.BlueTeam);
                this.recordSettledAttrs('守方', this.RedTeam);
            }

            if(this.Round >= 1){
                this.BattleHeros.forEach(e => {
                    if (e.Arms > 0) e.callHook('回合结束时');
                });
                this.BattleHeros.forEach(e => e.finishRound());
                if (this.Round === 1) {
                    for (const hero of this.BattleHeros) {
                        if (hero.Storage.strategyCampInsight) {
                            delete hero.Storage.strategyCampInsight;
                            this.Record.pushRecord(hero, '的【军机营】洞察效果消失了', 1);
                        }
                        if (hero.Storage.swiftCampFirstRoundSpeedActive) {
                            hero.Attrs.spd = keepTwoDecimal(hero.Attrs.spd - hero.Storage.swiftCampFirstRoundSpeed);
                            hero.Storage.swiftCampFirstRoundSpeedActive = false;
                        }
                    }
                }
                if (this.CollectRecords && this.Round === 2) {
                    for (const hero of this.BattleHeros) {
                        if (hero.Arms > 0 && hero.State.firstAction.rounds === 2 &&
                            hero.State.firstAction.from?.skill?.name === '长弓兵') {
                            this.Record.pushRecord(hero, '的【先发】先手效果消失了', 1);
                        }
                    }
                    for (const team of [this.BlueTeam, this.RedTeam]) {
                        const camp = team.hero.find(hero => hero.Posname === '大营');
                        if (camp?.Arms > 0 && team.hero.some(hero => hero !== camp && hero.Treasure?.id === 'dajiang')) {
                            this.Record.pushRecord(camp, '的【大将·护主】援护效果消失了', 1);
                        }
                    }
                }
                if (this.CollectRecords && this.Round === 3) {
                    for (const hero of this.BattleHeros) {
                        const first = hero.State.firstAction;
                        if (hero.Arms <= 0 || first.rounds !== 3) continue;
                        if (first.from?.skill?.id === 1005) this.Record.pushRecord(hero, '的【先驱突击】先手(预备)效果消失了', 1);
                        if (first.from?.skill?.name === '骑兵·疾行') this.Record.pushRecord(hero, '的【疾行】先手效果消失了', 1);
                    }
                }
                if (this.CollectRecords && this.Round <= 6) {
                    for (const hero of this.BattleHeros) {
                        const effect = hero.Storage.lianweiQiongji;
                        if (effect?.bonus && hero.Arms > 0) {
                            this.Record.pushRecord(hero, `的【敛微穷极】策略伤害加成降至${Math.floor(getLianweiBonus(effect, this.Round + 1))}%`, 1);
                        }
                    }
                }
                // 每个正式回合结束递减伤兵
                this.BattleHeros.forEach(e => {
                    if(e.Arms > 0 && e.HurtArms > 0){
                        debug?.(e.Name,this.Round,'递减伤兵',Math.floor(e.HurtArms * 0.87));
                        e.HurtArms = Math.floor(e.HurtArms * 0.87);
                    }
                })
            }
        }
    }

    exitBattle(){
        this.BlueTeam.hero.forEach((e) => {
            this.BlueTeam.arms += e.Arms;
            this.BlueTeam.hurtArms += e.HurtArms;
        });

        this.RedTeam.hero.forEach((e) => {
            this.RedTeam.arms += e.Arms;
            this.RedTeam.hurtArms += e.HurtArms;
        });
    }

    addStat(hero, skill, damage = 0, recovery = 0) {
        if (!hero || (!damage && !recovery)) return;
        const camp = this.Stats[hero.BattleCamp];
        const key = `${hero.Index}:${skill?.id ?? 'basic'}`;
        const item = camp[key] ||= {
            hero: hero.Name, skill: skill?.name || '普通攻击', damage: 0, recovery: 0
        };
        item.damage += damage;
        item.recovery += recovery;
    }

    pushRecord(msg,sub=[]){
        this.Record.push({msg,sub});
    }

    //根据速度对武将进行排序
    sortBattleHerosBySpd(){
        this.SortSpdHeros = [...this.BlueTeam.hero, ...this.RedTeam.hero];
        // 每回合随机打乱原始顺序；稳定排序会保留同速且先手状态相同者的随机先后。
        for (let i = this.SortSpdHeros.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [this.SortSpdHeros[i], this.SortSpdHeros[j]] = [this.SortSpdHeros[j], this.SortSpdHeros[i]];
        }

        const actsFirst = hero => this.Round >= 1 && (this.Round <= hero.State.firstAction.rounds ||
            (hero.InfantryType === WHITE_CLOAK_INFANTRY.id && this.Round <= WHITE_CLOAK_INFANTRY.firstActionRounds));
        this.SortSpdHeros.sort((a,b)=>{
            const af = actsFirst(a);
            const bf = actsFirst(b);
            if(af == true && bf == false){
                return -1;
            }else if(af == false && bf == true){
                return 1;
            }
            return b.Attrs.spd - a.Attrs.spd;
        })
    }
}
