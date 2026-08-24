# 记忆、状态与存档完整设计

## 1. 方案状态

- 项目：`sgk-rpg`
- 设计范围：统一状态提交、可靠本地存档、三层记忆、独立 Lore Runtime 及其恢复/迁移边界
- 状态：**已确认，分阶段实施中**
- Task Envelope 与讨论记录：[memory-state-save-modernization.md](./memory-state-save-modernization.md)
- 当前门禁：方向与完整设计已通过；阶段 1 已完成，阶段 2 进行中

## 2. 目标与非目标

### 目标

- 保持现有玩法公式与页面主流程不变，把所有正式状态变化收敛到统一提交 Kernel。
- 每个周目提供一个自动档、3 份隐藏轮换备份、10 次玩家撤销和可验证的导入导出。
- 让状态、聊天、CommittedFact、Memory、阶段摘要和世界书注入共享同一 revision 时间线。
- Memory 与索引可从已提交事实重建，不成为第二状态源。
- 支持旧档迁移、损坏隔离、玩家确认恢复和可诊断降级。

### 非目标

- 不重写内政、军务、外交、任务、月结等玩法公式。
- 不改变 LLM Patch 白名单与当前 Prompt 输出协议，除非后续单独设计确认。
- 不增加云同步、账号、多人、手动命名检查点或可见剧情分支树。
- 不完整执行 ST、ST-Prompt-Template、未知 EJS 或扩展脚本。
- 不把 SHA-256 描述为加密、签名或防作弊。

## 3. 权威数据模型

### 3.1 正式数据

| 记录 | 作用 | 稳定身份/版本 | 写入者 |
|---|---|---|---|
| `SaveSlot` | 当前周目权威快照 | saveId、revision、schemaVersion、contentVersion | Commit Kernel |
| `CommittedFact` | 一次已提交动作及其可重建事实 | factId、commandId、base/resultRevision | Commit Kernel |
| `StateCheckpoint` | 可直接恢复的完整状态检查点 | checkpointId、revision、SHA-256 | Checkpoint Service |
| `FactSegment` | 100 条窗口之外的不可变事实分段 | segmentId、from/toRevision、SHA-256 | Compaction Service |
| `BackupRecord` | 最近 3 份隐藏恢复副本 | backupId、saveId、sourceRevision、reason | Save Repository |
| `LoreOverride` | 周目对内容包的启用/屏蔽/优先级覆盖 | saveId、entryId | Lore Repository |
| `MemorySuppression` | 玩家屏蔽某来源事实的召回 | saveId、factId | Memory Repository |

`GameState` 继续表示当前玩法事实。首阶段不为了存档工程化而改写其中的数值结构；版本元数据位于 Save/Commit 契约。

### 3.2 派生数据

| 记录 | 来源 | 失败策略 |
|---|---|---|
| `MemoryRecord` | CommittedFact/FactSegment | 可丢弃重建；失败不回滚主提交 |
| `StageSummary` | 一段已提交事实 | 沿用最后有效版本并后台有限重试 |
| `EmbeddingIndex` | Memory 摘要 | 关键词降级；新索引完成后原子切换 |
| `HistoryProjection` | 已提交对话事实 | 从当前时间线重建，供 UI 与 Prompt 共用 |
| `LoreTrace` | 本轮 Lore 选择过程 | 仅诊断，不进入正式状态 |

### 3.3 四态分离

```text
StreamDraft
-> RawModelResponse
-> CandidateChangeSet
-> 权限/Schema/冲突校验
-> Save CAS + transaction complete
-> CommittedFacts
-> History / Memory / Summary / UI Projection
```

只有 `CommittedFacts` 及其权威快照能改变正式时间线。流式正文、模型原始响应、候选 Patch、Memory 和摘要不能自行升级为事实。

## 4. 统一提交 Kernel

### 4.1 Command 契约

所有动作生成统一 Command，至少包含：

```ts
type GameCommand = {
  commandId: string;
  saveId: string;
  baseRevision: number;
  type: string;
  createdAt: number;
  payload: unknown;
};
```

- UI 创建 `commandId`，同一次操作直到得到确定结果前始终复用。
- 领域纯函数继续计算候选状态与结果摘要，不负责 IndexedDB 或 React 发布。
- LLM 回合先完成正文与 Patch 裁定，再把候选结果交给同一个 Kernel。

