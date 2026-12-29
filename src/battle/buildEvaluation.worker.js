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
            onBattleComplete(i + 1, battles);
        }
    } finally {
        console.log = originalLog;
    }
    return summarizeBattles(battles);
}

function matchupRow(totals, count) {
    const outcomeRates = Object.fromEntries(Object.entries(totals.outcomes).map(([outcome, n]) => [outcome, n / count]));
    if (!totals.heroDeaths) return { ...matchupScore(totals, count), outcomeRates };
    return {
        count,
        ownDead: totals.ownDead / count,
        effectiveKills: totals.effectiveKills / count,
        heroDeathRates: totals.heroDeaths.map(n => n / count),
        anyHeroDeathRate: totals.battlesWithHeroDeaths / count,
        defeatRate: totals.defeats / count,
        outcomeRates
    };
}

self.onmessage = ({ data: { index, config, battlesPerOpponent, ownCamp, collectStatistics, collectHeroDeaths, city, checkpoints } }) => {
    let reported = 0;
    let lastUpdate = performance.now();
    const totals = { ownWounded: 0, ownDead: 0, enemyWounded: 0, enemyDead: 0 };
    const reportProgress = (completed, battles) => {
        if (completed === battlesPerOpponent) return;
        const now = performance.now();
        if (completed !== 1 && now - lastUpdate < (checkpoints ? 50 : 150)) return;
        // 进度是增量，成绩是从本批第一场起的累计值。主线程只需保存最近一次。
        const snapshot = checkpoints && (collectStatistics ? summarizeBattles(battles) : matchupRow(totals, completed));
        self.postMessage({ index, advanced: completed - reported, snapshot });
        reported = completed;
        lastUpdate = now;
    };
    try {
        if (collectStatistics) {
            const row = simulateWithStatistics(config, battlesPerOpponent, reportProgress);
            self.postMessage({ index, advanced: battlesPerOpponent - reported, row });
            return;
        }
        if (collectHeroDeaths) {
            totals.heroDeaths = config[ownCamp].heros.map(() => 0);
            totals.battlesWithHeroDeaths = 0;
            totals.defeats = 0;
            totals.effectiveKills = 0;
        }
        simulateMatchupBatch(config, totals, battlesPerOpponent, ownCamp, city, reportProgress);
        self.postMessage({
            index,
            advanced: battlesPerOpponent - reported,
            row: matchupRow(totals, battlesPerOpponent)
        });
    } catch (error) {
        console.error('评测批次执行失败', { index, config }, error);
        self.postMessage({ index, error: error.message || String(error) });
    }
};
