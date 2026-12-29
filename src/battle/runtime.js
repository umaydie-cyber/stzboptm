// A battle is synchronous. Each worker owns its module scope. Never replace global Math or console.
export let random = () => Math.random();
export let debug = (...args) => console.log(...args);

export function withBattleRuntime(rng, logger, run) {
    const previousRandom = random;
    const previousDebug = debug;
    random = rng;
    debug = logger;
    try {
        return run();
    } finally {
        random = previousRandom;
        debug = previousDebug;
    }
}