### 4.2 原子提交时序

```text
1. 读取 base SaveSlot
2. 检查 commandId 是否已提交
3. 校验 baseRevision 与动作权限
4. 调用现有领域逻辑或接收已裁定 LLM 候选结果
5. 校验 CandidateChangeSet 与最终 GameState
6. 在同一 IndexedDB readwrite transaction 中：
   - 写入提交前隐藏备份并轮换至 3 份
   - 写入新 SaveSlot revision
   - 写入 CommittedFact/对话事实
   - 写入必要的时间线元数据
7. transaction complete 后返回 CommittedResult
8. React 发布 state/history/revision
9. 调度 Memory、摘要、Embedding、检查点等派生任务
```

备份若因配额导致同一事务无法完成，先执行受控的可重建数据清理后重试；仍失败则整个正式提交失败，不牺牲当前主档。

### 4.3 幂等与结果未知

- 相同 saveId/commandId 只允许一个 resultRevision；重复请求返回已有结果。
- ACK 丢失时按 commandId 对账。已提交则恢复结果，未提交才重试。
- 无法确认时 UI 保持旧 revision 并进入阻塞错误态，不发布候选状态。
- revision 冲突不静默覆盖，要求对账或重新载入当前周目。

## 5. 时间线、撤销与历史

- 最近 100 条 `CommittedFact` 完整保留，用于幂等、诊断和精确重建。
- 每 20 次正式提交生成 `StateCheckpoint`；导出、迁移、恢复和日志压缩前强制生成。
- 100 条窗口之外的旧事实在新检查点/`FactSegment` 原子发布并校验后才删除逐条日志。
- 玩家只可撤销最近 10 次正式提交。
- 撤销本身经过 Kernel，并把权威状态恢复到目标 revision。
- 目标点之后的聊天、Memory、快照、摘要水位和屏蔽孤儿引用一并截断或重建。
- UI 与 Prompt 使用同一个 `HistoryProjection`；不展示也不注入废弃未来消息。

## 6. 三层记忆

### 6.1 分层与优先级

```text
当前状态白名单 Projection
-> 近期已提交原文/行动
-> 有效阶段摘要
-> 命中的长期 Memory
-> 命中的 Lore 条目
```

- 超预算时先删除低分长期 Memory，再裁剪低优先级 Lore；关键规则不可截成半条。
- Memory 消费 LLM 与本地玩法的所有已提交事实，并记录 factId、commandId、sourceRevision。
- 玩家只能按 factId 屏蔽/恢复召回，不能直接编辑正式事实。
- 屏蔽集合随备份、恢复、导入导出与索引重建保留。

### 6.2 阶段摘要

- 每 5 次正式提交刷新一次。
- 任务完成、结盟、攻占、死亡等重要事实立即触发。
- 上下文临近预算时允许提前触发。
- 摘要保存 from/toRevision、生成版本、状态与消费水位。
- 失败时继续使用最后有效摘要；后台有限重试，迟到结果必须验证目标水位。

### 6.3 向量索引

- 关键词、同版本向量与重要度继续组成混合召回。
- 模型/维度改变时创建新 indexVersion，后台渐进重建。
- 不直接比较不同模型或维度的余弦分数；未迁移记录暂用关键词。
- 新索引完整性通过后原子切换；失败保留旧索引。

## 7. 独立 Lore Runtime

### 7.1 getwi 替代

原 `getwi(null, "关羽")` 在导入时转换为控制器 entryId 到人物档案 entryId 的稳定引用：

```text
输入/近期历史/状态 Projection
-> LoreSelector 命中控制器
-> LoreRepository 解析稳定引用
-> 过滤、分组、去重、排序、预算裁剪
-> LoreAssembler 生成 Prompt 注入块
-> LoreTrace 记录命中与丢弃原因
```

### 7.2 兼容边界

- 支持本项目实际使用的关键词、次级条件、常驻、启用、优先级、位置、深度、分组、概率、冷却和有界递归。
- 支持登记并测试的安全只读宏，只读取允许的已提交状态。
- 未知宏/EJS 保留并写兼容报告，不直接执行。
- 内置 Lore 属于版本化内容包；周目只保存引用、覆盖和自定义条目。
- contentVersion 不一致时稳定 ID 映射优先，包内快照兜底；均不可用则只读隔离。

