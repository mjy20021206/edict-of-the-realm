import assert from 'node:assert/strict';
import { defaultLoreProfile, exportLoreProfile, normalizeLoreProfile } from './loreRepository';

const defaults = defaultLoreProfile();
assert.equal(defaults.version, 1);
assert.ok(defaults.entries.some((entry) => entry.constant));
assert.equal(defaults.worldbooks[0].name, '源世界书 · 三国令基本盘');
assert.equal(defaults.worldbooks[0].builtIn, true);
assert.ok(defaults.worldbooks[0].entries.length >= 137, '源世界书条目只增不减');
const scenarioIds = new Set(defaults.worldbooks[0].entries.filter((entry) => entry.scenarioId).map((entry) => entry.scenarioId));
for (const id of ['184', '190', '191', '194', '200', '207', '208', '217', '219', '227', '238']) {
  assert.ok(scenarioIds.has(id), `剧本 ${id} 应有 scenarioId 路由条目`);
}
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

const nested = normalizeLoreProfile({
  worldbooks: [{ id: 'custom', name: '自定义', entries: [{ id: 'x', name: 'X', content: '正文', keywords: ['甲', '乙'], logic: 'all' }] }],
});
assert.equal(nested.worldbooks[0].entries[0].logic, 'all');
assert.equal(nested.entries[0].id, 'x');

console.log('loreRepository tests passed');
