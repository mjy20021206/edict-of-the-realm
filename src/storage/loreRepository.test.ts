import assert from 'node:assert/strict';
import { defaultLoreProfile, exportLoreProfile, mergeBuiltInBook, normalizeLoreProfile, type LoreBook } from './loreRepository';

const defaults = defaultLoreProfile();
assert.equal(defaults.version, 1);
assert.ok(defaults.entries.some((entry) => entry.constant));
assert.equal(defaults.worldbooks[0].name, '源世界书 · 三国令基本盘');
assert.equal(defaults.worldbooks[0].builtIn, true);
assert.ok(defaults.worldbooks[0].entries.length >= 90, '源世界书有效条目基线');
assert.ok(
  defaults.worldbooks[0].entries.filter((entry) => entry.kind === 'character').every((entry) => entry.id.includes('.controller.')),
  '人物档案本体已去重：character 条目必须全部是控制器，不得携带重复档案',
);
const scenarioIds = new Set(defaults.worldbooks[0].entries.filter((entry) => entry.scenarioId).map((entry) => entry.scenarioId));
for (const id of ['184', '190', '191', '194', '200', '207', '208', '217', '219', '227', '238']) {
  assert.ok(scenarioIds.has(id), `剧本 ${id} 应有 scenarioId 路由条目`);
}
assert.ok(defaults.worldbooks[0].entries.filter((entry) => entry.kind === 'location').length >= 15, '城市条目基线');
assert.ok(defaults.worldbooks[0].entries.some((entry) => entry.id === 'imported.controller.曹操' && entry.keywords.includes('孟德')));
assert.ok(defaults.worldbooks[0].entries.some((entry) => entry.id === 'imported.controller.曹操' && entry.sourceFile?.includes('控制器_曹操.md') && entry.sourceContent?.includes('getwi')));
assert.ok(defaults.worldbooks[0].entries.some((entry) => entry.id === 'imported.system.mvu-update' && entry.injectionTarget === 'writeback'));
assert.ok(defaults.worldbooks[0].entries.some((entry) => entry.id.includes('initvar-变量初始化') && entry.enabled === false));
assert.equal(defaults.contentMode, 'safe');

const normalized = normalizeLoreProfile({
  enabled: false,
  maxContextChars: 999999,
  entries: [
    { id: ' x ', name: '', enabled: true, constant: false, keywords: ['洛阳', ' 洛阳 ', 3], content: ' 朝廷旧事 ', priority: 999999, contentMode: 'adult', injectionTarget: 'narrative', kind: 'topic', source: 'imported', safetyNotes: ['仅限成人角色'] },
    { id: 'empty', name: '空', content: '' },
  ],
});
assert.equal(normalized.enabled, false);
assert.equal(normalized.maxContextChars, 24000);
assert.equal(normalized.entries.length, 1);
assert.deepEqual(normalized.entries[0].keywords, ['洛阳']);
assert.equal(normalized.entries[0].priority, 10000);
assert.equal(normalized.entries[0].contentMode, 'adult');
assert.equal(normalized.entries[0].injectionTarget, 'narrative');
assert.equal(normalized.entries[0].source, 'imported');
assert.deepEqual(normalized.entries[0].safetyNotes, ['仅限成人角色']);
assert.equal(JSON.parse(exportLoreProfile(normalized)).entries[0].content, '朝廷旧事');

// 内容包版本升级：旧版存档合并到当前内置书（内容修正传播、用户开关保留、自建条目不丢）
const builtIn = defaults.worldbooks[0];
const staleBook: LoreBook = {
  ...builtIn,
  version: 'v1.stale',
  enabled: false,
  entries: [
    { ...builtIn.entries[0], content: '旧内容', enabled: false },
    { id: 'user-extra', name: '我的条目', enabled: true, constant: false, keywords: ['自定义'], content: '用户自建内容', priority: 100, kind: 'custom', contentMode: 'all', injectionTarget: 'all', source: 'user' },
  ],
};
const upgradedBook = mergeBuiltInBook(builtIn, staleBook);
assert.equal(upgradedBook.version, builtIn.version, '升级后版本取内置书版本');
assert.equal(upgradedBook.entries.length, builtIn.entries.length + 1, '用户自建条目保留在书内');
const mergedFirst = upgradedBook.entries.find((entry) => entry.id === builtIn.entries[0].id);
assert.ok(mergedFirst && mergedFirst.content !== '旧内容' && mergedFirst.enabled === false, '同 ID 条目：内容修正传播且用户开关保留');
assert.ok(upgradedBook.entries.some((entry) => entry.id === 'user-extra'), '用户自建条目不丢');

// normalize 保留版本指纹（存取往返不丢失升级标记）
const versioned = normalizeLoreProfile({ worldbooks: [{ id: 'imported-source-worldbook', version: 'v1.abc', name: 'x', entries: [{ id: 'e', name: 'E', content: '正文' }] }] });
assert.equal(versioned.worldbooks[0].version, 'v1.abc');
assert.ok((defaultLoreProfile().worldbooks[0].version ?? '').startsWith('v1.'), '内置书必须携带版本指纹');

const nested = normalizeLoreProfile({
  worldbooks: [{ id: 'custom', name: '自定义', entries: [{ id: 'x', name: 'X', content: '正文', keywords: ['甲', '乙'], logic: 'all' }] }],
});
assert.equal(nested.worldbooks[0].entries[0].logic, 'all');
assert.equal(nested.entries[0].id, 'x');

console.log('loreRepository tests passed');
