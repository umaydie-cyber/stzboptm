import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const originalLog = console.log;
try {
    const { hasSimaFamilyTitle, simaFamilyTitle } = await vite.ssrLoadModule('/src/battle/teamTitles.js');
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    assert(hasSimaFamilyTitle(['司马炎', '司马懿', '司马攸']));
    assert(!hasSimaFamilyTitle(['司马炎', '司马炎', '司马攸']));
    assert(!hasSimaFamilyTitle(['司马师', '司马昭', '钟会']));
    assert(!hasSimaFamilyTitle(['司马懿', '司马昭']));

    const manager = Object.create(BattleManger.prototype);
    const team = { hero: ['司马炎', '司马昭', '司马师'].map(Name => ({
        Name, Attrs: { atk: 91, def: 100.2, int: 110.1, spd: 96 }, OriginAttrs: {}
    })) };
    manager.applySimaFamilyTitle(team);
    assert(team.simaFamilyTitle);
    for (const hero of team.hero) {
        assert.deepEqual(hero.Attrs, { atk: 91, def: 117.2, int: 129.1, spd: 96 });
        assert.deepEqual(hero.OriginAttrs, { def: 117.2, int: 129.1 });
    }

    const squad = ids => ({ morale: 100, heros: ids.map(id => ({
        id, level: 40, up: 0, arms: 10000, equipskill: [0, 0],
        extraAttrsAlloc: { atk: 0, def: 0, int: 0, spd: 0 }
    })) });
    console.log = () => {};
    const eligible = squad([1041, 1054, 1055]);
    const ineligible = squad([1041, 1054, 1054]);
    for (const blueEligible of [true, false]) {
        const battle = new BattleManger({
            blue: blueEligible ? eligible : ineligible, red: blueEligible ? ineligible : eligible
        });
        assert.equal(battle.BlueTeam.simaFamilyTitle, blueEligible);
        assert.equal(battle.RedTeam.simaFamilyTitle, !blueEligible);
        assert.equal(battle.Record.Records.filter(record => record.msg === simaFamilyTitle.label).length, 1);
    }
    originalLog('司马氏霸府的同名限制、攻守两方激活、固定属性加成和战报验证通过');
} finally {
    console.log = originalLog;
    await vite.close();
}
