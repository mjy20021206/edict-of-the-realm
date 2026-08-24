# 静态资源发布审计

审计日期：2026-08-21。此文件只记录发布风险，不代表素材已获得公开授权。

## 当前盘点

| 指标 | 结果 |
| --- | ---: |
| `public/` 文件数 | 102 |
| 总体积 | 200.14 MiB |
| 大于 1 MiB 的文件 | 84 |
| 最大单文件 | 6.45 MiB |

## 离线媒体契约

`node scripts/generate-media-manifest.mjs` 生成 `media-manifest.json`，为 `public/` 中的 102 个本地资源记录稳定 ID、相对路径、字节数、SHA-256、生命周期和预加载级别。基于 TavernWeave 媒体清单校验器的结果：102/102 文件存在且哈希匹配；预加载计划为 eager 9 个/12.48 MB、lazy 10 个/23.22 MB、on-demand 83 个/174.16 MB，未发生网络请求。

该清单的 `provenance.status` 仍为 `pending-owner-review`，每个资源的 `provenance.status` 仍为 `unverified`。哈希只能证明当前本地字节稳定，不能证明作者、版权或公开再分发权；授权确认前不得把校验通过理解为可以公开。

逐项审查记录位于 [media-provenance-review.json](media-provenance-review.json)，可用 `npm run media:provenance` 从当前媒体 manifest 重新生成。生成器会按稳定 asset ID 合并已有人工填写内容，不会用空模板覆盖已记录的来源。当前 102 项均为 `needs-owner-confirmation`，所以公开发布仍被阻断。

体积主要来自角色 `portrait.png`、背景图片、`bg.mp4` 与 `bgm.mp3`。Vite 会把 `public/` 复制到静态构建产物，因此它们会进入 GitHub Pages 发布包；文件不会全部在首屏同时下载，但仓库与部署产物仍会变大。

## 发布前必须确认

- 每一张立绘、头像、背景、视频、音效和字体都具备公开再分发许可，或已由项目拥有者创作/授权。
- 针对第三方素材建立来源、作者、许可、原始链接与改动说明；不能确认的资源不应进入公开仓库。
- 保留原始素材时，后续优化应生成 WebP/AVIF 或按需尺寸副本，不要覆盖唯一原件。
- 压缩、改格式或引入 CDN 是性能优化切片，需在真实浏览器网络测试后实施；它们不属于本次 AI/发布工程切片。

## 当前结论

工程可构建，但公开发布尚未就绪：资产授权仍是阻断项。源码许可证已加入 [LICENSE](../../LICENSE)，其范围明确排除未经确认的媒体、SAN14 派生数据和参考资料；不能仅因为资源位于 `public/` 就推定可以公开分发。
