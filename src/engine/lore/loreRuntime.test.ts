import assert from 'node:assert/strict';
import { compileLoreContext, selectLore, type LoreEntry } from './loreRuntime';

const entries: LoreEntry[] = [
  { id: 'rules', name: '世界底线', enabled: true, constant: true, keywords: [], content: '历史人物遵循各自立场。', priority: 1000 },
  { id: 'luoyang', name: '洛阳', enabled: true, constant: false, keywords: ['洛阳', '雒阳'], content: '洛阳是汉帝国都城。', priority: 200 },
  { id: 'yellow-turban', name: '黄巾', enabled: true, constant: false, keywords: ['黄巾'], content: '黄巾军以太平道聚众。', priority: 300 },
  { id: 'disabled', name: '禁用', enabled: false, constant: true, keywords: [], content: '不可出现。', priority: 9999 },
];

const allMatch = selectLore({
  entries: [{ id: 'all', name: '全部关键词', enabled: true, constant: false, logic: 'all', keywords: ['甲', '乙'], content: '全部命中', priority: 1 }],
  history: [], playerInput: '甲', maxChars: 100,
});
assert.equal(allMatch.selectedIds.length, 0);

const selected = selectLore({ entries, history: [], playerInput: '我准备前往雒阳查探黄巾消息', maxChars: 200 });
assert.deepEqual(selected.selectedIds, ['rules', 'yellow-turban', 'luoyang']);
assert.ok(compileLoreContext(selected).startsWith('【世界书命中】'));
assert.ok(selected.context.includes('洛阳是汉帝国都城。'));
assert.equal(selected.trace.find((item) => item.entryId === 'disabled')?.status, 'disabled');

const negative = selectLore({ entries, history: [], playerInput: '今日在许昌休整', maxChars: 200 });
assert.deepEqual(negative.selectedIds, ['rules']);
assert.equal(negative.trace.find((item) => item.entryId === 'luoyang')?.status, 'not-matched');

const historyHit = selectLore({ entries, history: [{ role: 'assistant', content: '远处可见洛阳城门。' }], playerInput: '继续', maxChars: 200 });
assert.ok(historyHit.selectedIds.includes('luoyang'));

const tight = selectLore({ entries, history: [], playerInput: '黄巾', maxChars: 5 });
assert.equal(tight.selectedIds.length, 0);
assert.equal(tight.trace.find((item) => item.entryId === 'rules')?.status, 'budget-dropped');
assert.equal(tight.trace.find((item) => item.entryId === 'yellow-turban')?.status, 'budget-dropped');

const stable = selectLore({ entries: [entries[2], entries[1]], history: [], playerInput: '洛阳黄巾', maxChars: 200 });
assert.deepEqual(stable.selectedIds, ['yellow-turban', 'luoyang']);

const modeEntries: LoreEntry[] = [
  { id: 'safe', name: '安全条目', enabled: true, constant: true, keywords: [], content: '安全正文', priority: 2, contentMode: 'safe' },
  { id: 'adult', name: '成人条目', enabled: true, constant: true, keywords: [], content: '成人正文', priority: 1, contentMode: 'adult' },
];
const safeMode = selectLore({ entries: modeEntries, history: [], playerInput: '', maxChars: 100, contentMode: 'safe' });
assert.deepEqual(safeMode.selectedIds, ['safe']);
assert.equal(safeMode.trace.find((item) => item.entryId === 'adult')?.status, 'filtered');
const adultMode = selectLore({ entries: modeEntries, history: [], playerInput: '', maxChars: 100, contentMode: 'adult' });
assert.deepEqual(adultMode.selectedIds, ['safe', 'adult']);

const targetFiltered = selectLore({
  entries: [{ ...modeEntries[0], id: 'writeback-only', injectionTarget: 'writeback' }],
  history: [], playerInput: '', maxChars: 100, target: 'narrative',
});
assert.equal(targetFiltered.selectedIds.length, 0);
assert.equal(targetFiltered.trace[0]?.status, 'filtered');

// 扫描深度：只扫最近 N 条消息，旧提及过期不再触发（对齐 ST Scan Depth 语义）
const longHistory = Array.from({ length: 20 }, (_, index) => ({
  role: 'assistant' as const,
  content: index === 0 ? '昔日在洛阳的往事。' : '例行军报。',
}));
const staleMention = selectLore({ entries, history: longHistory, playerInput: '继续', maxChars: 200 });
assert.ok(!staleMention.selectedIds.includes('luoyang'), '窗口外的旧提及不得再触发条目');
assert.equal(staleMention.trace.find((item) => item.entryId === 'luoyang')?.status, 'not-matched');

const recentHistory = [...longHistory.slice(1), { role: 'assistant' as const, content: '远处可见洛阳城门。' }];
const freshMention = selectLore({ entries, history: recentHistory, playerInput: '继续', maxChars: 200 });
assert.ok(freshMention.selectedIds.includes('luoyang'), '窗口内的新提及应触发条目');

// 命中计分：同优先级下，多次谈论的对象优先于单次提及（排序键 = priority + 命中强度加成）
const scoringEntries: LoreEntry[] = [
  { id: 'hero-a', name: '张辽', enabled: true, constant: false, keywords: ['张辽', '文远'], content: '辽'.repeat(100), priority: 600 },
  { id: 'hero-b', name: '关羽', enabled: true, constant: false, keywords: ['关羽'], content: '羽'.repeat(100), priority: 600 },
];
const scoringHistory = [{ role: 'assistant' as const, content: '张辽立于阵前。文远与张辽对视，张辽开口。' }];
const scoring = selectLore({ entries: scoringEntries, history: scoringHistory, playerInput: '再说说关羽', maxChars: 120 });
assert.deepEqual(scoring.selectedIds, ['hero-a'], '多次谈论的对象应挤掉单次提及的同优先级条目');
assert.match(scoring.trace.find((item) => item.entryId === 'hero-a')?.reason ?? '', /强度4，加成\+300/, '选中原因应携带命中强度与加成');

// 分池预算：常驻条目最多吃一半预算，为关键词条目保底（正在谈的内容不被常驻挤出）
const poolEntries: LoreEntry[] = [
  { id: 'big-constant', name: '超限常驻', enabled: true, constant: true, keywords: [], content: '常'.repeat(90), priority: 1000 },
  { id: 'small-hit', name: '洛阳', enabled: true, constant: false, keywords: ['洛阳'], content: '洛'.repeat(10), priority: 200 },
];
const pooled = selectLore({ entries: poolEntries, history: [], playerInput: '洛阳现状如何', maxChars: 100 });
assert.ok(pooled.selectedIds.includes('small-hit'), '关键词条目应获得常驻池之外的保底预算');
assert.equal(pooled.trace.find((item) => item.entryId === 'big-constant')?.status, 'budget-dropped', '超出常驻池上限的条目应被裁剪');

console.log('loreRuntime tests passed');
