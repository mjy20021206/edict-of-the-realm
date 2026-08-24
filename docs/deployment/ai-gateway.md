# AI Gateway 容器部署

## 部署分层

| 层 | 交付物 | 是否保存正式游戏状态 |
| --- | --- | --- |
| GitHub Pages | React 静态游戏 | 浏览器 IndexedDB 本地存档 |
| FastAPI AI Gateway | 模型代理、Embedding、Chroma RAG | 否，只保存可重建的派生向量块 |
| Chroma named volume | `edict-rag-data` | 否，删除后可由权威世界书/SAN14/已提交记忆重建 |

GitHub Pages 不运行 Python、Node API 或持有密钥。线上模型与向量能力必须单独部署本服务，并以反向代理或云平台环境变量提供密钥。

## 本地容器启动

在项目根目录创建本机 `.env.local`（不要提交），至少按需填写 `SILICONFLOW_API_KEY`、`AGENT_MODEL_API_KEY`、`AGENT_MODEL_BASE_URL`、`AGENT_MODEL_ID`：

```powershell
docker compose up --build -d ai-gateway
docker compose ps
Invoke-RestMethod http://127.0.0.1:8790/health
```

Node 兼容层接线时，在 Node `.env.local` 中设置 `AI_GATEWAY_URL=http://127.0.0.1:8790`。浏览器仍请求 Node 的同源 `/api`，Node 再转发到 FastAPI；不设置该变量则继续使用旧 Node provider 适配器。

该适配器转发模型、Embedding，以及限定范围的静态 SAN14 RAG 查询。浏览器只能通过 `/api/rag/query` 检索公开 SAN14；Node 强制将其收束为 FastAPI `/v1/rag/query` 的 `san14 + public` 查询，不能透传 `saveId`、世界书或 Memory。军师 `search_knowledge` 优先使用该 Chroma 资料源，服务不可用时回退本地 SAN14 资料。

世界书不走在线 Chroma，因为它必须即时反映编辑。周目 Memory 只会在 Commit Kernel 的 Save ACK 后进入浏览器 IndexedDB outbox，再经受控 `/api/rag/memory/index` 同步为 Chroma 派生副本；同步失败不会影响本地记忆或游戏回合。该副本还没有接入军师实时 Memory 检索，直到回档/删档失效和重建水位完成。不要因为 Chroma 已接入静态知识与 Memory 副本就声称“全部军师上下文已向量化”。

停止服务但保留 RAG 数据：

```powershell
docker compose down
```

删除容器和派生索引（正式浏览器存档不在这里）：

```powershell
docker compose down --volumes
```

之后运行 `npm run rag:export` 并用真实 Embedding 重新索引，即可恢复 Chroma 内容。

## 已实现的运行保护

- `/health` 不返回密钥；所有响应带 `X-Request-Id`。
- 日志只记录 request ID、方法、路径、状态和延迟，不记录 Prompt、回答或密钥。
- Embedding、Agent 与 RAG 写读接口均受进程内固定窗口限流保护，默认每个客户端/接口每分钟 60 次。
- `httpx` 负责上游超时、有限重试和稳定错误码；`/v1/agent/generate` 当前是非流式接口。
- Compose 绑定到 `127.0.0.1`，默认不直接对公网暴露；公网部署应在 TLS 反向代理后配置鉴权、CORS、共享限流和监控。

## 明确未交付项

- 未验证 Docker Engine 实际启动前，不宣称容器已在本机成功运行；Compose 文件可被静态检查。
- 当前限流是单进程内存实现，多副本环境必须由 Nginx、Cloudflare、API Gateway 或 Redis 统一执行。
- 未实现 SSE 流式输出、身份账户、远程玩家存档或 Chroma 高可用备份。
- AI Gateway 不接受任意游戏状态写入，也不能替代 Commit Kernel + IndexedDB Save ACK。
