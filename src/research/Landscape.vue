<script setup>
defineProps({ autumn: Boolean });
</script>

<template>
    <svg viewBox="0 0 400 176" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" class="landscape">
        <circle :cx="autumn ? 290 : 331" cy="69" r="39" fill="currentColor" opacity=".72"/>
        <path fill="currentColor" opacity=".25" d="m0 88 66-35 48 21 26-1 57 29 47-40 15 3 16-16 39 38 38-25 9 2 39-29v141H0Z"/>
        <path fill="#1e2c38" opacity=".5" d="m0 115 94-23 52 10 56-27 17 3 20-14 30 26 22 3 20 12 21-3 54-35 14-2v111H0Z"/>
        <g fill="#e6d9b5" opacity=".35">
            <path d="m255 52 70-5 38 6zm42 33 63-5 23 5zm-54 46 99-4 44 6z"/>
        </g>
        <path fill="#101f2a" opacity=".72" d="m0 125 47-6 59-21 38 18 43-6 8 5 38 3 37-18 15 4 17-6 36 19 17-2 45-24v85H0Z"/>
        <path fill="#13202a" d="m0 153 99-30 121 17 65-9 25 8 29-18 33-7 28-15v77H0Z"/>
        <g v-if="!autumn" fill="#0e1c26" transform="translate(297,114)">
            <path d="M-24-10h48v25h-48zm8-17h32v18h-32zm3-16h26v16h-26z"/>
            <path v-for="(scale, i) in [1,.8,.65]" :key="i" :transform="`translate(0,${-i * 16}) scale(${scale})`"
                d="M-35-17q10 6 35-10 23 15 35 10l-7 7h-56z"/>
            <path d="m0-70 3 14h-6z"/>
            <path v-for="n in 5" :key="n" :transform="`translate(${n*7-22},-7)`" fill="currentColor" d="M0 0h2v5H0z"/>
        </g>
        <g v-else fill="#151d22">
            <path d="M302 136v-68h-3v68zm-5-61-34 47 34-6zm8 1 27 43-27-3zm-49 49q46 8 84 0l-12 13h-56z"/>
            <path fill="#b49569" opacity=".45" d="M160 146h190l-135 4 133 6-192 2z"/>
        </g>
        <path v-for="(point, i) in ['216 41','241 32','245 51','357 31']" :key="i" :transform="`translate(${point}) scale(${1 - i * 0.13})`"
            d="M-10-4Q-3-3 0 0q3-5 10-6Q3-2 0 3Z" fill="#0b1624"/>
        <path fill="#0e1721" opacity=".8" d="m0 152 85-38 22-1 42 22 41 7 58 20 54 1 25-8 73-34v55H0Z"/>
    </svg>
</template>
