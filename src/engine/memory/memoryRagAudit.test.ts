import assert from 'node:assert/strict';
import { createMemoryRecord } from './memoryEngine.ts';
import { createMemoryRagOutboxJob, markMemoryRagDelivered } from './memoryRagOutbox.ts';
import { inspectMemoryRagCoverage } from './memoryRagAudit.ts';

const first = createMemoryRecord({ id: 'save-a#memory-3', saveId: 'save-a', turn: 3, playerInput: '巡察', narrative: '粮仓已清点。', sourceRevision: 3, sourceFactId: 'save-a#fact-3' });
const second = createMemoryRecord({ id: 'save-a#memory-5', saveId: 'save-a', turn: 5, playerInput: '整军', narrative: '军纪已整肃。', sourceRevision: 5, sourceFactId: 'save-a#fact-5' });
const firstJob = createMemoryRagOutboxJob(first);
const secondJob = createMemoryRagOutboxJob(second);
assert.ok(firstJob && secondJob);
const coverage = inspectMemoryRagCoverage([second, first], [markMemoryRagDelivered(firstJob), secondJob]);
assert.deepEqual(coverage, {
  localRecords: 2,
  deliveredRecords: 1,
  pendingIndexRecords: 1,
  missingMemoryIds: ['save-a#memory-5'],
  verifiedThroughRevision: 3,
});
console.log('memoryRagAudit: all pass');
