import assert from 'node:assert/strict';
import { resolveRemoteQueryEmbedding } from './embeddingClient.ts';

const skipped = await resolveRemoteQueryEmbedding({ query: '洛阳', vectorSearchEnabled: true, embeddingModels: ['local-feature-v1'] }, async () => { throw new Error('must not call'); });
assert.deepEqual(skipped, { status: 'skipped' });

const mixedModels = await resolveRemoteQueryEmbedding({ query: '洛阳', vectorSearchEnabled: true, embeddingModels: ['BAAI/bge-m3', 'another-embedding'] }, async () => { throw new Error('must not mix vector spaces'); });
assert.deepEqual(mixedModels, { status: 'skipped' });

const remote = await resolveRemoteQueryEmbedding({ query: '洛阳', vectorSearchEnabled: true, embeddingModels: ['BAAI/bge-m3'] }, async (input) => {
  assert.deepEqual(input, ['洛阳']);
  return { model: 'BAAI/bge-m3', dimensions: 2, vectors: [[0.2, 0.8]] };
});
assert.deepEqual(remote, { vector: [0.2, 0.8], status: 'remote' });

const degraded = await resolveRemoteQueryEmbedding({ query: '洛阳', vectorSearchEnabled: true, embeddingModels: ['BAAI/bge-m3'] }, async () => { throw new Error('offline'); });
assert.deepEqual(degraded, { status: 'degraded' });

const controller = new AbortController();
controller.abort();
await assert.rejects(resolveRemoteQueryEmbedding({ query: '洛阳', vectorSearchEnabled: true, embeddingModels: ['BAAI/bge-m3'], signal: controller.signal }, async () => { throw new DOMException('aborted', 'AbortError'); }), (error: unknown) => error instanceof DOMException && error.name === 'AbortError');
console.log('embeddingClient: remote query fallback passed');
