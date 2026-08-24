import assert from 'node:assert/strict';
import { DEFAULT_MEMORY_CONFIG } from '@/engine/memory/memoryEngine';
import { defaultLoreProfile } from '@/storage/loreRepository';
import { AdvisorResultCache, createAdvisorResultCacheKey, getAdvisorCacheEligibility } from './advisorResultCache';

const key = createAdvisorResultCacheKey({
  saveId: 'save-a', revision: 5, query: ' 洛阳  现状？ ', memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile(),
});
const sameKey = createAdvisorResultCacheKey({
  saveId: 'save-a', revision: 5, query: '洛阳 现状？', memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile(),
});
assert.equal(key, sameKey, 'Whitespace-only query changes must share the same cache key.');
assert.notEqual(key, createAdvisorResultCacheKey({ saveId: 'save-a', revision: 6, query: '洛阳 现状？', memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile() }));
assert.notEqual(key, createAdvisorResultCacheKey({ saveId: 'save-b', revision: 5, query: '洛阳 现状？', memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile() }));
assert.equal(createAdvisorResultCacheKey({ saveId: '', revision: 5, query: '洛阳', memoryConfig: DEFAULT_MEMORY_CONFIG }), undefined);
const changedLore = defaultLoreProfile();
changedLore.updatedAt = 99;
assert.notEqual(key, createAdvisorResultCacheKey({ saveId: 'save-a', revision: 5, query: '洛阳 现状？', memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: changedLore }));

assert.equal(getAdvisorCacheEligibility('洛阳现状如何？', false).cacheable, true);
assert.equal(getAdvisorCacheEligibility('预演开发洛阳', true).cacheable, false);
assert.equal(getAdvisorCacheEligibility('请观察这张图片', false).cacheable, false);

let now = 100;
const cache = new AdvisorResultCache<{ text: string }>(50, 2, () => now);
cache.set('one', { text: '甲' });
const hit = cache.get('one');
assert.equal(hit?.value.text, '甲');
assert.equal(hit?.ageMs, 0);
hit!.value.text = '被外部修改';
assert.equal(cache.get('one')?.value.text, '甲', 'Cache result must be cloned before returning.');
now = 151;
assert.equal(cache.get('one'), undefined, 'TTL expiry must remove the entry.');
cache.set('one', { text: '甲' }); cache.set('two', { text: '乙' }); cache.set('three', { text: '丙' });
assert.equal(cache.get('one'), undefined, 'LRU cap must evict the oldest entry.');

console.log('advisorResultCache: all pass');
