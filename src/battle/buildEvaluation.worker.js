import { matchupScore, simulateMatchupBatch } from './environmentScore';
import { BattleManger } from './battleManger';
import { summarizeBattles } from './statistics';

const teamSnapshot = ({ arms, hurtArms, total }) => ({ arms, hurtArms, total });

function simulateWithStatistics(config, count) {
    const battles = [];
    const originalLog = console.log;
    console.log = () => {};
    try {
        for (let i = 0; i < count; i++) {
            const battle = new BattleManger(config, { records: false });
            const { Round, BlueTeam, RedTeam, Stats } = battle;
            battles.push({ Round, BlueTeam: teamSnapshot(BlueTeam), RedTeam: teamSnapshot(RedTeam), Stats });
        }
    } finally {
        console.log = originalLog;
    }
    return summarizeBattles(battles);
}

self.onmessage = ({ data: { index, config, battlesPerOpponent, ownCamp, collectStatistics, collectHeroDeaths, city } }) => {
    try {
        if (collectStatistics) {
            self.postMessage({ index, advanced: battlesPerOpponent, row: simulateWithStatistics(config, battlesPerOpponent) });
            return;
        }
        const totals = { ownWounded: 0, ownDead: 0, enemyWounded: 0, enemyDead: 0 };
        if (collectHeroDeaths) {
            totals.heroDeaths = config[ownCamp].heros.map(() => 0);
            totals.battlesWithHeroDeaths = 0;
            totals.defeats = 0;
            totals.effectiveKills = 0;
        }
        let reported = 0;
        let lastUpdate = performance.now();
        for (let completed = 0; completed < battlesPerOpponent;) {
            const count = Math.min(25, battlesPerOpponent - completed);
            simulateMatchupBatch(config, totals, count, ownCamp, city);
            completed += count;
            const now = performance.now();
            if (completed < battlesPerOpponent && now - lastUpdate >= 150) {
                self.postMessage({ advanced: completed - reported });
                reported = completed;
                lastUpdate = now;
            }
        }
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
        self.postMessage({ error: error.message });
    }
};
