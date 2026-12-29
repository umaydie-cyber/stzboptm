import { BattleManger } from '../battle/battleManger';
import { battleOutcome } from '../battle/environmentScore';
import { withBattleRuntime } from '../battle/runtime';
import { heroes, skills } from './teamConfig';
import { requireTeam } from './teamValidator';
import { createRandom } from './random';

export { createRandom } from './random';
export { TeamConfig } from './teamConfig';
export { validateTeam, canonicalizeTeam } from './teamValidator';
export { generateRandomLegalTeam, getLegalActions, repairTeam } from './teamSearch';

// Only static definitions are shared by battles. Fail on writes to shared data.
function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const { value: child } of Object.values(Object.getOwnPropertyDescriptors(value))) freeze(child);
    }
    return value;
}
for (const h of heroes.values()) freeze(h);
for (const s of skills.values()) freeze(s);

function prepare(input) {
    const team = structuredClone(requireTeam(input).build);
    for (const h of team.heros) h.animation = false;
    return freeze(team);
}

function side(team) {
    return {
        initial: team.total, remaining: team.arms, wounded: team.hurtArms,
        dead: team.total - team.arms - team.hurtArms
    };
}

function label(hero) {
    return hero && { id: hero.Id, index: hero.Index, name: hero.Name, camp: hero.BattleCamp };
}

function fight(config, seed, { records = false, logs = false, stats = false }, engineVersion) {
    const messages = logs ? [] : null;
    const logger = logs ? (...args) => messages.push(args.map(x =>
        x && typeof x === 'object' ? (x.Name ? label(x) : String(x)) : x)) : null;
    const battle = withBattleRuntime(createRandom(seed), logger,
        () => new BattleManger(config, { records, strictErrors: true }));
    const { BlueTeam, RedTeam, Round } = battle;
    const result = {
        engineVersion, seed, rounds: Round, outcome: battleOutcome(BlueTeam, RedTeam),
        teamA: side(BlueTeam), teamB: side(RedTeam)
    };
    if (stats) result.stats = battle.Stats;
    if (logs) result.logs = messages;
    if (records) result.records = battle.Record.Records.map(({ hero1, hero2, ...row }) => ({
        ...row, ...(hero1 && {hero1: label(hero1)}), ...(hero2 && {hero2: label(hero2)})
    }));
    return result;
}

export function execute(tasks, options, version) {
    for (const [key,value] of Object.entries(options)) {
        if (!['stats','logs','records'].includes(key) || typeof value !== 'boolean')
            throw TypeError('Invalid simulation option: ' + key);
    }
    const prepared = new Map();
    function get(team) {
        if (!prepared.has(team)) prepared.set(team, prepare(team));
        return prepared.get(team);
    }
    const results = [];
    for (const { teamA, teamB, seeds } of tasks) {
        const config = { blue: get(teamA), red: get(teamB) };
        for (const seed of seeds) results.push(fight(config, seed, options, version));
    }
    return results;
}
