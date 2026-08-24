# ST 层审计与独立端映射

**审计日期**：2026-08-19  
**范围**：`E:\ST_project\源`、`参考卡\_sandbox`、`sgk-rpg/src` 与当前 dev 入口  
**流程依据**：TavernWeave `tavern-card-builder` 路由（A0、A2、A3、A4、A6、B1、C10）与 `independent-narrative-app` 运行时/质量分册。  
**证据等级**：源码/单测/构建为静态或本地证据；浏览器只证明界面可打开，不证明真实 SillyTavern 宿主兼容。

## 1. 基线结论

当前项目已经是可运行的独立 React + TypeScript + Vite + Node 应用，不是空壳：

- dev 页面可访问：`http://127.0.0.1:5173/`；入口显示新局、读档、系统设置和退出。
- Node API/Embedding 服务运行在 `http://127.0.0.1:8787/`。
- `npm run test -- --run`、`npm run lint`、`npm run typecheck`、`npm run build` 均通过。
- 生产构建仅有既有大 chunk 警告（地图约 941 kB、军师页约 867 kB），不影响本轮功能验收。

当前工作区存在用户已有 dirty changes，本轮没有回退或覆盖这些改动。

## 2. ST 资产事实

项目根目录已有可审计的 ST 资产源：

- `源/产物/完整卡.json`、`源/产物/测试卡_控制器.json`、`源/产物/测试卡_sim.json`。
- `源/世界书/`：剧本、开局、名录、世界观、`mvu_update` 和人物/控制器条目。
- `源/regex/regex_scripts.json`：UpdateVariable/SimEvent 提示词裁剪、状态栏占位、Analysis 展示规则。
- `参考卡/_sandbox/*/decoded/card.json` 与组件目录：包含 `worldbook_full.json`、`regex_scripts_full.json`、`tavern_helper_full.json`、`manifest.json` 等拆解证据。

这些资产证明“ST 卡侧有来源”，但不等于 `sgk-rpg` 已经可以被 SillyTavern 导入运行。当前 `sgk-rpg` 没有以 V2/V3 卡 JSON/PNG 作为运行时入口，也没有真实 ST 宿主验收记录。

## 3. 能力矩阵

| 领域 | 当前独立端 | ST 层缺口/风险 | 独立端落地方式 |
|---|---|---|---|
| 卡格式与依赖 | 有源卡与组件沙箱，但未建立导入清单 | 未形成 V2/V3 顶层/data、`character_book`、extensions、宿主依赖的机器报告 | 增加 Card Import Adapter，保留未知字段，输出 compatibility report；不把 ST 运行时对象带入 React |
| 世界书 | `LoreProfile`、多本书、启用/导入/导出、常驻/关键词 any/all、优先级、内容模式、注入目标和逐条 Trace 已实现 | 尚未完整保留 ST `keys`、`secondary_keys`、`comment`、`insertion_order`、`position`、`selective`、`use_regex`、extensions；未实现递归/概率/条件脚本/向量 Lore | 扩展内部 `LoreEntry` 为兼容字段，写 ST JSON round-trip 适配器；保留未知字段；先做确定性选择与 Trace，再决定高级召回 |
| Prompt/预设 | `compileMessages`、模式 A/B、正文/变量解析分离、历史预算、Prompt Studio 已实现 | 没有 ST preset `prompt_order`、marker、depth、宏和导入/导出版本报告 | 建立 Prompt Assembly Contract 与 ST preset adapter；未知宏隔离为 warning，不能静默执行 |
| MVU/变量 | Zod `Schema`、LLM/脚本写权限、JSONPatch 原子回滚、状态投影、公式与 Kernel 已实现 | 不是已验证的 ST `registerMvuSchema`/Tavern Helper 注册；不能声称 same-floor 兼容 | 保持独立 Schema 为权威；另做 ST MVU export/import 与字段生命周期报告，禁止 LLM 写确定性公式字段 |
| Regex | 有独立 `narrativeSegments` 和 `separateContent` 解析；源资产有 regex 脚本 | 未实现 ST placement、depth、markdownOnly/promptOnly、流式/终态顺序和宏替换的完整兼容层 | 建立 framework-neutral Regex Pipeline：输入阶段、目标、深度、启用态、顺序、失败回滚和 deterministic fixtures |
| Tavern Helper | 源卡组件中有脚本证据 | 独立端不能调用 `window.tavern_helper`；没有真实宿主 capability probe | 将脚本职责拆为 React command、Node adapter 或惰性导入；不执行不可信脚本；ST 端另列 host_required |
| 开局 | 自定义开局 4 步 draft、debounce 保存、预览、真实独立 history 注入已实现 | 不是 ST `first_mes`/`alternate_greetings`/正常用户消息链；未验证 ST 群聊/Swipe 行为 | 提供 `first_mes`/alternate 导入映射；独立端保留 draft UUID、preview 不写正式状态、submit 后一次性建档 |
| 记忆/RAG | IndexedDB 记忆、摘要、确定性本地向量、远程 Embedding、混合检索、周目隔离、Agentic 路由已实现 | 不是 ST World Info 的替代；向量索引是应用派生物，不能冒充正式事实；远程服务浏览器验收仍受环境限制 | Memory 只消费 committed facts；索引可重建；Node gateway 负责密钥与 embedding，失败回退本地向量 |
| 保存/恢复 | revision/CAS、command receipt、SHA-256、迁移预演、IndexedDB 原子事务已实现 | 尚无真实断电/移动端崩溃演练；不能把浏览器写入称为断电级 durable | 按证据称 `write-ack`/`atomic-readback`；补充备份轮换、结果未知对账和启动恢复演练 |
| 真实验收 | 本地浏览器已证明入口可打开；核心单测/E2E/真实模型 CLI 有证据 | 没有真实 SillyTavern host acceptance；Codex 内置浏览器阻断本地 `/api` 页面请求 | 用 Chrome/Edge 或真实 ST 宿主补做导入、开局、Regex、MVU、世界书、保存重开验收；报告分层证据 |

