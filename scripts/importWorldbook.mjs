import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();
const sourceRoot = path.resolve(projectRoot, process.env.WORLD_BOOK_SOURCE ?? '../源/世界书');
const outputFile = path.resolve(projectRoot, 'src/content/generated/worldbook.ts');

const TOP_RULES = [
  ['世界观', { constant: true, kind: 'world_rules', priority: 900 }],
  ['剧本', { constant: true, kind: 'topic', priority: 800, scenario: true }],
  ['名录', { constant: true, kind: 'topic', priority: 750, scenario: true }],
  // [开局]向导是 ST 卡设计文档（MVU/getwi/冻结事务），与独立端运行时无关，仅保留供审查，不注入。
  ['开局', { constant: true, kind: 'system', priority: 950, enabled: false }],
  // [地点]城市条目：关键词触发（城市名+古称），不随剧本路由（地理事实跨剧本稳定，时局用轨迹式表述）。
  ['地点', { constant: false, kind: 'location', priority: 500 }],
  ['initvar', { constant: false, kind: 'system', priority: 100, enabled: false, injectionTarget: 'writeback' }],
];

// 独立端无宏系统：ST 的 {{user}} 统一替换为第二人称「你」。
function transformMacros(text) {
  return text.replace(/\{\{user\}\}/g, '你');
}

// 人物档案的势力归属段写死了 184 剧本；跨剧本注入会给出错误事实，改为按当前剧本/状态判定的指引。
function stripScenarioAffiliation(text) {
  return text.split(/(?=^## )/m).map((section) => (/^## 势力归属/.test(section)
    ? '## 势力归属\n- 依当前剧本与【当前状态】判定，勿假定固定归属。\n\n'
    : section)).join('');
}

// 从文件名（如 [剧本]184黄巾起义.md）提取剧本年份作为 scenarioId 路由键。
function scenarioIdOf(fileName) {
  return fileName.match(/(\d{3,4})/)?.[1] ?? null;
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : entry.isFile() && entry.name.endsWith('.md') ? [full] : [];
  });
}

function clean(value) {
  return value.trim().replace(/^['"]|['"]$/g, '').trim();
}

function parseList(value) {
  const raw = clean(value);
  if (!raw || /^\[\s*\]$/.test(raw) || /无/.test(raw)) return [];
  return raw.replace(/^\[|\]$/g, '').split(/[,，、|]/).map(clean).filter(Boolean);
}

function parseMeta(text) {
  const metadata = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('>')) continue;
    const body = line.replace(/^\s*>\s*/, '');
    for (const match of body.matchAll(/\*\*([^*]+)\*\*\s*:\s*([^|｜]+)/g)) metadata[clean(match[1])] = clean(match[2]);
  }
  const keys = parseList(metadata.keys ?? metadata.key ?? '');
  return {
    keys,
    enabled: metadata.enabled !== 'false',
    constant: metadata.constant === 'true',
    logic: metadata.selective === 'false' ? 'all' : 'any',
    position: metadata.position ?? 'before_char',
    depth: Number(metadata.depth ?? 4) || 4,
    insertionOrder: Number(metadata.insertion_order ?? 100) || 100,
    comment: metadata.comment ?? '',
  };
}

function titleOf(file, text) {
  const heading = text.match(/^#\s+(.+)$/m)?.[1]?.trim();
  return heading || path.basename(file, '.md').replace(/^\[[^\]]+\]/, '').replace(/^控制器_/, '').trim();
}

