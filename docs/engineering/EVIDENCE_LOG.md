# 工程证据日志

## 2026-08-21 · AI 工程化路线开工

- **目标**：把已有的 Agent/RAG 原型提升为可测试、可解释、可部署的服务化能力。
- **红线**：不修改游戏玩法、现有 UI、正式状态提交链；不提交密钥。
- **依据**：TavernWeave route `code-quality-workflow`，A0 检查单，`independent-narrative-app` 的模型网关、记忆和安全边界。
- **已知基线**：Node 网关已有输入限制、超时和上游错误归一；本阶段不删除它。
- **待补证据**：Python Gateway 测试与本地 HTTP 健康检查。

## 2026-08-21 · Phase 1 FastAPI AI Gateway

- **代码**：`services/ai-gateway` 提供 `/health`、`/v1/embeddings` 和 `/v1/agent/generate`；Pydantic 拒绝额外字段、空文本、超量输入和过大上下文。
- **可靠性**：使用 `httpx.AsyncClient`，对超时、网络失败、401/403、429、5xx 和无效 JSON 做稳定错误归一；仅对还未产生正文的调用做有限退避重试。
- **安全**：密钥只读环境变量；健康检查、错误日志和响应均不回显密钥或玩家正文。网关不读取或写入 `GameState`/IndexedDB。
- **测试**：`services/ai-gateway/.venv/Scripts/python.exe -m pytest -q`，5 passed（健康检查脱敏、向量排序、输入拒绝、限流、Agent usage）。
- **运行证据**：Uvicorn 启动在 `127.0.0.1:8790`；`GET /health` 返回 `status:ok`、请求 ID 和无密钥的配置状态。
- **仓库门禁**：新增 `.github/workflows/quality.yml`，分别验证 Web 与 Python Gateway；根目录 `npm run check` 增加 `npm run test:gateway`。
- **下一切片**：Phase 2 文档 RAG。先将世界书/SAN14 资料/已提交摘要定义为可追溯的数据源，建立 Chroma 索引与 golden retrieval fixtures；不接入 UI、不改正式存档。

## 2026-08-21 · Phase 2 Chroma 文档 RAG

- **代码**：`app/rag.py` 提供 Chroma 持久化 Store、稳定的 800/120 字符分块、Embedding Port、写入、查询、作用域删除与全量重建；`app/rag_admin.py` 提供可复现索引命令。
- **真实资料**：`npm run rag:export` 从内置世界书和 SAN14 资料导出 399 个带内容版本的文档；离线验收实际构建 658 个 Chroma chunks，SAN14 源哈希为 `7d1b...505b2`。
- **隔离边界**：Memory 文档强制要求 `save_id + revision`，不传 `saveId` 查询仅看 global 内容。禁止草稿、模型原文、候选 Patch、密钥和整个 GameState 入库。
- **检索质量**：向量检索只负责候选；再以关键词覆盖做 0.45/0.55 混合重排。每条 hit 返回 vector/keyword/final score，Trace 返回过滤器和规则，避免黑盒调参。
- **测试**：Python pytest 10 passed，覆盖真实 Chroma 的索引、查询、跨存档隔离、未提交 Memory 拒绝、删除、重建与中文主题重排。`tests/fixtures/golden_retrieval.json` 固化 10 个后续可扩展的回归问题。
- **运行证据**：Uvicorn 的真实 HTTP `/v1/rag/index` 与 `/v1/rag/query` 已验证，黄巾核心冲突命中目标世界书条目，结果记录 `vector_score=0.481552`、`keyword_score=0.933333`、最终分 `0.730032`。
- **降级边界**：`npm run rag:bootstrap:offline` 使用可重复 hash 向量，仅用于无 API Key 的结构演示，不能用于声称语义检索质量；真实使用必须走 SiliconFlow Embedding。
- **下一切片**：Phase 3 受控工具调用。保持现有 LangGraph 工具最小权限，补全结构化参数、缺参追问、工具重试/汇总和提案确认的服务端契约；不授予 Agent 直接写档权。

## 2026-08-21 · Phase 3 受控工具调用验收

- **代码基线**：`advisorAgent.ts` 以 LangGraph `StateGraph` 组织 `plan_node -> tools_node -> answer_node`，LangChain Tool 使用 Zod schema。`advisorToolPolicy.ts` 是模型可见工具的权限下限，`commitConfirmedAgentProposal.ts` 不向 Agent 传递状态 setter 或持久化句柄。
- **真实边界**：当前规划模型请求 `json_object` 并由应用解析，再由确定性策略过滤；没有使用供应商原生 `tool_calls` 循环。模型不可用或 JSON 无效会回退本地计划，不增加权限。
- **状态证据**：`advisorDelivery.e2e.test.ts` 验证只读 RAG 不改状态、预演不改状态、确认提案后 revision 从 7 到 8、存档读回一致；模型失败时回退并不泄露密钥。
- **契约**：新增 `TOOL_CALLING_CONTRACT.md`，明确定义工具表、参数校验、降级、提案/确认/CAS/Save ACK 与原生 Function Calling 的差异。
- **下一切片**：Phase 4 容器交付。加入 Docker/Compose、持久化派生索引、进程内限流与安全观测；Docker Engine 未就绪前仅做静态配置与测试验收。

## 2026-08-21 · Phase 4 容器化与运行治理

- **代码**：`services/ai-gateway/Dockerfile` 将 FastAPI 服务封装为非 root 容器；根 `docker-compose.yml` 暴露本机 `127.0.0.1:8790`，为 Chroma 使用命名 volume `edict-rag-data`，并以 `/health` 做健康检查。
- **运行保护**：新增固定窗口进程内限流，默认按“客户端 + 端点”每分钟 60 次；中间件仅记录 request ID、方法、路径、HTTP 状态与耗时，不记录 Prompt、回答或密钥。pytest 新增第二次请求被 429 拒绝的回归测试。
- **文档**：新增 `docs/deployment/ai-gateway.md`，明确 Pages 静态前端与后端服务的分层、容器命令、派生数据重建、单实例限流边界和未交付项。
- **待验证**：`docker compose version` 可用；本机 Docker Engine 无可用版本返回，不能声称容器实际启动成功，待 Engine 可用后运行 compose health 验收。
- **下一切片**：运行全量质量门禁、Compose 静态校验与密钥扫描；之后生成 GitHub 首次开源前的审查清单，仍不执行公开上传。

## 2026-08-21 · GitHub 首次发布安全门

