import type { MemoryRecord } from '@/engine/memory/memoryEngine';
import { createMemoryRagOutboxJob, createMemoryRagRemovalJob, isMemoryRagJobReady, type MemoryRagIndexOutboxJob, type MemoryRagOutboxJob, type MemoryRagRemovalOutboxJob } from '@/engine/memory/memoryRagOutbox';
import { dbDelete, dbGet, dbGetAll, dbPut } from './indexeddb';

type MetaRecord = { key: string; [field: string]: unknown };

export type MemoryRagWatermark = {
  key: string;
  saveId: string;
  /** Highest individual delivery observed, not proof that all earlier records exist. */
  lastDeliveredRevision: number;
  lastDeliveredFactId: string;
  updatedAt: number;
};

function isStoredMemoryRagIndexJob(item: MetaRecord): item is MemoryRagIndexOutboxJob {
  const record = item.record;
  if (!record) return false;
  if (item.operation !== undefined && item.operation !== 'index') return false;
  if (typeof record !== 'object') return false;
  const memory = record as Record<string, unknown>;
  return item.key.startsWith('memory-rag-outbox:')
    && item.version === 1
    && typeof item.saveId === 'string'
    && typeof item.memoryId === 'string'
    && typeof item.sourceRevision === 'number'
    && typeof item.sourceFactId === 'string'
    && (item.status === 'pending' || item.status === 'delivered')
    && typeof item.attempts === 'number'
    && typeof item.nextAttemptAt === 'number'
    && typeof memory.id === 'string'
    && typeof memory.summary === 'string'
    && typeof memory.sourceText === 'string'
    && typeof memory.createdAt === 'number'
    && typeof memory.embeddingModel === 'string';
}

function isStoredMemoryRagRemovalJob(item: MetaRecord): item is MemoryRagRemovalOutboxJob {
  return item.key.startsWith('memory-rag-removal:')
    && item.version === 1
    && item.operation === 'delete-document'
    && typeof item.saveId === 'string'
    && typeof item.documentId === 'string'
    && (item.status === 'pending' || item.status === 'delivered')
    && typeof item.attempts === 'number'
    && typeof item.nextAttemptAt === 'number';
}

export async function enqueueCommittedMemoryForRag(record: MemoryRecord): Promise<MemoryRagIndexOutboxJob | undefined> {
  const job = createMemoryRagOutboxJob(record);
  if (!job) return undefined;
  const existing = await dbGet<MemoryRagIndexOutboxJob>('meta', job.key);
  if (existing?.status === 'delivered') return existing;
  await dbPut('meta', existing ? { ...existing, record: job.record } : job);
  return existing ?? job;
}

export async function enqueueMemoryRagRemoval(saveId: string, documentId: string): Promise<MemoryRagRemovalOutboxJob | undefined> {
  const job = createMemoryRagRemovalJob(saveId, documentId);
  if (!job) return undefined;
  const existing = await dbGet<MemoryRagRemovalOutboxJob>('meta', job.key);
  if (existing?.status === 'delivered') return existing;
  await dbPut('meta', existing ?? job);
  return existing ?? job;
}

export async function listReadyMemoryRagJobs(now = Date.now()): Promise<MemoryRagOutboxJob[]> {
  const all = await dbGetAll<MetaRecord>('meta');
  return normalizeMemoryRagJobs(all)
    .filter((item) => isMemoryRagJobReady(item, now))
    .sort((left, right) => left.nextAttemptAt - right.nextAttemptAt || left.key.localeCompare(right.key));
}

function normalizeMemoryRagJobs(all: MetaRecord[]): MemoryRagOutboxJob[] {
  const indexed = all.filter(isStoredMemoryRagIndexJob)
    // Version 1 index jobs existed before the operation discriminator.
    .map((item): MemoryRagIndexOutboxJob => ({ ...item, operation: 'index' }));
  const removals = all.filter(isStoredMemoryRagRemovalJob);
  return [...indexed, ...removals]
}

export async function listMemoryRagJobsForSave(saveId: string): Promise<MemoryRagOutboxJob[]> {
  const all = await dbGetAll<MetaRecord>('meta');
  return normalizeMemoryRagJobs(all).filter((job) => job.saveId === saveId);
}

export async function saveMemoryRagJob(job: MemoryRagOutboxJob): Promise<void> {
  await dbPut('meta', job);
}

export async function recordMemoryRagIndexDelivery(job: MemoryRagIndexOutboxJob, updatedAt = Date.now()): Promise<void> {
  const key = `memory-rag-watermark:${job.saveId}`;
  const current = await dbGet<MemoryRagWatermark>('meta', key);
  if (current && current.lastDeliveredRevision > job.sourceRevision) return;
  await dbPut<MemoryRagWatermark>('meta', {
    key,
    saveId: job.saveId,
    lastDeliveredRevision: job.sourceRevision,
    lastDeliveredFactId: job.sourceFactId,
    updatedAt,
  });
}

export async function loadMemoryRagWatermark(saveId: string): Promise<MemoryRagWatermark | undefined> {
  return dbGet<MemoryRagWatermark>('meta', `memory-rag-watermark:${saveId}`);
}

export async function deleteMemoryRagIndexJobsForSave(saveId: string): Promise<void> {
  const all = await dbGetAll<MetaRecord>('meta');
  await Promise.all(all.filter((item) => item.key.startsWith(`memory-rag-outbox:${saveId}:`)).map((item) => dbDelete('meta', item.key)));
}

export async function cancelMemoryRagIndexJob(record: MemoryRecord): Promise<void> {
  const job = createMemoryRagOutboxJob(record);
  if (job) await dbDelete('meta', job.key);
}
