# SAN14 武将数据层

## 目标

`三国志14PK全资料V2.xlsx` 的“全武将”和“连携”工作表由生成脚本转换成版本化 JSON，再由 `src/content/san14Officers.ts` 提供只读查询。UI 不读取 Excel，也不直接依赖 JSON 字段名。

## 数据链路

```text
Excel 原文件
  -> scripts/generateSan14Reference.py
  -> generated/san14Officers.generated.json
  -> loadSan14OfficerData() 动态导入
  -> 剧本/姓名/稳定 ID/势力/状态查询
  -> 开局页或人物档案 Projection
```

稳定 ID 是 `san14.officer.<SHA-1(name) 前 12 位>`。同名人物的多行配置会先聚合，再合并政策、阵型、个性和战法；剧本状态单独从同一批源行读取，不会被能力字段覆盖。关系记录通过稳定 ID 关联，缺少关系记录时返回 `undefined`，不伪造默认关系。

## 运行边界

- 生成 JSON 是只读内容源，不是 `GameState` 的第二个写入者。
- 进入正式周目前，UI 只能消费查询结果；成为正式状态必须经过开局动作、Commit Kernel 和存档 ACK。
- 生成数据采用动态 import，避免 5.9MB 武将数据进入首屏主包。
- 数据源变更时先重新运行生成器，核对 manifest SHA-256 和数量，再运行门禁。

## 已验证契约

- 1104 名唯一武将、36 个剧本、1043 条关系记录。
- 曹操在“184/2 黄巾起义”归属何进，张角在同一剧本为君主。
- 五维、主义、政策、阵型、个性、战法均可查询。
- 同一稳定 ID 的重复加载复用 Promise；不存在的人物不产生关系。
- `npm test`、`npm run typecheck`、`npm run lint`、`npm run build` 已通过。