- **代码**：新增 `scripts/check-public-release.mjs`，扫描候选发布集合中的常见密钥模式、敏感文件名、大文件与工作区缺失的已追踪文件；`npm run public:check` 可在本地和 CI 执行。
- **CI**：`Quality Gate` 新增 Release safety job，验证发布扫描与 `docker compose config --quiet`。
- **文档与教学**：新增开源前人工审查清单与 Agent 工具调用学习文档，明确资产授权、正式 LICENSE、Docker Engine 实机验收和 JSON 规划的事实边界。
- **发布阻断（初次扫描）**：实际执行发现工作区有 4 个 Git 已追踪但缺失的历史文件：旧 `src/App.tsx`、`src/components/ui/button.tsx`、`src/index.css` 与 `ROADMAP.md`。扫描按预期阻断发布；当时先不恢复，等待删除安全复核。
- **替代核对**：`src/main.tsx` 已改为导入 `src/app/App.tsx` 与 `src/app/styles.css`，`docs/product/roadmap.md` 已承接路线图；已检索不到旧 Button 模块的运行时 import。最终发布时仍应把这 4 项删除作为明确审查提交的一部分。
- **删除安全复核**：已核对 `src/main.tsx`、`src/app/App.tsx`、`src/app/styles.css`、`docs/product/roadmap.md` 及全仓运行时引用。4 个旧文件均为已迁移/替代后的历史入口，无运行时 import；保留删除，不恢复旧实现。详细记录见 `docs/deployment/legacy-deletion-review.md`。
- **下一切片**：将这 4 项删除纳入审查提交并重新运行公开扫描；随后进行干净克隆安装验证与 Docker Engine 实机验收。

## 2026-08-21 · Node → Python Gateway 真实接线路径

- **代码**：新增 `server/services/pythonAiGatewayProxy.ts`。当 `AI_GATEWAY_URL` 配置时，Node `/api/agent/*` 与 `/api/embeddings` 作为同源兼容边界转发至 FastAPI `/v1/*`；未配置时保留原 Node 上游路径。
- **契约保护**：转发层只映射公开请求/响应字段，错误码、usage、latency、attemptId 和未配置状态均有校验；浏览器和 IndexedDB 不获得 Python/provider 密钥。
- **自动化证据**：新增 `pythonAiGatewayProxy.test.ts`，覆盖 Agent JSON 字段、Embedding 返回、健康映射和 429 错误。
- **真实 HTTP 证据**：临时启动 Uvicorn `127.0.0.1:8790` 与 Node `127.0.0.1:8787`，设置 `AI_GATEWAY_URL=http://127.0.0.1:8790` 后，Node 健康接口返回 `provider=python-ai-gateway`；未配置模型时 Node Agent 请求收到 FastAPI 的 `503 not_configured`，随后已停止两项服务。
- **RAG 边界**：该接线当前转发模型与 Embedding；Chroma `/v1/rag/*` 仍是独立服务端点，未替代 `advisorAgent` 的现有本地 Retriever，文档已明确禁止将其误称为“军师已使用 Chroma”。
- **远程向量接入**：军师问策仅在当前周目已有且仅有一种远程 embedding 模型时，才通过 Node→FastAPI 请求 query vector；无远程记录、模型混杂、网络失败或取消时回退本地检索。新增单测覆盖跳过、成功、降级、取消与混合模型拒绝比较。
- **下一步**：配置测试专用模型/Embedding Secret 后再做真实上游调用验收；当前不提交密钥、不将 Pages 接到后端，也不把无密钥健康结果描述成模型可用。

## 2026-08-21 · 公开资源审计（只读）

- **盘点**：`public/` 当前有 102 个资源，总计 200.14 MiB，84 个资源超过 1 MiB，最大单文件 6.45 MiB。资源以角色立绘、背景、视频和音频为主。
- **结论**：体积不会阻止静态构建，但会扩大首次发布包和授权审查面；素材路径不能推定授权。新增 `asset-release-audit.md`，要求在公开仓库前确认每项来源/许可，并在后续性能切片中保留原件、生成优化副本。
- **下一步**：不在本切片压缩或删除资源；等待资产权利与 LICENSE 决定后，再建立可发布提交和干净克隆验收。

## 2026-08-21 · 历史入口删除复核与公开扫描复验

- **A0 运行收据**：primary skill=`code-quality-workflow`；route=`code-quality-workflow`；standing=`ST-A0`；snapshot=`2026-08-16`；experimental=false；未加载额外领域指南。
- **证据**：`src/main.tsx` 导入 `src/app/App.tsx` 与 `src/app/styles.css`；旧 Button 模块无源码引用；`docs/product/roadmap.md` 承接旧路线图。删除复核写入 `docs/deployment/legacy-deletion-review.md`。
- **变更**：提交 `9dc6f00 chore(sgk-rpg): review legacy entry deletions` 仅包含 4 个历史入口删除和发布审查文档，未混入业务代码或素材。
- **验证**：`npm run public:check` 扫描 406 个候选文件并通过；`npm run check`、`npm run build:pages`、`docker compose config --quiet` 均通过。构建仍有既有大分包警告。
- **残余阻断**：素材公开授权、正式 `LICENSE`、干净克隆和 Docker Engine 实机验收仍未完成；本轮不执行公开推送。
- **下一步**：建立素材来源/许可清单并由项目 owner 确认许可证，再做干净克隆和真实容器验收；没有这些证据，不把项目标为可公开发布。

## 2026-08-21 · 媒体清单与预加载预算

- **开工三格**：目标是为 `public/` 建立可重复的媒体 ID、哈希、生命周期和预加载契约；红线是不联网、不下载、不把哈希当授权、不改动现有素材；验收是本地验证器和预加载预算均通过。
- **代码**：新增 `scripts/generate-media-manifest.mjs`（工作区另提供 `npm run media:manifest` 便利别名）。Windows 路径使用 `fileURLToPath`，避免把 `E:` 误拼成 `E:\\E:`；脚本按相对路径排序并以内容哈希生成稳定记录。
- **证据**：`docs/deployment/media-manifest.json` 包含 102 项；TavernWeave `validate-media-manifest.mjs --root .` 通过（102/102 bytes + SHA-256 verified）；`plan-media-preload.mjs` 通过，eager 9/12.48 MB、lazy 10/23.22 MB、on-demand 83/174.16 MB、networkRequests=0。
- **边界**：清单的 `provenance` 明确为 `pending-owner-review`/`unverified`。真实浏览器解码、自动播放、移动端内存和素材公开许可仍未验收。
- **下一步**：为 102 项资源补齐来源/作者/许可证记录；确认后再决定压缩副本、正式 LICENSE 和公开仓库提交。

## 2026-08-21 · v1.0 release candidate 干净克隆验收

