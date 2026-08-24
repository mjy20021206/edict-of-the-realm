import type { MemoryRecord } from './memoryEngine';

export const MEMORY_RAG_OUTBOX_VERSION = 1;
const RETRY_BASE_MS = 5_000;
const RETRY_CAP_MS = 15 * 60_000;

export type MemoryRagIndexOutboxJob = {
  key: string;
  version: typeof MEMORY_RAG_OUTBOX_VERSION;
  operation: 'index';
  saveId: string;
  memoryId: string;
  sourceRevision: number;
  sourceFactId: string;
  record: Pick<MemoryRecord, 'id' | 'summary' | 'sourceText' | 'createdAt' | 'embeddingModel'>;
  attempts: number;
  nextAttemptAt: number;
  status: 'pending' | 'delivered';
  deliveredAt?: number;
  lastError?: string;
};

export type MemoryRagRemovalOutboxJob = {
  key: string;
  version: typeof MEMORY_RAG_OUTBOX_VERSION;
  operation: 'delete-document';
  saveId: string;
  documentId: string;
  attempts: number;
  nextAttemptAt: number;
  status: 'pending' | 'delivered';
  deliveredAt?: number;
  lastError?: string;
};

export type MemoryRagOutboxJob = MemoryRagIndexOutboxJob | MemoryRagRemovalOutboxJob;

export function memoryRagOutboxKey(saveId: string, sourceRevision: number): string {
  return `memory-rag-outbox:${saveId}:${sourceRevision}`;
}

export function memoryRagRemovalOutboxKey(saveId: string, documentId: string): string {
  return `memory-rag-removal:${saveId}:${documentId}`;
}

/** A job can only be made from a memory record that is bound to a committed fact. */
export function createMemoryRagOutboxJob(record: MemoryRecord, now = Date.now()): MemoryRagIndexOutboxJob | undefined {
  if (!record.saveId || !Number.isInteger(record.sourceRevision) || record.sourceRevision === undefined || !record.sourceFactId) return undefined;
  return {
    key: memoryRagOutboxKey(record.saveId, record.sourceRevision),
    version: MEMORY_RAG_OUTBOX_VERSION,
    operation: 'index',
    saveId: record.saveId,
    memoryId: record.id,
    sourceRevision: record.sourceRevision,
    sourceFactId: record.sourceFactId,
    record: { id: record.id, summary: record.summary, sourceText: record.sourceText, createdAt: record.createdAt, embeddingModel: record.embeddingModel },
    attempts: 0,
    nextAttemptAt: now,
    status: 'pending',
  };
}

/** Persist this task before deleting a local memory record. */
export function createMemoryRagRemovalJob(saveId: string, documentId: string, now = Date.now()): MemoryRagRemovalOutboxJob | undefined {
  if (!saveId || !documentId) return undefined;
  return {
    key: memoryRagRemovalOutboxKey(saveId, documentId),
    version: MEMORY_RAG_OUTBOX_VERSION,
    operation: 'delete-document',
    saveId,
    documentId,
    attempts: 0,
    nextAttemptAt: now,
    status: 'pending',
  };
}

export function isMemoryRagJobReady(job: MemoryRagOutboxJob, now = Date.now()): boolean {
  return job.status === 'pending' && job.nextAttemptAt <= now;
}

export function markMemoryRagDelivered<T extends MemoryRagOutboxJob>(job: T, now = Date.now()): T {
  return { ...job, status: 'delivered', deliveredAt: now, lastError: undefined };
}

export function scheduleMemoryRagRetry<T extends MemoryRagOutboxJob>(job: T, error: unknown, now = Date.now()): T {
  const attempts = job.attempts + 1;
  const delay = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.min(8, attempts - 1));
  const message = error instanceof Error ? error.message : 'RAG 索引同步失败。';
  return { ...job, attempts, nextAttemptAt: now + delay, lastError: message.slice(0, 240), status: 'pending' };
}
