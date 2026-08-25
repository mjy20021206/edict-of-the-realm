# 独立前端 · 世界书与提示词优化日志

> 本日志专门记录独立 Web 前端（sgk-rpg）**世界书、提示词、开局链路**的优化与改进。
> 与 EVIDENCE_LOG.md 分工：EVIDENCE_LOG 记工程全局；本文件只记内容质量战役。
> 每完成一个切片必须回来补验收证据，没写进文件的等于没发生。

---

## 2026-08-24 · 战役启动：三链路现状体检（只读）

- **背景**：2026-08-24 拍板反转——不再按 SillyTavern 卡路线开发，独立前端为主线；世界书/提示词/开局逻辑当前质量差，需要系统性优化。
- **方法**：只读探查三条链路：开局（剧本→创角→初始化→开场叙事）、世界书（源→导入→存储→检索→注入）、提示词（模板→装配→模型调用→回写）。全部结论带文件行号。

### 链路一：开局（Opening）

- 开场叙事 `buildOpeningNarrative`（src/content/prompts.ts:124-154）是**纯模板拼接**：4 种硬编码危机文案，开头写死「中平元年」（184 剧本专属）。玩 190/200/207…剧本时开场第一句就穿帮。
- **初始危机字段被塞错内容**：三条开局路径（App.tsx:1847 君主线 / 1967 自定义线 / 2072 武将线）都把 `初始危机: scenario.简介`——简介是背景介绍不是危机。后果链：状态投影输出「危机：<一段背景介绍>」；模板开局的危机映射永远 fallback 到「黄巾围城」（简介不在 4 个 key 里），开局叙事与实际剧本完全脱节。
- 剧本数据（src/content/scenarios.ts，11 个剧本）有势力/据点/武将数，但**无开局危机字段、无剧本专属开场素材**；开局任务 3 个是 newGame.ts:69-128 的硬编码通用任务，全剧本共用。
- 开局资源数值是 Demo 公式占位（newGame.ts:130-149，注释自认「Demo 阶段」）。
- 自定义开局草稿（openingDraftRepository）已持久化、4 步流程可用；但玩家写的「开场正文」作为 user 消息注入后，又追加一条模板 assistant 开场——**两条开场叙事可能互相矛盾**。

### 链路二：世界书（Worldbook）

- 数据流：源目录（ST_project/源/世界书）→ `npm run worldbook:import`（scripts/importWorldbook.mjs）→ src/content/generated/worldbook.ts（137 条）→ loreRepository（IndexedDB）→ 每回合 selectLore 检索 → 注入 system prompt 尾部。**链路已接通**。
- **P0-A 设计文档当常驻注入**：`[开局]开局向导` 条目（worldbook.ts:39，constant=true）是写给 ST 卡设计者看的文档（讲 MVU/getwi/36 剧本/冻结事务），每回合注入 prompt。内容与独立端实现完全脱节，且泄漏元概念——与系统提示词「不出戏、不提及游戏/AI/剧本/角色卡」的禁忌直接自相矛盾。
- **P0-B 剧本条目只覆盖 184 且恒注入**：前端 11 个剧本，`[剧本]184黄巾起义`（constant）与 `[名录]184黄巾`（constant）只描述 184；玩 238 年剧本时每回合仍注入「184 黄巾势力格局」——与当前剧本**事实冲突**。
- **P0-C `{{user}}` 宏未替换**：约 130 处 `{{user}}` 原样进 prompt（每条人物条目「与{{user}}互动」段）；独立端无宏系统，模型看到字面 `{{user}}`。
- **P1-D 人物势力归属写死 184**：每条人物控制器条目末尾「## 势力归属(184/2 黄巾起义)」。非 184 剧本下注入错误归属（关羽永远在蓟属刘焉）。
- **P1-E 预算挤压**：maxContextChars=12000；6 条常驻先吃掉约 6000+ 字符（[剧本]184≈1500、[开局]向导≈1200、[名录]、两个世界观、mvu_update），单个人物条目 2500-3500 字符；两三个人物同场即触发 budget-dropped 静默丢弃。
- **P1-F 变量协议双重注入**：`[mvu_update]变量更新规则`（worldbook.ts:3802，constant）与 SYSTEM_PROMPT 内 UPDATE_RULES（prompts.ts:43-67）内容重复，同一协议写两遍。
- 检索为纯关键词 includes 扫描（loreRuntime.ts:60-77），可控但无递归深度、无计分。人物控制器关键词（名+字）设计良好。
- 体积：worldbook.ts 3800+ 行全量进 bundle；66 条禁用的人物档案本体全量携带（含 sourceContent 截断副本）。

