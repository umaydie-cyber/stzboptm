# 静态发布手册

仅将经审批的公开源快照与清单带入独立工作区。私有训练输出、实验模型和原始账号不得进入公开 Git 历史。任何进入 Pages 或公开仓库的权重都可被下载。本版只启用普通模式合成精选库。

## 准备和审核

在干净目录使用 Node 24.12.0。核对源清单 SHA-256 与独立交接值，保护 main 和 Pages 环境，仅允许审批人手工分发。审核通过前不合并或分发。首次迁移时检查原有 push 工作流，确认新提交已改用手工触发并限制旧工作流重跑。

```powershell
node pages/check-source.mjs --git
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd ci --prefix pages --ignore-scripts --no-audit --no-fund
node pages/smoke.mjs
node pages/build.mjs book dist
node verify-pages.mjs dist --strict
node pages/negative.mjs dist
Get-FileHash dist/manifest.json
```

使用全新输出目录。可传入第 3 个参数指定获准应用版本，第 4 个参数提供上一版 manifest 路径生成差异。首次部署使用 review 执行审核，指定 main 的提交和源清单摘要。下载候选，核对独立批准的摘要、引擎、普通环境、协议与资源声明。后续用 publish 选择相同提交、模式和两份摘要。由受保护的 github-pages 环境审批，只有部署任务有 Pages 写权限。任何差异必须重新审核。不得在候选工作区接入本机训练工具。

## 变更和恢复

保留上一完整静态包、独立摘要清单及来源，不依赖短期 Actions 留存。部署后逐文件复核线上内容并实测普通战斗、配将、存档。单独关闭配将可执行 `node pages/build.mjs classic off`，使用 classic 模式和独立批准的摘要重新审核，保留当前引擎。完整回滚用上一已验证包或恢复其完整源树并核对内容摘要。回到本次基线可选择 rollback。流程会取回指定提交 4814ac4，通过 pages/baseline.json 逐文件比对 307 个文件。使用该清单的 SHA-256 审批回滚，不重跑旧工作流。禁止混搭旧库、模型或引擎。版本变更后重新验证存档兼容性。

目前不提供模型安装接口。hybrid 在构建阶段默认拒绝。合格模型未来必须单独提供一致性、收益、许可、运行时及精确资源审核，禁止仅改标志启用。
