<script setup>
import { __HEROS__, getHeroPortraitId, isFramedCard, isPortraitCard } from '../battle/heros';
import { ARMY_OPTIONS, effectiveArmy } from '../battle/armys';
import { treasureSpecs } from '../battle/treasures';
import { heroName, skillName } from './recommendations';

defineProps({ build: Object, compact: Boolean });
const image = id => `/stzboptm/assets/card/${getHeroPortraitId(id)}.${isPortraitCard(id) ? 'png' : 'jpg'}`;
function troop(hero) {
    const unit = __HEROS__.find(item => item.id === Number(hero.id));
    const options = ARMY_OPTIONS[effectiveArmy(unit, hero)];
    if (!options) return '';
    const type = options.types.find(item => item.id === hero[options.typeKey]) ?? options.types[0];
    const traits = (hero[options.traitsKey] ?? []).map(id => options.traits.find(item => item.id === id)?.name);
    return [type.name, ...traits].join(' · ');
}
</script>

<template>
    <div :class="compact ? 'portraits' : 'lineup'">
        <div v-for="(hero, i) in build.heros" :key="i">
            <div class="lineup-art" :class="{ framed: isFramedCard(hero.id) }">
                <img loading="lazy" :src="image(hero.id)" :alt="heroName(hero.id)" @error.once="$event.target.src = '/stzboptm/assets/card/02.jpg'">
            </div>
            <div v-if="!compact">
                <strong>{{ heroName(hero.id) }}</strong> <small>{{ ['大营','中军','前锋'][i] }} · Lv.{{ hero.level }}</small>
                <div>{{ hero.equipskill.map(skillName).join(' / ') }}</div>
                <small>{{ troop(hero) }}　/　{{ treasureSpecs[hero.treasure?.id]?.name || '未装备宝物' }}</small>
            </div>
        </div>
    </div>
</template>
