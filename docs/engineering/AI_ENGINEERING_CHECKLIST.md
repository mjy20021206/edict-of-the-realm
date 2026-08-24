# AI 工程交付检查单

> 适用范围：Edict Of The Realm 的 AI 服务、RAG、工具调用和部署工作。每个阶段开工和结束均更新本文件、证据日志与根目录 `PROGRESS.md`。

## 使用方式

每一项都必须有真实代码、自动化测试和可复现命令。没有运行证据不得标记完成；模型密钥、玩家正文和存档不得进入 Git 或诊断日志。

## Phase 0：工程治理基线

- [x] 明确正式状态 owner：Commit Kernel + IndexedDB Save ACK。
- [x] 明确 AI Gateway、RAG 索引、摘要均为派生层，不拥有游戏事实。
- [x] 建立路线图、决策记录、证据日志和学习索引。
- [x] 保留 Node 网关作为兼容路径；Python Gateway 采用渐进接入。

## Phase 1：Python AI Gateway

- [x] FastAPI 健康检查不暴露密钥。
- [x] Pydantic 请求/响应契约和输入大小限制。
- [x] `httpx.AsyncClient` 异步调用 Embedding 与 Agent 上游。
- [x] 请求 ID、结构化安全日志、超时、有限重试和稳定错误码。
- [x] pytest 覆盖成功、校验失败、限流和异常响应。
- [x] 本地启动并用 HTTP 健康检查验证。

## Phase 2：文档 RAG 与向量库

- [x] 固定真实数据源：世界书、SAN14 资料、已提交回合摘要。
- [x] 文本清洗、分块、metadata、向量写入、查询、删除和重建。
- [x] `saveId`、可见性和 revision 过滤先于向量相似度。
- [x] 10 条 golden retrieval fixtures 和检索 Trace。
- [x] 索引可从已提交内容重建，不能成为第二状态源。
- [x] 军师 `search_knowledge` 可经 Node 同源代理读取 Chroma 中的公开 SAN14 静态资料；服务不可用时回退本地 SAN14 资料。
- [x] 世界书保持浏览器即时读取，不接入 Chroma，避免编辑后被滞后的派生索引覆盖。
- [x] 已提交周目 Memory 通过 Save ACK 后的 IndexedDB outbox 异步索引；同步失败指数退避，不影响本地长期记忆或已完成回合。
- [x] 为 Memory 索引补齐 per-save 观测水位、当前本地 Memory 覆盖度检查，以及回档/删档失效任务；军师继续以本地已提交 Memory 为实时来源。
- [x] 提供只读审计驱动的 `repairMissingMemoryRagIndexes(saveId)`，仅对当前本地 Memory 幂等补排缺失 index 任务。
- [ ] 为“从权威提交事实全量重建”先迁移带 branch/validity 的事件日志；在当前覆盖式回档模型下，不得将历史 command receipt 直接重新索引。

## Phase 3：受控工具调用

- [x] 保持 `read_state`、`search_memory`、`search_worldbook`、`search_knowledge`、`inspect_city`、`simulate_command` 的最小权限。
- [x] 工具参数经 Zod 校验；无效模型规划回退本地计划，工具失败记录降级来源。
- [x] 多工具结果有来源、步骤和检索 Trace；静态资料不得覆盖实时状态。
- [x] 涉及状态时仅产生提案；玩家确认后复用 Command/CAS/Save ACK。
- [x] 明确当前为结构化 JSON 规划，不将其误称为供应商原生 Function Calling。

## Phase 4：运行治理与开源部署

- [x] Dockerfile / Compose、健康检查与持久化 Chroma volume（待 Docker Engine 运行验收）。
- [x] `.env.example`、密钥边界、运行和故障排查文档。
- [x] 限流、超时、降级、安全请求日志和非 SSE 边界说明。
- [x] GitHub Actions 执行前后端质量门禁。
- [x] 将已追踪文件的密钥/敏感文件名扫描加入本地命令与 GitHub CI。
- [ ] 完整开源前人工确认许可证、资产权利和 Docker Engine 可复现部署验收。

## 每个切片的固定记录

```text
目标：
红线：
验收：
代码 owner：
运行命令：
测试证据：
失败与降级：
面试表达：
下一切片：
```
