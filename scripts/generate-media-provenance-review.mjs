import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(projectRoot, 'docs', 'deployment', 'media-manifest.json');
const reviewPath = join(projectRoot, 'docs', 'deployment', 'media-provenance-review.json');
const reviewMarkdownPath = join(projectRoot, 'docs', 'deployment', 'media-provenance-review.md');

const defaultReview = {
  status: 'needs-owner-confirmation',
  owner: '',
  author: '',
  sourceUrl: '',
  license: '',
  attribution: '',
  modification: '',
  redistributionAllowed: null,
  replacementRequired: null,
  notes: '',
};

if (!existsSync(manifestPath)) throw new Error(`Missing media manifest: ${manifestPath}`);

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const existing = existsSync(reviewPath) ? JSON.parse(readFileSync(reviewPath, 'utf8')) : null;
const previousById = new Map((existing?.assets ?? []).map((asset) => [asset.assetId, asset.review]));

const assets = manifest.assets.map((asset) => ({
  assetId: asset.id,
  path: asset.source.path,
  kind: asset.kind,
  bytes: asset.bytes,
  sha256: asset.sha256,
  review: { ...defaultReview, ...(previousById.get(asset.id) ?? {}) },
}));

const statusCounts = assets.reduce((counts, asset) => {
  counts[asset.review.status] = (counts[asset.review.status] ?? 0) + 1;
  return counts;
}, {});

const output = {
  schemaVersion: 1,
  generatedFrom: 'docs/deployment/media-manifest.json',
  generatedOn: '2026-08-21',
  releaseStatus: Object.keys(statusCounts).every((status) => status === 'approved')
    ? 'eligible-pending-final-gates'
    : 'blocked-pending-owner-review',
  instructions: [
    'Fill one review object per asset; do not infer rights from a filename or hash.',
    'Use approved only when the owner can show the source, author and redistribution permission.',
    'Use replace when the asset cannot be redistributed and must be swapped before public release.',
    'This ledger does not grant rights and does not include private credentials.',
  ],
  statusCounts,
  assets,
};

writeFileSync(reviewPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

const rows = assets.map((asset) => {
  const review = asset.review;
  const source = review.sourceUrl || '待填写';
  const license = review.license || '待确认';
  return `| ${asset.assetId} | \`${asset.path}\` | ${asset.kind} | ${review.status} | ${license} | ${source} |`;
});

const markdown = `# 媒体来源与再分发审查台账\n\n` +
  `生成自 [media-manifest.json](media-manifest.json)，共 ${assets.length} 项。此台账是发布门，不是授权证明。\n\n` +
  `## 填写规则\n\n` +
  `- \`needs-owner-confirmation\`：尚未拿到来源、作者和再分发依据。\n` +
  `- \`approved\`：项目所有者已确认可公开再分发，并在 JSON 中写明来源、作者、许可证和署名要求。\n` +
  `- \`replace\`：不能公开再分发，必须替换后才能进入公开仓库。\n` +
  `- 哈希只用于确认本地文件没有被意外替换，不能证明版权。\n` +
  `- 对 SAN14 派生数据、第三方素材或参考素材，不能因为它们位于 \`public/\` 就默认拥有公开权利。\n\n` +
  `## 当前状态\n\n` +
  `- 发布状态：\`${output.releaseStatus}\`\n` +
  `- 状态计数：${Object.entries(statusCounts).map(([status, count]) => `\`${status}\` ${count}`).join('、')}\n` +
  `- 逐项可编辑记录： [media-provenance-review.json](media-provenance-review.json)\n\n` +
  `## 逐项清单\n\n` +
  `| Asset ID | Path | Kind | Status | License | Source |\n| --- | --- | --- | --- | --- | --- |\n` +
  rows.join('\n') + '\n';

writeFileSync(reviewMarkdownPath, markdown, 'utf8');
console.log(`Wrote provenance review for ${assets.length} assets (${Object.entries(statusCounts).map(([status, count]) => `${status}=${count}`).join(', ')})`);
