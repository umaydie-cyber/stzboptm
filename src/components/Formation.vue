<script setup>
import { computed } from 'vue';
import { __HEROS__, getHeroPortraitId, isFramedCard, isPortraitCard } from '../battle/heros';
import { __SKILLS__ } from '../battle/skills';
import { formatSkillLevel, getEquippedSkillLevel } from '../battle/equippedSkillLevels';
import { DEFAULT_HERO_ARMS, earlyGameHeroArms } from '../heroPool';
import { treasureSpecs } from '../battle/treasures';
import Icon from './Icon.vue';
import TroopBadge from './TroopBadge.vue';

const props = defineProps({ camp: String, build: Object, result: Object, opening: Boolean });
defineEmits(['edit', 'configure']);
const heroes = Object.fromEntries(__HEROS__.map(hero => [hero.id, hero]));
const skills = Object.fromEntries(__SKILLS__.map(skill => [skill.id, skill]));
const positions = ['大营', '中军', '前锋'];
function levelText(skill, slot, hero, config) {
    if (!skill) return '';
    const level = hero.landGuard?.skillLevel ?? skill.battleLevel ??
        (slot && skill.levelLabel ? getEquippedSkillLevel(config, skill.id) : null);
    return level ? formatSkillLevel(skill, level) : '';
}
const attack = computed(() => props.camp === 'blue');
const units = computed(() => props.build.heros.map((config, index) => {
    const hero = heroes[config.id];
    const live = props.result?.hero[index];
    const base = props.opening ? hero.landGuard?.arms ?? earlyGameHeroArms(config.level, props.camp) : DEFAULT_HERO_ARMS;
    const portrait = isPortraitCard(config.id);
    const image = `/stzboptm/assets/card/${getHeroPortraitId(config.id)}.${portrait ? 'png' : config.animation ? 'webp' : 'jpg'}`;
    return {
        index, config, hero, live, base, portrait: isFramedCard(config.id), image, arms: live?.Arms ?? config.arms ?? base,
        skills: live ? live.SkillsOrder.map(id => live.Skills[id]) : [hero.skill, ...config.equipskill].map(id => skills[id])
    };
}));
const arms = computed(() => props.result?.arms ?? units.value.reduce((sum, unit) => sum + Number(unit.arms), 0));
const total = computed(() => props.result?.total ?? Math.max(arms.value, units.value.reduce((sum, unit) => sum + unit.base, 0)));
const number = value => Number(value).toLocaleString('zh-CN');
</script>

<template>
    <section class="formation" :class="camp">
        <header>
            <button @click="$emit('configure')" :aria-label="attack ? '配置攻方' : '配置守方'">
                <Icon :name="attack ? 'flag' : 'shield'" />{{ attack ? '攻方队伍' : '守方队伍' }} <Icon name="pen" />
            </button>
            <div class="strength">兵力 <b>{{ number(arms) }}</b> / {{ number(total) }}</div>
        </header>
        <div class="health">
            <div :style="{ width: 100 * (arms + (result?.hurtArms || 0)) / total + '%' }"></div>
            <div :style="{ width: 100 * arms / total + '%' }"></div>
        </div>
        <div class="unit-row">
            <button class="unit" v-for="{ hero, config, index, live, image, portrait, skills: abilities, arms: remaining } in units"
                :key="index" @click="$emit('edit', index)" :aria-label="`编辑${positions[index]}${hero.name}`">
                <div class="art" :class="{ portrait, gray: remaining <= 0 }">
                    <img :src="image" alt="" @error.once="$event.target.src = '/stzboptm/assets/card/02.jpg'">
                    <span class="position">{{ positions[index] }}</span>
                    <span class="unit-level">Lv.{{ config.level }}</span>
                    <div class="caption">
                        <strong><img :src="`/stzboptm/assets/ui/camp${hero.camp}.png`" alt="">{{ hero.name }}</strong>
                        <small>兵力 {{ number(remaining) }} <span v-if="live">伤 {{ number(live.HurtArms) }}</span></small>
                    </div>
                </div>
                <TroopBadge :hero="hero" :config="config" />
                <div class="skill-row" v-for="(skill, i) in abilities" :key="i"
                    :title="!hero.landGuard ? skill?.desc : undefined">
                    <span class="grade" :class="skill?.level">{{ skill?.level || '·' }}</span>
                    <span class="skill-name">{{ skill?.name || '未携带' }}</span>
                    <small>{{ levelText(skill, i, hero, config) }}</small>
                </div>
                <div class="unit-foot">
                    <span>进阶 +{{ config.up }}</span>
                    <span>统率 {{ hero.cost / 10 }} · 距 {{ hero.limit }}</span>
                </div>
                <span v-if="config.treasure" class="sr-only">{{ treasureSpecs[config.treasure.id]?.name }}</span>
            </button>
        </div>
    </section>
</template>

