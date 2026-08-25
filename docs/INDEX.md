# docs 总索引 · 阅读规则与文档工作流

> 本文件是 `docs/` 的入口（相当于 ST开发指南DB 的 A0）。新会话/新人从这里出发找文档；
> 写文档前先查这里的边界，避免同类信息写进两处。
> 维护规则见文末「文档工作流」--本文与 LESSONS.md 是唯二允许高频追加的文件。

## 一、文档地图（按"你要干什么"导航）

### 我要了解架构与边界
| 文档 | 内容 |
|---|---|
| [architecture/repository-layout.md](architecture/repository-layout.md) | 发布单元、目录所有权、依赖方向（engine 不依赖 React/IndexedDB） |
| [architecture/project-structure.md](architecture/project-structure.md) | 项目结构总览 |
| [architecture/state-field-lifecycle.md](architecture/state-field-lifecycle.md) | 状态字段生命周期（ADR-001 的落地细则） |
| [architecture/san14-data-source.md](architecture/san14-data-source.md) / [san14-officer-data.md](architecture/san14-officer-data.md) | SAN14 数据源与武将数据契约 |
| [architecture/NARRATIVE_RENDERING_CONTRACT.md](architecture/NARRATIVE_RENDERING_CONTRACT.md) | 叙事渲染契约（解析-渲染分离） |

### 我要理解"为什么这么设计"（决策层，只增不改）
| 文档 | 内容 |
|---|---|
| [engineering/DECISIONS.md](engineering/DECISIONS.md) | ADR 架构决策记录（正式事实与派生物分离、网关引入、许可证分离等） |
| [engineering/TOOL_CALLING_CONTRACT.md](engineering/TOOL_CALLING_CONTRACT.md) | Agent 工具调用契约（模型只提案不落盘） |
| [engineering/RAG_DATA_CONTRACT.md](engineering/RAG_DATA_CONTRACT.md) | RAG 数据边界契约 |
| [architecture/st-layer-audit.md](architecture/st-layer-audit.md) / [memory-variable-prompt-audit.md](architecture/memory-variable-prompt-audit.md) | ST 层与记忆/变量/提示词专项审计 |

### 我要查进度与验收证据（台账层，追加式）
| 文档 | 内容 |
|---|---|
| [engineering/EVIDENCE_LOG.md](engineering/EVIDENCE_LOG.md) | 工程全局验收台账（每切片：目标/变更/证据/下一步） |
| [engineering/WORLDBOOK_PROMPT_OPTIMIZATION_LOG.md](engineering/WORLDBOOK_PROMPT_OPTIMIZATION_LOG.md) | **世界书/提示词优化战役专项日志**（含 P0-P2 清单与触发机制设计结论） |
| [engineering/LESSONS.md](engineering/LESSONS.md) | **翻车与经验库**（跨切片提炼的行为规则，按 L1-L5 分类） |

### 我要部署/发布
| 文档 | 内容 |
|---|---|
| [deployment/github-pages.md](deployment/github-pages.md) / [ai-gateway.md](deployment/ai-gateway.md) / [compose-runtime-acceptance.md](deployment/compose-runtime-acceptance.md) | 静态托管 / 网关部署 / 容器验收 |
| [deployment/open-source-release-checklist.md](deployment/open-source-release-checklist.md) / [asset-release-audit.md](deployment/asset-release-audit.md) / [media-provenance-review.md](deployment/media-provenance-review.md) | 发布门、素材权利审计 |
| [deployment/legacy-deletion-review.md](deployment/legacy-deletion-review.md) | 历史入口删除复核 |

### 我要学技术原理（教学层）
[learning/01-ai-gateway.md](learning/01-ai-gateway.md) · [learning/02-rag-vector-database.md](learning/02-rag-vector-database.md) · [learning/03-agent-tool-calling.md](learning/03-agent-tool-calling.md)

### 我要看产品阶段规划
[product/roadmap.md](product/roadmap.md) 及各阶段控制文档（memory-state-save-\*、map3d-\*、worldbook-content-contract）

### 父工作区（`E:\ST_project`，不入公开仓库）
| 文档 | 内容 |
|---|---|
| `PROGRESS.md` | 跨项目交接日志（每次会话结束追加） |
| `契约/`（0-5 六份） | 卡片设计契约图（变量/内容/运行时/产物/数值/决策记录） |
| `CLAUDE.md` | 会话常驻规则（检查单） |
| `ST开发指南DB/` | ST 技术参考库（独立于本项目，按需翻阅） |

## 二、文档工作流（收集蓝图）

**三律（每轮都适用）**：
1. **没写进文件的等于没发生**--进度/决策/翻车必须落盘，不靠聊天上下文
2. **"做完了"必须带证据**--台账记录命令、结果、环境；真实验收不降级为"应该没问题"
3. **翻车必须提炼**--任何修过 2 轮以上的 bug 或暴露设计问题的缺陷，修复后提炼一条进 [LESSONS.md](engineering/LESSONS.md)

**什么时候写什么文档**：

| 场景 | 动作 |
|---|---|
| 完成一个工程切片 | 追加 `EVIDENCE_LOG.md`（或所属专项日志）一条验收记录 |
| 开启一个多切片专项 | 新建专项日志（仿 WORLDBOOK_PROMPT_OPTIMIZATION_LOG 结构：体检结论->清单->切片记录），并更新本索引 |
| 做出影响架构/边界的决定 | `DECISIONS.md` 追加 ADR（状态：提议/接受/推翻） |
| 修复一个翻车 | 修复验证后，`LESSONS.md` 按条目格式追加（现象/根因/规则/来源） |
| 变更部署/发布边界 | 更新 `deployment/` 对应文档 |
| 会话结束（跨会话交接） | 父工作区 `PROGRESS.md` 追加 |

**边界规则（防信息二处漂移）**：
- 决策"为什么"只在 DECISIONS/ADR；证据"做了什么"只在台账/专项日志；规则"以后怎么办"只在 LESSONS--同一信息只住一处，其他地方用链接
- 专项日志记**战役过程**；LESSONS 记**沉淀后的规则**（从日志提炼，不整段搬运）
- 本文 INDEX 只在新增文档或边界变化时更新，不记过程