## 4. 已发现的优先级

### P0：兼容边界与来源报告

1. 写 `card-import` 只读适配器：识别 V2/V3、能力 flags、`character_book`、regex、Tavern Helper、remote/host 依赖。
2. 输出 `compatibility-report.json/md`，区分 `embedded_required`、`host_required`、`remote_runtime`、`optional`、`development_only`。
3. 对导入内容保留未知字段和原始来源，不把推断当检测结果。

### P1：世界书与 Prompt 的 ST 子集

1. 为 `LoreEntry` 增加可选兼容字段：`keys`、`secondaryKeys`、`comment`、`insertionOrder`、`position`、`selective`、`useRegex`、`extensions`。
2. 先实现关键词/二级关键词、常驻、顺序、位置、预算和 Trace 的确定性子集；递归、概率、条件脚本、向量 Lore 明确列为未实现。
3. Prompt Studio 增加 ST preset 导入预览、宏未知项列表和 assembly trace；不直接把 preset 全文复制进每个卡条目。

### P1：Regex 兼容管线

实现独立的 source/display/prompt 三阶段转换器，支持 enabled、顺序、depth、markdownOnly/promptOnly、流式与终态夹具。Regex 只能改变展示或模型输入，不能直接成为正式状态写入口。

### P2：开局与发布验收

将 `first_mes`、`alternate_greetings` 与独立 4 步向导建立双向映射；增加“预览不写状态、提交后重开恢复”的浏览器回归。真实 ST 宿主验收前不宣称卡兼容闭环。

## 5. 明确不在本轮做的事

- 不重写现有状态 Schema、Commit Kernel、Agent 核心玩法。
- 不把 `源/产物/完整卡.json` 直接复制进独立端作为运行时数据库。
- 不安装或修改全局 Host Front Door（`C:\Users\马佳宇\.codex\AGENTS.md` 仍保持未写入）。
- 不把 Codex 内置浏览器的本地 API 阻断绕过为安全策略变更。

## 6. 下一切片开工三格

- **目标**：实现只读 Card Import Adapter + compatibility report，先覆盖 V2/V3、Worldbook、Regex、Tavern Helper 和 MVU 证据。
- **红线**：导入不执行卡内脚本、不覆盖现有 Lore/State、不丢未知字段；没有真实 ST 证据的能力标记为 inferred/unverified。
- **验收**：用 `源/产物/完整卡.json` 与 `_sandbox/decoded/card.json` 生成报告；报告能列出字段来源、依赖分类、缺口和独立端映射；核心测试、lint、typecheck、build 继续通过。