- **开工三格**：目标是从本地 release candidate 重新抽取一个不复用工作区依赖的副本，验证玩家拿到仓库后能安装和构建；红线是不连接真实模型、不读取密钥、不使用父工作区参考资料；验收是 `npm ci`、前端门禁、Gateway pytest、Pages 构建、公开扫描和 Compose 配置。
- **候选版本**：分支 `codex/release-candidate`，提交 `2bf38fe feat(sgk-rpg): assemble v1.0 release candidate`。
- **证据**：从该提交的 `sgk-rpg/` 子树抽取到隔离目录；`npm ci` 成功，201 packages、0 vulnerabilities；`npm run lint`、`npm run typecheck`、`npm test`、`npm run build:pages`、`npm run public:check` 和 `docker compose config --quiet` 全部通过；Python Gateway 使用副本内 `.venv` 安装 editable package 后 `pytest 12 passed`，`npm run test:gateway` 同样 12 passed。
- **操作教训**：第一次 Gateway 验证从错误的嵌套工作目录拼接 `.venv`，导致 setuptools 将 `app` 与临时 `services` 误判为多个顶层包；没有修改代码，改用全新隔离副本并按 README 的 service root 运行后通过。该类验证命令必须记录当前工作目录和路径边界。
- **残余风险**：构建保留既有大分包警告；Docker Engine 尚未真实启动；GitHub Actions/Pages URL、正式 LICENSE、素材作者和公开再分发权仍未验收。
- **下一步**：由项目 owner 确认媒体授权与许可证，随后在真实 GitHub 仓库执行首次 push、Actions 和 Pages 验收；在此之前不公开推送。

## 2026-08-21 · v1.0 本地开发预览

- **运行**：在 `codex/release-candidate` 工作区执行 `npm run dev`，Vite 监听 `http://127.0.0.1:5173/`，Node 同源 API 监听 `http://127.0.0.1:8787/`。
- **浏览器证据**：实际打开本地页面并读取 DOM，主菜单显示“开始游戏、继续游戏、系统设置、退出”，版本号为 `v1.0`；截图核对了暖纸按钮、三国背景和登录入口。
- **边界**：本地预览不代表远程部署；没有向任何模型或第三方服务发送密钥/玩家数据。

## 2026-08-21 · 发布前媒体来源与许可证审查基础设施

- **开工三格**：目标是把 `public/` 102 项资源的来源、作者、许可证和再分发结论变成可逐项填写、可重复生成的工程台账；红线是不猜版权、不删除原始资源、不把哈希当授权、不执行公开推送；验收是台账与当前 media manifest 一一对应，源码许可证范围明确，发布文档和自动检查保持一致。
- **依据收据**：primary skill=`code-quality-workflow`；TavernWeave route=`sillytavern-media-live2d-runtime`；standing=`ST-A0`；loaded=`ST-E3`, `ST-E4`；snapshot=`2026-08-16`；experimental=false；媒体契约要求稳定 ID、来源、生命周期、fallback 和真实运行时证据，静态 hash 不等同授权。
- **变更**：新增 `scripts/generate-media-provenance-review.mjs` 与 `npm run media:provenance`；生成 `docs/deployment/media-provenance-review.json` 和可读 Markdown 台账。生成器按 asset ID 保留已有人工记录，当前 102 项均为 `needs-owner-confirmation`。
- **许可证决策**：新增根目录 `LICENSE`，源码采用 MIT；明确排除未确认的媒体、SAN14 派生数据和参考资料。新增 ADR-004，并更新 README、媒体审计和开源检查清单。
- **验收证据**：生成器输出 102 项且状态计数为 `needs-owner-confirmation=102`；本切片不宣称公开就绪，媒体作者/来源/再分发授权仍需项目 owner 逐项确认。
- **自动门禁**：新增 `media:provenance:check`，验证清单覆盖、稳定 ID、路径、字节数和 SHA-256；新增 `media:provenance:strict`，在任一条目未批准时明确失败。普通 `check` 纳入非严格台账一致性检查，避免日常开发误把 pending 当成授权。
- **下一切片**：在不公开推送的前提下做 Docker Engine 实机 Compose 验收；完成后再准备 GitHub 仓库、Actions 与 Pages。远程模型和 Embedding Secret 继续保持部署配置，不进入静态 Pages。

## 2026-08-21 · Compose 实机验收器

- **开工三格**：目标是把 Docker Engine 验收固化为可重复命令；红线是不改 Docker 上下文、不污染现有容器或 RAG volume、不提交密钥、不把失败状态当成功；验收是健康检查、隔离 Memory 索引、重启持久化、作用域删除和自动清理。
- **依据收据**：primary skill=`code-quality-workflow`；route=`code-quality-workflow`；standing=`ST-A0`；snapshot=`2026-08-16`；experimental=false；Compose 只保存可重建 Chroma 派生数据，正式状态仍归 Commit Kernel + IndexedDB。
- **变更**：新增 `scripts/verify-compose-runtime.mjs` 与 `npm run verify:compose`；使用随机 Compose project/volume，成功后自动 `down --volumes`。验收器加载临时 override 清空 provider 凭据，固定使用离线 hash embedding，不读取远程模型。新增 [compose-runtime-acceptance.md](../deployment/compose-runtime-acceptance.md) 记录流程、退出码和边界。
- **当前实证**：Docker CLI 29.5.3、Compose v5.1.4 可用；首次检查发现 `desktop-linux` named pipe 不存在，启动本机 Docker Desktop 后，`npm run verify:compose` 真实通过。最新 project=`edict-proof-5f9fff41`；health 首次/重启后均为 `status=ok`，provider 均未配置；初次索引 `indexedChunks=1`, `collectionRevision=1`；重启后原 Memory 仍命中；`replace_collection=true` 重建后新权威文档命中且旧文档不再命中；作用域删除返回 `deletedChunks=1`；最后自动删除容器、volume 和 network。
- **下一切片**：进入 GitHub Actions 与 Pages 的真实远程验收。后端仍不随 Pages 发布，远程模型和 Embedding Secret 继续只放独立部署 Secret Manager。

## 2026-08-21 · GitHub Pages artifact smoke gate

- **开工三格**：目标是阻断 GitHub Pages 子路径部署中的静态资源白屏；红线是不把本地构建当远程 URL 验收、不把 Pages 当 Node/FastAPI 后端、不引入浏览器密钥；验收是 Pages 构建入口只使用相对本地引用，引用的 favicon、JS、CSS、BGM 均存在，Quality Gate 与部署 workflow 都执行该检查。
- **变更**：新增 `scripts/check-pages-build.mjs` 与 `npm run pages:check`；`.github/workflows/quality.yml` 和 `deploy-pages.yml` 在 `build:pages` 后执行 `pages:check`；发布文档和清单同步记录该门禁。
- **本地证据**：`npm run build:pages` 生成 `dist/index.html` 及 108 个发布文件，总大小约 216.75 MB；入口中的 `./favicon.svg`、`./assets/*.js`、`./assets/*.css`、`./bgm.mp3` 均存在。`pages:check` 用相对路径和文件存在性验证，不发起远程请求。
- **外部阻断**：当前仓库没有 Git remote，机器没有 `gh` CLI 登录，因此尚未创建仓库、推送、运行 Actions 或验收 Pages URL。下一步需先确定 GitHub 仓库目标并完成远程权限配置；在此之前不执行未知地址推送。

