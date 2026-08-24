# 记忆、变量与提示词专项审计

**日期**：2026-08-19  
**对照**：`independent-narrative-app` v0.3.1，重点参考 `runtime-memory-context-and-history`、`runtime-prompt-assembly-and-context-budget`、`runtime-turn-kernel-and-state-transactions`、`runtime-worldbook-selection-and-injection`、`runtime-preset-model-profile-and-output-contracts`、`runtime-token-cache-and-context-optimization`。

## 结论先行

当前三条链已经达到“可运行 demo / 可继续做前端”的标准：

- 正式状态只有 Commit Kernel + IndexedDB CAS 成功后才发布。
- Memory 在回合提交 ACK 后才写入，并带 `sourceRevision/sourceFactId`。
- Prompt 已有模式 A（正文+变量块）和模式 B（正文/变量解析分离）。
- 变量写入有 LLM 白名单、脚本权限、Schema 校验和整批回滚。
- 记忆、世界书、状态、Agent 都有基础检索或来源 Trace。

所以现在不需要暂停前端工作，也不需要重写核心玩法。以下是建议在前端首轮之后按优先级补强的事项。

## 1. 记忆检索系统

### 已经做对的部分

1. `persistTurnDerivatives` 只在主档提交成功后运行，符合“Memory 只消费 CommittedFacts”的边界。
2. 记忆按 `saveId` 隔离，Agent Broker 再次过滤周目，避免跨周目泄露。
3. 记录使用 `${saveId}#memory-${revision}` 作为稳定 ID，Embedding 失败可回退本地向量，失败不回滚已提交回合。
4. 检索是关键词 + 向量 + 重要度混合排序，返回相关度和 RAG 冲突提示；Agent 还会记录命中来源和降级状态。

### 值得补强的部分

| 优先级 | 问题 | 影响 | 建议 |
|---|---|---|---|
| P1 | `MemoryRecord` 只有摘要、标签、重要度和向量，缺少主体、可见范围、事实类型、生命周期、置信/更正标记 | 长期群像或秘密信息容易出现“谁知道、记多久、能否被谁召回”不清楚 | 增加可选 `scope`、`subjectIds`、`factType`、`visibility`、`status`、`expiresAt`；默认值兼容旧记录 |
| P1 | 摘要是固定“玩家输入 + 前两句正文”，标签是简单二元组 | 可能漏掉承诺、未完成目标、关系变化和因果，召回命中但内容价值低 | 先用确定性提取保留“决定/承诺/关系/任务/物品/未解决目标”，再让摘要模型做可选派生；摘要必须绑定 committed fact |
| P1 | 评分权重和远程向量基线是固定参数，缺少评测夹具 | 参数调好一个例子后，可能在其他问题上误召回 | 建立 10-20 条固定查询的 golden retrieval fixture，记录命中、误召回、阈值和版本；不要凭感觉改 0.45/0.45/0.1 |
| P1 | 已有删除按钮，但没有“从已提交事实重建记忆”与完整隐私删除链 | Embedding 服务失败、升级或误删后恢复成本高 | 增加 `rebuildMemories(saveId, fromRevision)`；删除时同步摘要、向量、缓存和导出项，并记录结果 |
| P2 | 主回合 Prompt 使用字符数预算，未形成独立 Memory Trace | 能看到召回结果，但难定位哪条记忆因预算被丢弃 | 输出 `memorySelectionTrace`：候选、命中理由、分数、裁剪原因、sourceRevision；Prompt Assembly 再统一裁剪 |
| P2 | 没有自然淡化、过期和事实更正策略 | 长周目记忆会无限累积，旧事实仍可能被召回 | 先做显式 `active/superseded/archived`，更正只新增正式事实，不原地改历史记忆 |

### 记忆结论

当前记忆链是“正确的第一版”，P1 的作用域、摘要质量、评测夹具和重建能力补上后，才适合长周期多人关系与秘密信息。它不是当前前端开发的阻塞项。

## 2. 变量与状态系统

### 已经做对的部分

1. `GameState` 是唯一正式事实源；StreamDraft、RawModelResponse、Candidate Patch、Memory 和 Projection 没有直接写状态权限。
2. 领域公式由脚本/Kernel 负责，LLM 不能写年份、钱粮、兵力、开发率等确定性字段。
3. `applyPatch` 采用整批事务：任意路径、数值、记录完整性或最终 Schema 失败，整批回滚。
4. `commitCandidate` 使用 `commandId + baseRevision + CAS`，重复命令可重放，冲突不会静默覆盖。

### 值得补强的部分

