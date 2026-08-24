import assert from 'node:assert/strict';
import { routeAgenticRag } from './agenticRagRouter';

const direct = routeAgenticRag('我现在最缺什么？');
assert.deepEqual(direct.targets, ['exact-state']);
assert.equal(direct.maxRounds, 1);

const memory = routeAgenticRag('此前与何进的盟约是什么？');
assert.deepEqual(memory.targets, ['exact-state', 'turn-memory']);

const knowledge = routeAgenticRag('曹操的个性和战法是什么？');
assert.deepEqual(knowledge.targets, ['exact-state', 'game-knowledge']);

const mixed = routeAgenticRag('此前洛阳发生过什么，洛阳属于哪个州？');
assert.deepEqual(mixed.targets, ['exact-state', 'turn-memory', 'game-knowledge']);
assert.equal(mixed.maxRounds, 2);

const lore = routeAgenticRag('黄巾之乱的世界背景和叙事边界是什么？');
assert.ok(lore.targets.includes('worldbook'));

console.log('agenticRagRouter: all pass');