## 8. 存档、备份与导入导出

### 8.1 版本与完整性

- `formatVersion`：导入导出包格式。
- `schemaVersion`：Save/GameState/正式记录结构。
- `contentVersion`：人物、剧本、城池和 Lore 内容。
- 使用稳定规范化序列化，摘要字段自身不参与计算，再生成 SHA-256。
- 载入顺序：识别格式 -> 验摘要 -> Schema 校验 -> 迁移副本 -> 内容兼容 -> 发布。

### 8.2 备份与恢复

- 每个周目向玩家只展示一个自动档。
- 每次正式提交前保存上一 revision；每周目最多保留 3 份隐藏备份。
- 导入或恢复前额外保护当前档，再按时间淘汰最旧备份。
- 主档损坏时隔离原档，展示有效备份时间、revision 和回退范围；玩家确认后恢复。
- 恢复失败不得覆盖损坏原档或有效备份。

### 8.3 导出与导入

完整周目包包含：

- 主档与对话历史 Projection
- 当前检查点、近期事实日志和事实分段
- Memory、阶段摘要、有效快照与屏蔽集合
- 周目 Prompt/Memory/Lore 覆盖配置
- format/schema/content 版本、来源 ID、完整性清单和必要内容快照

明确排除 API 密钥、API 配置、全局设置、诊断日志和隐藏备份。

导入先在隔离区解析、验摘要、迁移和重映射；相同 saveId 始终生成新 ID，所有 fact、Memory、快照和屏蔽引用同步重映射；全部通过后一次性发布新周目。

### 8.4 迁移失败

- 迁移只在副本上预演，原档不改写。
- 失败档只读隔离，展示来源版本、失败步骤和原因。
- 玩家可尝试有效备份或原样导出，不允许绕过校验强制载入。

## 9. IndexedDB 规划

实施阶段通过新的 DB version 增加或升级以下逻辑存储；确切 store/index 名在迁移实现前用 fixture 验证：

| Store | 数据 | 关键索引 |
|---|---|---|
| `saves` | 当前 SaveSlot | id |
| `commits` | CommittedFact | saveId+revision、saveId+commandId |
| `checkpoints` | StateCheckpoint | saveId+revision |
| `factSegments` | 旧事实分段 | saveId+toRevision |
| `backups` | 隐藏备份 | saveId+createdAt |
| `memories` | 派生 Memory | saveId+sourceRevision、saveId+indexVersion |
| `memorySuppressions` | 屏蔽集合 | saveId+factId |
| `summaries` | 阶段摘要 | saveId+toRevision |
| `loreOverrides` | 周目 Lore 覆盖 | saveId+entryId |
| `quarantine` | 损坏/迁移失败原档 | sourceId+createdAt |

跨 store 的提交、撤销、恢复、导入发布和删档使用单个 `readwrite` transaction。查询按 saveId 索引执行，不再 `getAll()` 后过滤全库。

## 10. UI 行为

- 读档页继续按周目展示，不混入隐藏备份。
- 存档详情提供导出、恢复入口和版本/最近更新时间，不暴露内部 store。
- 恢复页只在玩家主动进入或检测损坏时显示备份。
- Memory 页把“删除”改为“屏蔽召回/恢复召回”，显示来源动作、revision 和索引状态。
- 状态统一分为：`blocking`、`recovery`、`degraded`。
- blocking：提交失败/冲突，停止新动作并提供对账、重试或重载。
- recovery：损坏/迁移失败，进入恢复或隔离界面。
- degraded：Memory/Embedding/摘要失败，游戏继续并提供重试。

## 11. 隐私、配额与诊断

- 外部 LLM 仅接收状态白名单、必要近期上下文、有效摘要和命中知识。
- Embedding 仅接收摘要或查询，不发送完整存档和未命中知识库。
- 默认诊断只记录 commandId、revision、耗时、错误码、模型名和 Token 数。
- 不记录密钥、完整 Prompt、聊天正文、Embedding 原文或完整 GameState。
- 诊断包导出前预览字段范围并由玩家确认。
- 配额不足依次清理失效向量、临时缓存、旧摘要和超限备份；正式数据不自动删除。
- 仍不足时阻止提交，提示导出或显式删除其他周目。

