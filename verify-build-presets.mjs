import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { validateBuild, parseBuildPresets, serializeBuildPresets, validateEnvironmentWeight, parseEnvironmentTeams, serializeEnvironmentTeams, parseHeroPool, serializeHeroPool } = await vite.ssrLoadModule('/src/buildPresets.js');
    const { __SKILLS__, BIRUI_ZHIQI_ID } = await vite.ssrLoadModule('/src/battle/skills.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const build = {
        morale: 120, generalPlatformLevel: 8,
        fourCampLevels: { swift: 10, iron: 9, strategy: 8, martial: 7 },
        heros: [1001, 1002, 1012].map(id => ({
            id, level: 50, up: 5, arms: 10000, animation: false,
            equipskill: [1041, 1043],
            extraAttrsAlloc: { atk: 90, def: 0, int: 0, spd: 0 },
            treasure: { id: 'tongsu', xiaorui: 5, kangli: 7, forge: 'yingyong', forgeValue: 10 }
        }))
    };
    const exported = serializeBuildPresets([{ id: 'sample', name: '测试构筑', build }]);
    assert.deepEqual(parseBuildPresets(exported)[0].build, build);
    const copy = validateBuild(build);
    copy.heros[0].equipskill[0] = 0;
    assert.equal(build.heros[0].equipskill[0], 1041);
    assert.throws(() => parseBuildPresets('{"version":1,"presets":[{"name":"坏数据","build":{}}]}'));
    const environment = [{ id: 'environment-1', name: '测试环境', weight: 37, build }];
    assert.deepEqual(parseEnvironmentTeams(serializeEnvironmentTeams(environment)), environment);
    const zonghengBuild = { ...build, zongheng: true };
    assert.deepEqual(parseBuildPresets(serializeBuildPresets([{ name: '纵横', build: zonghengBuild }]))[0].build, zonghengBuild);
    assert.deepEqual(parseEnvironmentTeams(serializeEnvironmentTeams([{ ...environment[0], build: zonghengBuild }]))[0].build, zonghengBuild);
    assert.throws(() => validateBuild({ ...build, zongheng: 'false' }), /纵横/);
    assert.equal(new Set(__SKILLS__.map(skill => skill.id)).size, __SKILLS__.length);
    const legacyBuild = structuredClone(build);
    legacyBuild.heros[0].equipskill = [1105, 1043];
    const upgraded = parseBuildPresets(serializeBuildPresets([{ name: '旧构筑', build: legacyBuild }]))[0].build;
    assert.deepEqual(upgraded.heros[0].equipskill, [BIRUI_ZHIQI_ID, 1043]);
    assert.deepEqual(validateBuild(upgraded), upgraded);
    assert.deepEqual(legacyBuild.heros[0].equipskill, [1105, 1043]);
    const legacyEnvironment = [{ ...environment[0], build: legacyBuild }];
    assert.deepEqual(parseEnvironmentTeams(serializeEnvironmentTeams(legacyEnvironment))[0].build, upgraded);
    for (const invalid of [0, 101, 1.5, 'abc']) assert.throws(() => validateEnvironmentWeight(invalid));
    assert.throws(() => parseEnvironmentTeams(serializeEnvironmentTeams([{ ...environment[0], weight: 0 }])));
    const pool = {
        1027: {
            enabled: false,
            config: { ...createHeroConfig(1027), level: 45, bowType: 'deadly', bowTraits: ['terrain', 'volley'] }
        },
        1019: { enabled: true, config: { ...createHeroConfig(1019), arms: 12000 } }
    };
    assert.deepEqual(parseHeroPool(serializeHeroPool(pool)), pool);
    assert.deepEqual(parseHeroPool(JSON.stringify(pool), { allowLegacy: true }), pool);
    assert.throws(() => parseHeroPool(exported));
    assert.throws(() => parseHeroPool(serializeHeroPool({ 1027: pool[1019] })));
    assert.throws(() => parseHeroPool(serializeHeroPool({
        1027: { ...pool[1027], config: { ...pool[1027].config, bowTraits: ['terrain', 'terrain'] } }
    })));
    console.log('Verified preset and hero pool JSON round trips, legacy data and import validation');
} finally {
    await vite.close();
}
