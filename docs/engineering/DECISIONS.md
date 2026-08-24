# Architecture Decisions

## ADR-001：正式事实与 AI 派生物分离

- **状态**：接受
- **决定**：`GameState` 的唯一 owner 是 Commit Kernel 与 IndexedDB 的 Save ACK。记忆摘要、Embedding、RAG 命中和 Agent 输出均为派生数据。
- **原因**：模型会超时、重复、产生格式错误或返回旧上下文；它们不能成为第二个真相来源。
- **结果**：索引失败不回滚已提交回合；索引可按 revision 重建；Agent 只能提案。

## ADR-002：渐进引入 Python AI Gateway

- **状态**：接受
- **决定**：保留现有 Node API，新增 `services/ai-gateway` 作为可独立运行、可测试的 Python 服务，后续通过显式配置接入。
- **原因**：当前 Node 网关已承担真实前端行为，直接替换会扩大回归面；并行服务能提供 Pydantic、async HTTP、部署治理的可展示工程切片。
- **结果**：网关契约兼容 OpenAI 风格 Embedding/Chat；迁移必须以端点和集成测试为门，而非删除旧实现。

## ADR-003：Phase 2 先使用 Chroma

- **状态**：提议，尚未实施
- **决定**：本地演示先用 Chroma；生产规模或多人共享需求再评估 PostgreSQL + pgvector。
- **原因**：Chroma 能清晰展示向量 CRUD、metadata 过滤与本地重建，避免一开始引入数据库运维复杂度。
- **红线**：无论使用何种向量库，都不得存放密钥，也不得代替正式存档。

## ADR-004：源码许可证与媒体权利分离

- **状态**：接受
- **决定**：仓库源码使用 MIT；`public/` 媒体、SAN14 派生数据和参考资料不因该许可证自动获得再分发授权，逐项权利记录以 `docs/deployment/media-provenance-review.json` 为准。
- **原因**：代码许可证可以先让工程协作有明确边界，但当前素材的作者、来源和公开许可尚未逐项核实。把两者混在一个许可证里会造成误导性公开。
- **结果**：发布门要求所有媒体条目为 `approved` 或被替换；在此之前仓库只能作为私有/受限审查候选，不执行公开推送。
