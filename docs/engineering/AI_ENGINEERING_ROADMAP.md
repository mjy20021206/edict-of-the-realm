# AI 工程路线图

## 产品边界

游戏本体的正式事实由浏览器端 Commit Kernel 和 IndexedDB 存档链维护。Python 服务只处理模型 API、RAG 索引和可观察性；任何模型回答、摘要、向量或工具结果都不能绕过玩家确认直接写入 `GameState`。

## 交付顺序

| 阶段 | 交付物 | 完成标准 |
| --- | --- | --- |
| 0 | 工程规则、ADR、证据与学习文档 | 新贡献者可在 10 分钟内理解状态边界与验证命令 |
| 1 | FastAPI AI Gateway | 输入校验、异步上游调用、错误治理、pytest、健康检查 |
| 2 | Chroma 文档 RAG | 已完成：有版本/作用域 metadata 的真实资料索引、删除/重建和 golden queries |
| 3 | 受控工具闭环 | LangGraph 规划、工具调用、提案、确认与 Save ACK 分层可测 |
| 4 | Docker 与 GitHub 自动验证 | Docker/Compose、质量门禁和部署文档已就绪；待 Docker Engine 实机启动验收 |

## 不在这条路线中

- 不重写现有 React 界面、三国玩法公式或地图。
- 不将 API Key 放进 Vite bundle、存档或世界书。
- 不把 Agent 设计成拥有直接写档权限的自治执行器。
- 不同时维护多套正式数据库；向量库只保存可重建派生索引。
