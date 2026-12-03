<script setup>
import { computed } from 'vue';
import { ARMY_OPTIONS, effectiveArmy } from '../battle/armys';

const props = defineProps({ hero: Object, config: Object });

const troop = computed(() => {
    const army = effectiveArmy(props.hero, props.config || {});
    const options = ARMY_OPTIONS[army];
    if (!options) return null;
    const type = options.types.find(item => item.id === props.config?.[options.typeKey]) || options.types[0];
    const traits = type.id === 'basic' ? [] : (props.config?.[options.traitsKey] || [])
        .map(id => options.traits.find(item => item.id === id)?.name)
        .filter(Boolean);
    return { ...type, traits };
});
</script>

<template>
    <div v-if="troop" class="troop-badge" :title="[troop.name, ...troop.traits].join(' · ')"
        :aria-label="[troop.name, ...troop.traits].join('，')">
        <div class="troop-type">
            <span class="troop-icon" aria-hidden="true">
                <img v-if="troop.image" :src="troop.image" alt="">
                <span v-else>{{ troop.icon || troop.name[0] }}</span>
            </span>
            <span class="troop-name">{{ troop.name }}</span>
        </div>
        <div v-if="troop.traits.length" class="troop-traits">{{ troop.traits.join(' · ') }}</div>
    </div>
</template>

<style scoped>
.troop-badge {
    box-sizing: border-box;
    width: max-content;
    max-width: 100%;
    padding: 3px 7px;
    border: 1px solid rgba(230, 202, 139, .65);
    border-radius: 4px;
    background: rgba(12, 16, 18, .88);
    color: #f7e8bf;
    font-family: sans-serif;
    font-size: clamp(10px, .85vw, 14px);
    line-height: 1.15;
    text-align: center;
    text-shadow: 0 1px 2px #000;
    pointer-events: none;
}
.troop-type { display: flex; align-items: center; justify-content: center; gap: 4px; white-space: nowrap; }
.troop-icon { display: inline-flex; align-items: center; width: 23px; height: 19px; overflow: hidden; flex: none; }
.troop-icon img { display: block; width: auto; max-width: none; height: 19px; }
.troop-icon span { display: grid; place-items: center; width: 19px; height: 19px; border: 1px solid #bca775; border-radius: 50%; }
.troop-traits { margin-top: 2px; color: #d6d2c4; white-space: nowrap; font-size: .9em; }
@media (max-width: 900px) {
    .troop-badge { padding: 2px 4px; font-size: 10px; }
    .troop-icon { width: 19px; height: 16px; }
    .troop-icon img, .troop-icon span { height: 16px; }
    .troop-icon span { width: 16px; }
}
</style>