## 12. 分阶段实施

### 阶段 1：契约与兼容读取

- 新增版本化类型、规范化摘要、旧 SaveSlot fixture 和只读迁移预演。
- 加入载入校验与隔离结果，但不立即删除或覆盖旧档。
- 验收：旧档正常读取；坏档不发布；现有玩法测试保持一致。

### 阶段 2：统一 Commit Kernel

- 建立 commandId、CommittedFact、CAS/ACK 对账和跨 store transaction。
- 逐个把 LLM、内政、军务、编制、外交、任务、月结接入 Kernel。
- 每迁移一个动作运行原有领域测试，确保候选结果完全一致。

### 阶段 3：时间线与恢复

- 接入 3 份备份、检查点、100 条日志、10 次撤销和聊天同步截断。
- 完成损坏隔离、玩家确认恢复、导出导入副本和原子删档。

### 阶段 4：三层 Memory

- Memory 改为引用 CommittedFact；本地动作也生成派生记忆。
- 接入屏蔽集合、阶段摘要、消费水位和后台索引重建。
- 验证撤销后旧事实不可召回，重建后屏蔽仍有效。

### 阶段 5：Lore Runtime

- 建立 LoreEntry/内容包/覆盖层与 `getwi` 稳定引用转换。
- 接入选择、预算、注入和 Trace；世界书设置页从临时数组切到仓库。
- 未知 EJS 保留并报告，不执行。

### 阶段 6：完整验收与迁移发布

- 运行全量静态、逻辑、持久化和浏览器闭环验证。
- 仅在迁移 fixture 与恢复路径通过后提升 IndexedDB version。
- 保留旧版备份和回滚入口，发布说明列出数据变化。

## 13. 验证设计

### 自动化

- Kernel：重复 commandId、revision 冲突、保存失败、ACK 丢失对账、无半提交。
- 时间线：撤销截断 state/history/Memory/snapshot，超过 10 次不可由普通 UI 撤销。
- 迁移：每个旧 schema fixture 的成功、失败隔离、原档不变和回滚。
- 备份：3 份轮换、损坏备份跳过、恢复前保护、配额失败不污染主档。
- 导入导出：摘要一致、ID 全量重映射、密钥排除、内容快照兼容。
- Memory：只消费已提交事实、屏蔽持久、摘要水位、索引版本不混比、可重建。
- Lore：正/反命中、别名、分组、递归停止、去重、预算裁剪、未知宏报告。

### 真实浏览器闭环

1. 创建周目并完成 LLM 与本地玩法混合提交。
2. 关闭页面并重开，核对 state、聊天、revision、Memory。
3. 撤销多个动作，核对未来事实和聊天不再可见或召回。
4. 注入损坏 fixture，确认进入恢复页并由玩家选择有效备份。
5. 导出周目、导入副本、确认新 ID、继续提交并再次重开。
6. 桌面与移动视口各完成一次，控制台无未解释错误。

## 14. 风险与回滚

| 风险 | 缓解 | 回滚入口 |
|---|---|---|
| 脏工作树与并发改动 | 分阶段小改，修改前重读目标文件 | 保留原文件与独立提交 |
| IndexedDB 升级失败 | 旧档副本迁移、fixture、失败隔离 | 不提升 active schema，使用原档 |
| Kernel 改变玩法结果 | 领域函数保持不变，逐动作 golden test | 单动作恢复旧适配器 |
| 配额导致跨 store 事务失败 | 先清可重建数据，正式事务全成或全败 | 继续使用旧 revision |
| 派生任务迟到覆盖 | revision/水位校验与 active version 切换 | 保留最后有效派生版本 |
| Lore 兼容误执行代码 | 未知宏/EJS 不执行 | 保留原文和兼容报告 |

## 15. 设计门结论

- 已通过：目标、玩家存档控制、权威状态、时间线、Memory、备份恢复、迁移、隐私、Lore 兼容和验收范围。
- 退回项：无。
- 实施授权：用户已明确批准本完整设计并要求分阶段实施。
- 设计确认不等于一次性大改；实施按阶段 1 到 6 推进，每个阶段独立验证。
- 当前结论：**阶段 1 已完成；阶段 2 已建立 v3 `commits`、幂等收据与原子提交，并完成内政首切片；下一步适配 LLM 回合。**
