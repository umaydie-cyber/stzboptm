<script setup>
import { computed } from 'vue';
import { ARMY_OPTIONS, effectiveArmy } from '../battle/armys';
import { skillForBattle } from '../battle/equippedSkillLevels';
import { HERO_ATTRIBUTES, heroAttributesAtLevel, normalizeGuardLevel, resolveLandGuardSkills } from '../heroPool';

const props = defineProps({
    hero: { type: Object, required: true },
    config: { type: Object, required: true },
    skills: { type: Object, required: true }
});
const labels = { ...HERO_ATTRIBUTES, des: '攻城' };
const skillTypes = ['', '指挥', '主动', '追击', '被动'];
const guard = computed(() => props.hero.landGuard);
const troops = computed(() => ({ ...props.config, ...guard.value.troops }));
const troopLabel = computed(() => {
    const options = ARMY_OPTIONS[effectiveArmy(props.hero, troops.value)];
    const type = options.types.find(item => item.id === troops.value[options.typeKey]);
    const traits = options.traits.filter(item => troops.value[options.traitsKey]?.includes(item.id));
    return [type?.name, ...traits.map(item => item.name)].filter(Boolean).join(' · ');
});
const attributes = computed(() => {
    const level = normalizeGuardLevel(guard.value, props.config.level);
    return heroAttributesAtLevel(props.hero, level, props.config.extraAttrsAlloc);
});
const assignedSkills = computed(() => {
    const equipped = resolveLandGuardSkills(guard.value, props.config.equipskill);
    const rangeBonus = troops.value.cavalryType === 'archer' ? 1 : 0;
    return [props.hero.skill, ...equipped].map((id, slot) => {
        const skill = skillForBattle(props.skills[id], guard.value.skillLevel, rangeBonus);
        if (!id || !skill) return null;
        return { slot, skill, effect: skill.describeEffect?.(attributes.value) };
    }).filter(Boolean);
});
</script>

<template>
    <section class="heroinfo land-guard-details">
        <header>
            <h3>{{ hero.name }} <small>{{ guard.landLevel }}级{{ guard.city ? '城' : '地' }}守军</small></h3>
            <span>{{ troopLabel }}</span>
        </header>
        <section aria-label="武将属性">
            <slot />
            <h4>武将基础属性 <small v-if="guard.attributeBonus">含全属性 +{{ guard.attributeBonus }}</small></h4>
            <dl>
                <div v-for="(label, key) in labels" :key="key">
                    <dt>{{ label }}</dt>
                    <dd>{{ attributes[key].toFixed(2) }}</dd>
                </div>
            </dl>
        </section>
        <section aria-label="战法配置">
            <h4>战法配置 <small>守军固定 {{ guard.skillLevel }} 级</small></h4>
            <article v-for="{ slot, skill, effect } in assignedSkills" :key="skill.id">
                <header>
                    <small>{{ slot === 0 ? '主战法' : '携带战法 ' + slot }}</small>
                    <strong>{{ skill.name }} · Lv.{{ skill.battleLevel }}</strong>
                    <span>{{ skillTypes[skill.type] }}</span>
                    <span v-if="skill.limit">距离 {{ skill.limit }}</span>
                    <span v-if="Number.isFinite(skill.rate)">基础发动率 {{ skill.rate }}%</span>
                </header>
                <p v-if="effect">{{ effect }}</p>
                <details>
                    <summary>战法原文与等级示例</summary>
                    <p>{{ skill.desc }}</p>
                </details>
            </article>
        </section>
    </section>
</template>

<style scoped>
.land-guard-details {
    box-sizing: border-box;
    color: #f0e3c4;
    padding: clamp(8px, 1.6vw, 24px);
    font-size: clamp(14px, 1.1vw, 18px);
    line-height: 1.55;
    overflow-y: auto;
    gap: 14px;
}
header, h3, h4 { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 14px; margin: 0; }
h3 { margin-right: auto; font-size: 1.35em; }
h4 { color: #ead49b; margin: 8px 0; }
small, dt, summary { font-weight: normal; color: #d8cba9; font-size: .92em; }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(78px, 1fr)); gap: 6px; margin: 0; }
dl div, article { background: #17181980; border-radius: 5px; padding: 8px 12px; }
dl div { text-align: center; padding-inline: 4px; }
dd { margin: 0; font-variant-numeric: tabular-nums; font-weight: bold; }
article + article { margin-top: 6px; }
article header span { font-size: .9em; }
strong { color: #ffdf92; }
p, details { margin: 5px 0 0; }
summary { cursor: pointer; }
@media (max-width: 900px) {
    .land-guard-details { overflow: visible; }
}
</style>
