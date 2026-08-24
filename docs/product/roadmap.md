# 开发日志：整体逻辑与目标（Day7+ 蓝图）

> 本文件是 sgk-rpg 从 demo 走向完整游戏的**开发日志与路线图**。PROGRESS.md 记历史，本文件记逻辑与目标。
> 依据：用户 8 点方向 + C6 架构指南 + MoRanJiangHu/chronicles-of-chaos 参考架构 + 现有数据（scenario184/characters）。
> 2026-08-05 初版。随开发推进持续修订。

---

## 一、愿景：从对话 demo 到类三国志完整游戏

当前（Day1-6）：创角 -> 流式对话 -> 变量更新的**单链路 demo**已通（真机验 Gemini 3.1 Pro 正文+变量 patch 工作）。

目标：逐步长成**类三国志14 的开放世界经营+RPG**：
- 开机有主菜单/剧本选择/创角向导
- 游戏中有主对话窗 + 个人信息 + 阵营 + 人物名册 + 地图
- 对话有气泡+头像，地图可点击交互，战斗/经济有数值引擎
- 固定 NPC 有立绘、有完整档案
- LLM 负责叙事，脚本负责铁计算，两者状态同步

---

## 二、用户 8 点方向解读与扩展

### 点1：UI 从初步框架到完整游戏界面
**目标**：开机主菜单 -> 剧本选择 -> 创角 -> 进游戏。君主/武将/自定义三种身份进入后界面有差异（君主看势力经营，武将看服役势力，自定义看在野）。
**架构决策**：
- 借鉴 MoRanJiangHu：**三栏布局 + Modal 功能页**。左栏状态摘要，中央对话，右栏功能入口按钮；点按钮开 Modal（人物/阵营/地图/任务/背包等），React.lazy 懒加载 + 空闲预热。
- 顶层导航从当前 3 Tab（开局/游戏/设置）扩展为：**主菜单（开机）-> 游戏（三栏）-> 设置**。剧本选择融入开局向导。
- 留余地：每个 Modal 是独立组件，新增功能页不动主布局。

### 点2：额外模型解析的 API 配置窗口
**目标**：模式B 的 stateWriteback 任务要能单独配 API（可能用不同模型/供应商）。
**架构决策**：
- 当前 taskRouter 已支持 9 路任务配置，SettingsScreen 有 TaskRouterTable。补：stateWriteback 行的配置选择要**醒目可独立**，可单独测试连接。
- 在 SettingsScreen 的 useWriteback toggle 区块旁，加"解析器配置"快捷入口，能直接为 stateWriteback 选一个 ApiConfig 并测试。

### 点3：游戏 UI 逻辑（主对话/个人信息/阵营/人物窗口）
**目标**：
- 主对话窗口（中央，流式）
- 个人信息窗口（主角详情，左栏或 Modal）
- 阵营信息窗口（势力详情：领袖/武将/属地/仓储）
- 人物窗口：已入场人物名册（在场/离场，AI 变量控制），点击进详情页（基本信息/肖像/属性/物件/装备/战法/阵型/特定关系）
**架构决策**：
- 借鉴 MoRanJiangHu：NPC 列表排序权重（主要角色 > 在场 > 离场），`是否在场: boolean` 字段控制。
- 人物详情页 Tab：基本信息 / 肖像立绘 / 属性五维 / 战法 / 阵型 / 特定关系 / 评价。数据来自 characters.json + 运行时 state.人际。
- 在场/离场由 state 控制：`人际.部下[名]` 存在=在场部下，`人际.关系网[名].招募状态`='在野'=离场但已知，未在任一容器=未入场。

### 点4：导航列 + 下属页面逻辑清晰
**目标**：顶层导航（对话/人物/阵营/地图/任务...）与下属页面（人物名册 -> 人物详情 -> 某 tab）不能乱。
**架构决策**：**页面树**（借鉴 MoRanJiangHu 的 view + Modal 模式）：
```
游戏主界面（三栏）
├ 左栏：主角状态摘要（常驻）
├ 中央：主对话窗（常驻）
└ 右栏：功能入口按钮列
   ├── 对话（聚焦中央，默认）
   ├── 人物 -> 人物名册 Modal
   │   └ 点击某人 -> 人物详情 Modal（Tab：基本/肖像/属性/战法/阵型/关系）
   ├── 阵营 -> 阵营详情 Modal
   ├── 地图 -> 地图 Modal（全屏）
   ├── 任务 -> 任务列表 Modal
   └ 设置 -> 设置页
```
- 同时只开一个主 Modal（或允许地图+名册并存）。Modal 内可二级跳转（名册->详情）。
- 导航状态用一个 `activePanel` state 管理，不散落。

