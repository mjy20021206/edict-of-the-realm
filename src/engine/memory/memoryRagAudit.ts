import type { MemoryRecord } from './memoryEngine';
import type { MemoryRagOutboxJob } from './memoryRagOutbox';

export type MemoryRagCoverage = {
  localRecords: number;
  deliveredRecords: number;
  pendingIndexRecords: number;
  missingMemoryIds: string[];
  verifiedThroughRevision?: number;
};

/**
 * Computes index coverage from the current local Memory projection. The result
 * is an audit view only; no watermark can decide what the game currently knows.
 */
export function inspectMemoryRagCoverage(records: MemoryRecord[], jobs: MemoryRagOutboxJob[]): MemoryRagCoverage {
  const eligible = records
    .filter((record) => Number.isInteger(record.sourceRevision) && Boolean(record.sourceFactId))
    .sort((left, right) => (left.sourceRevision ?? 0) - (right.sourceRevision ?? 0));
  const delivered = new Set(jobs
    .filter((job): job is Extract<MemoryRagOutboxJob, { operation: 'index' }> => job.operation === 'index' && job.status === 'delivered')
    .map((job) => `${job.memoryId}:${job.sourceFactId}`));
  const pending = new Set(jobs
    .filter((job): job is Extract<MemoryRagOutboxJob, { operation: 'index' }> => job.operation === 'index' && job.status === 'pending')
    .map((job) => job.memoryId));
  const missing = eligible.filter((record) => !delivered.has(`${record.id}:${record.sourceFactId}`));
  const firstMissing = missing[0];
  const verified = eligible.filter((record) => !firstMissing || (record.sourceRevision ?? 0) < (firstMissing.sourceRevision ?? 0));
  return {
    localRecords: eligible.length,
    deliveredRecords: eligible.length - missing.length,
    pendingIndexRecords: pending.size,
    missingMemoryIds: missing.map((record) => record.id),
    verifiedThroughRevision: verified.at(-1)?.sourceRevision,
  };
}