### 链路三：提示词（Prompt）

- 模板本体（prompts.ts）质量尚可：身份/口吻/场景笔法/变量协议/禁忌齐全；模式 A/B（单次 vs 叙述器+解析器）都已接通（runTurn.ts:58/78）。
- **设置页「预设」tab 是死 UI**（App.tsx PresetItem，useState 无持久化、未接生成链路）——用户以为在配采样参数和 prompt 装配，实际全部无效；真实采样参数在 apiConfigs，真实 prompt 定制在 PromptStudio（per-save，已接通）。
- PromptStudio 的 promptOverride **整段替换** system prompt：用户改坏 UPDATE_RULES 后变量回写静默失效，无协议段保护。
- IDENTITY 固定写「玩家是一方主公」（prompts.ts:14），但开局可选武将/自定义身份——身份文案与实际身份不符。
- 状态投影（stateProjection.ts）有 1800 token 预算与容器截断（部下只显示 8 人），开局部下多时信息丢失，属可接受的已知取舍。

---

## 优化清单（按优先级）

### P0 · 正确性缺陷（先修，每个是小切片）

| # | 事项 | 位置 | 方案要点 |
|---|---|---|---|
| 1 | 开场叙事穿帮：写死「中平元年」+4 危机模板 | prompts.ts:124-154 | 按剧本年份/名称动态生成首句；危机文案与剧本挂钩 |
| 2 | 初始危机=剧本简介（塞错字段） | App.tsx:1847/1967/2072 + scenarios.ts | scenarios.ts 每剧本加 `开局危机` 字段，三条路径改读它 |
| 3 | [开局]开局向导设计文档常驻注入 | worldbook.ts:39（constant） | 改 enabled=false（保留可审查）或导入时标记 kind=system 排除注入 |
| 4 | 184 剧本条目恒注入，与其他剧本事实冲突 | worldbook.ts:14/64 | 短期：constant→false + 关键词路由；中期：LoreEntry 加剧本 ID 路由字段，selectLore 按当前剧本过滤 |
| 5 | `{{user}}` 宏 130 处未替换 | importWorldbook.mjs 或 loreRuntime 注入层 | 导入时批量替换为「你」；或 selectLore 注入时做宏替换（主角名动态） |
| 6 | 人物条目势力归属写死 184 | worldbook.ts 各控制器条目尾段 | 导入时剥离「## 势力归属」段；归属信息改由前端数据（san14Officers/剧本归属）按剧本提供 |

### P1 · 体验质量（P0 修完后做）

| # | 事项 | 位置 | 方案要点 |
|---|---|---|---|
| 7 | 开局叙事不接 LLM/世界书 | useGame.ts:854 | 开局走一次 compileMessages 生成（有 API 时），无 API 回退模板；自定义开局不再叠加矛盾模板开场 |
| 8 | 变量协议双重注入 | worldbook.ts:3802 + prompts.ts:43 | 二选一：删除 worldbook 内 mvu_update 条目（协议归 SYSTEM_PROMPT） |
| 9 | 11 剧本缺剧本/名录条目 | 源世界书 + importWorldbook.mjs | 以 scenarios.ts 简介为基础为每剧本生成背景/核心冲突条目，接 #4 的剧本路由 |
| 10 | 设置页「预设」死 UI | App.tsx PresetItem | 要么接线（映射到 apiConfigs 采样参数 + promptProfile），要么砍掉防误导 |
| 11 | 身份文案与所选身份不符 | prompts.ts:14 | IDENTITY 按 主角.身份类型 出 3 版（君主/武将/自定义） |
| 12 | 自定义开局双开场矛盾 | useGame.ts:856-858 | 有玩家开场正文时跳过模板开场，或让 LLM 衔接生成 |