## 2026-08-21 · 远程发布预检

- **开工三格**：目标是把首次公开前的本地检查和 remote 状态统一成一个可重复命令；红线是不猜远程仓库、不自动 push、不绕过媒体授权、不把本地 Pages 检查写成线上 URL 证据；验收是普通预检明确通过所有本地检查并只在 remote 缺失时阻断，严格预检额外要求全部媒体 approved。
- **变更**：新增 `scripts/release-preflight.mjs`，提供 `npm run release:preflight` 与 `npm run release:preflight:strict`；命令只执行检查和构建，不执行推送。当前 release candidate 同步建立本地 `main` 分支，便于远程仓库配置后直接推送。
- **当前证据**：公开扫描、媒体一致性、Pages 构建和 Pages smoke 均可通过；Windows 下 `npm.cmd` 子进程已使用受控 shell 兼容路径。普通预检因没有 Git remote 返回 `status=blocked`；严格预检还会因 102 项媒体未批准而阻断。
- **下一步**：配置明确的 GitHub repository URL 与登录权限后，在本地 `main` 上运行普通预检、添加 remote、推送并观察 Actions；媒体未获批准前不切换为公开发布声明。

## 2026-08-21 · Phase 2.5 静态 SAN14 RAG 接入军师

- **开工三格**：目标是让军师 `search_knowledge` 使用已存在的 Chroma 静态 SAN14 索引；红线是不让浏览器获得 Chroma 的任意查询权限、不向 RAG 交付世界书/Memory/正式状态；验收是 Node 代理、Agent Port、回退行为、自动化和真实 HTTP 均有证据。
- **代码**：`server/api/index.ts` 新增同源 `POST /api/rag/query`，仅接受受限 query，并且只有配置 `AI_GATEWAY_URL` 时转发。`pythonAiGatewayProxy.ts` 强制 Python 请求为 `sources=['san14']`、`visibility=['public']`、`top_k=4` 并校验返回字段。`knowledgeRagClient.ts` 是浏览器侧只读 Port；`advisorAgent.ts` 的 `search_knowledge` 优先读取该 Port，服务异常时降级到原本地 SAN14 检索器。
- **一致性边界**：世界书和 Memory 没有接入此 Port。前者必须立即反映玩家编辑，后者需要 Save ACK 后的 outbox/水位设计；因此当前交付是“静态资料 Chroma RAG”，不是把所有游戏记忆迁进向量库。
- **自动化证据**：`pythonAiGatewayProxy.test.ts` 覆盖受限请求与结果映射；`advisorAgent.test.ts` 新增 Chroma 命中与断开回退，合计 32 pass。`npm run typecheck`、`npm run lint`、`npm run test:gateway`（11 passed）、`npm test` 和 `npm run build` 均通过。
- **真实 HTTP 证据**：执行 `npm run rag:export` 后以 `npm run rag:bootstrap:offline` 构建 399 documents / 658 chunks；临时启动 FastAPI `8790` 与 Node `8787` 后，`POST /api/rag/query` 返回 4 条 `source=san14` 命中、`collectionRevision=658`，健康接口为 `provider=python-ai-gateway`。本次采用离线 hash embedding，只证明 HTTP/索引/权限链路；结果相关性不能作为真实语义质量结论。
- **下一切片**：设计并实现 Save ACK 后 Memory outbox 与索引水位，再决定是否让已提交摘要进入 Chroma；红线仍是没有 ACK 的草稿绝不入库，且本地即时 Memory 读取必须在同步失败时保持可用。

## 2026-08-21 · RAG 检索质量修复：SAN14 武将实体

- **发现**：第一次 HTTP 验收中，离线 hash embedding 对“曹操的个性和战法”返回了低相关的“曹彪”等武将/泛资料。这不是资料源缺失后的正常无命中，而是两个工程缺口：导出语料没有 1104 名武将实体，向量 top-k 也可能在候选阶段漏掉中文实体。
- **修复**：`export-rag-corpus.ts` 将每名武将导出为有稳定 `document_id`、标题 `officer: 姓名` 和内容版本哈希的独立 SAN14 文档；Chroma 查询在相同 metadata scope 下合并有关键词证据的候选，再为问题中精确出现的稳定标题实体赋予可解释的关键词分 `0.98`。该规则只作用于已过滤的文档标题，不扩大任何来源或可见性权限。
- **质量闸门**：军师侧设定最低 Chroma 相关度 `0.50`。top-k 的低分候选不会进入回答；随后使用本地 SAN14 精确索引回退。这样将“候选列表有返回”与“可以作为回答证据”分开。
- **证据**：重新导出为 1,503 documents（其中 1,104 officers）、1,762 chunks。真实 Node→FastAPI HTTP 查询“曹操的个性和战法”首命中为 `officer: 曹操`，`keyword_score=0.98`、`score=0.539`、collection revision `1762`。`npm run test:gateway` 为 12 passed；`npm test`、`npm run typecheck`、`npm run lint`、`npm run build` 均通过。离线 hash embedding 仍只证明降级环境的确定性行为，真实向量语义质量仍待测试专用远程 Embedding 验收。
- **下一切片**：为已 Save ACK 的 Memory 建立 outbox 与索引水位设计，先补契约和纯函数测试；不在 UI/草稿/未 ACK 状态直接写入 Chroma。

## 2026-08-21 · Save ACK Memory RAG Outbox

