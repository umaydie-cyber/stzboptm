import { BattleHero } from './battleHero';
import { BattleManger } from './battleManger';
import { WHITE_CLOAK_INFANTRY } from './infantryTypes';
import { battleMetrics, weightedOutcomeRates } from './statistics';

// 使用战斗引擎的武将属性及队伍加成，读取开战时的速度，不运行随机对战。
export function teamSpeedProfile(build) {
    const manager = Object.create(BattleManger.prototype);
    manager.Record = { pushRecord() {} };
    const positions = ['大营', '中军', '前锋'];
    const team = { hero: build.heros.map((config, index) => {
        const hero = new BattleHero(config, 'blue', manager, build.morale);
        hero.Posname = positions[index];
        hero.applyBowTraitPositionBonuses();
        return hero;
    }) };
    manager.applyFourCampBaseAttributes(team, build.fourCampLevels, 10);
    team.hero.forEach(hero => {
        hero.TeamBonusBaseAttrs = Object.fromEntries(['atk', 'def', 'int', 'spd'].map(key => [key, hero.Attrs[key]]));
        hero.TeamBonusRates = { atk: 0, def: 0, int: 0, spd: 0 };
    });
    manager.applyTroopBonus(team);
    manager.applyCampBonus(team, build.generalPlatformLevel, build.zongheng);
    manager.applyBannerCavalryTitle(team);
    return team.hero.map(hero => ({
        id: hero.Id,
        army: hero.BisicArm,
        speed: hero.Attrs.spd,
        whiteCloak: hero.InfantryType === WHITE_CLOAK_INFANTRY.id,
        firstRoundSpeed: hero.Attrs.spd + (!hero.LandGuard && team.fourCampLevels.swift === 10 ? 10 : 0) - (hero.InfantryType === 'heavy' ? 15 : 0)
    })).sort((a, b) => a.id - b.id || a.army - b.army || a.speed - b.speed || a.firstRoundSpeed - b.firstRoundSpeed || a.whiteCloak - b.whiteCloak);
}

export function sameRosterAndSpeed(build, opponent) {
    if (build.heros.length !== 3 || opponent.heros.length !== 3) return false;
    const own = teamSpeedProfile(build);
    const enemy = teamSpeedProfile(opponent);
    return own.every((hero, index) => hero.id === enemy[index].id && hero.army === enemy[index].army &&
        hero.speed === enemy[index].speed && hero.firstRoundSpeed === enemy[index].firstRoundSpeed &&
        hero.whiteCloak === enemy[index].whiteCloak);
}
export function matchupScore(totals, count) {
    if (!Number.isInteger(count) || count < 1) throw new Error('模拟场次无效');
    return {
        ...battleMetrics(totals),
        ownWounded: totals.ownWounded / count,
        ownDead: totals.ownDead / count,
        enemyWounded: totals.enemyWounded / count,
        enemyDead: totals.enemyDead / count
    };
}

export function weightedEnvironmentScore(rows) {
    // Rows contain per-opponent means. Apply encounter weights to casualties
    // before dividing, so a zero-loss matchup still contributes its output.
    const totals = { ownDead: 0, ownWounded: 0, enemyDead: 0, enemyWounded: 0 };
    let hasOwnWounded = true;
    for (const { weight, ownDead, ownWounded, enemyDead, enemyWounded } of rows) {
        if (!(weight > 0) || ![weight, ownDead, enemyDead, enemyWounded].every(Number.isFinite) ||
            (ownWounded != null && !Number.isFinite(ownWounded))) {
            throw new Error('环境评分需要有效权重和双方场均伤亡数据');
        }
        totals.ownDead += weight * ownDead;
        totals.enemyDead += weight * enemyDead;
        totals.enemyWounded += weight * enemyWounded;
        // Compact night archives omit own wounded. Never treat them as zero for 武勋比.
        if (ownWounded == null) hasOwnWounded = false;
        else totals.ownWounded += weight * ownWounded;
    }
    const scores = battleMetrics(totals);
    if (!hasOwnWounded) scores.merit = null;
    return {
        ...scores,
        ...(rows[0]?.outcomeRates && { outcomeRates: weightedOutcomeRates(rows, row => row.weight) })
    };
}

function openingEffectiveKills(enemy, city) {
    if (!city) return enemy.total - enemy.arms;
    if (enemy.hero.some(hero => hero.Posname === '大营' && hero.Arms <= 0)) return enemy.total;
    return enemy.hero.reduce((kills, hero) => {
        const survivors = hero.Arms > 0 ? hero.Arms + hero.HurtArms : 0;
        return kills + hero.OriginAttrs.arms - survivors;
    }, 0);
}

const campFell = team => team.hero.some(hero => hero.Posname === '大营' && hero.Arms <= 0);

export function battleOutcome(own, enemy) {
    const fell = campFell(own);
    return fell === campFell(enemy) ? 'draw' : fell ? 'loss' : 'win';
}

export function simulateMatchupBatch(config, totals, count, ownCamp = 'blue', city = false, onBattleComplete) {
    const outcomes = totals.outcomes ??= { win: 0, draw: 0, loss: 0 };
    const originalLog = console.log;
    console.log = () => {};
    try {
        for (let i = 0; i < count; i++) {
            const battle = new BattleManger(config, { records: false });
            const [own, enemy] = ownCamp === 'red'
                ? [battle.RedTeam, battle.BlueTeam]
                : [battle.BlueTeam, battle.RedTeam];
            totals.ownWounded += own.hurtArms;
            totals.ownDead += own.total - own.arms - own.hurtArms;
            totals.enemyWounded += enemy.hurtArms;
            totals.enemyDead += enemy.total - enemy.arms - enemy.hurtArms;
            const outcome = battleOutcome(own, enemy);
            outcomes[outcome]++;
            if (totals.heroDeaths) {
                totals.effectiveKills += openingEffectiveKills(enemy, city);
                let anyHeroDied = false;
                own.hero.forEach((hero, index) => {
                    if (hero.Arms > 0) return;
                    totals.heroDeaths[index]++;
                    anyHeroDied = true;
                });
                if (campFell(own)) totals.defeats++;
                if (anyHeroDied) totals.battlesWithHeroDeaths++;
            }
            onBattleComplete?.(i + 1);
        }
    } finally {
        console.log = originalLog;
    }
}
