import { findMemoryRagRepairCandidates } from '@/engine/memory/memoryRagRepair';
import { listMemories } from './memoryRepository';
import { enqueueCommittedMemoryForRag, listMemoryRagJobsForSave } from './memoryRagOutboxRepository';

export type MemoryRagRepairResult = {
  inspected: number;
  queued: number;
};

/** Requeues only current local Memory records with no delivered or pending job. */
export async function repairMissingMemoryRagIndexes(saveId: string): Promise<MemoryRagRepairResult> {
  const [records, jobs] = await Promise.all([listMemories(saveId), listMemoryRagJobsForSave(saveId)]);
  const candidates = findMemoryRagRepairCandidates(records, jobs);
  for (const record of candidates) await enqueueCommittedMemoryForRag(record);
  return { inspected: records.length, queued: candidates.length };
}
