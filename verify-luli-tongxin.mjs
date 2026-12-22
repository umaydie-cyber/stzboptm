import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { createHeroConfig } = await vite.ssrLoadModule('/src/heroPool.js');
    const { getDamageAddition } = await vite.ssrLoadModule('/src/battle/battleCalcFunc.js');
    const { __SKILLS__ } = await vite.ssrLoadModule('/src/battle/skills.js');
    const skill = __SKILLS__.find(s => s.name === '勠力同心');
    assert.ok(skill.study);
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
        exitBattle() {}
    }
    const squad = () => ({
        heros: [1040, 1039, 1016].map(id => createHeroConfig(id)),
        morale: 120, fourCampLevels: { iron: 0, strategy: 0, swift: 0, martial: 0 }
    });
    for (const [level, rate, trigger] of [[1, 20, 2], [10, 40, 3]]) {
        const blue = squad();
        blue.heros[1].equipskill = [skill.id, 0];
        blue.heros[1].skillLevels = { [skill.id]: level };
        const battle = new Setup({ blue, red: squad() });
        const [camp, middle, front] = battle.BlueTeam.hero;
        middle.callCommandSkill();
        const act = hero => {
            battle.ActingHero = hero;
            hero.clearStateRounds();
            hero.callHook('行动前');
            hero.callHook('行动时');
        };
        const bonus = (hero, type, damageType = 1) => {
            const info = { type: damageType, isBasicAttack: !type };
            getDamageAddition(hero, battle.RedTeam.hero[0], info, type ? { type } : null);
            return info.damageModifiers.entries.find(e => e.name === skill.name)?.value ?? 0;
        };
        battle.Round = 1;
        act(front);
        assert.equal(bonus(front, 2), 0);
        act(camp);
        camp.callHook('战法成功发动后', { type: 1 });
        assert.equal(bonus(camp, 2), 0);
        act(middle);
        assert.equal(bonus(middle, 2, 2), rate);
        assert.equal(bonus(middle, 3), rate);
        for (const type of [0, 1, 4]) assert.equal(bonus(middle, type), 0);
        battle.ActingHero = null;
        assert.equal(bonus(middle, 2), 0);
        battle.Round = 2;
        act(camp);
        camp.callHook('战法成功发动后', { type: trigger, name: '测试' });
        act(middle);
        assert.equal(bonus(middle, 2), rate * 2);
        act(front);
        assert.equal(bonus(front, 3), rate * 2);
        battle.Round = 3;
        act(front);
        assert.equal(bonus(front, 3), 0);
        middle.addState('activePursuitDamageAdd', 10, -1, { type: 1, name: '方圆' }, middle);
        act(camp);
        act(middle);
        assert.equal(bonus(middle, 2), 0);
    }
    console.log('勠力同心验证通过');
} finally {
    await vite.close();
}