- **开工三格**：目标是在不改变游戏正式状态的前提下，把已确认的长期记忆可靠同步为 Chroma 派生副本；红线是未 ACK 草稿、模型原文、候选 Patch、完整 `GameState` 和世界书均不得进入索引，失败不得回滚回合；验收是成功投递、失败退避、受控 Node 代理、真实 HTTP scope 查询与全量质量门禁。
- **代码**：`memoryRagOutbox.ts` 用稳定键 `memory-rag-outbox:<saveId>:<sourceRevision>` 建立仅接受 `saveId + sourceRevision + sourceFactId` 的任务。`memoryRagOutboxRepository.ts` 存入 IndexedDB `meta` 并拒绝字段不完整的旧/损坏条目。`memoryRagSync.ts` 串行刷新 ready 任务，成功标记 delivered，失败以 5 秒至 15 分钟的指数退避保存；浏览器重开和每次新任务入队都会 best-effort 触发，不等待网络结果。
- **受控边界**：Node 新增 `POST /api/rag/memory/index`，只接收固定 committed-memory 字段，转发时强制构建 FastAPI `source=memory`、`visibility=player`、`save_id`、`revision` 与 revision/fact 绑定的内容版本。它不是通用 RAG 写入代理，浏览器无法指定其他 source、replace collection 或任意 metadata。
- **自动化证据**：`memoryRagSync.test.ts` 覆盖成功 delivered 与 gateway 失败后的重试时刻；`pythonAiGatewayProxy.test.ts` 覆盖写入请求的 source/save/revision/content version。`npm run lint`、`npm run typecheck`、`npm test`、`npm run test:gateway`（12 passed）和 `npm run build` 全部通过。
- **真实 HTTP 证据**：临时启动 FastAPI `8790` 与 Node `8787`，向 Node 写入 `saveId=http-proof, revision=7, factId=http-proof#fact-7` 的已提交记忆；FastAPI `/v1/rag/query` 以 `save_id=http-proof, sources=[memory]` 查询，返回唯一 `document_id=http-proof#memory-7`、`source=memory`、`revision=7`，scope 为 `[global, http-proof]`。临时服务随后已停止，未改动正式索引。
- **未完成与下一切片**：Chroma Memory 仍不参与军师实时召回。下一步实现每存档同步水位、回档/删档的删除/墓碑任务，以及从权威提交事实重建的验收；这部分完成前，本地 IndexedDB Memory 保持唯一实时检索来源。

## 2026-08-21 · Memory 删除与回档派生清理

- **开工三格**：目标是让手动删除、回档和删档清理同一周目的 Chroma 派生记忆；红线是删除任务必须先被本地 outbox 耐久化，不能让向量库回写或判断游戏状态，军师实时检索边界不变；验收是 index/delete 双任务、回档挂钩、真实 HTTP 删除前后对比和全量质量门禁。
- **代码**：Outbox 增加 `delete-document` 任务，保留原版 index job 的读取兼容。`memoryRepository.deleteMemory` 先创建远端删除任务并取消尚未投递的 index 任务，再删除 IndexedDB 记录；存档删除沿用该顺序。叙事回档捕获当时的 committed memory revision，只撤销该条派生记忆，不误删之后仅发生的领域命令。同步 worker 识别 index/delete 两类任务，并在运行中收到新任务时补跑一次。
- **受控边界**：Node 新增 `DELETE /api/rag/memory/document`，只允许 `saveId + documentId`，然后调用 FastAPI 既有 scoped `DELETE /v1/rag/documents`；没有开放 collection reset、source 指定或批量元数据删除。
- **自动化与构建**：`memoryRagOutbox.test.ts` 覆盖删除任务创建，`memoryRagSync.test.ts` 覆盖删除任务投递；`pythonAiGatewayProxy.test.ts` 覆盖 FastAPI delete payload。`npm run lint`、`npm run typecheck`、`npm test`、`npm run test:gateway`（12 passed）及 `npm run build` 通过。
- **真实 HTTP 证据**：临时索引中先写入 `delete-proof#memory-9`，同周目 Memory 查询为 1 条；调用 Node 删除端点后，同一条件查询为 0 条。临时 Node/FastAPI 已停止。
- **下一切片**：实现 per-save 索引水位与权威 Memory 重建检查，之后再评估 Chroma Memory 是否可作为军师的补充候选；不改实时本地检索的最终优先权。

## 2026-08-21 · Memory RAG 覆盖度审计

- **开工三格**：目标是让每个周目的派生索引同步状态可解释，而不把“已同步”误写成游戏事实；红线是水位不能替代存档 revision 或掩盖中间缺失，当前覆盖式回档下不得拿全部 commit receipt 做虚假重建；验收是连续覆盖算法、水位记录、index/delete 分流测试与质量门禁。
- **代码**：`memoryRagAudit.ts` 以当前 IndexedDB 已提交 Memory 和 Outbox 计算本地、已投递、待投递、缺失 ID 与连续覆盖 revision。同步成功的 index job 额外写 `memory-rag-watermark:<saveId>`；delete job 不写水位。watermark 写入失败被隔离为观测降级，不影响已经 ACK 的 Chroma 任务或回合。
- **关键结论**：旧 command receipts 目前没有 branch/validity 语义，回档后仍可存在，不能直接用作“当前周目全部事实”的重建来源。因此当前交付诚实地只支持从当前 Memory 投影检测和补排；完整事实级重建被登记为事件日志迁移后的工作。
- **测试**：新增 coverage fixture 证明 revision 3 已交付、revision 5 pending 时连续覆盖只能到 3；同步测试证明只有 index 成功会记录水位，delete 不会。`npm run typecheck`、`npm test`、`npm run lint` 通过。
- **下一切片**：为当前 Memory 覆盖度提供受控的“修复缺失索引”操作和可观察状态；它只能重新排队本地当前记录，不读取历史 receipt，也不接入 Agent 实时回答。

## 2026-08-21 · 当前 Memory 缺失索引修复入口

- **开工三格**：目标是把覆盖审计结果转成可重复的维护动作；红线是只读取当前周目 Memory，不读取旧 command receipt，不修改正式状态，不接入军师回答；验收是 delivered/pending/missing 三态筛选、幂等补排和质量门禁。
- **代码**：`memoryRagRepair.ts` 提供纯函数 `findMemoryRagRepairCandidates`；`memoryRagRepairRepository.ts` 提供 `repairMissingMemoryRagIndexes(saveId)`，只为当前本地记录创建缺失 index outbox。它不直接调用 Node/FastAPI，因此网络失败仍由既有 Worker 退避处理。
- **测试**：fixture 验证已 delivered 与已有 pending 的记录均跳过，只有真正缺失项进入候选；`npm run typecheck`、`npm test`、`npm run lint` 通过。
- **边界**：该入口当前是可验证维护基建，不暴露为普通游玩按钮；是否在记忆工作台提供“检查/修复”操作，留到下一次前端指导时决定。
- **下一切片**：运行最终全量 build、gateway 测试和公开发布扫描，然后整理 GitHub 开源前的阻塞项，不执行未经授权的公开推送。

## 2026-08-24 · 独立仓库发布根与 UI 忽略规则修复