### 点5：地图与地图交互（最大大头）
**目标**：地图上点击城 -> 弹出信息 -> 可交互玩法 -> 链接 LLM 或独立算法。结合 san14 数值逻辑。
**架构决策**：
- 借鉴 MoRanJiangHu：**SVG 矢量地图 + 层级地点树**。三国志14 风格的州郡地图，城池用多边形/圆点，道路用路径。
- 地图数据：scenario184.json 已有武将->都市归属。补一个**城池坐标数据**（州->郡->城，含坐标/类型/归属）。
- 交互分层（对应 C6 §8.3 三层）：
  - **确定性层**（脚本）：点击城 -> 显示城信息（归属/商业/农业/驻军/在野武将）-> 可执行动作（征兵/开发/出征）。这些走 sim_core 或独立计算，**不调 LLM**，直接改 state。
  - **叙事层**（LLM）：在城内遇到事件/人物/对话 -> 触发对话 -> LLM 叙事。
  - **结合点**：地图动作（出征）结算后 state 变化 -> 下次对话时 Prompt 编译读到新 state -> LLM 不会回复旧状态。
- 地图 Modal 全屏，支持缩放/平移，点击城池弹出侧面板（信息+动作按钮）。

### 点6：对话窗口美化（气泡+头像+正则预设）
**目标**：LLM 正文对白部分用气泡包裹，左/右有头像（主角/NPC），像 ST。
**架构决策**（综合 chronicles-of-chaos + MoRanJiangHu）：
- **解析-渲染分离**（chronicles 核心模式）：新建 `narrativeSegments.ts` 解析器，把 LLM 正文解析成 `NarrativeSegment[]`（`narration | dialogue | judgement` 三种类型），视图层只管渲染。**好处**：解析逻辑可独立单测，新增 segment 类型不动视图。
- **多渲染器分派**：
  - `narration` 旁白：无头像，全宽段落，说书人/史官口吻
  - `dialogue` 对白：头像 + 名字 + 气泡，主角右侧/NPC 左侧
  - `judgement` 判定卡：`[[判定:id]]` 标记提取，渲染为可折叠 details（数值变化拆解）
  - 系统信息：变量应用反馈，小字
- **正则说话人识别**（4 种模式，chronicles 验证可用）：
  1. 冒号说话人：`^(\p{Han}{1,8})[：:]\s*(.+)$`（1-8 字中文名 + 冒号 + 对白）
  2. 括号说话人：`^【(.+?)】(.+)$`（【NPC名】对白内容）
  3. 独立括号标签：`^【(.+?)】\s*$`（单独一行的标签，后续行归入该说话人）
  4. 内联引号：`["「].+?["」]`，通过上下文 cue 词（道/说道/问/喝道/笑道）推断说话人
  - 旁白识别：说话人 ∈ {旁白/叙述/叙事/Narrator} 归入 narration
- **判定卡语义插入**（chronicles 亮点）：不是按标记位置死插，而是用关键词评分算法找正文最佳插入行（如战斗结果卡插到战斗描写附近）——值得借鉴的"LLM 输出后处理"模式。
- 头像：主角用创角设定/立绘，NPC 按 ID 从图床取（见点7）。多级回退：立绘 -> 默认头像 -> 首字占位（chronicles 取名字首字，MoRanJiangHu 多级回退链）。
- 流式时实时分派：边收边解析（当前累积文本重新跑 segment 解析），渲染旁白/对白。注意流式未结束时末段可能不完整，渲染时容错。
- 正则规则放 `content/dialogueRules.ts` 配置文件，可调（不硬编码在解析器里，方便用户自定义格式）。

### 点7：立绘系统
**目标**：人物窗口肖像页显示立绘，固定 NPC 的 ID 固定链接图床。
**架构决策**：
- NPC ID = characters.json 的 key（如 "曹操"）。立绘 URL 规约：`{图床基址}/{NPC_ID}.png`。
- 主角选历史人物（如曹操）-> 主角基本信息绑定曹操 ID -> 主角立绘用曹操图。
- 主角选自定义 -> 无固定立绘（用默认或上传）。
- 人物详情肖像 Tab：显示立绘图 + 档案信息。
- 图床基址放配置（用户可改）。立绘加载失败回退默认头像。

### 点8：数值/公式分工（脚本 vs LLM）
**目标**：铁计算用脚本（地图交互/战斗/经济），叙事用 LLM，两者状态同步。
**架构决策**（C6 §8.3 三层规则）：
- **确定性层**（脚本，不调 LLM）：
  - 战斗结算（sim_core.calcCombatPower + resolveCombat）
  - 经济结算（sim_core.autoTick 钱粮季节）
  - 征兵/开发/登用概率（sim_core.recruit/develop/calcHire）
  - 地图动作的直接数值变化
  - 这些走 **SimEvent -> sim_core.processEvent -> 状态合并**（demo 阶段暂缓，独立游戏阶段实装）
