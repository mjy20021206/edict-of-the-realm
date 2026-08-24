import type { MemoryRecord } from './memoryEngine';
import type { MemoryRagOutboxJob } from './memoryRagOutbox';

export function findMemoryRagRepairCandidates(records: MemoryRecord[], jobs: MemoryRagOutboxJob[]): MemoryRecord[] {
  const delivered = new Set(jobs
    .filter((job): job is Extract<MemoryRagOutboxJob, { operation: 'index' }> => job.operation === 'index' && job.status === 'delivered')
    .map((job) => `${job.memoryId}:${job.sourceFactId}`));
  const pending = new Set(jobs
    .filter((job): job is Extract<MemoryRagOutboxJob, { operation: 'index' }> => job.operation === 'index' && job.status === 'pending')
    .map((job) => job.memoryId));
  return records.filter((record) => Number.isInteger(record.sourceRevision)
    && Boolean(record.sourceFactId)
    && !delivered.has(`${record.id}:${record.sourceFactId}`)
    && !pending.has(record.id));
}
