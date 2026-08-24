import { dbGetAll } from './indexeddb';
import type { CommittedFact } from './commitKernel';

export type RecentCommandReceipt = Pick<CommittedFact, 'commandId' | 'summary' | 'factType' | 'resultRevision' | 'committedAt'>;

export function selectRecentCommandReceipts(facts: CommittedFact[], saveId: string, limit = 1): RecentCommandReceipt[] {
  return facts
    .filter((fact) => fact.saveId === saveId)
    .sort((left, right) => right.committedAt - left.committedAt || right.resultRevision - left.resultRevision)
    .slice(0, Math.max(0, limit))
    .map(({ commandId, summary, factType, resultRevision, committedAt }) => ({ commandId, summary, factType, resultRevision, committedAt }));
}

export async function listRecentCommandReceipts(saveId: string, limit = 1): Promise<RecentCommandReceipt[]> {
  const facts = await dbGetAll<CommittedFact>('commits');
  return selectRecentCommandReceipts(facts, saveId, limit);
}

