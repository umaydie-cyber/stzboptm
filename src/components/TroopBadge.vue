<script setup>
import { computed } from 'vue';
import { ARMY_OPTIONS, attackRange } from '../battle/armys';

const props = defineProps({ hero: Object, config: Object });
const range = computed(() => attackRange(props.hero, props.config));
const label = computed(() => {
    const options = ARMY_OPTIONS[range.value.army];
    const type = options.types.find(item => item.id === props.config?.[options.typeKey]) ?? options.types[0];
    const traits = (props.config?.[options.traitsKey] ?? []).map(id => options.traits.find(t => t.id === id)?.name);
    return [type.name, ...traits, `攻击距离 ${range.value.total}`].filter(Boolean).join(' · ');
});
</script>

<template>
    <svg v-if="ARMY_OPTIONS[range.army]" class="troop-badge" viewBox="0 0 44 44"
        role="img" :aria-label="label" :data-army="range.army">
        <path d="M19 1 37 19 19 37 1 19Z" fill="#130e12" fill-opacity=".92" stroke="#aa8459" stroke-width=".8"/>
        <path d="M2 19 19 2 36 19 19 12Z" fill="#ffe2a5" opacity=".09"/>
        <!-- 弓 -->
        <g v-if="range.army === 1">
            <path d="M9 29 28 28 29 9" stroke="#ffc362" stroke-width="1.4" fill="none"/>
            <path d="M8 30Q6 22 13 15L15 17Q9 22 10 27L11 30ZM30 8Q22 6 15 13L17 15Q22 9 27 10L30 11Z" fill="#ffcf55"/>
            <path d="M9 9 16 11 14 12 30 28 28 30 12 14 11 16Z" fill="#ffe681"/>
            <path d="M8 30 8 26 11 30ZM24 24 30 28 28 30Z" fill="#f78932"/>
        </g>
        <!-- 骑 -->
        <g v-else-if="range.army === 3">
            <path fill="#ffb332" d="M12 14 13 9 16 12 21 7 20 11Q25 9 29 12L23 13Q30 14 32 19L25 17Q30 20 31 24L25 22 27 26 16 31Q14 26 17 20L10 24 6 22 7 19Z"/>
            <path fill="#ffe46d" d="M6 22 7 19 12 14 13 9 16 12 21 7 20 11 24 11 19 14Q24 15 27 20L19 17 17 20 10 24Z"/>
            <path fill="#f4852a" d="M16 31Q17 25 20 21L25 22 27 26Z"/>
            <path fill="#573023" d="M11.5 16.7 15.5 15 14 17Z"/>
        </g>
        <!-- 步 -->
        <g v-else>
            <path fill="#ffca52" d="M11 7 17 13 23 13 28 18 25 21 29 25 26 28 22 24 19 27 13 21Q9 16 11 7Z"/>
            <path fill="#ffec8d" d="M11 7 17 13H23L28 18 21 17 15 14Z"/>
            <path fill="#f78a2f" d="M10 18 20 28 17 30 10 23Z"/>
            <path d="M12 10 24 22M20 26 27 19" fill="none" stroke="#63311e" stroke-width="1.5"/>
        </g>
        <text x="34" y="40" text-anchor="middle">{{ range.total }}</text>
    </svg>
</template>

<style scoped>
.troop-badge {
    position: absolute;
    right: 2%;
    bottom: 1%;
    width: clamp(28px, 24%, 68px);
    height: auto;
    z-index: 1;
    user-select: none;
    pointer-events: none;
    filter: drop-shadow(0 1px 1px #080408cf);
}
text {
    font: 500 23px Arial, sans-serif;
    fill: #fff;
    stroke: #190f14;
    stroke-width: 2.4;
    paint-order: stroke;
}
</style>
