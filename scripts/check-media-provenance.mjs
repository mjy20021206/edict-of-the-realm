import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const requireApproved = process.argv.includes('--require-approved');
const manifestPath = join(root, 'docs', 'deployment', 'media-manifest.json');
const reviewPath = join(root, 'docs', 'deployment', 'media-provenance-review.json');
const validStatuses = new Set(['needs-owner-confirmation', 'approved', 'replace']);

function readJson(path) {
  if (!existsSync(path)) throw new Error(`missing file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

const manifest = readJson(manifestPath);
const review = readJson(reviewPath);
const manifestById = new Map(manifest.assets.map((asset) => [asset.id, asset]));
const reviewById = new Map(review.assets.map((asset) => [asset.assetId, asset]));
const problems = [];

for (const asset of manifest.assets) {
  const entry = reviewById.get(asset.id);
  if (!entry) {
    problems.push(`missing review entry: ${asset.id}`);
    continue;
  }
  if (entry.path !== asset.source.path) problems.push(`path mismatch: ${asset.id}`);
  if (entry.bytes !== asset.bytes) problems.push(`byte mismatch: ${asset.id}`);
  if (entry.sha256 !== asset.sha256) problems.push(`sha256 mismatch: ${asset.id}`);
  const status = entry.review?.status;
  if (!validStatuses.has(status)) problems.push(`invalid status for ${asset.id}: ${status ?? '<empty>'}`);
  if (status === 'approved') {
    const required = ['owner', 'author', 'sourceUrl', 'license'];
    for (const field of required) {
      if (!entry.review[field]) problems.push(`approved asset missing ${field}: ${asset.id}`);
    }
    if (entry.review.redistributionAllowed !== true) problems.push(`approved asset is not marked redistributable: ${asset.id}`);
    if (entry.review.replacementRequired === true) problems.push(`approved asset still marked for replacement: ${asset.id}`);
  }
  if (status === 'replace' && entry.review.replacementRequired !== true) {
    problems.push(`replace asset must set replacementRequired=true: ${asset.id}`);
  }
}

for (const assetId of reviewById.keys()) {
  if (!manifestById.has(assetId)) problems.push(`review entry is not in manifest: ${assetId}`);
}

const pending = review.assets.filter((asset) => asset.review?.status !== 'approved');
if (requireApproved && pending.length) problems.push(`${pending.length} asset(s) are not approved for public redistribution`);

if (problems.length) {
  console.error(`Media provenance check failed${requireApproved ? ' (strict)' : ''}:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}

console.log(`media provenance check passed (${review.assets.length} entries${requireApproved ? ', all approved' : ''})`);
