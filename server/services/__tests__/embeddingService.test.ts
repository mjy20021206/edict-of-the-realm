import { requestEmbeddings } from '../embeddingService.ts';

const fakeFetch: typeof fetch = async (_input, init) => {
  const authorization = new Headers(init?.headers).get('Authorization');
  if (authorization !== 'Bearer test-key') throw new Error('服务端未注入鉴权头');
  return new Response(JSON.stringify({
    model: 'BAAI/bge-m3',
    data: [
      { index: 1, embedding: [0, 1, 0] },
      { index: 0, embedding: [1, 0, 0] },
    ],
    usage: { total_tokens: 8 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const result = await requestEmbeddings(['洛阳', '长安'], {
  apiKey: 'test-key',
  baseUrl: 'https://example.invalid/v1/',
  model: 'BAAI/bge-m3',
}, fakeFetch);

const checks: Array<[string, boolean]> = [
  ['按 index 恢复向量顺序', result.vectors[0][0] === 1 && result.vectors[1][1] === 1],
  ['返回维度', result.dimensions === 3],
  ['返回模型', result.model === 'BAAI/bge-m3'],
  ['返回 token 用量', result.usageTokens === 8],
];

for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
if (checks.some(([, ok]) => !ok)) process.exit(1);
