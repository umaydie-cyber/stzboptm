import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
    const { BattleManger } = await vite.ssrLoadModule('/src/battle/battleManger.js');
    const { withBattleRuntime } = await vite.ssrLoadModule('/src/battle/runtime.js');
    const hero = (id, equipskill = []) => ({ id, level: 40, up: 0, arms: 10000, extraAttrsAlloc: {}, equipskill });
    const fourCampLevels = { swift: 0, strategy: 0, martial: 0, iron: 0 };
    class Setup extends BattleManger {
        startBattle() { this.Round = 0; }
    }

    withBattleRuntime(() => 0, null, () => {
        // 同一轮净化中，分别对照两种指挥怯战、指挥和主动犹豫、指挥和追击燃烧。
        for (const whiteCloak of [true, false]) {
            const battle = new Setup({
                blue: { morale: 100, fourCampLevels, heros: [hero(1016, [1015])] },
                red: { morale: 100, fourCampLevels, heros: [hero(1027), hero(1042, whiteCloak ? [] : [1079]),
                    whiteCloak ? hero(1009, [1023]) : hero(1032)] }
            }, { strictErrors: true });
            const [owner] = battle.BlueTeam.hero;
            const [huangGai, luXun, attacker] = battle.RedTeam.hero;
            owner.callPassiveSkill();
            luXun.callCommandSkill();
            attacker.callCommandSkill();
            battle.Round = 1;
            luXun.callHook('回合开始时');
            luXun.beHurtByNum(owner, { type: 2, rate: 100 }, owner.Skills[owner.Skill], 100);
            owner.callHook('行动前');
            owner.callHook('行动开始时');
            owner.callHook('行动时');
            if (!whiteCloak) attacker.Skills[attacker.Skill].callskill(attacker, 100); // 强势
            huangGai.callPursuitSkill(owner);
            owner.addState('attackDamageSub', 15, 2, { type: 4, name: '被动降伤' }, attacker);

            const { State: state, Storage: storage } = owner;
            const burn = state.continuousDamage['疲兵沮意燃烧'];
            assert.equal(burn?.source, luXun);
            assert.ok(state.continuousDamage['烈火焚舟燃烧']);
            assert.equal(state.attackLimit.from.skill.name, whiteCloak ? '白衣渡江' : '战必断金');
            assert.equal(state.activeLimit.from.skill.name, whiteCloak ? '反计之策' : '强势');
            if (!whiteCloak) assert.ok(state.attackDamageSub.active);

            attacker.basicAttack(owner);
            assert.ok(storage.evadeNextDamage, '普攻命中触发垒实迎击');
            assert.equal(state.attackLimit.rounds, whiteCloak ? 2 : 1, '指挥怯战仍然有效');
            assert.equal(state.activeLimit.rounds, whiteCloak ? 1 : 0, '保留反计犹豫，清除强势犹豫');
            assert.equal(state.attackDamageSub.active, null, '清除主动降伤');
            assert.equal(state.attackDamageSub.passive.value, 15);
            assert.equal(state.continuousDamage['烈火焚舟燃烧'], undefined, '清除追击燃烧');
            assert.equal(state.continuousDamage['疲兵沮意燃烧'], burn, '保留 XP 陆逊的指挥燃烧');

            if (!whiteCloak) {
                attacker.basicAttack(owner);
                assert.equal(storage.evadeNextDamage, false, '另一记普攻先消耗规避');
            }
            const before = owner.Arms;
            owner.triggerContinuousDamage(false, true);
            if (whiteCloak) {
                assert.equal(owner.Arms, before, '行动时垒实规避了燃烧伤害');
                assert.ok(battle.Record.Records.some(r => r.hero1 === owner && /垒实迎击.*规避.*疲兵沮意燃烧/.test(r.msg)));
            } else {
                assert.ok(owner.Arms < before, '规避已消耗，保留的指挥燃烧如期造成伤害');
            }
            assert.equal(storage.evadeNextDamage, false);
            assert.equal(state.continuousDamage['疲兵沮意燃烧'], undefined);
            assert.equal(storage.xpLuxunBurnBonus[luXun.Id], 80, '即使被规避，下次燃烧伤害率仍提高 80%');
            if (whiteCloak) {
                battle.Round = 3;
                owner.callHook('行动时');
                assert.ok(owner.Arms < before, '白衣渡江的延迟伤害仍须结算');
            }
        }
    });
    console.log('垒实迎击保留指挥与被动效果、清除主动与追击效果、规避 XP 陆逊燃烧验证通过');
} finally {
    await vite.close();
}
