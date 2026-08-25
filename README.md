# Edict Of The Realm

> 一个用 Agent 工程驯服 LLM 的三国叙事沙盘：大模型负责讲故事，确定性引擎负责算账，每一次状态变更都走「模型提案 -> 玩家确认 -> 原子提交」的受控链路。在浏览器里经营势力、推进剧情，你的存档永远只属于你。

[在线游玩](https://mjy20021206.github.io/edict-of-the-realm/) · [查看源码](https://github.com/mjy20021206/edict-of-the-realm) · [当前版本 v1.0.2](https://github.com/mjy20021206/edict-of-the-realm/tree/v1.0.2)

无需安装。正式存档、世界书、提示词配置与记忆都保留在玩家自己的浏览器中；没有账号系统，也不会把玩家存档上传到本项目服务器。

## 项目概览

`Edict Of The Realm` 将三层体验放在同一套独立 Web 应用中：

- **策略层**：以旬为单位结算钱粮、城池、势力、军队和角色状态；每次行动都有明确的状态变更与回执。
- **叙事层**：玩家通过对话推进事件，世界书、提示词、变量与长期记忆共同约束剧情，不依赖 SillyTavern 运行时。
- **军师助手**：以悬浮球与游戏内手机呈现。它只能提出结构化建议，任何会改变正式状态的动作都需要玩家确认。

当前 v1.0.2 已提供可游玩的开局、存档、叙事与系统工作台。世界书具备完整检索链路（关键词门控、扫描深度、剧本路由、命中计分、分池预算）与 121 条内置条目（65 人物 / 39 城市 / 11 剧本），内容更新会按版本指纹自动合并进老存档；叙事流支持流式生成、对白分块渲染与记忆四维召回。战略地图与沙盘仍处于 3D 六边形网格重构阶段，前端入口会明确标记为未开放。

## 核心能力

| 模块 | 当前能力 |
| --- | --- |
| 开局与人物 | 君主、武将与自定义角色开局；SAN14 资料的属性、个性、战法与头像/立绘映射。 |
| 回合与状态 | 确定性的钱粮、城市、军队与回合结算；命令、状态修补与结算回执可追溯。 |
| 叙事工作台 | 提示词、变量、世界书和记忆都有独立编辑入口，并与游玩界面共享同一份存档状态。 |
| 存档 | 基于 IndexedDB 的本地存档、版本修订与回档保护；换浏览器或清理站点数据前需要自行备份。 |
| 记忆与检索 | 即时记忆由本地索引保障可用；已确认的摘要可异步同步到 Chroma 派生索引，并带有 outbox、重试、水位与修复机制。 |
| 军师助手 | LangGraph 编排、LangChain/Zod 工具边界、可检索 SAN14 静态资料，以及“建议后确认”的状态提交方式。 |
| 部署 | GitHub Actions 完成构建、测试与静态资源检查；GitHub Pages 提供可直接游玩的浏览器版本。 |

## 直接游玩

打开 [线上版本](https://mjy20021206.github.io/edict-of-the-realm/) 即可进入主菜单。

首次进入可以新开一局，也可以在同一浏览器中继续本地存档。模型接口并非游玩的前置条件：不开启模型时，开局、状态、存档和各编辑器仍可使用；接入模型后才会生成新的叙事内容或军师回答。

> 提示：静态网页无法安全托管项目方模型密钥。公开版要求玩家自行在本地配置兼容接口；项目的 Node/FastAPI AI Gateway 用于本地或独立服务端部署，不随 GitHub Pages 一起运行。

## 技术架构

| 层级 | 实现 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite、Tailwind CSS、Lucide。 |
| 游戏内核 | TypeScript 确定性规则、Schema 状态、命令与回执流、回合结算工作流。 |
| 本地持久化 | IndexedDB、revision-aware 存档契约、命令历史与记忆 outbox。 |
| RAG | Chroma 向量索引、来源与可见性过滤、离线结构验证与可选远程 Embedding。 |
| Agent | LangGraph 状态编排、LangChain/Zod 工具契约、结构化建议与玩家确认提交。 |
| 服务端扩展 | Node 同源代理 + Python FastAPI AI Gateway；Pydantic 校验、异步 provider 调用、超时、重试和归一化错误。 |
| 3D 探索 | Three.js、React Three Fiber、Drei 与 `@loyalj/hex-world`。 |

这套分层的重点不是让模型直接改游戏数据：模型和检索只能读取受控上下文、生成建议或摘要；真正的状态变化仍经过游戏内核与存档提交链路。

## 本地运行

环境要求：Node.js 22+、npm 10+。

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173/`。开发命令会启动 Vite 与可选 Node API；不配置模型或 Embedding 时，前端会以本地可用能力运行。

常用检查：

```bash
npm run lint
npm run typecheck
npm test
npm run check
npm run build:pages
npm run pages:check
```

`npm run check` 是本地质量门禁：它会执行 lint、前后端类型检查、核心测试、AI Gateway 测试、素材台账一致性检查和生产构建。

## AI Gateway 与 RAG

`services/ai-gateway` 是可独立运行的 FastAPI 服务，用于承接远程模型和 Embedding：

```powershell
cd services/ai-gateway
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
pytest
uvicorn app.main:app --host 127.0.0.1 --port 8790
```

它不拥有游戏存档。游戏的权威状态始终在浏览器 IndexedDB；Gateway 只保存可从已确认摘要重新生成的 Chroma 派生索引。详细边界见：

- [AI Gateway 说明](services/ai-gateway/README.md)
- [RAG 数据契约](docs/engineering/RAG_DATA_CONTRACT.md)
- [工具调用契约](docs/engineering/TOOL_CALLING_CONTRACT.md)
- [Agent 架构说明](docs/architecture/agent.md)

## 部署与质量

GitHub Pages 的静态构建已上线：[https://mjy20021206.github.io/edict-of-the-realm/](https://mjy20021206.github.io/edict-of-the-realm/)。

每次推送 `main` 都会触发：

1. Web 检查：lint、TypeScript、核心测试与生产构建。
2. AI Gateway 检查：Python 测试。
3. 发布安全检查：敏感文件扫描、素材台账、Pages 构建与相对路径验证。
4. Pages 部署：上传静态 artifact 并发布浏览器版本。

部署证据与边界记录在 [GitHub Pages 部署说明](docs/deployment/github-pages.md) 和 [工程证据日志](docs/engineering/EVIDENCE_LOG.md)。

## 项目结构

```text
src/
  app/                 React 应用与全局样式
  engine/              回合、状态、记忆、叙事、Agent 与策略规则
  storage/             IndexedDB 存档、命令历史与同步 outbox
  content/             剧本、人物、SAN14 资料与世界书内容
  ui/                  屏幕、组件、工作台与地图原型
server/                Node 同源 API 与 AI Gateway 代理
services/ai-gateway/   FastAPI、Chroma、Provider 适配与测试
docs/                  架构、学习记录、验收证据与部署文档
scripts/               资料导入、RAG 导出、发布与真实运行验收
```

## 版本与路线

### v1.0.2

- 世界书检索链路完整化：关键词命中强度计分进入排序（正在谈论的对象优先）、常驻/关键词分池预算、扫描深度对齐 ST 语义，旧提及自动过期。
- 内置世界书扩至 121 条（65 人物 / 39 城市 / 11 剧本路由条目），并引入内容指纹版本：内容更新按条目 ID 自动合并进老存档，用户开关与自建条目保留。
- Prompt 装配对齐工程基线：输出协议末置贴近生成端；按模型上下文派生总预算守卫，世界书按完整条目从低优先端裁剪，身份/状态/协议不可裁。
- 记忆检索三维升级：新近度加权、召回按因果时序呈现、决策信号词计分选句摘要。
- 交互与工程：游玩页岁月史录接入消息流与发送闭环（对白气泡/流式光标/停止重试）；世界书产物去重使主包减重约 500KB；建立 docs 导航索引与翻车经验库。

### v1.0.1

- 世界书按剧本路由并接入独立运行时，修正历史剧本误注入与 `{{user}}` 宏残留。
- 重构游玩页为导航、岁月史录、角色身份牌三栏；旁白、对白和输入链路拥有明确渲染边界。
- 新增人物名录与基础档案：出生年/年龄、五维雷达、个性、政策、战法、阵型一体展示。
- 调整系统设置立绘舞台和 API 配置区，补齐角色资源映射与模型选择建议。
- 完善开局、提示词和世界书的自动化测试与工程证据日志。

### v1.0

- 独立 React 游戏外壳、开局流程、叙事界面和本地存档闭环。
- 世界书、提示词、变量、记忆与军师助手的编辑和运行边界。
- 确定性势力/城市/军队状态结算与 SAN14 资料档案。
- GitHub Actions 质量门禁与 GitHub Pages 静态上线。

### 下一阶段

- 完成 3D 六边形战略地图的地理分区与城池范围编辑。
- 将策略层的结算结果更紧密地投影到叙事层。
- 完成独立 AI Gateway 的安全部署与模型配置体验。
- 审核、替换或取得公开再分发所需的媒体授权。

## 数据、隐私与授权

- 玩家存档与大多数配置保留在本地浏览器 IndexedDB；清理站点数据会删除本地存档。
- `.env.local`、模型密钥、临时 RAG 数据和虚拟环境均被 Git 忽略，不应提交。
- 源码使用 [MIT License](LICENSE)。该许可证不自动覆盖人物立绘、背景、音频、视频或 SAN14 派生资料。
- 当前媒体台账仍有 102 项待项目所有者确认来源与再分发授权，详见 [媒体来源台账](docs/deployment/media-provenance-review.md)。

## 相关文档

- [架构总览](docs/architecture/project-structure.md)
- [记忆、变量与提示词审计](docs/architecture/memory-variable-prompt-audit.md)
- [工程检查清单](docs/engineering/AI_ENGINEERING_CHECKLIST.md)
- [开源发布检查清单](docs/deployment/open-source-release-checklist.md)
