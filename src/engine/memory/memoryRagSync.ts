import { markMemoryRagDelivered, scheduleMemoryRagRetry, type MemoryRagIndexOutboxJob, type MemoryRagOutboxJob, type MemoryRagRemovalOutboxJob } from './memoryRagOutbox';
import { listReadyMemoryRagJobs, recordMemoryRagIndexDelivery, saveMemoryRagJob } from '../../storage/memoryRagOutboxRepository';

export type MemoryRagSyncResult = {
  attempted: number;
  delivered: number;
  deferred: number;
};

export type MemoryRagIndexPort = (job: MemoryRagOutboxJob, signal?: AbortSignal) => Promise<void>;

export async function indexCommittedMemoryForRag(job: MemoryRagIndexOutboxJob, signal?: AbortSignal): Promise<void> {
  const response = await fetch('/api/rag/memory/index', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      memoryId: job.memoryId,
      saveId: job.saveId,
      revision: job.sourceRevision,
      factId: job.sourceFactId,
      summary: job.record.summary,
      sourceText: job.record.sourceText,
      createdAt: job.record.createdAt,
    }),
    signal,
  });
  if (response.ok) return;
  const payload = await response.json().catch(() => undefined) as { error?: unknown } | undefined;
  throw new Error(typeof payload?.error === 'string' ? payload.error : `记忆索引请求失败 (${response.status})`);
}

export async function deleteCommittedMemoryFromRag(job: MemoryRagRemovalOutboxJob, signal?: AbortSignal): Promise<void> {
  const response = await fetch('/api/rag/memory/document', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saveId: job.saveId, documentId: job.documentId }),
    signal,
  });
  if (response.ok) return;
  const payload = await response.json().catch(() => undefined) as { error?: unknown } | undefined;
  throw new Error(typeof payload?.error === 'string' ? payload.error : `记忆索引删除失败 (${response.status})`);
}

async function deliverMemoryRagJob(job: MemoryRagOutboxJob, signal?: AbortSignal): Promise<void> {
  if (job.operation === 'delete-document') return deleteCommittedMemoryFromRag(job, signal);
  return indexCommittedMemoryForRag(job, signal);
}

type SyncPorts = {
  listReady?: (now: number) => Promise<MemoryRagOutboxJob[]>;
  saveJob?: (job: MemoryRagOutboxJob) => Promise<void>;
  recordDelivery?: (job: MemoryRagIndexOutboxJob, now: number) => Promise<void>;
  index?: MemoryRagIndexPort;
};

/**
 * Best-effort derived-data worker. A failed remote index is persisted with a
 * backoff schedule and never rejects the game command that already committed.
 */
async function runMemoryRagOutboxFlush(
  now = Date.now(),
  ports: SyncPorts = {},
  signal?: AbortSignal,
): Promise<MemoryRagSyncResult> {
  const listReady = ports.listReady ?? listReadyMemoryRagJobs;
  const saveJob = ports.saveJob ?? saveMemoryRagJob;
  const recordDelivery = ports.recordDelivery ?? ((job, deliveredAt) => recordMemoryRagIndexDelivery(job, deliveredAt));
  const index = ports.index ?? deliverMemoryRagJob;
  const result: MemoryRagSyncResult = { attempted: 0, delivered: 0, deferred: 0 };
  const jobs = await listReady(now);
  for (const job of jobs) {
    if (signal?.aborted) break;
    result.attempted += 1;
    try {
      await index(job, signal);
      const delivered = markMemoryRagDelivered(job, now);
      await saveJob(delivered);
      if (delivered.operation === 'index') {
        // A watermark is observational. A write failure must not redeliver an
        // already acknowledged Chroma document or affect the game command.
        await recordDelivery(delivered, now).catch(() => undefined);
      }
      result.delivered += 1;
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
      await saveJob(scheduleMemoryRagRetry(job, error, now));
      result.deferred += 1;
    }
  }
  return result;
}

let activeFlush: Promise<MemoryRagSyncResult> | null = null;
let flushRequestedWhileActive = false;

/** Avoid duplicate browser workers indexing the same idempotent outbox job. */
export function flushMemoryRagOutbox(
  now = Date.now(),
  ports: SyncPorts = {},
  signal?: AbortSignal,
): Promise<MemoryRagSyncResult> {
  // Injected ports are test-only and must not share the browser singleton.
  if (ports.listReady || ports.saveJob || ports.index || ports.recordDelivery) return runMemoryRagOutboxFlush(now, ports, signal);
  if (activeFlush) {
    flushRequestedWhileActive = true;
    return activeFlush;
  }
  activeFlush = (async () => {
    let result = await runMemoryRagOutboxFlush(now, ports, signal);
    while (flushRequestedWhileActive && !signal?.aborted) {
      flushRequestedWhileActive = false;
      result = await runMemoryRagOutboxFlush(Date.now(), ports, signal);
    }
    return result;
  })().finally(() => { activeFlush = null; });
  return activeFlush;
}
