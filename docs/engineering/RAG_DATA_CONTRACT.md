# RAG 数据契约

## 目的

Chroma 保存的是可丢弃、可重建的检索索引，不是 `GameState` 或存档。它让军师能够检索资料，却没有任何写入游戏事实的能力。

## 可接受的文档

| source | 真正来源 | 必填隔离信息 | 写入时机 |
| --- | --- | --- | --- |
| `worldbook` | 已版本化的内置/玩家世界书条目 | `visibility`、`content_version` | 内容导入或编辑保存后 |
| `san14` | 经数据脚本生成的 SAN14 静态资料 | `visibility=public`、`content_version` | 资料导出后 |
| `memory` | 仅 Commit Kernel 的 Save ACK 后摘要 | `save_id`、`revision`、`visibility` | 已提交回合的派生任务 |

`StreamDraft`、模型原文、被拒提案、未确认的变量 Patch、API Key 和整个 `GameState` 都禁止进入索引。

## Metadata 与查询顺序

每个 chunk 记录 `document_id`、`source`、`title`、`visibility`、`save_scope`、`revision`、`content_version`、`chunk_index`。查询先做 source/visibility/saveId 过滤，之后才执行向量候选与混合重排。因此不传 `saveId` 时只能命中 `global` 文档，不能看见任一周目记忆。

浏览器侧的周目记忆查询同样遵守 embedding 空间隔离：只有当前周目所有远程记忆使用同一个模型时，才生成远程 query vector。混入多个远程模型、未配置服务或网络失败时，保留关键词/重要度召回并标记降级，不比较不同模型的向量。

## 重建与删除

1. `npm run rag:export` 从当前世界书/SAN14 源资料生成临时语料。
2. 运行 `python -m app.rag_admin --corpus data/bootstrap-corpus.json --reset`，默认使用配置的远程 Embedding。
3. 仅离线演示时才加 `--offline-hash`；它可运行但语义质量较低，不能当生产检索质量结论。
4. 单条删除必须带 `document_id`；Memory 删除还必须带同一 `saveId`。
5. 索引损坏、模型升级或内容版本变化时重建，不回滚任何已提交回合。

### 已提交 Memory 同步

每次 `Commit Kernel -> IndexedDB Save ACK` 成功后，派生链才会创建同一 `saveId + sourceRevision` 的本地 outbox 任务。任务保留 `sourceFactId`、摘要与原始已提交叙事；浏览器 worker 通过 Node 同源 `POST /api/rag/memory/index` 发送，Node 只允许将该固定结构转换为 `source=memory` 的 FastAPI 文档，不能接受 worldbook、SAN14 或完整状态的任意写入。

索引成功后任务标记 `delivered`；网络、Node 或 Chroma 失败时以 5 秒起始、最长 15 分钟的指数退避重试。Memory 本地记录已经是可用的已提交派生物，故索引失败不会回滚回合、不会丢失存档，也不会阻塞下一步游戏操作。浏览器重开会再次尝试 ready 任务；若同步中又入队新任务，当前 worker 结束前会自动补跑一次。

玩家手动删除 Memory、回档撤销某次叙事提交或删除整个存档时，应用先持久化 `delete-document` outbox，再移除本地派生记录和待索引任务。删除请求仅携带同一 `saveId + documentId`，并通过 Node 受控映射到 FastAPI 的 scoped document delete。删除任务也遵循同一重试策略，因此 Chroma 不会被当作当前事实，也不会因短暂离线永久保留已删除的记忆副本。

### 水位与当前覆盖度

每个周目另存一条 `memory-rag-watermark:<saveId>`，记录最近一次成功投递的 `revision + factId`。它是诊断数据，**不是**存档 revision，也不证明该 revision 前所有记忆都已到达。应用会以当前 IndexedDB Memory 集合与 index outbox 逐条比对，产生：本地条数、已投递条数、待投递条数、缺失 memory ID，以及“首个缺失项之前”的连续覆盖 revision。这样中间一条任务失败不会被更高 revision 的成功投递掩盖。

当前可重建范围是“从当前本地已提交 Memory 投影重新排队”，并非从完整历史 commit 重新生成。原因是现有回档存档覆盖模型保留旧 command receipt，却没有带分支/作废语义的完整事件日志；把旧收据直接当作当前剧情会重新召回已经回档的内容。完整的权威事实重建必须等事件日志具有 branch/validity 契约后再实施。

维护入口 `repairMissingMemoryRagIndexes(saveId)` 只检查当前周目的本地 Memory，跳过已有 delivered 或 pending 任务，按稳定 memory ID 幂等地补入 index outbox。它不发起模型请求、不修改 GameState、不读取旧 command receipt；目前属于可验证维护基建，尚未暴露为普通玩家的玩法按钮。

目前 Chroma 的周目 Memory 只作为可验证的同步副本，尚未加入军师 `search_memory` 的实时检索路径。回档、删档与重建水位尚在下一切片实现；因此在这些规则闭合前，Agent 只读取 IndexedDB 的当前周目已提交 Memory，以防旧索引被错误当作当前剧情事实。

## 检索 Trace

每次结果记录 collection revision、metadata filter、候选上限、vector/keyword 权重、每条 hit 的 `distance`、`vector_score`、`keyword_score` 和最终 `score`。这使“为什么召回这条”可调试，且不记录密钥或完整玩家对话。

## 军师接入范围

军师的 `search_knowledge` 只会通过同源 Node `/api/rag/query` 转发至 FastAPI，并强制携带 `sources=[san14]`、`visibility=[public]`。这样 Chroma 只提供可重建的 SAN14 静态证据，永远不能读取或改写玩家存档。

世界书仍由当前 `LoreProfile` 在浏览器即时筛选，Memory 当前仍由当前周目的已提交记录即时检索。这是有意的实时一致性边界：玩家刚保存的世界书改动和刚 ACK 的回合不会被滞后的派生索引覆盖。Memory 的 Save ACK outbox 已实现；在将其 Chroma 副本接入 Agent 前，仍必须完成重建水位与回档/删档一致性证据。

若 Chroma 或 Node 代理失败，`search_knowledge` 自动改用本地 SAN14 生成资料，并在结果 Trace 标为 `degraded`；若 Chroma 正常返回空结果，则如实报告“未命中”，不伪造本地命中。

SAN14 的人物资料以单武将实体文档导出，标题使用 `officer: 姓名`。检索先受 metadata scope 限制，再将向量候选与有关键词证据的 scoped 候选合并；问题精确包含稳定标题实体时，关键词分可提升至 `0.98`。军师只接受最终分至少 `0.50` 的 Chroma 命中，低相关 top-k 会回退本地精确资料，避免“数据库返回了四条”被误当作“有四条可引用证据”。
