import assert from 'node:assert/strict';
import { AgentModelServiceError, requestAgentModel } from '../agentModelService.ts';

function response(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
}

const baseConfig = { apiKey: 'server-key', baseUrl: 'https://example.invalid/v1/', model: 'test-agent', timeoutMs: 100 };
const baseRequest = { attemptId: 'attempt-test', commandId: 'agent.advisor.generate', profileVersion: 'agent-contract-test', messages: [{ role: 'user' as const, content: '查询洛阳' }] };

const success = await requestAgentModel(baseRequest, baseConfig, async (_input, init) => {
  const headers = new Headers(init?.headers);
  assert.equal(headers.get('Authorization'), 'Bearer server-key');
  const body = JSON.parse(String(init?.body)) as { model: string; stream: boolean; messages: unknown[] };
  assert.equal(body.model, 'test-agent');
  assert.equal(body.stream, false);
  assert.equal(body.messages.length, 1);
  return response(JSON.stringify({ model: 'test-agent', choices: [{ message: { content: '已读取证据。' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } }));
});
assert.equal(success.content, '已读取证据。');
assert.equal(success.usage?.totalTokens, 14);
assert.equal(success.trace.commandId, 'agent.advisor.generate');

await assert.rejects(requestAgentModel(baseRequest, { ...baseConfig, apiKey: '' }, async () => response('{}')), (error: unknown) => error instanceof AgentModelServiceError && error.code === 'not_configured' && !error.retryable);

for (const [status, code, retryable] of [[401, 'unauthorized', false], [429, 'rate_limited', true], [503, 'upstream', true]] as const) {
  await assert.rejects(requestAgentModel(baseRequest, baseConfig, async () => response(JSON.stringify({ error: { message: `status-${status}` } }), status)), (error: unknown) => error instanceof AgentModelServiceError && error.code === code && error.retryable === retryable);
}

await assert.rejects(requestAgentModel(baseRequest, baseConfig, async () => response('{bad-json}')), (error: unknown) => error instanceof AgentModelServiceError && error.code === 'invalid_response');
await assert.rejects(requestAgentModel(baseRequest, baseConfig, async () => response(JSON.stringify({ choices: [] }))), (error: unknown) => error instanceof AgentModelServiceError && error.code === 'invalid_response');
await assert.rejects(requestAgentModel({ ...baseRequest, messages: [{ role: 'tool' as never, content: '非法角色' }] }, baseConfig, async () => response('{}')), (error: unknown) => error instanceof AgentModelServiceError && error.code === 'invalid_request');

await assert.rejects(requestAgentModel(baseRequest, { ...baseConfig, timeoutMs: 1 }, async (_input, init): Promise<Response> => {
  return await new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true }));
}), (error: unknown) => error instanceof AgentModelServiceError && error.code === 'timeout' && error.retryable);

console.log('agentModelService: all pass');
