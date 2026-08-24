# Legacy Deletion Review

日期：2026-08-21
范围：`ROADMAP.md`、`src/App.tsx`、`src/components/ui/button.tsx`、`src/index.css`

## 结论

保留这 4 个文件的删除，不恢复旧实现。它们属于一次已完成的应用入口迁移：运行时入口已经位于 `src/app/`，路线图已经归档到 `docs/product/roadmap.md`。

## 证据

| 历史文件 | 当前替代物 | 复核结果 |
| --- | --- | --- |
| `src/App.tsx` | `src/app/App.tsx` | `src/main.tsx` 导入新入口；旧模块无运行时引用 |
| `src/index.css` | `src/app/styles.css` | `src/main.tsx` 导入新全局样式；旧文件无运行时引用 |
| `src/components/ui/button.tsx` | 当前页面内联/本地 primitives | 全仓无旧 Button 模块 import；删除不影响构建 |
| `ROADMAP.md` | `docs/product/roadmap.md` | 路线图内容已迁移；工程记录改由 `docs/` 与 `PROGRESS.md` 维护 |

## 复核动作

- 使用 `git show HEAD:<path>` 检查历史文件内容及删除来源。
- 使用 `rg` 检查源码、配置、文档中的直接引用。
- 使用 `src/main.tsx` 和当前 `src/app/` 文件核对实际启动链。
- 未恢复旧文件，未重写现有 UI 或领域逻辑。

## 发布边界

这次复核只处理 Git 索引中的历史删除，不代表素材已获公开授权，也不代表后端已部署。公开发布仍需通过 `npm run public:check`、完整质量门禁、素材/许可证审查和干净克隆验收。
