import { ref } from 'vue';
import defaultTeams from './defaultTeams.json';
import { validateBuild } from './buildPresets';
import { __HEROS__ } from './battle/heros';
import { createHeroConfig, EARLY_GAME_HERO_LEVEL, earlyGameHeroArms } from './heroPool';

const HEROS = Object.fromEntries(__HEROS__.map(hero => [hero.id, hero]));
const TEAM_STORAGE_KEY = 'stzboptm.currentTeams.v1';
const EARLY_GAME_TEAM_STORAGE_KEY = 'stzboptm.earlyGameTeams.v2';
const loadTeams = key => {
	try {
		const saved = JSON.parse(localStorage.getItem(key));
		if (saved) {
			return { blue: validateBuild(saved.blue, { repairZhenjiConflict: true }),
				red: validateBuild(saved.red, { repairZhenjiConflict: true }) };
		}
	} catch {
		// Use the mode defaults when storage is unavailable or invalid.
	}
	return null;
};
export const normalTeam = ref(loadTeams(TEAM_STORAGE_KEY) ?? structuredClone(defaultTeams));
const createEarlyGameTeam = () => {
	const teams = structuredClone(defaultTeams);
	for (const [camp, build] of Object.entries(teams)) {
		build.generalPlatformLevel = 0;
		build.fourCampLevels = { swift: 3, iron: 3, strategy: 3, martial: 3 };
		build.heros = build.heros.map(({ id }) => ({
			...createHeroConfig(id, earlyGameHeroArms(EARLY_GAME_HERO_LEVEL, camp)),
			level: EARLY_GAME_HERO_LEVEL,
			equipskill: [0, 0]
		}));
	}
	return teams;
};

const migrateEarlyGameTeam = () => {
	const teams = loadTeams('stzboptm.earlyGameTeams.v1');
	if (!teams) return null;
	for (const hero of teams.blue.heros) {
		// 旧版只保存兵力数值，按是否恰好等于旧默认值判断。
		if (!HEROS[hero.id].landGuard && Number(hero.arms) === hero.level * 10) {
			hero.arms = earlyGameHeroArms(hero.level, 'blue');
		}
	}
	return teams;
};


export function useBattleTeam(opening) {
    const team = opening ? ref(loadTeams(EARLY_GAME_TEAM_STORAGE_KEY) ?? migrateEarlyGameTeam() ?? createEarlyGameTeam()) : normalTeam;
    function persist() {
        try {
            localStorage.setItem(opening ? EARLY_GAME_TEAM_STORAGE_KEY : TEAM_STORAGE_KEY, JSON.stringify(team.value));
        } catch {
            // Continue with the in-memory lineup if storage is unavailable.
        }
    }
    return { team, persist };
}
