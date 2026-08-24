# 三国令 Agent 助手架构

## 目标

内置一个可解释、可约束的军师 Agent。它能读取当前周目、检索长期记忆、世界书与 SAN14 资料，自主选择只读工具并给出建议；任何会改变钱粮、兵力、任务或存档的动作都必须先预演并生成提案，再由玩家确认后进入现有领域事务。图片当前仅提供本地降级观察，不宣称真实视觉识别。

## 技术选择

- **LangGraph.js**：管理 `plan -> tools -> answer` 状态图与节点间数据流。
- **LangChain.js**：统一只读 Tool 契约与模型消息接口。
- **Retriever 接口**：当前使用 IndexedDB 周目记忆、远程 Embedding 与本地向量降级；LanceDB/Qdrant 只是可替换方向，并未接入。
- **现有游戏引擎**：继续拥有公式、JSON Patch 白名单、任务状态机、revision CAS 和原子存档。Agent 不重写这些规则。
- **MCP Adapter**：仅保留为未来扩展边界，当前交付没有向模型开放外部 MCP 工具。

## 已落地的军师纵向闭环

`src/engine/agent/advisorAgent.ts` 已提供一个只读 LangGraph 图：

```text
问题 -> plan_node -> tools_node -> answer_node
             |           |
             |           +-- read_state（实时状态投影）
             |           +-- search_memory（关键词 + 向量 + 重要度）
             |           +-- search_worldbook（目标过滤后的世界书）
             |           +-- search_knowledge（人物、城市与 SAN14 资料）
             |           +-- inspect_city（城池归属与经营视图）
             |           +-- simulate_command（只读动作预演）
             +-- LangChain Tool 契约 / 本地规则回退
```

它满足三条边界：

1. `read_state` 始终执行，实时状态是钱粮、兵力、时间和归属的唯一事实源。
2. 记忆只作为历史证据；若与当前状态冲突，回答提示必须以当前状态为准。
3. 模型工具表只包含读取与预演。正式提交入口不向模型开放，只能由玩家确认按钮调用。

有模型配置时，浏览器通过 `ServerAgentModelGateway` 请求本机 Node API：第一步输出结构化工具计划，第二步执行 LangChain Tools，第三步依据证据生成建议；密钥只存在服务端。模型路由失败时退回本地规则计划和本地摘要，页面同时显示脱敏失败码与重试入口。

周目中枢的“军师助手”入口懒加载 `AdvisorStudioScreen`，页面展示决策步骤、工具证据、来源和只读状态。LangGraph 依赖不进入首屏 chunk。

## 状态图

```mermaid
flowchart TD
  A[玩家文字问题] --> B[输入理解]
  B --> C{ReAct 路由}
  C -->|状态问题| D[读取周目投影]
  C -->|历史问题| E[Agentic RAG]
  C -->|静态资料| F[SAN14 与世界书检索]
  C -->|可直接回答| G[本身推理]
  D --> H[汇总观察]
  E --> H
  F --> H
  G --> H
  H --> I{需要游戏动作?}
  I -->|否| J[回答与引用]
  I -->|是| K[生成动作提案]
  K --> L[玩家确认]
  L --> M[调用领域 Command]
  M --> N[公式 / revision CAS / 原子存档]
  N --> J
```

## Agentic RAG

Agent 不在每次回答前固定检索，而是先判断问题类型，再选择策略：

1. `search_turn_memory`：当前周目的对话摘要与事件。
2. `search_game_knowledge`：三国人物、城市、规则和 SAN14 参考资料。
3. `search_exact_state`：读取当前确定性状态，不走向量检索。
4. `rewrite_query`：第一次召回不足时改写查询，并限制最多两轮。
5. `rerank_evidence`：结合关键词、embedding、时间、重要度和来源可信度重排。
6. `answer_with_evidence`：返回引用的记忆 ID、状态路径或资料来源。

这样能体现 Agent 自主决定“是否检索、检索哪个库、是否改写查询”，而不是把普通 RAG 包装成 Agent。

## 多模态边界

当前页面允许选择 PNG/JPEG/WebP 并在浏览器本地预览，但不会上传。未配置且未核实视觉供应商协议时，系统固定返回 `DEGRADED`、0% 置信度与“不写入状态”警告，“转为问策草稿”保持禁用。

服务端已有独立视觉 Mock Port，可验证格式、文件签名、8 MB 上限、取消、上游失败与脱敏 Trace；它尚未注册生产 HTTP 路由。只有供应商图片请求协议、数据保留边界和真实能力均获得证据后，才允许接入真实视觉适配器。

## 首批工具

| Tool | 权限 | 用途 |
| --- | --- | --- |
| `read_state(paths)` | 只读 | 获取公开状态投影 |
| `search_memory(query, strategy)` | 只读 | 周目记忆混合检索 |
| `search_knowledge(query)` | 只读 | 人物、城市、规则与史料 |
| `inspect_city(cityId)` | 只读 | 城池归属与资源 |
| `simulate_command(command)` | 只读 | 预演成本与结果，不提交 |
| 提案生成 | UI/Kernel 边界 | 将成功预演包装为 revision + TTL 绑定提案，不是模型工具 |
| 确认提交 | 玩家专属写入口 | 玩家确认后调用现有领域 Command、Commit Kernel 与 Save ACK |

## 分阶段开发

1. **已交付：只读军师**：LangGraph、状态读取、记忆/世界书/资料检索、引用与步骤轨迹。
2. **已交付：Agentic RAG**：多来源路由、有界查询改写、重排、预算、缓存与 Context Trace。
3. **已交付：提案式工具调用**：预演军令，玩家确认后经领域事务提交并恢复回执。
4. **安全基建：多模态**：本地降级 UI、独立 Mock Port、能力门与草稿桥；真实视觉未接入。
5. **未交付：MCP 扩展**：未来按白名单接入，当前不在 Agent 工具表中。

## 不采用的做法

- 不让 Agent 直接生成并执行任意 JSON Patch。
- 不把 API Key 放浏览器或 IndexedDB。
- 不把模型的 ReAct 思维链原文展示给用户；只展示工具调用、证据和简洁决策摘要。
- 不在 Demo 阶段引入多 Agent 群聊。一个有状态的 LangGraph Agent 加明确工具边界更容易验证。