### P2 · 工程健康（择机做）

| # | 事项 | 位置 | 方案要点 |
|---|---|---|---|
| 13 | worldbook.ts 3800 行进 bundle | content/generated | 禁用档案本体与 sourceContent 不入运行时 bundle；按需加载或瘦身为 JSON |
| 14 | 检索无计分/无深度 | loreRuntime.ts | 关键词命中计分（命中数/频次），常驻与非恒驻分池预算 |
| 15 | 源目录策略转向 | ST_project/源 | 源世界书不再按 ST 卡规范维护，改按独立端需求（剧本路由/宏规范/预算分级）维护，importWorldbook.mjs 为唯一管线 |

### 建议执行顺序

1 → 2 → 3 → 4 → 5 → 6（P0 六连修，每项独立验收）→ 8 → 7 → 12 → 11 → 9 → 10 → P2。
理由：#1/#2/#3 是小改大收益；#4/#5/#6 动的是导入管线，做完后世界书才具备「按剧本正确服务」的底座；#7 开局接 LLM 放在管线修好之后，否则新开局仍在消费脏数据。

---

## 切片验收记录（后续追加）

### 2026-08-25 · 路线确认 + 内容包版本升级 + Prompt 装配对齐

- **路线确认**（读齐 TavernWeave 与 independent-narrative-app 相关分册后对照）：
  - 世界书管线已达 skill「轻量路径上限」：模式过滤/扫描深度/命中计分/分池预算/Trace 齐；**分组/互斥/概率/冷却与有界递归记为明确不做**（单主角沙盘用不上，防反复纠结）。
  - 前后端交互线健康：网关超时/取消/有界重试/错误归一/多供应商/attemptId 全有，浏览器直连为主 + Node->Python 服务端增强的分层自洽，**维持不动**。
  - 发现真缺陷与两处基线偏差 -> 本轮两片。
- **切片 1 · 内容包版本升级**（skill：Host Foundation §2「内容版本与升级路径」）：
  - **缺陷**：`attachImportedWorldbook` 只在存档缺书时附加--旧版本存档的内置世界书被**永久锁死**，121 条/39 城/路由/去重全部到不了老存档。
  - 变更：`importWorldbook.mjs` 对条目身份字段（id/content/keywords/priority/路由/类型）计算 FNV 内容指纹写入 `book.version`（内容一变自动变，不靠人肉记版本号）；`loreRepository.ts` 新增 `mergeBuiltInBook`（按条目 ID 合并：新条目进入、内容修正传播、**用户 enabled 开关保留**、**书内自建条目不丢**、书级 enabled 保留）与 `syncImportedWorldbook`（同版本零成本直通）；`loadLoreProfile` 走版本同步。
  - 测试：loreRepository.test.ts 新增合并升级断言（版本取内置、开关保留、自建不丢、normalize 存取往返保版本、内置书必须带指纹）。
- **切片 2 · Prompt 装配对齐**（skill：runtime-prompt-assembly 基线顺序与预算不变量）：
  - **偏差 1**：变量协议原在 system 开头（身份之后），基线要求输出协议**末置**（离生成最近，LLM 对贴近输出的指令遵循度更高）。已改：装配顺序为 身份 -> 状态摘要 -> 世界书 -> 记忆 -> 输出协议。
  - **偏差 2**：各层预算（状态 1800t/世界书 12000 字/记忆 1400 字）独立无总闸，小上下文模型可能静默超窗。已改：`compileMessages` 新增 `contextSize` 参数派生 system 总预算（预留一半给历史与输出）；身份/状态/协议为不变量不裁，记忆按行裁、世界书按完整条目从尾部裁（选择顺序即优先序）；用户定制 profile 不追加协议（其 prompt 自带）。
  - `runTurn` 两处调用传入 `config.contextSize`。
  - 测试：prompts.test.ts 新增协议末置、身份先于状态、预算内条目保留/超预算整条裁剪/裁剪不碰协议不变量断言（预算测试用固定长度探针动态构造，不依赖对身份段长度的猜测）。
