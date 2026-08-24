import assert from 'node:assert/strict';
import { AgentModelServiceError } from '../agentModelService.ts';
import { proxyAgentGeneration, proxyCommittedMemoryRagDelete, proxyCommittedMemoryRagIndex, proxyEmbeddings, proxySan14RagQuery, readPythonGatewayHealth } from '../pythonAiGatewayProxy.ts';

const baseUrl = 'http://python-gateway.invalid/';
const request = { attemptId: 'attempt-1', commandId: 'agent.advisor.generate', profileVersion: 'test-v1', messages: [{ role: 'user' as const, content: '洛阳现状' }] };

const agent = await proxyAgentGeneration(request, baseUrl, async (url, init) => {
  assert.equal(url, 'http://python-gateway.invalid/v1/agent/generate');
  const body = JSON.parse(String(init?.body)) as { attempt_id: string; response_format: string };
  assert.equal(body.attempt_id, 'attempt-1');
  assert.equal(body.response_format, 'text');
  return new Response(JSON.stringify({ attempt_id: 'attempt-1', model: 'gateway-model', content: '洛阳安定。', usage: { total_tokens: 12 }, latency_ms: 18 }));
});
assert.equal(agent.model, 'gateway-model');
assert.equal(agent.usage?.totalTokens, 12);
assert.equal(agent.trace.latencyMs, 18);

const embedding = await proxyEmbeddings(['洛阳'], baseUrl, async (url) => {
  assert.equal(url, 'http://python-gateway.invalid/v1/embeddings');
  return new Response(JSON.stringify({ model: 'bge-m3', dimensions: 2, vectors: [[0.2, 0.8]], usage_tokens: 3 }));
});
assert.deepEqual(embedding.vectors, [[0.2, 0.8]]);

const rag = await proxySan14RagQuery('曹操战法', baseUrl, async (url, init) => {
  assert.equal(url, 'http://python-gateway.invalid/v1/rag/query');
  assert.deepEqual(JSON.parse(String(init?.body)), { query: '曹操战法', sources: ['san14'], visibility: ['public'], top_k: 4 });
  return new Response(JSON.stringify({ request_id: 'rag-1', hits: [{ chunk_id: 'san14:global:caocao:1:0', document_id: 'caocao', source: 'san14', title: '曹操', content: '曹操战法虚实。', score: 0.91, distance: 0.1, vector_score: 0.9, keyword_score: 1 }], trace: { collection_revision: '8' } }));
});
assert.equal(rag.hits[0]?.content, '曹操战法虚实。');
assert.equal(rag.collectionRevision, '8');

await proxyCommittedMemoryRagIndex({
  memoryId: 'save-a#memory-4', saveId: 'save-a', revision: 4, factId: 'save-a#fact-4',
  summary: '玩家巡察粮仓。', sourceText: '玩家命人清点洛阳粮仓。', createdAt: 1,
}, baseUrl, async (url, init) => {
  assert.equal(url, 'http://python-gateway.invalid/v1/rag/index');
  const body = JSON.parse(String(init?.body)) as { documents: Array<Record<string, unknown>> };
  assert.equal(body.documents[0]?.source, 'memory');
  assert.equal(body.documents[0]?.save_id, 'save-a');
  assert.equal(body.documents[0]?.revision, 4);
  assert.equal(body.documents[0]?.content_version, 'commit:4:save-a#fact-4');
  return new Response(JSON.stringify({ indexed_chunks: 1 }));
});

await proxyCommittedMemoryRagDelete('save-a#memory-4', 'save-a', baseUrl, async (url, init) => {
  assert.equal(url, 'http://python-gateway.invalid/v1/rag/documents');
  assert.deepEqual(JSON.parse(String(init?.body)), { document_id: 'save-a#memory-4', save_id: 'save-a' });
  return new Response(JSON.stringify({ deleted_chunks: 1 }));
});

const health = await readPythonGatewayHealth(baseUrl, async () => new Response(JSON.stringify({ status: 'ok', agent: { configured: true, model: 'gateway-model' }, embedding: { configured: true } })));
assert.deepEqual(health, { configured: true, model: 'gateway-model', embeddingConfigured: true });

await assert.rejects(proxyAgentGeneration(request, baseUrl, async () => new Response(JSON.stringify({ code: 'rate_limited', message: 'slow down', retryable: true }), { status: 429 })), (error: unknown) => error instanceof AgentModelServiceError && error.code === 'rate_limited' && error.retryable);
console.log('pythonAiGatewayProxy: all pass');
