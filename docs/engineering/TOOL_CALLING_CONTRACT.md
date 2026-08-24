# 军师 Agent 工具调用契约

## 目标与边界

军师助手回答问题、检索已提交记忆、读取当前公开状态，并可预演少量确定性军令。它不拥有 `GameState` 写入口、IndexedDB 句柄或绕过玩家确认的提交能力。

本契约描述的是应用当前已经交付的能力，不把“规划模型输出 JSON”包装成供应商原生 Function Calling。

## 当前编排

```text
玩家问题
  -> LangGraph StateGraph: plan_node -> tools_node -> answer_node
  -> LangChain Tool + Zod schema 校验
  -> 只读证据 / 确定性预演
  -> 可读军师答复 + 来源、步骤、降级 Trace

明确预演
  -> Candidate proposal(expectedRevision, expiresAt)
  -> 玩家在 UI 明确确认
  -> 既有 Domain Command
  -> Commit Kernel CAS
  -> IndexedDB Save ACK
  -> 新 revision 才可成为 History / Memory 的来源
```

### 规划方式的真实状态

- **已实现**：模型在 `plan_node` 请求 `json_object`，输出允许读取的工具名与检索词；解析后还会经过确定性 `applyAdvisorToolPolicy`。模型故障、JSON 无法解析或无模型配置时，回退为本地规则计划。
- **已实现**：执行工具用 LangChain `tool()` 注册，入参由 Zod 校验；状态、记忆、世界书、SAN14 资料均为只读，预演是纯函数式模拟。
- **未实现**：没有将供应商 `tool_calls` 字段逐轮透传给模型、执行再回填 `tool` 消息的原生 Function Calling 循环。后续若实现，应保留本文件的最小权限与确认提交边界。

## 工具权限表

| 工具 | 能力 | 数据边界 | 允许条件 |
| --- | --- | --- | --- |
| `read_state` | read | 模型可见状态投影 | 每次军师请求必读 |
| `search_memory` | read | 当前 `saveId` 的已提交记忆 | 记忆路由命中且功能已启用 |
| `search_worldbook` | read | 已启用世界书条目 | 设定/叙事问题 |
| `search_knowledge` | read | SAN14 静态资料 | 人物、规则、地理资料问题 |
| `inspect_city` | read | 城池资料与当前归属合并视图 | 问题包含合法城名 |
| `simulate_command` | simulate | 纯计算候选资源变化 | 确定性识别到“预演/模拟/估算”与合法动作 |

`propose_command` 与 `commit_confirmed_command` 是领域契约中的生命周期名称，不属于模型可调用工具表。正式提交仅能由玩家点击确认后的 UI 工作流触发。

## 参数、失败与汇总

- 每个 LangChain Tool 都有 Zod 最小字段约束；城市名和动作还会由已有游戏数据与规则进一步验证。
- 规划输出含未知工具、无效 JSON 或上游异常时，不升级权限，使用本地计划；工具召回失败时答复携带降级来源，不伪造成命中。
- 同一问题的只读结果可按 `saveId + revision + 检索配置` 短期缓存；预演永不走该缓存，避免陈旧提案。
- 结果携带步骤、检索证据、来源、RAG 计划与 Prompt Trace；错误 Trace 不记录 API Key 或玩家完整正文。

### Python RAG 的当前接线状态

启用 `AI_GATEWAY_URL` 后，浏览器经 Node 同源代理使用 FastAPI 的模型与 Embedding 路径；远程 Embedding 已服务于周目记忆向量。FastAPI 的 Chroma `/v1/rag/*` 端点目前仍是独立、可验证的派生资料服务，`advisorAgent` 尚未改为调用该 HTTP 检索端点，仍使用现有受作用域约束的本地 Retriever。两者不能混称为“军师已由 Chroma RAG 驱动”。

## 提案与保存不变量

1. 预演不修改正式状态。
2. 提案绑定生成时的 `expectedRevision` 和过期时间。
3. 玩家必须显式确认；重复点击按 `commandId` 回执幂等处理。
4. Commit Kernel 的 CAS 与 Save ACK 成功后，才发布新 revision。
5. 上游模型失败、解析失败、预演拒绝或保存失败均不得污染 `GameState`；保存失败重试同一 CommitRecord，不重调模型。

## 验证证据

- `src/engine/agent/advisorDelivery.e2e.test.ts` 覆盖只读 RAG、预演不写状态、确认提交、读回与模型失败回退。
- `src/engine/agent/advisorAgent.test.ts` 覆盖模型越权请求不能触发模拟。
- `npm run check` 是当前综合回归入口。

## 下一步（不在本切片）

引入供应商原生 Function Calling 前，应新增模型能力探测、工具调用循环上限、缺参追问状态、每次工具结果回填的 Trace，以及真实提供商验收。该工作不能因为当前 JSON 规划可用而跳过。