- **状态**：✅ 验收通过（typecheck/lint/test/build 全绿；生成件核验 `version: "v1.yrxj2s"`）。

### 2026-08-24 · 世界书检索计分与分池预算（P2 #14）

- **依据收据**：skill=`tavern-card-builder`（lorebook-and-prompts §2 routing / §4 prompt budget）；对应记忆切片的同构思想--priority 回答"作者觉得谁重要"，命中计分回答"此刻在谈谁"。
- **变更**（`src/engine/lore/loreRuntime.ts`，无签名变化，调用方零改动）：
  1. **命中计分**：每个关键词按出现次数累计 `matchStrength`（首次提及计 1），排序键由 `constant > priority > id` 升级为 `constant > (priority + 命中加成) > id`；加成 = min(400, (强度-1)×100)。
  2. **分池预算**：常驻条目最多占用总预算 50%（常驻池），剩余（含常驻未用完部分）全部归关键词条目--正在谈论的人物/城市不再被常驻内容挤出；超常驻池上限的条目 trace 标注「常驻池预算」裁剪原因。
  3. **Trace 透明**：选中原因携带`命中强度与加成`（如"命中：张辽、文远（强度4，加成+300）"），budget-dropped 区分常驻池/总预算两种裁剪。
- **设计边界**：加成封顶 400 = 强命中城市(500+400=900)可翻越单次提及人物(600)，但翻不过强命中人物(600+400=1000)；常驻池 50% 上限在当前常驻总量（约 3.5k 字符）下不触发裁剪，仅作病理增长保护。
- **测试**：loreRuntime.test.ts 新增两组断言（同优先级多次谈论挤掉单次提及、关键词条目获常驻池外保底）。
- **状态**：✅ 验收通过（同批回执：typecheck/lint/test/build 全绿；导入 186 源文件 -> 121 条目，[地点] 39 座）。

### 2026-08-24 · 城市第二批 24 座 + 记忆检索三维优化

- **依据收据**：primary skill=`independent-narrative-app`（runtime-memory-context-and-history §3 摘要策略/§4 检索与预算）；辅助=`tavern-card-builder`（lorebook-and-prompts 条目四分类）。
- **城市第二批（[地点] 15 -> 39 座）**：蓟/晋阳/北平/襄平/武威/安定/交趾/江州/梓潼/永安/新野/寿春/汝南/庐江/柴桑/吴郡/会稽/长沙/武陵/零陵/濮阳/北海/云南/合肥--覆盖 11 剧本势力据点（幽并凉交边城、巴蜀门户、荆南四郡、江东腹地、淮南战场）。笔法延续第一批：四段式、轨迹式时局、古称别名进 keys。至此内容层三条线齐备：**人物 65、城市 39、剧本 11**。
- **记忆检索三维优化**（对照 skill 差距审计后修复）：
  1. **新近度加权**（skill §4「时间」维度缺失）：`retrieveMemories` 候选集内按最大回合归一计算 `recencyScore`，权重 0.1（相关度降为 0.4/0.4）--只破平衡，不压倒强相关；`RetrievalHit` 增 `recencyScore` 字段。
  2. **时序呈现**（skill「排序理由」）：`compileMemoryContext` 改为**检索按相关度挑选、呈现按回合升序**，修复事件链因果颠倒（回合 50 排在回合 2 前面）。
  3. **决策感知摘要**（skill §3「保留决定」）：`summarizeTurn` 由固定前两句改为按决策信号词（斩/结盟/失守/称帝等 30+）给句子计分取前二（保持原文顺序），无信号回退前两句--叙事铺垫不再挤掉关键事件。