- **开工三格**：目标是将 `sgk-rpg/` 作为独立 Git 根发布，并以真实 GitHub Actions 验收干净克隆；红线是不提交 `.env.local`、本地 RAG 数据、构建产物或工作区参考资料，不把本地构建通过写成云端成功；验收是远端根目录含工作流、Actions 能实际编译全部前端源码。
- **翻车与根因**：首次推送误复用了外层工作区 Git，远端源码落在 `sgk-rpg/` 子目录，GitHub 无法识别工作流。独立根提交后，Pages 云端编译又暴露 `src/ui/` 未被提交；根因是 `.gitignore` 的无前缀 `UI/` 在 Windows 大小写不敏感匹配下同时忽略了 `src/ui/`。
- **修复**：在 `sgk-rpg/` 建立独立 `main`，以精确 lease 修正刚创建的错误远端分支，并把 `v1.0` 指向正确根提交。将忽略规则收窄为 `/UI/`，只排除根目录临时 UI 资料；`src/ui/` 作为正式 React 源码纳入 Git。`.env.local`、`.rag-data/`、`dist/` 与虚拟环境继续被忽略。
- **证据与下一切片**：云端 `Deploy static game to GitHub Pages #1` 真实失败日志已记录缺失模块，而不是被本地缓存掩盖。补齐 UI 源码后重新触发 Quality Gate 与 Pages；只有两者成功且存在 Pages URL 后才记录线上部署成功。素材来源台账仍有 102 项待 owner 确认，不以此仓库状态宣称素材可再分发。
- **第二次远端反馈**：补齐 `src/ui/` 后 Pages 已通过 TypeScript 构建、静态产物检查，并在 `actions/configure-pages@v5` 处因仓库尚未启用 Pages 返回 `Get Pages site failed: Not Found`。工作流增加 `enablement: true`，使首次部署显式创建 Pages site；该行为仅配置本仓库的静态站点，不部署 Node/FastAPI 或传递任何密钥。
- **第三次远端反馈与外部边界**：GitHub Actions 的 `GITHUB_TOKEN` 无法创建 Pages site，`enablement: true` 返回 `Resource not accessible by integration`。这是仓库设置权限边界，不是应用构建错误；需要仓库 owner 在 `Settings -> Pages` 将 Source 设为 `GitHub Actions`。完成一次人工启用后，现有 workflow 可继续部署。`Quality Gate #2` 已在 GitHub-hosted runner 成功，证明独立根仓库能完成真实 CI。

## 2026-08-24 · GitHub Pages 线上验收完成

- **开工三格**：目标是确认已启用 Pages 后的真实静态部署可用；红线是不将 Pages 误称为后端部署、不泄露 provider key、不把未确认素材授权写成已授权；验收是远端 workflow 成功、部署 URL 存在、浏览器首屏渲染并检查控制台。
- **云端证据**：`Deploy static game to GitHub Pages #4`（run `32682177826`，commit `bcc8321`）成功，deploy job 用时 58 秒，发布 artifact `github-pages` 为 197 MB、SHA-256 `f123f25088b3e9a07e0d2a16e79f74c56dd0a76c903d00a3d2051021eabe96bd`。此前 `Quality Gate #2`、`#3` 成功，证明独立仓库能够在 GitHub-hosted runner 上完成真实检查。
- **浏览器证据**：访问 `https://mjy20021206.github.io/edict-of-the-realm/`，页面标题为 `Edict Of The Realm`，首屏可见“新局 / 创角开局 / 读档 / 系统设置”等入口，浏览器控制台 error 数为 0。仓库根、子路径静态资源与部署链路闭环。
- **仍存边界与下一切片**：GitHub Pages 只交付静态客户端；Node/FastAPI AI Gateway、远程模型和 Embedding 仍需独立后端和 Secret Manager。媒体台账仍有 102 项 `needs-owner-confirmation`，素材授权未完成前不得把当前公开仓库表述为素材再分发已获完整授权。下一步应先完成媒体权利审查或替换，再进行性能拆包与独立后端部署。

## 2026-08-24 · 中文 README 结构重整

- **开工三格**：目标是让公开仓库首页准确说明可玩的范围、技术边界和复现路径；红线是不将静态 Pages 写成后端 AI 部署、不把待授权素材写成可自由再分发、不复制参考项目的内容；验收是中文 README 的在线入口、能力、架构、运行、部署、版本与授权信息均与当前仓库一致。
- **参考与决策**：参考开源叙事应用首页的“先游玩、后说明”的层级，并独立撰写。README 首屏提供线上地址与源码，随后用表格区分策略层、叙事层、Agent、RAG 和部署；技术细节下沉到已有契约与架构文档。
- **版本边界**：本次为 `main` 上的文档澄清，不移动已固定的 `v1.0` 标签。下一次包含 README 正式修订、功能或修复的对外版本应发布为新的 `v1.0.1`，并配套 changelog 与 GitHub Release。
- **下一切片**：建立 `CHANGELOG.md` 与 `v1.0.1` Release 模板，确保后续版本在 GitHub Releases、tag compare、线上链接和验收证据之间可直接追溯。

## 2026-08-24 · 系统设置立绘舞台固定

- **开工三格**：目标是让透明角色立绘不再撑高系统设置页；红线是不修改设置表单、世界书或存档行为；验收是六个分类各有本地立绘、桌面和手机页面高度稳定且设置内容仍可滚动。
- **变更**：补入丁原、郭嘉、李儒、刘备、孙权、曹操六张用户指定的透明立绘，按既有 `officer.*` 稳定 ID 覆盖本地 `portrait.png`。设置页将 API 分类补入丁原映射；立绘容器改为固定高度舞台，图片绝对定位并以 `object-fit: contain` 在舞台内适配，避免自然图片高度进入 Flex 布局计算。
- **验收证据**：`npm run lint`、`npm run typecheck` 与 `npm run build` 均通过。浏览器逐项切换六个分类：六张本地 PNG 均 `complete=true`；桌面立绘舞台固定为 `294×524`，页面高度保持 `738`（视口 `720`），设置面板独立滚动；手机舞台固定为 `342×220`。浏览器控制台 error 为 `0`。素材来源已按用户指定路径纳入，但不改变既有公开素材授权状态。
- **下一步**：等待用户确认设置页视觉细节；如仍需调整，优先依据实际截图微调舞台宽度、定位和移动端是否保留立绘，再处理下一处前端问题。

## 2026-08-24 · 中枢定位工具与旧游玩策略 HUD 清理

