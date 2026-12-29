<script setup>
defineProps({ name: String });
const paths = {
    crest: 'M12 1 22 6v8l-10 9L2 14V6z M5 8l7-3 7 3-7 3z M5 11l7 3 7-3 M7 15l5 4 5-4 M12 11v8',
    battle: 'm3 3 4 1 12 12-3 3L4 7z M14.5 20.5l6-6 M18 18l3.5 3.5 M14.5 8.5 19 4l3-1-1 4-4.5 4.5 M9.5 14.5 5 19l-1-1 M3 15l6 6 M6 18l-3.5 3.5',
    scroll: 'M6 3h13a2 2 0 0 1 2 2v3h-4 M17 17V5c0-1 .8-2 2-2 M6 3a2 2 0 0 0-2 2v12 M2 17h13v1a3 3 0 0 0 6 0v-1h-6 M18 21H5a3 3 0 0 1-3-3v-1 M8 8h5m-5 4h5',
    mountain: 'm2 20 8-14 8 14H2z M14 13l3-5 6 12h-5 M6 13l2.5 1.5L11 12l2 1 M10 6V2l6 1-6 2',
    users: 'M12 21v-2a5 5 0 0 0-5-5 5 5 0 0 0-5 5v2 M11 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M15 4a3.5 3.5 0 0 1 0 7 M16 14a6 5 0 0 1 6 5v2',
    book: 'M12 6C9 4 5 4 2 4v15c3 0 7 0 10 2 3-2 7-2 10-2V4c-3 0-7 0-10 2v15 M6 8l2 .5m8 0 2-.5',
    settings: 'M10 2h4l.6 2.3 2 .9 2.2-1.1 2.6 3.3-1.5 2 .5 2.3 2.1 1.2-1 4-2.5.1-1.6 1.6.1 2.3-4 1.2-1.3-2h-2L8.5 22l-3.6-1.8.5-2.4-1.4-2-2.3-.3-.3-4 2.2-.9.8-2.1L3 6.4l3-2.7 2.1 1.1 1.4-.6z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    tune: 'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h5m4 0h9 M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    chart: 'M3 3v18h18 M8 16v-5 M13 16V4 M18 16V8',
    repeat: 'M3 11V9a3 3 0 0 1 3-3h14m-4-4 4 4-4 4M21 13v2a3 3 0 0 1-3 3H4m4 4-4-4 4-4',
    pen: 'm3 21 5-1L21 7l-4-4L4 16z M14 6l4 4',
    flag: 'M4 22V3m0 1c6-5 9 4 16 0v11c-7 4-10-5-16 0',
    shield: 'M12 2 3.5 5v6q0 7 8.5 11 8.5-4 8.5-11V5z M12 6v11',
    arrow: 'M3 12h17m-7-7 7 7-7 7',
    plus: 'M4 12h16M12 4v16',
    check: 'm4 12 5 5L20 6',
    upload: 'M3 15v6h18v-6 M12 16V3m-6 6 6-6 6 6',
    download: 'M3 15v6h18v-6 M12 3v13m-6-6 6 6 6-6',
    compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M17 7l-3 7-7 3 3-7z'
};
</script>

<template>
    <svg viewBox="0 0 24 24" class="icon" aria-hidden="true" fill="none" stroke="currentColor"
        stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path :d="paths[name]" /></svg>
</template>
