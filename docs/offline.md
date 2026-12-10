# 战斗模拟器离线版

1. 完整解压 ZIP。
2. 用 Chrome 或 Edge 打开解压目录里的 `index.html`。让 `assets` 和 `environments` 文件夹与它保留在同一目录。

无需联网、安装 Node.js 或启动本地服务器。在线版与离线版的浏览器数据独立，可通过「我的构筑」「环境队伍」和「武将池」各自的 JSON 导入、导出入口迁移。升级离线版前也可先导出备份。

开发者可在源码目录运行 `npm ci` 和 `npm run build:offline`。构建产物在 `dist/offline`。
