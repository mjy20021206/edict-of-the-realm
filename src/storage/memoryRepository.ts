import { dbDelete, dbGet, dbGetAll, dbPut } from './indexeddb';
import { DEFAULT_MEMORY_CONFIG, type MemoryConfig, type MemoryRecord } from '../engine/memory/memoryEngine';
import { cancelMemoryRagIndexJob, enqueueMemoryRagRemoval } from './memoryRagOutboxRepository';

type MemoryConfigRecord = { key: string; value: MemoryConfig };

export async function listMemories(saveId: string): Promise<MemoryRecord[]> {
  const all = await dbGetAll<MemoryRecord>('memories');
  return all.filter((item) => item.saveId === saveId).sort((a, b) => b.createdAt - a.createdAt);
}

export async function putMemory(record: MemoryRecord): Promise<void> {
  await dbPut('memories', record);
}

export async function deleteMemory(id: string): Promise<void> {
  const record = await dbGet<MemoryRecord>('memories', id);
  if (record) {
    // Queue remote derived-data cleanup first. If this cannot be persisted,
    // keep the local record so a player deletion never silently leaks stale RAG.
    await enqueueMemoryRagRemoval(record.saveId, record.id);
    await cancelMemoryRagIndexJob(record);
  }
  await dbDelete('memories', id);
}

/** Undo removes only the derived memory created by that committed narrative revision. */
export async function retractMemoryFromCommittedRevision(saveId: string, sourceRevision: number): Promise<void> {
  const record = await dbGet<MemoryRecord>('memories', `${saveId}#memory-${sourceRevision}`);
  if (record) await deleteMemory(record.id);
}

export async function loadMemoryConfig(saveId: string): Promise<MemoryConfig> {
  const record = await dbGet<MemoryConfigRecord>('meta', `memory:${saveId}`);
  return { ...DEFAULT_MEMORY_CONFIG, ...record?.value };
}

export async function saveMemoryConfig(saveId: string, value: MemoryConfig): Promise<void> {
  await dbPut('meta', { key: `memory:${saveId}`, value });
}
