import assert from 'node:assert/strict';
import { createInitialState } from '@/engine/state/initialState';
import { createMemoryRecord, DEFAULT_MEMORY_CONFIG } from '@/engine/memory/memoryEngine';
import { defaultLoreProfile } from '@/storage/loreRepository';
import { createAdvisorContextBroker } from './advisorContextBroker';

const state = createInitialState();
state.主角.姓名 = '曹操';
const accepted = createMemoryRecord({ id: 'save-a-memory', saveId: 'save-a', turn: 2, playerInput: '与何进结盟', narrative: '双方约定互不侵犯。', createdAt: 1 });
const foreign = createMemoryRecord({ id: 'save-b-memory', saveId: 'save-b', turn: 99, playerInput: '秘密军令', narrative: '不应泄露给其他周目。', createdAt: 2 });

const profile = defaultLoreProfile();
profile.entries.push({
  id: 'writeback-secret', name: '回写密令', enabled: true, constant: true, keywords: [], content: '不得给军师读取。', priority: 999,
  injectionTarget: 'writeback', contentMode: 'all', kind: 'system', source: 'user',
});

const broker = createAdvisorContextBroker({
  state,
  memories: [accepted, foreign],
  memoryConfig: { ...DEFAULT_MEMORY_CONFIG, maxContextChars: 1400 },
  loreProfile: profile,
  revision: 7,
  saveId: 'save-a',
});

const stateContext = broker.readState();
assert.equal(stateContext.trace.revision, 7);
assert.ok(stateContext.projection.text.includes('曹操'));
assert.equal(Object.hasOwn(stateContext, 'state'), false, 'Broker must not return raw GameState.');

const memories = broker.searchMemory('何进盟约');
assert.deepEqual(memories.hits.map((item) => item.record.id), ['save-a-memory']);
assert.equal(memories.trace.status, 'available');
assert.match(memories.trace.detail, /save-a/);
assert.ok(!JSON.stringify(memories).includes('秘密军令'));

const lore = broker.searchWorldbook('黄巾之乱');
assert.ok(lore.selection.selectedIds.includes('sgk-yellow-turban'));
assert.ok(!lore.selection.selectedIds.includes('writeback-secret'));
assert.equal(lore.trace.status, 'available');

const disabledMemory = createAdvisorContextBroker({
  state, memories: [accepted], memoryConfig: { ...DEFAULT_MEMORY_CONFIG, enabled: false }, revision: 7, saveId: 'save-a',
}).searchMemory('何进');
assert.equal(disabledMemory.trace.status, 'disabled');
assert.equal(disabledMemory.hits.length, 0);

console.log('advisorContextBroker: all pass');