<style scoped>
.formation { --accent: #75bedd; --flag: #2c6288; min-width: 0; }
.red { --accent: #ef9080; --flag: #903f37; }
header, header button { display: flex; gap: 9px; align-items: center; }
header { justify-content: space-between; }
header button { color: var(--accent); font: 22px var(--serif); letter-spacing: .06em; }
header button .icon:last-child { width: 16px; opacity: .75; }
.strength { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.strength b { font-size: 18px; color: var(--light); margin-left: 6px; font-weight: 550; }
.health { margin: 10px 0 18px; height: 5px; position: relative; background: #05080e; }
.health div { position: absolute; height: 100%; background: linear-gradient(90deg, var(--flag), var(--accent)); }
.health div:first-child { opacity: .4; }
.red .health, .red .unit-row { direction: rtl; }
.red .health div { right: 0; background: linear-gradient(90deg, var(--accent), var(--flag)); }
.red header { flex-direction: row-reverse; }
.unit-row { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: clamp(7px, 1vw, 16px); }
.unit {
    min-width: 0; padding: 0; border: 1px solid #55616b; background: linear-gradient(#202d3c, #111923);
    overflow: hidden; border-radius: 5px; position: relative; direction: ltr; display: flex; flex-direction: column;
    align-items: stretch; box-shadow: 0 8px 18px #080e1766; transition: transform .18s, border-color .18s;
}
.unit:enabled:hover { transform: translateY(-3px); border-color: var(--gold); filter: brightness(1.07); }
.art { position: relative; overflow: hidden; aspect-ratio: .85; width: 100%; background: #101720; }
.art > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 20%; }
.art.portrait > img { top: -6%; left: -25%; width: 129%; height: auto; }
.art::after { content: ''; position: absolute; inset: 0; background: linear-gradient(#060c1660, transparent 22%, transparent 50%, #0e1622e8 90%, #131e2b); }
.position, .unit-level, .caption { position: absolute; z-index: 1; text-shadow: 0 1px 3px #000; }
.position { left: 6%; top: 0; padding: 7px 5px 14px; width: 1.2em; background: var(--flag); clip-path: polygon(0 0,100% 0,100% 100%,50% 86%,0 100%); font: 14px/1.2 var(--serif); }
.unit-level { right: 7%; top: 4%; font: 14px Georgia, serif; }
.caption { inset: auto 0 5%; }
.caption strong { display: flex; align-items: center; justify-content: center; letter-spacing: .06em; color: #fff3d8; font: clamp(18px,1.55vw,26px) var(--serif); }
.caption strong img { width: 1.18em; height: 1.18em; object-fit: contain; margin-right: .2em; }
.caption small { display: block; font-size: clamp(11px,.95vw,15px); margin-top: 4px; }
.caption small span { color: #ffb79f; }
.unit .troop-badge { display: flex; justify-content: center; gap: 6px; align-items: center; width: 100%; padding: 7px 0; border: 0; border-radius: 0; margin: 0 0 8px; background: #0b121c; }
.unit .troop-badge :deep(.troop-traits) { font-size: clamp(10px,.84vw,13px); }
.skill-row { display: flex; align-items: center; gap: 9px; line-height: 1.25; margin: 4px 0; font-size: clamp(12px,1vw,16px); padding: 0 8%; text-align: left; }
.grade { text-align: center; flex: none; width: 1.25em; line-height: 1.25; color: #8faccd; border: 1px solid currentColor; border-radius: 3px; font: italic bold .91em Georgia, serif; }
.grade.S { color: #eac184; }
.grade.A { color: #c1a7e9; }
.grade.B { color: #91c89d; }
.skill-row .skill-name { flex: none; }
.skill-row small:empty { display: none; }
.unit-foot { display: flex; justify-content: space-between; gap: 3px; flex-wrap: wrap; border-top: 1px solid var(--rule); margin: 8px 7% 0; padding: 9px 0; font-size: clamp(10px,.8vw,13px); color: #a7b2be; }
@media (max-width: 1100px) {
    .unit .troop-badge { flex-direction: column; gap: 0; }
    .unit-foot { justify-content: center; }
}
@media (max-width: 900px) {
    .art { aspect-ratio: 1.13; }
    .art.portrait > img { top: -13%; }
    .position { font-size: 12px; padding: 5px 2px 12px; }
    .unit-level { font-size: 11px; }
    .unit-foot { display: none; }
    .unit { padding-bottom: 6px; }
    .skill-row { margin: 2px 0; gap: 5px; padding: 0 5%; font-size: clamp(11px, 2.7vw, 14px); }
    .unit .troop-badge { flex-direction: row; flex-wrap: wrap; padding: 4px 0; margin-bottom: 4px; gap: 2px; }
    .unit .troop-badge :deep(.troop-icon img) { height: 14px; }
    header button { font-size: 18px; }
    .strength b { font-size: 15px; }
    .health { margin: 6px 0 10px; height: 4px; }
}
@media (max-width: 550px) {
    .art { aspect-ratio: .81; }
    .art.portrait > img { top: -6%; }
    .caption strong { font-size: 15px; letter-spacing: 0; }
    .caption small { margin-top: 1px; }
    .unit .troop-badge { flex-direction: column; gap: 0; }
}
</style>