- **生成约束层**（Prompt）：本回合必须表现/避免的内容（如"主角刚攻下城，需体现胜利"）。
- **叙事层**（LLM）：在边界内自由生成正文 + JSONPatch 变量更新。
- **状态同步铁律**（用户点8核心）：脚本改了 state -> state 落盘 -> 下次 runTurn 的 compileStateSummary 读新 state -> LLM 看到的是最新状态。runTurn 是纯函数，每次调用读传入的 state，所以脚本改完 state 再调 runTurn 就同步了。
- **当前 demo**：LLM 直接 JSONPatch 处理所有变化（含战斗结果），sim_core 集成留独立游戏阶段。地图交互的脚本计算先做简单版（动作直接改数值），sim_core 严谨公式后续接入。

---

## 三、架构总览（C6 内容域/引擎域分离）

```
sgk-rpg/src/
├── content/          内容域（作品是什么）
│   ├── prompts.ts        系统提示词（双模式）
│   ├── characters.json   武将档案（1104人，五维/战法/阵型/个性）
│   ├── scenario184.json  剧本归属（武将->都市/势力/状态）
│   ├── scenarios/        剧本元数据（名称/简介/势力列表）-- 待建
│   ├── map/              城池坐标/道路数据 -- 待建
│   └── portraits/        立绘 URL 映射 -- 待建
├── engine/           引擎域（怎么运行）
│   ├── state/            schema/patch/initialState
│   ├── llm/              gateway/adapter/router/types
│   ├── turn/             runTurn/separateContent
│   └── sim/              sim_core（数值引擎，独立游戏阶段接入）
├── ui/               表现层
│   ├── screens/          主菜单/游戏/设置
│   ├── panels/           功能 Modal（人物/阵营/地图/任务）-- 待建
│   ├── components/       StatusBar/Radar/对话气泡渲染器 -- 扩展
│   └── hooks/            useGame（门面）+ 子 hook
├── storage/          IndexedDB
└── lib/              selfTest
```

**分层铁律**（C6 §3/§11）：UI 只通过 selector 读 state，通过 PlayerCommand 改 state，不直接写数据库。

---

## 四、PlayerCommand 扩展（C6 §11.2）

当前：`send-text` + `system(stop/retry)`。
扩展为：
```ts
export type PlayerCommand =
  | { type: 'send-text'; text: string }
  | { type: 'choose-option'; optionId: string }
  | { type: 'use-item'; itemId: string; targetId?: string }
  | { type: 'travel'; locationId: string }        // 地图出行
  | { type: 'map-action'; action: string; city: string; payload?: unknown }  // 征兵/开发/出征
  | { type: 'system'; action: 'stop' | 'retry' | 'continue' | 'checkpoint' };
```
所有动作经同一链路（C6 §5），避免按钮玩法与文字输入两套状态。地图动作（map-action）走脚本结算，不调 LLM；travel/send-text 调 LLM。

---

## 五、路线图（阶段划分）

### 阶段 A：导航与页面骨架（Day7-8）
- 主菜单屏（开机）：开始游戏/继续/设置
- 剧本选择：从 scenario184 读剧本列表，选剧本->创角
- 游戏主界面三栏化：左状态/中对话/右功能按钮
- activePanel 导航状态管理
- PlayerCommand 扩展（travel/map-action）

### 阶段 B：人物系统（Day9-10）
- 人物名册 Modal：在场/离场分组，排序
- 人物详情 Modal：7 Tab（基本/肖像/属性/战法/阵型/关系/评价）
- 立绘显示：图床 URL 规约 + 回退
- 主角 = 历史 NPC 时的 ID 绑定

### 阶段 C：对话美化（Day11）
- 多渲染器：旁白/对白/系统信息分派
- 对话气泡：左右分栏 + 头像
- 正则预设：提取对白段包裹气泡
- 流式实时分派

### 阶段 D：地图交互（Day12-14，大头）
- 城池坐标数据 + SVG 地图组件
- 点击城 -> 信息面板（归属/数值/武将）
- 地图动作（征兵/开发/出征）-> 脚本结算 -> state 更新
- 地图动作结果反馈 UI
- 与对话的状态同步验证

### 阶段 E：阵营与经营（Day15-16）
- 阵营详情 Modal
- 内政开发界面
- 任务系统
- 经济/季节结算 UI

### 阶段 F：数值引擎接入（Day17+，独立游戏阶段）
- sim_core adapter（GameState <-> sim_state）
- SimEvent 提取 -> processEvent -> 状态合并
- 战斗严谨公式
- 登用/叛逃概率

### 阶段 G：打磨与打包（Day18+）
- UI 视觉打磨（三国志14 风格深化）
- 移动端适配
- 打包发布

---

## 六、关键约束（来自 CLAUDE.md / 翻车教训）
1. 不交付空壳：每个组件带真实内容/数据
2. 留余地：架构可扩展，demo 后修改不全盘重构
3. 做完带证据：跑起来看结果/过测试
4. 没写进文件等于没发生：决策落本文件 + PROGRESS.md
5. UI 贴三国志14 风格（羊皮纸/金描边/宋体）
6. 安全渲染：LLM 回复不可信，白名单清洗（C6 §11.3）
