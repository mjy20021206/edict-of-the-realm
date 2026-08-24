import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicRoot = join(projectRoot, 'public');
const outputPath = join(projectRoot, 'docs', 'deployment', 'media-manifest.json');

const kindByExtension = new Map([
  ['.mp3', 'audio'],
  ['.wav', 'audio'],
  ['.mp4', 'video'],
  ['.png', 'image'],
  ['.svg', 'image'],
]);

const eagerPaths = new Set([
  'public/advisor-orb-kongming.png',
  'public/favicon.svg',
  'public/hub-bg.png',
  'public/icons.svg',
  'public/main-bg.png',
  'public/scenario-bg.png',
  'public/swords.png',
  'public/title-en.png',
  'public/title.png',
]);

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function stableId(publicPath, digest) {
  const readable = publicPath
    .replace(/^public\//u, '')
    .replace(/\.[^.]+$/u, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
  return `asset-${readable || 'file'}-${digest.slice(0, 10)}`;
}

function preloadFor(publicPath) {
  if (eagerPaths.has(publicPath)) return 'eager';
  if (publicPath === 'public/bgm.mp3' || publicPath === 'public/bg.mp4' || publicPath.includes('/portraits/')) return 'lazy';
  return 'on-demand';
}

function lifetimeFor(publicPath, kind) {
  if (kind === 'audio' && publicPath.includes('/sounds/')) return 'message';
  if (publicPath.includes('/characters/') || publicPath.includes('/portraits/')) return 'chat';
  return 'card';
}

if (!existsSync(publicRoot)) throw new Error(`Missing public directory: ${publicRoot}`);

const assets = walk(publicRoot)
  .map((absolutePath) => {
    const publicPath = relative(projectRoot, absolutePath).split(sep).join('/');
    const extension = publicPath.slice(publicPath.lastIndexOf('.')).toLowerCase();
    const kind = kindByExtension.get(extension);
    if (!kind) throw new Error(`Unsupported public media extension: ${publicPath}`);
    const content = readFileSync(absolutePath);
    return {
      id: stableId(publicPath, sha256(Buffer.from(publicPath))),
      kind,
      source: { type: 'local', path: publicPath },
      bytes: statSync(absolutePath).size,
      sha256: sha256(content),
      preload: preloadFor(publicPath),
      lifetime: lifetimeFor(publicPath, kind),
      fallbackAssetId: null,
      provenance: {
        status: 'unverified',
        note: 'Source/license must be reviewed before public redistribution.',
      },
    };
  })
  .sort((left, right) => left.source.path.localeCompare(right.source.path));

const manifest = {
  schemaVersion: 1,
  cardId: 'edict-of-the-realm-media',
  provenance: {
    status: 'pending-owner-review',
    note: 'Hashes prove local bytes only; they do not prove copyright or redistribution rights.',
  },
  assets,
  audio: {
    bgm: assets.filter((asset) => asset.source.path === 'public/bgm.mp3').map((asset) => asset.id),
    ambient: [],
    settings: {
      bgm: { enabled: true, mode: 'repeat_one', muted: false, volume: 40 },
    },
  },
};

writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Wrote ${assets.length} local media entries to ${relative(projectRoot, outputPath)}`);
