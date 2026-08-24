import assert from 'node:assert/strict';
import { AgentGatewayError, ServerAgentModelGateway } from './ServerAgentModelGateway';
import type { GenerateRequest } from './types';

const fetchCalls: Array<{ url: string; body: string }> = [];
const fakeFetch: typeof fetch = async (input, init) => {
  fetchCalls.push({ url: String(input), body: String(init?.body) });
  return new Response(JSON.stringify({ content: '军师已阅。', model: 'server-test', usage: { totalTokens: 12 } }), { status: 200 });
};

const request: GenerateRequest = {
  config: { id: 'client-config', name: '不应外传', provider: 'deepseek', baseUrl: 'https://example.invalid/v1', apiKey: 'private-key', model: 'private-model' },
  messages: [{ role: 'user', content: '查询军情' }],
};
const result = await new ServerAgentModelGateway(fakeFetch, 'http://gateway.invalid').generate(request);

assert.equal(result.content, '军师已阅。');
assert.equal(result.model, 'server-test');
assert.equal(fetchCalls.length, 1);
assert.equal(fetchCalls[0].url, 'http://gateway.invalid/api/agent/generate');
assert.equal(fetchCalls[0].body.includes('private-key'), false);
assert.equal(fetchCalls[0].body.includes('private-model'), false);
assert.equal(fetchCalls[0].body.includes('agent.advisor.generate'), true);

const failing = async (status: number, body: unknown): Promise<Response> => new Response(JSON.stringify(body), { status });
for (const [status, code] of [[503, 'not_configured'], [401, 'unauthorized'], [429, 'rate_limited'], [504, 'timeout']] as const) {
  await assert.rejects(
    new ServerAgentModelGateway((_input, _init) => failing(status, { error: `failed-${status}`, code, retryable: status !== 401 }), 'http://gateway.invalid').generate(request),
    (error: unknown) => error instanceof AgentGatewayError && error.code === code,
  );
}

await assert.rejects(
  new ServerAgentModelGateway(async () => new Response('{bad-json}', { status: 200 }), 'http://gateway.invalid').generate(request),
  (error: unknown) => error instanceof AgentGatewayError && error.code === 'invalid_response',
);

const vision = await ServerAgentModelGateway.visionHealth(async () => new Response(JSON.stringify({ configured: false, supportsImages: false, status: 'not-configured', reason: '未配置' }), { status: 200 }), 'http://gateway.invalid');
assert.equal(vision.status, 'not-configured');
assert.equal(vision.supportsImages, false);
console.log('ServerAgentModelGateway: all pass');
