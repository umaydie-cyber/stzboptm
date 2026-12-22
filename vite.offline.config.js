import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const offlineWorker = fileURLToPath(new URL('./src/battle/evaluationWorker.offline.js', import.meta.url));
const remoteArmyIcon = /https:\/\/cbg-stzb\.res\.netease\.com\/mvvm\/[^/]+\/images\/bz\/\$\{([^}]+)\}\.png/g;

export default defineConfig({
    base: './',
    // file:// 无法用 fetch 读取相邻的环境文件。
    define: {
        'import.meta.env.OFFLINE_SEASONS': JSON.stringify(Object.fromEntries(['september', 'december'].map(month =>
            [month, readFileSync(new URL(`./public/environments/xingtuan-${month}.json`, import.meta.url), 'utf8')]))),
    },
    resolve: { alias: { './evaluationWorker': offlineWorker } },
    build: {
        outDir: 'dist/offline',
        rollupOptions: { output: { format: 'iife' } },
    },
    plugins: [
        {
            name: 'offline-assets',
            enforce: 'pre',
            transform(code, id) {
                if (!/\/src\/.*\.(js|vue)$/.test(id)) return;
                return code.replaceAll('/stzboptm/assets/', './assets/')
                    .replace(remoteArmyIcon,
                        (_, army) => "./assets/${[null, 'bow', 'infantry', 'cavalry'][" + army + ']}/basic.png');
            },
            transformIndexHtml: {
                order: 'post',
                handler(html) {
                    // Browsers block external module scripts on file:// pages.
                    return html.replace('<script type="module" crossorigin ', '<script defer ');
                },
            },
        },
        vue(),
        {
            name: 'offline-worker-utf8',
            enforce: 'post',
            transform(code, id) {
                if (!id.endsWith('/buildEvaluation.worker.js?worker&inline')) return;
                // Vite 4 passes the decoded byte string to Blob, which re-encodes it.
                // Pass bytes so Chinese text and other UTF-8 characters survive.
                return code.replace('[atob(encodedJs)]', '[Uint8Array.from(atob(encodedJs), byte => byte.charCodeAt(0))]');
            },
        },
    ],
});
