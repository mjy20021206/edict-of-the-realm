# GameState 字段生命周期账本

本账本按 `tavern-card-builder` 的字段追踪要求维护：

```text
schema -> initialization -> writer -> projection -> UI reader
       -> persistence -> migration -> tests
```

`GameState` 是玩法事实源；流式文本、模型原始响应、候选 Patch、Memory 和 Lore Trace 都不是第二状态源。正式状态只有经过 `Command -> Candidate -> revision CAS -> IndexedDB ACK` 才能发布。

## 容器账本

| 容器 | 初始化 | 正式写入者 | Prompt/UI 消费 | 持久化与迁移 | 当前证据 |
| --- | --- | --- | --- | --- | --- |
| `基础信息` | `Schema.parse({})`；`createNewGameState` 覆盖剧本年月、危机 | LLM 白名单写危机；月结写日期/危机；开局工厂写剧本 | `stateProjection`、GameScreen、Prompt 编译 | 随 `SaveSlot.state` 原子保存；`saveContract` 校验/预演迁移 | `stateProjection.test`、`runTurn.test`、月结测试 |
| `主角` | Schema 默认值；开局工厂写身份、阵营、地点 | 开局工厂；受限 LLM Patch 可写叙事字段 | 状态投影、变量页、开局页 | 同上；旧字段由 Schema 默认补齐 | `newGame.test`、`patch.test` |
| `武将能力` | `武将能力Schema` 默认五维/主义 | 开局工厂；角色动作或受限 Patch | 状态投影、君主/武将信息页 | 同上；范围由 Schema clamp/枚举校验 | `newGame.test`、`patch.test` |
| `经济` | Schema 零值；开局按身份派生资源 | 内政、外交、月结 Kernel；LLM 禁写数值 | 状态投影、变量页、内政面板 | 领域候选与事件同 revision 保存 | 各 workflow 测试、`stateProjection.test` |
| `势力` | Schema 默认；开局工厂按剧本建立外交 | 外交/军务/月结 Kernel；LLM 只写叙事态字段 | 状态投影、外交面板、Prompt | CAS 原子保存；动态关系以 record 迁移 | 外交/月结/Projection 测试 |
| `军事` | Schema 默认；开局工厂写本部 | 军务、编制 Kernel；LLM 不直接改兵力结算字段 | 状态投影、军务/编制面板 | 候选状态与事件同 revision | 军务/编制 workflow 测试 |
| `家族` | Schema 默认空容器 | 当前仅受限 LLM/后续家族动作；无 UI 写入口 | 暂不进入紧凑投影；保留状态白名单边界 | 随 SaveSlot 保存；Schema passthrough 兼容旧成员 | Schema/Save Contract 测试；待补领域用例 |
| `内宅` | Schema 默认空容器 | 当前仅受限 LLM/后续婚配动作；无 UI 写入口 | 暂不进入紧凑投影；内容模式由 Lore/Prompt 控制 | 随 SaveSlot 保存；枚举和数值迁移由 Schema 负责 | Schema/Save Contract 测试；待补领域用例 |
| `属地` | Schema 默认空；君主开局只写本人据点 | 内政/月结 Kernel；LLM 禁写 `_` 汇总字段和开发率 | 地图只读 Projection、状态投影、内政面板 | 城池 record 随状态保存；旧档缺郡字段由默认迁移 | 城市地理/内政/月结/Projection 测试 |
| `人际` | Schema 默认；君主开局由 roster 建部下 | 开局 roster、招募/关系动作、受限 LLM 叙事字段 | 武将/关系页、状态投影、Prompt | record key 稳定；缺字段按 Schema 补齐 | `newGame`、`patch`、Projection 测试 |
| `任务` | Schema 默认；开局工厂创建真实任务与私有 `_规则` | 任务 Kernel 根据领域钩子推进/结算；LLM 禁写 `_规则` | 任务面板、状态投影、Prompt | 任务与奖励、事件同 revision；迁移保留私有规则 | `missionActions`、workflow 测试 |
| `事件` | Schema 默认空；动作 Kernel 追加并限制长度 | 所有正式 workflow 统一追加；LLM 不直接创建未校验事件 | 状态投影、事件/记忆派生 | 与动作候选同 revision；右裁剪防无限增长 | 全部 workflow、Projection 测试 |

## 回合提交与派生数据

1. `useGame.send` 读取当前 slot/history，完成 Memory/Lore 选择与 Prompt 装配。
2. `runTurn` 只返回正文、候选 Patch 和诊断 Trace；取消、模型失败、解析失败不会改变正式 state。
3. `commitTurn` 调用 Commit Kernel；有存档时必须带 `commandId + baseRevision`，IndexedDB 事务 ACK 后才发布 `state/history/slot`。
4. `persistTurnDerivatives` 只接收 ACK 后的 `resultRevision`：Memory 使用 `${saveId}#memory-${resultRevision}`，快照使用 `${saveId}#${resultRevision}`，并记录 `sourceRevision/sourceFactId`。
5. Embedding、Memory 和快照是可重建派生物：失败状态为 `degraded`，写入警告到 `TurnOutcome.warnings`，不把成功主提交改成失败。

## 已知边界与下一项

- 家族、内宅尚无独立玩法 writer/UI；字段已由 Schema 和 Save Contract 保持可读，但不能宣称链路闭环。
- 启动恢复尚未实现“未决 command 对账”；当前 IndexedDB 原子事务能保证本地同进程提交，但 ACK 丢失恢复仍需单独切片。
- 下一项按路线进入 SAN14 数据层：建立 Excel 来源、生成物、公式依据和版本哈希，再补经济/军务/城市数据的领域契约；Excel 解析禁止散落到 UI。