- **开工三格**：目标是移除中枢坐标标注，并清空进入叙事后的旧内政、军务、人物、事务、纪事等 UI 与交互；红线是不删除存档、引擎公式、记忆、世界书或军师数据层；验收是中枢无定位覆盖层和切换按钮，进入叙事不再提供旧策略操作。
- **变更**：删除 `HubLayoutGuides` 组件及其中枢准星/网格/点击锁点行为；中枢按钮去除仅供定位的 `data-layout-*` 标记。删除未引用的旧版 `GameScreen.tsx`。`GameScreenReset` 删除原内政、军务、人物、事务、纪事、回合结算及叙事输入 UI，只留下回到中枢的导航边界，为逐步重建游玩界面预留空白。
- **验收证据**：`npm run typecheck`、`npm run lint`、`npm run build` 均通过。浏览器从一个既有周目进入中枢，`切换中枢坐标标注`、`data-layout-root` 和 `data-layout-id` 均不存在；进入叙事后 DOM 仅包含“返回中枢”和军师助手入口，未检出内政、军务、人物、事务、纪事或“结算本旬”，控制台 error 为 `0`。
- **下一步**：以现在的空游玩页为起点，先由用户确定第一版叙事页的页面分区、固定信息和一次输入到生成结果的最小交互，再逐项补回必要 UI。

## 2026-08-24 · 游玩页三栏骨架

- **开工三格**：目标是先确定游玩页的导航区、中央叙事区和右侧基本状态区；红线是不恢复旧策略操作或编辑行为；验收是桌面清晰三栏、窄屏不挤压，状态区只读显示当前周目事实。
- **变更**：`GameScreenReset` 读取已有 `GameState` 的日期、主角、身份、阵营、所在地和当前事态，仅作为右侧只读投影。左侧保留当前“叙事”定位与返回中枢，中央预留叙事阅读空间；没有接入输入、生成、回合或策略功能。
- **验收证据**：`npm run typecheck`、`npm run lint` 和 `npm run build` 通过。浏览器桌面 `1280px` 下三栏宽度为导航 `208px`、叙事 `704px`、状态 `288px`，同高 `672px`；`390px` 宽度下无横向溢出，按叙事、状态、导航垂直排列。浏览器控制台 error 为 `0`。
- **下一步**：由用户确定中央叙事区第一版的内容顺序，例如先接入历史消息阅读，或先设计底部输入/发送区；本切片不预设旧策略模块回归方式。

## 2026-08-24 · 岁月史录阅读与输入骨架

- **开工三格**：目标是将中央区确立为“岁月史录”，定义旁白与对白两类渲染结构，并加入输入与笔形发送按钮；红线是不从文本猜消息类型、不接入未经设计的模型提交链、不恢复旧策略 UI；验收是标题居中、空态和输入区可见、对话结构有独立可复用渲染边界。
- **变更**：新增 `docs/architecture/NARRATIVE_RENDERING_CONTRACT.md`，规定 `narration` 连续正文与 `dialogue` 头像/姓名/气泡的语义来源与提交边界。`GameScreenReset` 预留 `NarrativeBlock` 判别联合类型和渲染组件，但当前消息列表保持空态；输入框 placeholder 为“请编绘你的历史”，右侧为带框笔形发送按钮。
- **验收证据**：`npm run typecheck`、`npm run lint` 与 `npm run build` 通过。浏览器桌面显示居中“岁月史录”、空态与输入栏，placeholder 为“请编绘你的历史”，笔形按钮存在；`390px` 手机视口下无横向溢出，输入框为 `263×69px`、发送按钮为 `48×48px`，控制台 error 为 `0`。发送按钮当前有意不写入任何数据。
- **下一步**：用户可指定输入提交后应先走本地消息草稿、真实模型生成，还是先完成旁白/对白的输出 Marker；在此之前不让视觉骨架自行猜测正文结构。

## 2026-08-24 · 右栏角色身份牌

- **开工三格**：目标是用角色立绘、姓名、主义与军令令牌替代通用基本状态栏；红线是不让图片固有尺寸改变布局、不新增未经确认的军令持久化字段；验收是现有档案的立绘被裁入固定 3:4 框，身份字段只读且布局稳定。
- **变更**：右栏使用 `getCharacterAsset(主角.姓名)` 的稳定映射，固定 `aspect-ratio: 3 / 4` 并用 `object-contain` 适配透明立绘；素材不可用时在同一框内回退为姓名首字。姓名使用深棕大字，主义读取 `武将能力.主义` 并渲染为印记式徽章。军令令牌当前显示待接受、进行中、执行中、可结算、待结算任务的派生数量，不写入 `GameState`。
- **验收证据**：`npm run typecheck`、`npm run lint` 与 `npm run build` 通过。浏览器在马腾存档中命中本地 `officer.ma-teng/portrait.png`，立绘加载完成，舞台为 `240×320px`（比例 `0.750`），姓名为马腾、主义为割据、军令为 3 条。`390px` 手机视口无横向溢出，角色框仍为 `240×320px`；浏览器控制台 error 为 `0`。
- **下一步**：用户可继续指定左侧导航应有哪些可见入口，或开始将“请编绘你的历史”接入受控的本地消息草稿，再进入模型生成与保存链。

## 2026-08-24 · 游玩人物名录第一切片

- **开工三格**：目标是在游玩导航的“叙事”下加入“人物”，以中央栏内部页面替换方式提供人物查询；红线是不恢复旧策略 HUD、不让筛选状态写入存档、不为未保存势力字段的人物编造君主归属；验收是搜索、在场/离场、势力筛选与五维排序可运行，并在窄屏保持无横向溢出。
- **事实边界**：`createPeopleViewModel` 只从 `GameState` 派生只读投影。当前主角与 `人际.部下` 定义为“在场”；未进入部下的 `人际.关系网` 定义为“离场”。部下默认归属当前 `势力.阵营领袖`；关系网中仅在已有扩展字段含“势力/阵营/君主”时展示，缺失时明确标为“未记录”。完整剧本全人物的势力归属需要后续将 SAN14 剧本资料与周目状态合并，本切片没有伪造该数据。
- **变更**：`GameScreenReset` 增加中央栏的 `chronicle / people` 局部视图切换；人物页为“左侧筛选栏 + 右侧详情/名录”布局。左栏提供搜索、在场/离场、势力与统率/武力/智力/政治/魅力降序排序；右栏只展示当前选择人物的立绘、位置、身份摘要及五维。新增 `peopleViewModel.ts`，使数据归类、筛选和排序脱离 React 组件并可独立测试。
- **验证与证据**：`peopleViewModel.test.ts` 覆盖主角/部下归入在场、关系网人物归入离场并可搜索、离场势力不虚构。`npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 均通过。浏览器以张角新周目实测：人物页出现张角、张宝、张梁；切换武力排序与搜索“张梁”后只显示张梁且武力值为 80。390px 宽度下 `scrollWidth=380`、`clientWidth=380`，无横向溢出。
- **构建说明**：验收期间一次并行的开发服务器热更新仍引用旧模块快照，出现了旧预设类型与 Prompt 热更新报错；以当前源码重新执行完整 build 后已通过。本切片不将该瞬态开发服务日志计作人物页功能问题。
- **下一切片**：由用户定义人物大栏下一层信息的展示优先级。推荐先补“基本资料、关系、个性、战法”四个只读分区，继续只读取正式状态与已验证 SAN14 静态档案；在此之前不把人物名录误扩展为招募、任命或策略操作入口。

## 2026-08-24 · 人物名录交互重排

- **开工三格**：目标是将人物列表收回左侧，形成“搜索 → 主角 → 在场人物 → 离场人物”的折叠名录；红线是不把筛选/排序常驻成表单、不在头像名录重复显示文字资料、不改变人物状态；验收是组可折叠、头像可选中、在场人物小控制入口可筛选/排序并即时影响头像列表。
- **变更**：左栏改为三组折叠抽屉，角色按钮只保留头像、选中框与无障碍名称/悬浮提示，右侧仍只展示选中角色详情。“在场人物”标题右侧的滑杆按钮打开一个紧凑控制层，先切换“筛选 / 排序”，再选择势力或五维降序；筛选和排序只影响该在场头像组。搜索仍作用于三组人物投影，离场组保持可折叠但不引入未设计的招募操作。
- **验证与证据**：`npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 均通过。浏览器实测在场组折叠后张宝/张梁头像按钮不再存在；选择“武力由高至低”后顺序为张梁、张宝；势力筛选可选当前领袖张角。390px 下 `scrollWidth=380`、`clientWidth=380`，头像名录按钮文字内容为空，浏览器控制台 error 为 0。
- **下一切片**：人物详情区保持现在的只读基础档案，等待用户指定“基本资料、关系、个性、战法”四类信息的具体视觉与顺序后，再逐项接入。

