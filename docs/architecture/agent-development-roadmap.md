# 三国令 Agent 开发路线图

> 状态：核心交付完成 · 版本：2026.08.18
>
> 本文只定义 Agent 的产品和运行时边界；地图指令与完整引擎 AI 等待地图交互设计确认后再接入。

## 1. 目标与边界

目标是提供“悬浮球 + 小手机”形态的游戏军师：能够理解文本/图片问题，自主选择状态查询、RAG、知识库或受控工具，并将涉及游戏变化的建议转为可确认提案。

| 由 Agent 负责 | 不由 Agent 负责 |
| --- | --- |
| 意图判断、证据检索、归纳、模拟建议、提案说明 | 钱粮/兵力/城池/日期公式、任意 JSON Patch、存档写入、玩家未经确认的行动 |
| 工具选择与可见 Trace | 模型原始思维链展示 |
| 多模态观察候选与置信度 | 图片直接变成游戏事实 |

正式事实永远遵守：`玩家确认 → 领域 Command → 公式/Schema → Commit Kernel → Save ACK`。

## 2. 分阶段路线

### A. 只读军师与契约（已完成）

- 统一 `AgentResult`、证据、步骤、附件、工具能力与提案状态。
- 固定 `read_state` 必经：当前状态高于记忆与资料。
- 建立 Agentic RAG 路由：精确状态、周目记忆、游戏知识库。
- 交付：可验证基建与军师页面，不改变存档事实。

### B. 可信模型网关（基础闭环已完成）

- 把 Agent 模型调用从浏览器直连迁至 Node API，浏览器只保留会话和 UI。
- 记录 `commandId / attemptId / profileVersion / latency / usage / errorCode`。
- 不在浏览器、IndexedDB、前端日志保存 API Key。
- 当前实现：`server/services/agentModelService.ts` + `server/api/index.ts` + `ServerAgentModelGateway`；未配置时健康检查明确返回 `configured:false`，前端回退本地只读模式。
- 当前验证：成功、未配置、非法请求、401、429、503、超时、非法 JSON、空正文与浏览器错误码映射均有测试；真实 5173/8787 HTTP 健康检查通过。

### C. Agentic RAG 完整化（已完成）

- 新增 `search_game_knowledge`、查询改写、重排与检索预算。
- 周目记忆、SAN14 资料、世界书分别保留来源和作用域。
- 初始使用现有混合检索；向量存储替换为 LanceDB/Qdrant 时只替换 Retriever Port。
- 当前进度：已先接入 `search_worldbook` 只读适配层；不拆分或重写世界书源文件，直接消费 `LoreProfile` 的当前视图。
- 内容状态：独立应用默认世界书仍是少量内置条目，原 ST 参考卡的完整世界书尚未全部迁移；内容整理与检索架构分开推进。
- 统一结果：`agentRetriever.ts` 已将状态、周目记忆、世界书和 SAN14 资料包装为统一证据，并按实时状态优先的确定性预算策略排序。

### D. 提案式工具（已完成）

- `simulate_command` 只预演成本和结果。
- `propose_command` 创建带 revision、过期时间的候选。
- 只有玩家确认，`commit_confirmed_command` 才复用领域 Command 与 Commit Kernel。

### E. 悬浮球与小手机 UI（已完成，拖动实机仍需人工复核）

- 悬浮球只做入口，页面按钮/快捷键/悬浮球复用 Command Registry。
- 小手机展示问答、证据、状态、提案、确认、错误和 Trace。
- 遵守 C11：Pointer Events、吸边、位置恢复、键盘、44px 热区、reduced-motion、销毁清理。

### F. 多模态与 MCP（安全基建完成，真实接入不在本次交付）

- 图片当前只在浏览器本地生成明确的降级观察；独立 Mock Port 覆盖格式、大小、取消与失败 Trace。
- 低置信度和降级观察不能转为问策草稿；人物资产和状态不自动改写。
- 真实视觉 API 与 MCP Adapter 均未接入；这是数据外传和工具授权边界，不以 Mock 冒充完成。

## 3. 当前验收门

| 阶段 | 完成定义 | 证据 |
| --- | --- | --- |
| A | 只读、RAG 路由、状态优先、回退可用 | 单测 + 浏览器军师页面 |
| B | Key 不在浏览器，取消/失败/超时可区分 | API 集成测试 + 失败 Trace |
| C | 资料/记忆/状态可路由且来源可见 | Retriever 测试 + UI 证据 |
| D | 无确认不写入；确认后恰好一次提交 | Command/ACK 回归测试 |
| E | 多入口同命令、移动/键盘/重载均可恢复 | 浏览器验收矩阵 |
| F | 图片与 MCP 均受权限、置信度和审计约束 | Mock/真实能力分级报告 |

## 4. 最终交付切片

- **类型**：可运行切片 + 可验证基建。
- **实现**：Node 模型网关、LangGraph 军师、Agentic RAG、Context/Prompt Trace、只读缓存、预演提案、玩家确认提交、悬浮球小手机、图片降级边界和纵向 E2E。
- **明确不做**：不接真实视觉 API、不接外部 MCP、不实现地图军令或全势力 NPC 策略 AI；这些不属于本次 Agent 核心交付。
- **回滚**：军师入口和 Agent 模块不拥有正式状态；移除入口不会改变已有存档。已提交军令是现有 Commit Kernel 事实，按既有存档/回滚规则处理。
