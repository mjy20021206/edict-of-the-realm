# Project Structure and Dependency Rules

## 目录树

```text
sgk-rpg/
├─ src/                       # 浏览器应用源码
│  ├─ app/                    # 应用装配层
│  │  ├─ App.tsx              # 顶层页面状态与路由装配
│  │  └─ styles.css           # 全局主题、基础样式
│  ├─ ui/                     # React 表现层
│  │  ├─ screens/             # 完整页面
│  │  ├─ panels/              # 页面内大型功能区
│  │  ├─ components/          # 可复用 UI 与基础组件
│  │  ├─ hooks/               # UI 到领域能力的门面
│  │  └─ models/              # 只读 ViewModel / Selector
│  ├─ engine/                 # 纯 TypeScript 领域层
│  │  ├─ state/               # Schema、初始化、投影、Patch
│  │  ├─ turn/                # LLM 回合编排
│  │  ├─ llm/                 # 模型网关和任务路由
│  │  ├─ agent/               # LangChain Tools、LangGraph Agent 与只读军师流程
│  │  ├─ memory/              # 摘要、Embedding、检索和 RAG
│  │  └─ sim/                 # 确定性数值模拟
│  ├─ content/                # 游戏静态内容与 Prompt
│  ├─ storage/                # IndexedDB 与提交事务
│  ├─ lib/                    # 无业务归属的小型通用工具
│  └─ main.tsx                # 唯一浏览器入口
├─ server/                    # 可信 Node 边界
│  ├─ api/                    # HTTP 路由与进程入口
│  └─ services/               # 第三方服务适配及其测试
├─ public/                    # 原样发布的媒体和人物资产
├─ scripts/                   # 工程脚本
├─ docs/
│  ├─ architecture/           # 架构和约束
│  ├─ product/                # 产品路线
│  └─ evidence/               # 验收证据
├─ UI/                        # English-named design input, not runtime code
└─ package.json               # 工程命令和依赖
```

## 依赖方向

```text
app -> ui -> engine/content
          -> storage
server/api -> server/services
```

规则：

1. `engine/` 不导入 React、DOM、UI 或 IndexedDB。
2. `content/` 保存静态游戏内容，不执行持久化副作用。
3. `storage/` 负责持久化，不渲染 UI。
4. `ui/` 可以读取领域类型，通过 Hook/Command 执行动作；页面不直接调用 `dbPut`。
5. `server/` 不导入浏览器源码，不访问前端 IndexedDB。
6. 浏览器不能读取服务端环境变量或第三方 API Key。
7. 跨前端目录优先使用 `@/`；服务端使用相对 ESM 路径。

## 文件命名

- React 组件：`PascalCase.tsx`
- Hook：`useName.ts`
- 纯逻辑与仓库：`camelCase.ts`
- 单元测试：与被测模块邻近的 `*.test.ts`，服务端测试放 `services/__tests__/`
- JSON 数据：使用稳定业务名称，不把版本号写进临时文件名
- 文档：小写连字符或清晰英文名，按 `architecture/product/evidence` 分类

## 测试归属

- 领域纯函数测试与源码邻近，便于发现行为契约。
- 服务端外部请求使用可注入 `fetch` 做契约测试，真实联网只作为集成验收。
- 浏览器截图只放 `docs/evidence/`，不混入源码目录。
- `scripts/run-core-tests.mjs` 是当前测试清单；新增测试必须注册到该清单，直到迁移到统一测试运行器。

## Non-production Inputs

- `UI/`：用户收集的视觉代码片段，仅供重构时参考。
- 工作区根的 `参考卡/`：视觉和角色卡参考。
- 工作区根的 `ST开发指南DB/`：开发知识库。
- 工作区根的 `san14pk-helper-master/`：外部 SAN14 数据参考库。
- 工作区根的 `契约/`：跨阶段设计契约。

这些目录不得被构建脚本隐式扫描，也不得为了整理应用源码而移动。

## 后续结构债务

`src/app/App.tsx` 仍承担主菜单、开局流程和系统设置等多个页面职责。当前只完成物理归档，没有混入行为重写。后续应按功能逐步拆到 `ui/screens/`，每次只拆一个可验收页面并保持路由行为不变。
