# Compose 实机验收

这份验收只证明 FastAPI AI Gateway 的容器边界和 Chroma 派生索引持久化，不证明 GitHub Pages、Node API 或远程模型已经上线。

## 命令

在项目根目录运行：

```powershell
npm run verify:compose
```

验收器会创建随机的 Compose project 名称和 volume，执行：

1. `docker compose up --build -d ai-gateway`
2. 轮询 `GET /health`
3. 写入一个带 `save_id + revision` 的隔离 Memory 文档
4. 查询并确认索引命中
5. 重启容器，再次查询并确认文档仍存在
6. 使用 `replace_collection=true` 写入新的权威文档，确认旧文档被重建清除、新文档命中
7. 按 `document_id + save_id` 删除，再查询确认删除生效
8. `docker compose down --volumes` 清理测试容器和派生 volume

测试文档不属于任何玩家存档，不会写入浏览器 IndexedDB。

验收器会加载一个临时 Compose override，把 `SILICONFLOW_API_KEY`、Agent provider
地址/模型和 Agent key 清空，因此这条测试只使用网关内置的确定性 hash embedding，
不会读取或调用本机 `.env.local` 中的远程凭据。override 文件会在退出时删除。

## 失败含义

- `status=passed`：本机 Docker Engine、Compose、FastAPI、Chroma volume 和健康检查均有真实运行证据。
- `status=blocked-or-failed`：Engine 不可用、镜像构建失败、健康检查超时或契约失败。命令退出码为 `2`，不得把它当成部署成功。
- 没有 Docker Engine 时，`docker compose config --quiet` 只能证明 YAML 静态有效，不能替代本验收。

## 当前记录

2026-08-21：Docker CLI 29.5.3 和 Compose v5.1.4 已安装。首次检查时 daemon 未启动；随后启动 Docker Desktop，`npm run verify:compose` 已真实通过健康检查、索引、重启持久化、replace-collection 重建、作用域删除和自动清理。具体 project 名称与 revision 见工程证据日志。