- **测试**：memoryEngine.test.ts 扩至 9 项（新增摘要选句/新近度破平衡/回合升序呈现）。
- **状态**：✅ 验收通过（与城市第二批、世界书检索计分同批回执：typecheck/lint/test/build 全绿）。
- **后续候选**：世界书检索计分（loreRuntime 命中数计分/分池预算）、记忆作用域（角色可见性，暂不急需）。

### 2026-08-24 · P2 #13：世界书去重瘦身（bundle 减重）

- **依据收据**：primary skill=`tavern-card-builder`（lorebook-and-prompts §4 预算四分类 + **"Deduplicate before shortening"**：先去重再缩短）。
- **变更**：`scripts/importWorldbook.mjs` 改为**两遍扫描**--第一遍收集被控制器消费的档案，第二遍生成条目时跳过；65 条人物档案本体（与控制器条目内容完全重复、恒为禁用死重，约 200KB+ 源码体积）不再进入 `worldbook.ts`/bundle。书描述与导入日志明记去重数量；权威原件仍在 `源/世界书/人物/`，随时可重导入复现（源/产物分离不破）。
- **测试合同升级**（`loreRepository.test.ts`）：旧断言"条目 ≥137 只增不减"换成结构性不变量--有效条目基线 ≥90、**character 条目必须全部是控制器**（防重复回归）、城市条目基线 ≥15、11 剧本路由完备。
- **翻车记录（顺序依赖 bug）**：首版跳过逻辑是单遍"处理到档案时查是否已消费"，但文件排序上档案在控制器之前（关羽.md < 控制器_关羽.md），轮到档案时消费集合为空，去重静默失效--被新断言"character 必须全为控制器"当场抓红。教训：把顺序无关的**备注数据**升级为顺序敏感的**控制流**时必须检查前提；两遍扫描是解耦的标准解。另一教训：结构性断言（条目构成）比数量断言强--数量 96/162 都"能跑"，构成错了立刻暴露。
- **翻车记录（关联键选错：张合/张郃）**：去重修好后断言仍红，锁定唯一孤儿 `imported.人物-张合`。根因是"张合"存在三重命名--文件名"张合"、档案正文标题"张郃"、控制器 keys"张郃,儁乂"；导入脚本按**标题**建索引、按**文件名**查找，64 人恰好一致从未暴露，张合是唯一分歧点。旧代码里后果是**静默的**（该控制器拿 EJS 源码当正文、档案照常入 bundle）。修复：索引键改为文件名基名（`控制器_X.md` ↔ `X.md` 的命名约定才是机器关联键，标题是给人看的展示层）。教训：**选关联键选机器约定，不选人类展示层**；一人不一致的数据 bug 会潜伏到第一个结构性断言出现才现形。
- **副作用（已知且接受）**：设置页世界书列表少 65 条灰色禁用重复条目（列表更干净）；用户 IndexedDB 中已保存的旧 profile 不动（不删用户数据）。
- **状态**：✅ 验收通过。`worldbook:import` 输出 162 源文件 -> **97 条目**（archives deduplicated: 65）；typecheck/lint/test/build 全绿（用户回执）。**主 chunk 2,698KB -> 2,199KB（gzip 838KB -> 660KB）**，净减约 500KB 源码体积。生成件核验：97 条 sourceFile、书描述含去重说明。
- **下一切片**：城市第二批（约 20 座，覆盖 11 剧本势力据点）。

### 2026-08-24 · 触发机制补强：扫描深度 + [地点] 城市条目（P2 #14 前置）

- **主题**：回答「脱离 ST getwi 后，关键词拉取控制如何实现」并补齐差距。
- **机制结论（设计文档化）**：ST 的控制器+getwi 在独立端**不复刻**--导入时控制器与档案合并为单一关键词条目（[importWorldbook.mjs](scripts/importWorldbook.mjs) 控制器分支），运行时由 [selectLore](src/engine/lore/loreRuntime.ts) 关键词门控。「平常关闭」的本质是不进 prompt（IndexedDB 常驻免费，注入才花预算）；人物持续在场由状态层承载，世界书只管知识。递归触发（条目正文再触发条目）为刻意不做的安全边界。
- **扫描深度（对齐 ST Scan Depth）**：
  - 变更：`src/engine/lore/loreRuntime.ts` 新增 `DEFAULT_SCAN_DEPTH = 10` 与 `SelectLoreParams.scanDepth`，`scanText` 只扫最近 N 条消息+本次输入；旧提及过期不再触发（修复"提过一次关羽就永久注入 3000 字档案"的预算泄漏）。
  - 测试：`loreRuntime.test.ts` 新增两条断言（窗口外旧提及 not-matched / 窗口内新提及触发）。