| 优先级 | 问题 | 影响 | 建议 |
|---|---|---|---|
| P1 | 模式 A 中 UpdateVariable JSON 解析失败会变成空 patches，正文仍可能被提交 | 玩家看到了正文，但模型想写的状态变化被静默丢弃，缺少可见错误 | `separateContent` 返回 `outputStatus`（无块/合法/格式错误/截断）；格式错误时允许“仅正文提交”但必须写入 warning/Trace，或由设置决定是否阻止提交 |
| P1 | Save Schema 当前 v1，旧版本主要依赖 Zod 默认补字段，没有独立迁移步骤和迁移历史 | 以后字段改名/语义改变时，默认值可能掩盖真实数据缺失 | 增加显式 `migrations[]`、dry-run、迁移警告和回滚备份；Schema 版本与内容包版本分开 |
| P1 | `家族`、`内宅` 已有 Schema 和 LLM 白名单，但没有完整领域 writer/UI/测试闭环 | 字段“能存”不等于玩法链“能用”，容易变成半成品状态 | 在前端做入口前先为每个字段补 owner、输入、提交、展示、恢复和失败行为；没有闭环的字段维持只读/暂定 |
| P2 | 动态容器使用 `passthrough` 兼容未知字段 | 旧数据可保留，但新字段可能未经 owner 登记就进入正式状态 | 增加 unknown-field report；导入时保留，运行时写入仍需白名单 |
| P2 | 状态投影按固定条数取部分部队/属地/任务/事件 | 大势力下模型可能看不到最相关对象 | 按当前所在地、当前任务、最近事件和玩家可见范围排序后再裁剪，并把省略清单带入 Trace |

### 变量结论

变量系统已经是项目最稳的部分，不需要为前端指导暂停。必须优先修的是“模式 A malformed output 不可静默”和“Schema 迁移显式化”；其他属于扩展玩法时再补。

## 3. 提示词与装配系统

### 已经做对的部分

1. Prompt A/B 分离了叙事职责和状态解析职责；状态解析路由温度 0、不流式，方向正确。
2. `compileMessages` 明确注入状态投影、Lore 和 Memory；`limitHistory` 有上下文保护；Prompt Profile 按周目保存。
3. 系统提示词明确玩家主权、状态边界、输出格式和古风风格；变量协议与正文分离。
4. Agent 已有独立的 planning/answering Prompt Trace，但普通主回合还没有同等级的完整 Assembly Trace。

### 值得补强的部分

| 优先级 | 问题 | 影响 | 建议 |
|---|---|---|---|
| P1 | 主回合 `compileMessages` 只返回消息数组，没有 `commandId/attemptId/baseRevision/profileVersion` 和区块来源 | 出现“世界书没生效、记忆被裁剪、旧状态混入”时难以定位 | 返回 `CompiledPrompt { messages, blocks, budget, trace }`；每块记录 owner、role、顺序、字符/估算 token、裁剪原因 |
| P1 | 预算主要用字符数估算，未预留输出空间，也没有真实 usage 对照 | 复杂状态 + 历史 + Lore 时可能超限或挤压正文输出 | 区分 input estimate、output reserve、provider overhead；收到 usage 后记录误差，先保守裁剪 |
| P1 | Prompt Profile 只有 `version: 1` 和三段纯文本，缺少模型能力、Output Contract、兼容模式和来源版本 | 用户改完 Prompt 后，无法知道是否仍满足变量协议 | 增加 profile metadata、outputContractVersion、capability flags、source/fingerprint；保存前做基础契约检查 |
| P2 | Prompt Studio 是纯 textarea，缺少分块预览、顺序、变量/Lore/Memory 开关和 diff | 用户可以改出“看似保存、实际破坏状态链”的提示词 | 前端增加 Preview/Trace/Warnings；把稳定政策、叙事正文、回写规则分成可折叠块 |
| P2 | 当前没有 ST 宏兼容层，未知宏也没有显式提示 | 迁移 ST Prompt 时宏可能原样进入模型或被误删 | 独立端先支持少量明确宏；未知宏保留原文并标 warning，不静默执行 |
| P2 | 没有基于供应商真实能力的缓存命中计划 | 固定系统 Prompt 每回合重复发送，成本/首 token 还有优化空间 | 先确认供应商是否返回 cached usage；再按稳定前缀/动态尾部做指纹，不为缓存改变语义顺序 |

### 提示词结论

Prompt 当前“能生成、能回写、能降级”，但还不是完全可诊断的 Prompt Assembly Contract。前端第一轮最值得做的是 Prompt Preview/Trace，而不是继续堆提示词文字。

## 4. 建议顺序

前端可以现在开始指导，推荐并行保留以下后台小切片：

1. **先做前端**：Prompt Preview/Trace、记忆召回明细、变量 owner/只读状态标识。
2. **随后补契约**：主回合 Assembly Trace、Memory Selection Trace、模式 A malformed output warning。
3. **再做长期能力**：Memory scope/重建/更正、Save migration、ST Prompt/Lore import adapter。

这三类补强都不改变当前玩法规则；它们主要提高可观察性、可恢复性和长期维护能力。
