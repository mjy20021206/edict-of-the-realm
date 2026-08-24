# GitHub 开源前检查清单

这是发布门，不是“已经发布”的声明。先在本地提交，再由 CI 复跑相同检查。

## 自动验证

```powershell
npm run public:check
npm run media:provenance:check
npm run media:provenance:strict
npm run check
docker compose config --quiet
```

`public:check` 扫描候选发布集合（已追踪文件及未忽略的新文件），拒绝 `.env`、私钥扩展名与常见 API Key 模式，拒绝工作区缺失的已追踪文件，并标记超过 20 MiB 的文件供人工判断。它不替代提交历史、媒体授权和依赖许可审查。

历史入口删除复核记录在 [legacy deletion review](legacy-deletion-review.md)。公开提交前，必须确认该记录中的 4 个删除已进入审查提交，避免 Git 索引继续把已迁移文件视为缺失。

## 人工确认

- [ ] `.env.local`、浏览器存档、临时 RAG 数据和本地参考资料未加入 Git。
- [ ] `public/` 中图片、立绘、音效与字体具备公开再分发授权，或已替换为自有资产。
- [ ] [媒体来源与再分发审查台账](media-provenance-review.md) 中每一项都已填写作者、来源、许可证和再分发结论；不能用哈希代替授权记录。
- [ ] `npm run media:provenance:strict` 通过；该命令会在任一媒体仍为待确认或待替换时失败。
- [ ] `node scripts/generate-media-manifest.mjs` 生成的 `media-manifest.json` 与 `media-preload-budget.json` 通过媒体校验；清单中的 `unverified` 资源在授权确认前不得公开。
- [ ] 阅读 [静态资源发布审计](asset-release-audit.md)，确认约 200 MiB 媒体包的授权、来源记录和后续性能策略。
- [x] 仓库加入正式 `LICENSE`；其范围仅覆盖源码，不自动覆盖未确认的媒体、SAN14 派生数据和参考资料。
- [ ] README 不把 JSON 规划称为原生 Function Calling，不把离线 hash 向量称为语义检索。
- [x] Docker Engine 实机通过 Compose 启动、健康检查、停止和索引重建演练。
- [x] `npm run verify:compose` 真实通过，且记录健康、重启持久化、replace-collection 重建、删除和清理证据。
- [ ] GitHub Pages 仅发布静态前端；后端密钥配置在独立部署平台 Secret Manager。
- [x] `npm run build:pages && npm run pages:check` 通过，且 Pages artifact 的入口和本地资源均为相对路径。
- [ ] `npm run release:preflight` 通过；首次公开前再运行 `npm run release:preflight:strict`。
- [ ] 干净克隆完成 `npm ci`、`npm run check` 和 Pages workflow 验收。

最近一次本地 release candidate 验收：分支 `codex/release-candidate` 与本地 `main` 均指向 `0c8c02f`，并有 `v1.0` 标签；前端 lint/typecheck/core tests、Pages build、Pages artifact smoke、`public:check`、Compose 静态配置和 Gateway pytest（12 passed）均通过。该记录仍不替代真实 GitHub Actions、GitHub Pages URL 和媒体授权确认。

## GitHub 顺序

1. 本地运行自动检查并阅读输出。
2. 确认媒体与许可证，再创建仓库与首次提交。
3. 推送 `main`，观察 `Quality Gate` 与 Pages workflow。
4. 记录 Pages URL；AI Gateway 单独部署并检查健康状态。
