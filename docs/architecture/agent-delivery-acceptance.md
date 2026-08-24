# 军师 Agent 交付验收报告

> 版本：2026.08.18  
> 范围：军师 Agent、Agentic RAG、预演/确认、悬浮球小手机、模型网关与多模态安全边界

## 1. 交付结论

核心 Agent 已形成可运行闭环：

```text
悬浮球/中枢入口
→ 军师问题
→ LangGraph 规划
→ 状态 / Memory / Worldbook / SAN14 只读工具
→ 有来源的建议或动作预演
→ 玩家确认
→ 领域 Command
→ Commit Kernel + revision CAS + Save ACK
→ 重载恢复状态与军令回执
```

模型工具没有直接写入权。图片没有上传；真实视觉 API 与外部 MCP 不属于本次交付。

## 2. 能力矩阵

| 能力 | 状态 | 证据 |
| --- | --- | --- |
| LangGraph `plan → tools → answer` | 通过 | Agent 单测与真实模型脚本 |
| Agentic RAG 多来源路由 | 通过 | Memory、Worldbook、SAN14、城池与状态测试 |
| 查询改写、最多两轮、证据重排与预算 | 通过 | Retriever/Agent 测试与页面 Trace |
| 当前状态高于历史资料 | 通过 | Context Broker 与纵向 E2E |
| 模型失败本地降级 | 通过 | fallback 测试与浏览器可见提示 |
| 请求取消、迟到响应保护、重复提交保护 | 通过 | Abort 信号测试、UI 控制器与静态门禁 |
| 动作预演不改状态 | 通过 | 纵向 E2E |
| 玩家确认后恰好一次正式提交 | 通过 | Domain Command、Commit Kernel 与幂等测试 |
| revision 冲突、TTL、Save ACK | 通过 | Proposal/Commit/存档测试 |
| 重载恢复军令回执 | 通过 | 纵向 E2E 与 Command History 测试 |
| 悬浮球/小手机点击、点外关闭、Escape 焦点 | 浏览器通过 | 桌面与 375px 页面验收 |
| 悬浮球拖动 | 逻辑通过，自动浏览器未验证 | 位置模型 6 项通过；Browser 驱动未产生 Pointer Events |
| 真实文本模型 | CLI 通过 | `npm run verify:agent:model`，模型 `gemini-3.7-flash` |
| 浏览器真实模型 | 环境未验证 | 内置浏览器阻止本地 `/api`，页面安全回退；普通浏览器需人工复核 |
| 图片格式/大小/取消/失败 Trace | 仅 Mock 通过 | Vision Mock Port 16 项测试 |
| 真实视觉识别 | 未接入 | 供应商协议与数据保留边界证据不足 |
| 外部 MCP 工具 | 未接入 | 明确不在本次 Agent 工具表中 |

浏览器截图：

- `docs/advisor-acceptance-desktop.png`：桌面中枢与军师小手机。
- `docs/advisor-acceptance-mobile.png`：375px 军师页面。
- `docs/advisor-orb-mobile.png`：375px 中枢与军师小手机。

## 3. 玩家可见行为

- 周目中枢与悬浮球都能打开同一军师页面。
- 小手机展示时令、驻地、钱粮和最近正式军令。
- 问策结果展示决策步骤、检索裁定、工具证据、Context Trace 与脱敏 Prompt Trace。
- 预演成功后显示资源变化、绑定 revision 和失效时间；没有玩家确认不会写入。
- 模型失败时保留本地证据答案，并提供“重新尝试模型”。
- 问策执行中可停止；快速重复点击不会创建并行请求。
- 图片只显示本地预览和 `DEGRADED / 0% / 不写入状态`，不会上传或进入存档。

## 4. 环境与复跑

复制 `.env.example` 为 `.env.local`，只在服务端填写：

```text
AGENT_MODEL_API_KEY
AGENT_MODEL_BASE_URL
AGENT_MODEL_ID
AGENT_MODEL_TIMEOUT_MS
```

启动与验收：

```bash
npm run dev
npm run check
npm run verify:agent:model
```

开发页面：`http://127.0.0.1:5173/`  
Node API：`http://127.0.0.1:8787/`

## 5. 安全与数据边界

- API Key 只由 Node API 从环境变量读取，不进入浏览器、IndexedDB、截图或 Trace。
- Prompt Trace 不保存完整 Prompt、玩家问题正文、图片、密钥或隐藏思维链。
- Memory 与 Worldbook 是解释性资料；正式 `GameState` 是当前事实源。
- 模型只拥有 `read / simulate` 工具；提交按钮是玩家专属入口。
- 正式提交必须经过 revision/TTL 检查、领域公式、Commit Kernel 与 Save ACK。
- 图片仅本次浏览会话使用 Object URL，移除或组件卸载时释放。

## 6. 已知限制与后续入口

1. 在普通 Chrome/Edge 复核悬浮球拖动与刷新后位置恢复；当前自动浏览器驱动没有产生 Pointer Events。
2. 在普通浏览器复核同源 `/api` 的真实模型页面请求；Node API 与 CLI 真实模型已通过。
3. 只有获得供应商图片协议、文件限制、数据保留和删除政策证据后，才能实现 Vision Adapter。
4. MCP、地图军令和全势力 NPC 策略 AI 应分别立项，不扩大当前 Agent 权限表。

## 7. 回滚

军师 UI、只读 RAG 与模型网关不拥有正式状态。禁用中枢/悬浮球入口即可停止新问策，不影响既有存档。已经由玩家确认并获得 Save ACK 的军令属于现有 Commit Kernel 正式事实，只能按项目既有存档回滚规则处理，不能通过删除 Agent 记录撤销。