- **[地点] 15 城条目**（源目录 [地点] 0 -> 15）：
  - 导入规则：`importWorldbook.mjs` TOP_RULES 新增 `[地点]` -> `{ constant: false, kind: 'location', priority: 500 }`（低于人物 600，预算紧张先保人物）。
  - 条目：洛阳/长安/许昌/邺城/成都/建业/襄阳/江陵/南皮/下邳/宛城/陈留/汉中/平原/天水，四段式（地理/战略价值/经济与风物/时局轨迹），每条 250-350 字（城市是背景板，体积权重低于人物）。
  - **关键手法：时局轨迹式表述**--不写「当前是都城」（跨剧本会错），写历史弧线（"190 年董卓焚掠后残破，曹魏定都后渐复"），模型结合状态投影的当前年份自行判断现况。这是关键词条目处理时变事实的标准解。
  - 关键词含古称别名（建业/建邺/秣陵/金陵、宛/南阳等）。
- **验收证据**：`worldbook:import` 147 -> 162 条；生成件核验 15 条 `[地点]` sourceFile、洛阳条目 keywords=[洛阳,雒阳,京洛]/kind=location/priority=500/injectionTarget=narrative；typecheck/lint/test/build 全绿（用户回执）。
- **下一切片候选**：城市条目第二批（约 20 座）或 P2 #13 worldbook.ts 瘦身（3800+ 行进 bundle，条目越多越疼）。

### 2026-08-24 · P1 #11+#9+#10：身份分版、十一剧本条目、死 UI 清除（P1 闭环）

- **依据收据**：primary skill=`tavern-card-builder`（card-writing §1 身份锚点/§4 prompt economy）；辅助 skill=`independent-narrative-app`（rp-worldbook-authoring 条目意图 + 铁律 10 验证诚实）。
- **#11 身份文案分版**：
  - `src/content/prompts.ts`：IDENTITY 拆三层--世界层（稳定）+ 玩家身份层（君主/武将/自定义三版，新增 `compileIdentityPrompt` 运行时按 `state.主角.身份类型` 装配，未识别类型回退自定义版）+ 行为规则层（稳定）。`SYSTEM_PROMPT`/`NARRATIVE_PROMPT` 保留为提示词编译台的展示基线（君主版）。
  - `src/storage/promptRepository.ts`：`PromptProfile` 新增 `customized` 标志；未定制（无记录）返回动态默认，已保存记录（含旧档无此字段的）一律视为用户定制、整段覆盖。
  - `src/ui/hooks/useGame.ts`：`promptProfile?.customized` 为 false 时向 runTurn 传 undefined，走动态装配。
  - 教学注：身份段是「事实投影」--身份类型是 state 里的既定事实，system prompt 不应写死君主视角；与 P0 #4 剧本路由同一设计模式（数据带条件，运行时按事实装配）。
- **#9 十一个剧本条目**：
  - 新增 10 个源文件 `源/世界书/[剧本]190讨董联盟.md` … `[剧本]238辽东征伐.md`（时间/背景/势力格局表/核心冲突四段式）。按 prompt economy 刻意不放 184 条目中的「开局指引」段（作者文档，非每回合所需）。写作期间因平台故障无法直接写源目录，先暂存 `.worldbook-staging/` 再由用户移入。
  - 重跑 `worldbook:import`：147 条目（+10）；生成件核验 12 处 `scenarioId`（11 剧本条目 + 184 名录）。
  - `src/storage/loreRepository.test.ts`：原断言硬编码 137 条（脆弱测试，内容合法增长即误报），改为不变量断言--条目 ≥137 且 11 个剧本 ID 必须都有 scenarioId 路由条目（更强）。
