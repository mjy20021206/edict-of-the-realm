# 世界书与内容模式契约

## 本阶段目标

世界书是独立应用自己的内容包，不依赖 SillyTavern 运行时。导入、编辑、运行时选择、Prompt 注入和导出都使用同一份归一化结构。

## 生命周期

```text
LoreEntry 类型
  -> default / normalize（旧数据补默认值）
  -> 世界书编辑器
  -> selectLore（模式、关键词、优先级、预算）
  -> LoreTrace（命中、过滤、预算淘汰证据）
  -> Prompt Assembly
  -> JSON 导出 / 再导入
```

## 条目契约

| 字段 | 作用 | 默认值 |
|---|---|---|
| `id` | 稳定身份，导入导出和 Trace 的关联键 | 自动生成 |
| `kind` | `world_rules`、`character`、`location`、`topic`、`system` 或 `custom` | `custom` |
| `contentMode` | `safe`、`adult`、`all`，由本局模式过滤 | `all` |
| `injectionTarget` | `all`、`narrative`、`writeback`，控制能进入哪条 Prompt 链 | `all` |
| `source` | `built-in`、`imported`、`user`，用于来源追踪 | `user` |
| `safetyNotes` | 内容边界说明，仅供编辑器和审计，不自动注入正文 | `[]` |

当前默认本局模式为 `safe`。`adult` 条目只有在用户主动切换到成人模式时才会进入选择；条目正文不会因为 UI 隐藏而绕过运行时过滤。

## 红线

- 不把编辑器元数据、Trace、来源说明写进模型正文。
- 不静默删除未知字段；归一化只补默认值并保留可兼容的内容字段。
- 世界书只提供知识和叙事约束，不直接修改正式 `GameState`。
- Prompt 预算不足时淘汰整条条目，不能截断半条规则。

## 验收证据

- 旧版只有 `id/name/keywords/content` 的 JSON 可正常导入。
- safe 模式不选择 adult 条目，adult 模式可以选择 adult 条目。
- 注入目标不匹配时条目留下 `filtered` Trace。
- 导出后再次归一化，稳定 ID、来源和模式字段保持一致。
