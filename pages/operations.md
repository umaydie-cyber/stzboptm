# GitHub Pages 自动部署

推送到 `main` 后，GitHub Actions 自动安装根目录依赖、执行 `npm run build`，只发布 `dist/`。也可以在 Actions 的「Deploy to GitHub Pages」中选择 `main` 手动重发。需要回退时，在 `main` 上撤销有问题的应用改动后推送。

本地预览可依次运行 `npm ci`、`npm run build`、`npm run preview`。离线版按需单独构建，见[离线版说明](../docs/offline.md)。战斗回归脚本保留供本地按需运行。

## 已下线的智能配将

`src/ai/`、`src/browserFive/` 及本目录中的配将源码与数据仅留档。线上入口使用根目录的 `index.html`，不再生成 `five.html`、精选库数据包和版本清单。更新武将或战法时无需复评精选库、更新源文件锁或提交发布摘要。

历史配将版本及其独立打包工具可在提交 `298671f` 查看。请保留用户浏览器中的存档和库存。
