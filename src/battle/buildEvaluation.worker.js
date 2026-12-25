import { matchupScore, simulateMatchupBatch } from './environmentScore';
import { BattleManger } from './battleManger';
import { summarizeBattles } from './statistics';

const teamSnapshot = ({ arms, hurtArms, total }) => ({ arms, hurtArms, total });

function simulateWithStatistics(config, count, onBattleComplete) {
    const battles = [];
    const originalLog = console.log;
    console.log = () => {};
    try {
        for (let i = 0; i < count; i++) {
            const battle = new BattleManger(config, { records: false });
            const { Round, BlueTeam, RedTeam, Stats } = battle;
            battles.push({ Round, BlueTeam: teamSnapshot(BlueTeam), RedTeam: teamSnapshot(RedTeam), Stats });
            onBattleComplete(i + 1);
        }
    } finally {
        console.log = originalLog;
    }
    return summarizeBattles(battles);
}

self.onmessage = ({ data: { index, config, battlesPerOpponent, ownCamp, collectStatistics, collectHeroDeaths, city } }) => {
    let reported = 0;
    let lastUpdate = performance.now();
    const reportProgress = completed => {
        if (completed === battlesPerOpponent) return;
        const now = performance.now();
        if (completed !== 1 && now - lastUpdate < 150) return;
        self.postMessage({ index, advanced: completed - reported });
        reported = completed;
        lastUpdate = now;
    };
    try {
        if (collectStatistics) {
            const row = simulateWithStatistics(config, battlesPerOpponent, reportProgress);
            self.postMessage({ index, advanced: battlesPerOpponent - reported, row });
            return;
        }
        const totals = { ownWounded: 0, ownDead: 0, enemyWounded: 0, enemyDead: 0 };
        if (collectHeroDeaths) {
            totals.heroDeaths = config[ownCamp].heros.map(() => 0);
            totals.battlesWithHeroDeaths = 0;
            totals.defeats = 0;
            totals.effectiveKills = 0;
        }
        simulateMatchupBatch(config, totals, battlesPerOpponent, ownCamp, city, reportProgress);
        const outcomeRates = Object.fromEntries(Object.entries(totals.outcomes).map(([outcome, count]) =>
            [outcome, count / battlesPerOpponent]));
        const row = collectHeroDeaths ? {
            count: battlesPerOpponent,
            ownDead: totals.ownDead / battlesPerOpponent,
            effectiveKills: totals.effectiveKills / battlesPerOpponent,
            heroDeathRates: totals.heroDeaths.map(count => count / battlesPerOpponent),
            anyHeroDeathRate: totals.battlesWithHeroDeaths / battlesPerOpponent,
            defeatRate: totals.defeats / battlesPerOpponent
        } : matchupScore(totals, battlesPerOpponent);
        self.postMessage({
            index,
            advanced: battlesPerOpponent - reported,
            row: { ...row, outcomeRates }
        });
    } catch (error) {
        console.error('评测批次执行失败', { index, config }, error);
        self.postMessage({ index, error: error.message || String(error) });
    }
};