- **#10 设置页「预设」死 UI**：
  - 原 tab 的预设选择器/采样参数/Prompt 装配列表全部未接线（新建/复制/删除按钮是空 onClick），且与 apiConfigs（真实采样参数）、PromptStudio（真实 Prompt 配置）职责重复，误导用户以为在生效配置。已替换为诚实指引面板（采样参数 -> API配置 tab 一键跳转；Prompt 装配 -> 周目中枢·提示词，并说明未定制时按身份动态装配），死代码全删（PresetItem/PresetPrompt 类型、presets state、updatePresetField/togglePrompt）。`settings.selection.activePresetId` 在 settingsRepository schema 中暂留（无消费者，后续清理切片处理）。
- **验收证据**：`npm run worldbook:import`（147 条）+ `npm run typecheck`/`lint`/`test`/`build` 全绿（用户执行回执 pass；测试含 prompts.test.ts 身份分版 7 项断言、loreRepository 11 剧本路由断言）。
- **并发协作记录**：本轮期间另一会话在 GameScreenReset 上并行加建人物面板（peopleViewModel），本方此前的消息接线与输出契约渲染被保留并扩展；`run-core-tests.mjs` 亦被并发注册 peopleViewModel.test.ts。双方改动无冲突。
- **战役状态**：P0 六项 + P1 六项（#7/#9/#10/#11/#12，#8 误判移除）全部闭环。剩余：浏览器真机验收（开局链三路径、世界书按剧本注入、游玩页消息流与人物面板）、P2 三项（bundle 瘦身、检索计分、源目录策略文档化）。
- **下一切片建议**：浏览器真机验收清单化（开局三路径 + 非 184 剧本世界书注入验证），或 P2 #13 worldbook.ts 瘦身。

### 2026-08-24 · P1 #12+#7：开局双协议（skill 方法论主导）

- **依据收据**：primary skill=`tavern-card-builder`（authoring 方法论：opening-strategies §1/§2 + card-writing §2）；辅助 skill=`independent-narrative-app`（rp-opening-story-and-endings 开局六要素 + 铁律 0 轻量确认门/铁律 10 验证诚实）。
- **skill 合同（内容层设计先于实现）**：
  - 君主线/武将线 = **fixed greeting** 协议：确定性初始化 + 固定模板开场（skill 确认此路径合法，不强制接 LLM）；模板按 RP 开局分册补齐六要素--新增「身在{所在地域}」与行动钩子结尾。
  - 自定义线 = **dynamic setup** 协议：修复违反 skill §2 第 4-5 步的缺陷（旧实现伪造 assistant 模板开场，未走生成链）。现改为：冻结后存档只带一条 canonical user 消息（玩家开场正文），由 `pendingOpeningRef` + effect 延迟送入 `send()` 正常生成链--世界书检索、状态投影、变量回写、undo、对账恢复、错误语义全部继承既有回合协议；无可用模型时降级为旧模板开场（离线可玩，非静默：send 错误链路可见）。
- **游玩页最小可用接线**：发现 GameScreenReset 已被另一会话更新为「岁月史录」设计骨架（立绘侧栏/主义徽章/军令令牌/NarrativeBlock 渲染契约/未接线输入框），本切片保留该设计仅做接线：消息流经 `parseNarrativeSegments` 按输出契约分块渲染（旁白段落/带头像对白气泡/流式光标），输入框接 `game.send`（Enter 发送、Shift+Enter 换行、生成中停止按钮、错误条、自动滚底）。视图层不做文本猜测，kind 全部来自引擎解析器。
- **变更文件**：`src/ui/hooks/useGame.ts`（pendingOpeningRef + 开局分支 + 延迟送链 effect）、`src/content/prompts.ts`（模板六要素）、`src/ui/screens/GameScreenReset.tsx`（消息渲染与输入接线）、`src/app/App.tsx`（GameScreen props 透传）、`src/content/prompts.test.ts`（新增）、`scripts/run-core-tests.mjs`（注册新测试）。
- **验收证据**：`npm run typecheck` / `lint`（0 错误）/ `npm test`（新增 prompts.test.ts 7 项断言：非 184 无「中平元年」、开头随剧本动态、地点织入、危机织入、行动钩子、旧档「黄巾围城」兼容、标题缺失兜底）/ `npm run build`（2.93s，仅既有大分包警告）。
- **待补**：浏览器真机验收（自定义开局 + API 配置下 LLM 开场生成、流式显示、停止/重试）尚未执行；命令通道恢复后补做。
- **下一切片**：P1 #11（IDENTITY 身份文案按身份类型分版，与开局链同域）→ #9（11 剧本世界书条目）→ #10（设置页「预设」死 UI）。

