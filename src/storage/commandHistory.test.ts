import assert from 'node:assert/strict';
import { selectRecentCommandReceipts } from './commandHistory';
import type { CommittedFact } from './commitKernel';

const records = [
  { saveId: 'a', commandId: 'old', summary: '旧军令', factType: 'military', resultRevision: 2, committedAt: 10 },
  { saveId: 'b', commandId: 'other', summary: '其他周目', factType: 'development', resultRevision: 3, committedAt: 30 },
  { saveId: 'a', commandId: 'new', summary: '开发洛阳', factType: 'development', resultRevision: 4, committedAt: 20 },
] as CommittedFact[];

assert.deepEqual(selectRecentCommandReceipts(records, 'a'), [{ commandId: 'new', summary: '开发洛阳', factType: 'development', resultRevision: 4, committedAt: 20 }]);
assert.equal(selectRecentCommandReceipts(records, 'a', 2).length, 2);
assert.equal(selectRecentCommandReceipts(records, 'none').length, 0);
console.log('commandHistory: 3 passed');