function bodyOf(text) {
  const lines = text.split(/\r?\n/);
  let seenHeading = false;
  let seenMeta = false;
  const body = [];
  for (const line of lines) {
    if (/^#\s+/.test(line)) { seenHeading = true; continue; }
    if (!seenHeading) continue;
    if (line.trimStart().startsWith('>')) { seenMeta = true; continue; }
    if (!seenMeta && !line.trim()) continue;
    body.push(line);
  }
  return body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function topRule(fileName) {
  const lower = fileName.toLowerCase();
  for (const [prefix, rule] of TOP_RULES) {
    if (fileName.includes(`[${prefix}]`) || lower.startsWith(prefix.toLowerCase())) return rule;
  }
  if (fileName === 'mvu_update.md') return { constant: true, kind: 'system', priority: 1000, injectionTarget: 'writeback' };
  return { constant: false, kind: 'custom', priority: 300 };
}

function sourceNote(relative, extra = '') {
  return [`源文件：源/世界书/${relative.replaceAll('\\', '/')}`, '独立端迁移：保留原文并将 ST getwi 路由扁平化为可执行条目', extra].filter(Boolean);
}

const files = walk(sourceRoot).sort((a, b) => a.localeCompare(b, 'zh-CN'));
const parsed = files.map((file) => {
  const text = fs.readFileSync(file, 'utf8');
  const relative = path.relative(sourceRoot, file);
  return { file, relative, name: titleOf(file, text), text, body: bodyOf(text), meta: parseMeta(text) };
});
// 档案按「文件名基名」建索引（控制器与档案的稳定关联键是文件名，不是标题--
// 如 控制器_张合.md / 张合.md 的正文标题却是「张郃」，按标题配对会漏）。
const archiveByFile = new Map(parsed.filter((item) => !item.relative.includes('控制器_')).map((item) => [path.basename(item.file, '.md'), item]));
const entries = [];
// 两遍扫描：先收集被控制器消费的档案（文件排序上档案在控制器之前，单遍会漏判），
// 再在生成条目时跳过它们。档案本体与控制器条目内容完全重复，不入产物；
// 权威原件仍在 源/世界书/人物/，可随时重导入复现。
const consumedArchives = new Set(parsed.filter((item) => path.basename(item.file).startsWith('控制器_')).map((item) => archiveByFile.get(path.basename(item.file, '.md').replace(/^控制器_/, ''))?.file).filter(Boolean));
const archiveOnlyFiles = [];

for (const item of parsed) {
  const isController = path.basename(item.file).startsWith('控制器_');
  if (isController) {
    const person = path.basename(item.file, '.md').replace(/^控制器_/, '');
    const archive = archiveByFile.get(person);
    const keys = item.meta.keys.length ? item.meta.keys : [person];
    entries.push({
      id: `imported.controller.${person}`,
      name: person,
      enabled: item.meta.enabled,
      constant: false,
      keywords: keys,
      logic: item.meta.logic,
      content: transformMacros(stripScenarioAffiliation(archive?.body || item.body)),
      priority: 600,
      kind: 'character',
      contentMode: 'all',
      injectionTarget: 'narrative',
      source: 'imported',
      sourceFile: item.relative,
      sourceContent: item.body,
      sourceMetadata: { position: item.meta.position, depth: item.meta.depth, insertionOrder: item.meta.insertionOrder, selective: item.meta.logic === 'all' },
      safetyNotes: sourceNote(item.relative, archive ? `档案来源：${archive.relative}；迁移变换：{{user}}->你，势力归属段改为按剧本判定` : '未找到同名档案，保留控制器正文；迁移变换：{{user}}->你，势力归属段改为按剧本判定'),
    });
    continue;
  }
  const rule = item.relative.includes('人物') ? { constant: false, kind: 'character', priority: 50, enabled: false } : topRule(path.basename(item.file));
  // 去重（lorebook-and-prompts §4「Deduplicate before shortening」）：已被控制器扁平化的档案本体
  // 不入产物——内容与控制器条目完全重复，bundle 白背 ~200KB；权威原件仍在 源/世界书/人物/，
  // 可随时重导入复现。
  if (consumedArchives.has(item.file)) {
    archiveOnlyFiles.push(item.relative);
    continue;
  }
  const scenarioId = rule.scenario ? scenarioIdOf(path.basename(item.file)) : null;
  const extraNote = rule.scenario
    ? (scenarioId ? `剧本路由：仅 ${scenarioId} 周目注入` : '未识别到剧本年份，条目禁用避免跨剧本误注入')
    : '';
  entries.push({
    id: item.relative === 'mvu_update.md' ? 'imported.system.mvu-update' : `imported.${item.relative.replaceAll('\\', '/').replace(/\.md$/i, '').replace(/[^\w\u4e00-\u9fff-]+/g, '-').replace(/-+/g, '-')}`,
    name: item.name,
    enabled: rule.scenario && !scenarioId ? false : (rule.enabled ?? item.meta.enabled),
    constant: rule.constant ?? item.meta.constant,
    keywords: rule.constant ? [] : item.meta.keys,
    logic: item.meta.logic,
    content: transformMacros(item.body || item.text.trim()),
    priority: rule.priority,
    kind: rule.kind,
    contentMode: 'all',
    injectionTarget: rule.injectionTarget ?? 'narrative',
    scenarioId: scenarioId ?? undefined,
    source: 'imported',
    sourceFile: item.relative,
    sourceMetadata: { position: item.meta.position, depth: item.meta.depth, insertionOrder: item.meta.insertionOrder, selective: item.meta.logic === 'all' },
    safetyNotes: sourceNote(item.relative, extraNote),
  });
}

// 内容包版本指纹：对内置书的内容身份字段（id/内容/关键词/优先级/路由等）计算稳定哈希。
// 运行时据此判断存档中的内置书是否落后，触发条目级合并升级（用户开关与自建条目保留）。
function contentFingerprint(bookEntries) {
  const identity = bookEntries.map((entry) => [
    entry.id, entry.content, entry.keywords.join('|'), entry.priority,
    entry.constant, entry.injectionTarget, entry.scenarioId ?? null, entry.kind, entry.contentMode,
  ]);
  let hash = 2166136261;
  for (const char of JSON.stringify(identity)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `v1.${(hash >>> 0).toString(36)}`;
}

const book = {
  id: 'imported-source-worldbook',
  version: contentFingerprint(entries),
  name: '源世界书 · 三国令基本盘',
  description: `从源/世界书全量编译的独立端世界书（${files.length} 个源文件，${entries.length} 个条目；${archiveOnlyFiles.length} 个档案本体已由控制器扁平化去重，不入产物，原件见 源/世界书/人物/）。迁移变换：{{user}}->你、人物势力归属段改为按剧本判定、[剧本]/[名录]条目按剧本年份路由、[开局]向导等设计文档默认禁用。`,
  enabled: true,
  exportable: true,
  builtIn: true,
  entries,
};

const output = `// generated from E:\\ST_project\\源\\世界书\n// do not edit manually; run: node scripts/importWorldbook.mjs\nimport type { LoreBook } from '../../storage/loreRepository';\n\nexport const IMPORTED_WORLD_BOOK = ${JSON.stringify(book, null, 2)} satisfies LoreBook;\n`;
fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, output, 'utf8');
console.log(`Imported ${files.length} source files into ${entries.length} lore entries.`);
console.log(`Controllers: ${entries.filter((entry) => entry.id.includes('.controller.')).length}; archives deduplicated out of bundle: ${archiveOnlyFiles.length}; book version: ${book.version}.`);