## 2026-08-24 · API 配置空间与人物行修订

- **开工三格**：目标是扩大 API 编辑区域并让模型可选择，同时将人物名录改为单行角色条目；红线是不修改 API 密钥、不把模型列表凭空当作服务商真实返回、不重写在场/离场的提示词状态边界；验收是模型输入可从建议中选择但仍支持手动输入，人物行含头像、姓名和势力标注。
- **变更**：API 页专用收窄左侧设置导航和服务商栏，使配置大框优先占剩余宽度。模型名称输入接入原生 `datalist`，建议来源按“服务商已获取模型 → 已保存配置模型 → 常用兼容模型”合并；点击“获取”后仅把服务商实际返回的模型加入前一类，不改变用户已填写的 API 配置。人物名录改为每行一个角色，保留头像、姓名和势力小标注；本次不改 `createPeopleViewModel` 的在场/离场判定，状态继续由现有叙事/提示词写回链控制。
- **验证与证据**：浏览器 API 页实测系统导航 `208px`、服务商栏 `168px`、配置面板 `434px`，模型输入显示为可输入的组合框并有 13 个建议选项。人物名录实测每行 `170×62px`，张宝/张梁条目均含姓名与张角势力标注。浏览器控制台 error 为 0。`npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 通过。
- **下一切片**：按用户下一步对人物详情区或叙事页的具体指导继续；若需要调整在场/离场，先单独定义提示词输出字段、状态 owner 和存档恢复规则，再改展示层。

## 2026-08-24 · 人物基本信息档案

- **开工三格**：目标是在不改变人物状态、关系网和在场/离场判定的前提下，完成固定身份框下的“基本信息”可读档案；红线是 UI 不写回正式存档、不用缺失运行态字段虚构事实，且状态与关系栏只保留未启用视觉位；验收是出生年和年龄、五维、金蓝红个性、政策、战法、阵型均能从运行态或 SAN14 静态档案稳定显示。
- **数据边界**：`GameState` 的武将能力优先作为当前周目的权威事实；`characterArchive.ts` 只补足 SAN14 固定档案，尤其是出生年。年龄统一为“剧本年份 - 出生年”，无出生年时显示“生年未载”。个性与战法会过滤空名称后再决定是否回退档案，避免空白占位遮蔽真实资料。
- **变更**：人物详情保留 3:4 固定立绘框与身份摘要，新增出生年/年龄；基本信息区加入 SVG 五维雷达图与数值、金/蓝/红个性标签、政策等级、战法效果及阵型适性。五种能力区块用独立卡片和不同的信息密度排版，避免将角色资料混成一张长文本。
- **验证证据**：`npm run lint`、`npm run typecheck`、`npm test`（33 pass, 0 fail）与 `npm run build` 均通过。浏览器新开 184 年张角周目，张角显示“生于 140 年 · 44 岁”、五维总计 378 与六项战法；切换张梁后显示“生于 153 年 · 31 岁”、五维 78/80/70/53/82、开发设施 Lv.4、四项战法和三项阵型。刷新后控制台 warning/error 为 0，桌面宽度下 `scrollWidth=clientWidth=1270`。
- **下一切片（开工三格草案）**：目标是由用户指定“人物状态”栏想呈现的真实字段和交互；红线是不把 LLM 草稿、模型原文或仅 UI 临时值伪装成正式人物状态；验收需覆盖“状态来源 → UI 展示 → 存档恢复”的完整读取链。实施前重新核对独立叙事应用的状态 owner、提交和保存规则。

## 2026-08-24 · v1.0.1 中文版本发布

- **开工三格**：目标是将已验证的世界书、游玩页和人物档案改动收口为可追溯的 `v1.0.1`；红线是不提交密钥、浏览器本地数据、RAG 派生数据或构建产物，不把静态 Pages 误述为后端 AI 部署；验收是版本号、中文变更日志、提交、注释 tag 与远端 `main` 一致。
- **版本产物**：应用包版本从 `1.0.0` 升为 `1.0.1`，启动页与系统配置显示同步更新。新增 `CHANGELOG.md`，按“新增 / 修改 / 修复 / 验证与边界”记录中文发布说明；README 首页更新为当前 `v1.0.1` 并链接 tag。
- **发布证据**：`npm run lint`、`npm run typecheck`、`npm test`（33 pass, 0 fail）、`npm run build` 全部通过；暂存后 `npm run public:check` 通过，扫描 409 个文件。正式提交为 `b3988bf`，说明为“v1.0.1: 世界书移植、岁月史录重构与人物档案”；已创建并推送注释标签 `v1.0.1` 至 `origin`。
- **边界与回滚**：此次仅发布静态前端与源码版本；AI Gateway、远程模型和 Embedding 不随 GitHub Pages 上线。需要回退时可从 GitHub 的 `v1.0` tag 检出旧版本；升级不包含正式存档 Schema 迁移。
- **下一切片**：人物详情继续前，先定义“人物状态”正式字段的 owner、提交来源与存档恢复证据，再接 UI，避免把模型草稿或展示状态当作人物事实。
