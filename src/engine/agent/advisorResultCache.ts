import type { LoreProfile } from '@/storage/loreRepository';
import type { MemoryConfig } from '@/engine/memory/memoryEngine';

export const ADVISOR_RESULT_CACHE_POLICY = 'advisor-readonly-cache.v1';

export interface AdvisorResultCacheKeyInput {
  saveId?: string;
  revision: number;
  query: string;
  memoryConfig: MemoryConfig;
  loreProfile?: LoreProfile;
}

export interface AdvisorCacheEligibility {
  cacheable: boolean;
  reason: string;
}

export type AdvisorCacheTrace = {
  status: 'hit' | 'miss' | 'bypassed';
  reason: string;
  ageMs?: number;
};

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(object[key])}`).join(',')}}`;
}

function normalizeQuery(query: string): string {
  return query.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('zh-CN');
}

function loreFingerprint(profile?: LoreProfile): unknown {
  if (!profile) return null;
  return {
    version: profile.version,
    updatedAt: profile.updatedAt,
    enabled: profile.enabled,
    maxContextChars: profile.maxContextChars,
    contentMode: profile.contentMode,
  };
}

/** Cache keys include semantic source versions, not only the text query. */
export function createAdvisorResultCacheKey(input: AdvisorResultCacheKeyInput): string | undefined {
  if (!input.saveId?.trim()) return undefined;
  return stableSerialize({
    policy: ADVISOR_RESULT_CACHE_POLICY,
    saveId: input.saveId,
    revision: input.revision,
    query: normalizeQuery(input.query),
    memoryConfig: input.memoryConfig,
    lore: loreFingerprint(input.loreProfile),
  });
}

export function getAdvisorCacheEligibility(query: string, hasSimulationIntent: boolean): AdvisorCacheEligibility {
  if (hasSimulationIntent) return { cacheable: false, reason: '预演或可提交军令不使用结果缓存。' };
  if (/(图片|图像|截图|附件|识图|识别图)/u.test(query)) return { cacheable: false, reason: '图片观察不使用文本结果缓存。' };
  return { cacheable: true, reason: '同一只读状态快照可短期复用。' };
}

type CacheEntry<T> = { value: T; cachedAt: number };

export class AdvisorResultCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(ttlMs = 60_000, maxEntries = 32, now: () => number = () => Date.now()) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  get(key: string): { value: T; ageMs: number } | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    const ageMs = this.now() - entry.cachedAt;
    if (ageMs < 0 || ageMs > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return { value: structuredClone(entry.value), ageMs };
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value: structuredClone(value), cachedAt: this.now() });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
  }

  clear(): void {
    this.entries.clear();
  }
}

export const advisorResultCache = new AdvisorResultCache<unknown>();