### 2026-08-24 · P0 六连修（清单 #1-#6）验收通过

- **变更**：
  - `src/content/scenarios.ts`：`Scenario` 新增 `开局危机` 字段，11 个剧本各配一段剧本特有危机文案。
  - `src/app/App.tsx`：三条开局路径（君主/武将/自定义）`初始危机` 从误用 `scenario.简介` 改为 `scenario.开局危机`。
  - `src/content/prompts.ts`：`buildOpeningNarrative` 开头从写死「中平元年」改为「时维${年份}年${月份}月，${剧本名}」；危机段直接织入剧本特有文案（旧存档 4 类通用危机文案保留兼容，fallback 由「黄巾围城」改为危机原文）。
  - `scripts/importWorldbook.mjs`：`[开局]向导`默认禁用；`[剧本]`/`[名录]`按文件名年份写 `scenarioId`（识别失败则禁用防误注入）；全部条目 `{{user}}`->`你`；控制器条目「势力归属(184/2)」段替换为按剧本判定指引（中途修复一处正则 bug：`^## 势力归属` 缺 `m` 标志永远不匹配，改为按 `(?=^## )` 分段替换）。
  - `src/engine/lore/loreRuntime.ts`：`LoreEntry` 新增 `scenarioId`，`selectLore` 增加剧本路由过滤（宁缺勿错：调用方未提供剧本 ID 时不注入带路由的条目），trace 记录过滤原因。
  - `src/ui/hooks/useGame.ts:333`、`src/engine/agent/advisorContextBroker.ts:143`：叙事与军师检索均传入 `state.基础信息.剧本ID`。
  - `src/storage/loreRepository.ts`：normalizeEntry 保留 `scenarioId`（防 IndexedDB 存取丢失）。
- **验收证据**：
  - `npm run worldbook:import`：137 源文件 -> 137 条目（65 控制器/65 档案）。生成件核验：`[开局]向导` enabled=false；`[剧本]`/`[名录]` 带 `scenarioId:"184"`；正文 `{{user}}` 零残留（剩余 66 处为 description 与 safetyNotes 溯源说明）；65 个控制器条目归属段已替换。
  - `npm run typecheck` / `npm run lint`（0 警告 0 错误）/ `npm test`（loreRuntime、advisorContextBroker、runTurn「Lore 进入模型且返回 Trace」等全部通过）/ `npm run build`（3.15s，仅既有大分包警告）。
  - 翻车记录：初版两处把 `基础信息` 误写为 `基本信息` 导致 typecheck 失败；教训--schema 中文容器名相近，改完先 grep 字段名核对。
- **修正早前误判**：[mvu_update] 条目带 `injectionTarget:'writeback'` 且叙事链只以 `target:'narrative'` 检索，实际从不注入叙事 prompt--清单 #8「变量协议双重注入」不成立，从 P1 移除。
- **待补**：浏览器真机验收（开局向导三路径的开场文案、非 184 剧本世界书注入）在命令通道恢复后补做；自动化门禁已覆盖逻辑层。
- **下一切片**：P1 按清单顺序 #7（开局叙事接 LLM+世界书）起，或先做 #12（自定义开局双开场矛盾，与 #7 同属开局链）。

（待填：每项完成后在此登记——开工三格、变更、验收证据、教训）
