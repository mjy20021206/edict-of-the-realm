import assert from 'node:assert/strict';
import { createMemoryRecord } from './memoryEngine.ts';
import { createMemoryRagOutboxJob, createMemoryRagRemovalJob, type MemoryRagOutboxJob } from './memoryRagOutbox.ts';
import { flushMemoryRagOutbox } from './memoryRagSync.ts';

const record = createMemoryRecord({
  id: 'save-sync#memory-6', saveId: 'save-sync', turn: 6,
  playerInput: '整顿粮仓', narrative: '洛阳粮仓账目已清。', createdAt: 1,
  sourceRevision: 6, sourceFactId: 'save-sync#fact-6',
});
const job = createMemoryRagOutboxJob(record, 100);
assert.ok(job);

const saved: MemoryRagOutboxJob[] = [];
const delivered = await flushMemoryRagOutbox(100, {
  listReady: async () => [job],
  saveJob: async (next) => { saved.push(next); },
  index: async (next) => {
    assert.equal(next.operation, 'index');
    if (next.operation === 'index') assert.equal(next.sourceFactId, 'save-sync#fact-6');
  },
});
assert.deepEqual(delivered, { attempted: 1, delivered: 1, deferred: 0 });
assert.equal(saved[0]?.status, 'delivered');

const retrySaved: MemoryRagOutboxJob[] = [];
const retried = await flushMemoryRagOutbox(100, {
  listReady: async () => [job],
  saveJob: async (next) => { retrySaved.push(next); },
  index: async () => { throw new Error('gateway unavailable'); },
});
assert.deepEqual(retried, { attempted: 1, delivered: 0, deferred: 1 });
assert.equal(retrySaved[0]?.attempts, 1);
assert.equal(retrySaved[0]?.nextAttemptAt, 5_100);

const removal = createMemoryRagRemovalJob('save-sync', record.id, 100);
assert.ok(removal);
let watermarkWrites = 0;
const removed = await flushMemoryRagOutbox(100, {
  listReady: async () => [removal],
  saveJob: async (next) => { saved.push(next); },
  recordDelivery: async () => { watermarkWrites += 1; },
  index: async (next) => { assert.equal(next.operation, 'delete-document'); },
});
assert.deepEqual(removed, { attempted: 1, delivered: 1, deferred: 0 });
assert.equal(watermarkWrites, 0);

await flushMemoryRagOutbox(100, {
  listReady: async () => [job],
  saveJob: async () => undefined,
  recordDelivery: async (next) => { assert.equal(next.memoryId, record.id); watermarkWrites += 1; },
  index: async () => undefined,
});
assert.equal(watermarkWrites, 1);
console.log('memoryRagSync: all pass');
