/// <reference types="node" />
// llmSelfTest.ts · Day2 模型网关自测（运行证据）
// 用户没 API key，用 mock fetch 验证网关逻辑：
//   buildEndpoint / buildHeaders / buildBody / applyMessageFixes / gateway 非流式+SSE 流式解析

import { buildEndpoint, buildHeaders, buildBody, applyMessageFixes } from '../engine/llm/providerAdapter';
import { BrowserModelGateway } from '../engine/llm/BrowserModelGateway';
import type { ApiConfig, LlmMessage } from '../engine/llm/types';

export function runLlmSelfTest(): { ok: boolean; results: string[] } {
  const results: string[] = [];
  let ok = true;
  const pass = (name: string, cond: boolean, extra = '') => {
    results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' ' + extra : ''}`);
    if (!cond) ok = false;
  };

  const cfgDp: ApiConfig = { id: 't', name: 't', provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk', model: 'deepseek-chat' };
  const cfgAnth: ApiConfig = { id: 't', name: 't', provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk', model: 'claude-sonnet-4-5-20250929' };
  const cfgGlm: ApiConfig = { id: 't', name: 't', provider: 'claude', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: 'sk', model: 'claude-4-flash' };
  const cfgMimo: ApiConfig = { id: 't', name: 't', provider: 'mimo', baseUrl: 'https://api.xiaomimimo.com/v1', apiKey: 'sk', model: 'mimo-v2-flash' };

  // 1-3. buildEndpoint
  pass('1. endpoint deepseek', buildEndpoint(cfgDp) === 'https://api.deepseek.com/v1/chat/completions', `-> ${buildEndpoint(cfgDp)}`);
  pass('2. endpoint anthropic', buildEndpoint(cfgAnth) === 'https://api.anthropic.com/v1/messages', `-> ${buildEndpoint(cfgAnth)}`);
  pass('3. endpoint claude', buildEndpoint(cfgGlm) === 'https://open.bigmodel.cn/api/paas/v4/chat/completions', `-> ${buildEndpoint(cfgGlm)}`);

  // 4-6. buildHeaders
  const hDp = buildHeaders(cfgDp);
  pass('4. header deepseek Bearer', hDp.Authorization === 'Bearer sk' && !hDp['x-api-key']);
  const hAnth = buildHeaders(cfgAnth);
  pass('5. header anthropic x-api-key+version', hAnth['x-api-key'] === 'sk' && hAnth['anthropic-version'] === '2023-06-01' && !hAnth.Authorization);
  const hMimo = buildHeaders(cfgMimo);
  pass('6. header mimo api-key', hMimo['api-key'] === 'sk' && !hMimo.Authorization);

  // 7-9. buildBody
  const msgs: LlmMessage[] = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }];
  const bDp = buildBody(cfgDp, msgs, { temperature: 0.8, maxOutputTokens: 4096 });
  pass('7. body deepseek max_tokens', bDp.max_tokens === 4096 && bDp.temperature === 0.8 && !bDp.thinking);
  const bAnth = buildBody(cfgAnth, msgs, { temperature: 0.5 });
  pass('8. body anthropic system分离', bAnth.system === 'sys' && bAnth.max_tokens === 4096 && Array.isArray(bAnth.messages) && (bAnth.messages as unknown[]).length === 1);
  const bMimo = buildBody(cfgMimo, msgs, { temperature: 1.0, maxOutputTokens: 2048 });
  pass('9. body mimo thinking disabled', !!bMimo.thinking && (bMimo.thinking as { type: string }).type === 'disabled' && bMimo.max_completion_tokens === 2048 && bMimo.max_tokens === undefined);

  // 10-12. applyMessageFixes
  const claudeMsgs: LlmMessage[] = [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }];
  const fixedClaude = applyMessageFixes(claudeMsgs, cfgAnth);
  pass('10. claude 末尾补user', fixedClaude[fixedClaude.length - 1].role === 'user', `-> last=${fixedClaude[fixedClaude.length - 1].role}`);
  const dpMsgs: LlmMessage[] = [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }];
  const fixedDp = applyMessageFixes(dpMsgs, cfgDp);
  pass('11. deepseek 移除尾部assistant', fixedDp[fixedDp.length - 1].role === 'user' && fixedDp.length === 1, `-> len=${fixedDp.length}`);
  const jsonMsgs: LlmMessage[] = [{ role: 'user', content: 'give me data' }];
  const fixedJson = applyMessageFixes(jsonMsgs, cfgDp, 'json_object');
  pass('12. json 补关键词', fixedJson.some((m) => m.content.toLowerCase().includes('json')));

  results.push(`\n=== Day2 同步测试: ${ok ? 'ALL PASS' : 'SOME FAIL'} ===`);
  return { ok, results };
}

// 异步测试：mock fetch 验证 gateway 非流式 + 流式
export async function runLlmAsyncTest(): Promise<{ ok: boolean; results: string[] }> {
  const results: string[] = [];
  let ok = true;
  const pass = (name: string, cond: boolean, extra = '') => {
    results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' ' + extra : ''}`);
    if (!cond) ok = false;
  };

  // 13-14. 非流式：mock 一个 OpenAI 格式 JSON 响应
  const mockOpenAiResponse = new Response(JSON.stringify({
    choices: [{ message: { content: '你好，主公' } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const gw1 = new BrowserModelGateway(async () => mockOpenAiResponse);
  const r1 = await gw1.generate({
    config: { id: 't', name: 't', provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk', model: 'deepseek-chat' },
    messages: [{ role: 'user', content: 'hi' }],
  });
  pass('13. gateway 非流式解析', r1.content === '你好，主公', `-> "${r1.content}"`);
  pass('14. gateway usage解析', r1.usage?.totalTokens === 15, `-> ${r1.usage?.totalTokens}`);

  // 15-16. 流式：mock SSE chunks
  const sseChunks = [
    'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"好"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"，主公"}}]}\n\n',
    'data: [DONE]\n\n',
  ];
  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of sseChunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  const mockStreamResponse = new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  const deltas: string[] = [];
  const gw2 = new BrowserModelGateway(async () => mockStreamResponse);
  const r2 = await gw2.generate({
    config: { id: 't', name: 't', provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk', model: 'deepseek-chat' },
    messages: [{ role: 'user', content: 'hi' }],
    onContentDelta: (d) => deltas.push(d),
  });
  pass('15. gateway 流式拼接', r2.content === '你好，主公', `-> "${r2.content}"`);
  pass('16. gateway 流式回调次数', deltas.length === 3, `-> ${deltas.length}次`);

  // 17-19. Anthropic 流式：mock Claude SSE（content_block_delta / message_delta / message_stop）
  const anthropicSse = [
    'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":10}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"你好"}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"主公"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":8}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n',
  ];
  const anthStream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of anthropicSse) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  const mockAnthResponse = new Response(anthStream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  const anthDeltas: string[] = [];
  const gw3 = new BrowserModelGateway(async () => mockAnthResponse);
  const r3 = await gw3.generate({
    config: { id: 't', name: 't', provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk', model: 'claude-sonnet-4-5' },
    messages: [{ role: 'user', content: 'hi' }],
    onContentDelta: (d) => anthDeltas.push(d),
  });
  pass('17. anthropic 流式拼接', r3.content === '你好主公', `-> "${r3.content}"`);
  pass('18. anthropic 流式回调2次', anthDeltas.length === 2 && anthDeltas.join('') === '你好主公', `-> ${anthDeltas.length}次 "${anthDeltas.join('')}"`);
  pass('19. anthropic usage 合并', r3.usage?.promptTokens === 10 && r3.usage?.completionTokens === 8, `-> in=${r3.usage?.promptTokens} out=${r3.usage?.completionTokens}`);

  results.push(`\n=== Day2 异步测试: ${ok ? 'ALL PASS' : 'SOME FAIL'} ===`);
  return { ok, results };
}

// 直接运行（npx tsx src/lib/llmSelfTest.ts）
const isMain = typeof process !== 'undefined' && process.argv[1]?.includes('llmSelfTest');
if (isMain) {
  (async () => {
    const s = runLlmSelfTest();
    s.results.forEach((r) => console.log(r));
    const a = await runLlmAsyncTest();
    a.results.forEach((r) => console.log(r));
    process.exit(s.ok && a.ok ? 0 : 1);
  })();
}
