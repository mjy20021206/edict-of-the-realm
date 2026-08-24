import assert from 'node:assert/strict';
import { createMemoryRecord } from './memoryEngine.ts';
import { createMemoryRagOutboxJob, markMemoryRagDelivered } from './memoryRagOutbox.ts';
import { findMemoryRagRepairCandidates } from './memoryRagRepair.ts';

const delivered = createMemoryRecord({ id: 'save-a#memory-1', saveId: 'save-a', turn: 1, playerInput: '巡察', narrative: '已完成。', sourceRevision: 1, sourceFactId: 'save-a#fact-1' });
const missing = createMemoryRecord({ id: 'save-a#memory-2', saveId: 'save-a', turn: 2, playerInput: '整军', narrative: '待同步。', sourceRevision: 2, sourceFactId: 'save-a#fact-2' });
const pending = createMemoryRecord({ id: 'save-a#memory-3', saveId: 'save-a', turn: 3, playerInput: '修城', narrative: '已有任务。', sourceRevision: 3, sourceFactId: 'save-a#fact-3' });
const deliveredJob = createMemoryRagOutboxJob(delivered);
const pendingJob = createMemoryRagOutboxJob(pending);
assert.ok(deliveredJob && pendingJob);
assert.deepEqual(findMemoryRagRepairCandidates([delivered, missing, pending], [markMemoryRagDelivered(deliveredJob), pendingJob]).map((record) => record.id), [missing.id]);
console.log('memoryRagRepair: all pass');
