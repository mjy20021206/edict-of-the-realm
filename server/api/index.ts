import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { requestEmbeddings } from '../services/embeddingService.ts';
import { AgentModelServiceError, requestAgentModel, type AgentModelMessage, type AgentModelRequest } from '../services/agentModelService.ts';
import { proxyAgentGeneration, proxyCommittedMemoryRagDelete, proxyCommittedMemoryRagIndex, proxyEmbeddings, proxySan14RagQuery, readPythonGatewayHealth } from '../services/pythonAiGatewayProxy.ts';
import { resolveAgentVisionCapability } from '../services/agentVisionCapability.ts';

const port = Number(process.env.EMBEDDING_SERVER_PORT ?? 8787);
const config = {
  apiKey: process.env.SILICONFLOW_API_KEY ?? '',
  baseUrl: process.env.SILICONFLOW_BASE_URL ?? 'https://api.siliconflow.cn/v1',
  model: process.env.SILICONFLOW_EMBEDDING_MODEL ?? 'BAAI/bge-m3',
};
const agentConfig = {
  apiKey: process.env.AGENT_MODEL_API_KEY ?? '',
  baseUrl: process.env.AGENT_MODEL_BASE_URL ?? '',
  model: process.env.AGENT_MODEL_ID ?? '',
  timeoutMs: Number(process.env.AGENT_MODEL_TIMEOUT_MS ?? 60_000),
};
const visionConfig = {
  apiKey: process.env.AGENT_VISION_API_KEY ?? '',
  baseUrl: process.env.AGENT_VISION_BASE_URL ?? '',
  model: process.env.AGENT_VISION_MODEL_ID ?? '',
  provider: process.env.AGENT_VISION_PROVIDER ?? undefined,
  supportsImages: process.env.AGENT_VISION_SUPPORTS_IMAGES === 'true',
  protocol: process.env.AGENT_VISION_PROTOCOL ?? undefined,
};
const pythonGatewayUrl = (process.env.AI_GATEWAY_URL ?? '').trim().replace(/\/$/u, '');

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': process.env.AGENT_ALLOWED_ORIGIN ?? 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 256_000) throw new Error('请求体超过 256KB 限制。');
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AgentModelServiceError('invalid_request', '请求体不是合法 JSON。');
  }
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === 'OPTIONS') return json(response, 204, {});
    if (request.method === 'GET' && request.url === '/api/embeddings/health') {
      if (pythonGatewayUrl) {
        const health = await readPythonGatewayHealth(pythonGatewayUrl);
        return json(response, 200, { provider: 'python-ai-gateway', model: config.model, configured: health.embeddingConfigured });
      }
      return json(response, 200, {
        provider: 'siliconflow',
        model: config.model,
        configured: Boolean(config.apiKey),
      });
    }
    if (request.method === 'POST' && request.url === '/api/embeddings') {
      const body = await readJson(request) as { input?: unknown };
      if (!Array.isArray(body.input) || !body.input.every((item) => typeof item === 'string')) {
        return json(response, 400, { error: 'input 必须是字符串数组。' });
      }
      const result = pythonGatewayUrl
        ? await proxyEmbeddings(body.input, pythonGatewayUrl)
        : await requestEmbeddings(body.input, config);
      return json(response, 200, result);
    }
    if (request.method === 'POST' && request.url === '/api/rag/query') {
      const body = await readJson(request) as { query?: unknown };
      if (typeof body.query !== 'string' || !body.query.trim() || body.query.length > 8_000) {
        return json(response, 400, { error: 'query 必须是 1 至 8000 字符的字符串。' });
      }
      if (!pythonGatewayUrl) {
        return json(response, 503, { error: 'RAG 服务未配置。', code: 'not_configured', retryable: false });
      }
      return json(response, 200, await proxySan14RagQuery(body.query.trim(), pythonGatewayUrl));
    }
    if (request.method === 'POST' && request.url === '/api/rag/memory/index') {
      const body = await readJson(request) as Record<string, unknown>;
      const memoryId = typeof body.memoryId === 'string' ? body.memoryId : undefined;
      const saveId = typeof body.saveId === 'string' ? body.saveId : undefined;
      const revision = typeof body.revision === 'number' ? body.revision : undefined;
      const factId = typeof body.factId === 'string' ? body.factId : undefined;
      const summary = typeof body.summary === 'string' ? body.summary.trim() : undefined;
      const sourceText = typeof body.sourceText === 'string' ? body.sourceText.trim() : undefined;
      const createdAt = typeof body.createdAt === 'number' ? body.createdAt : undefined;
      const valid = Boolean(memoryId && memoryId.length <= 256
        && saveId && saveId.length <= 128
        && revision !== undefined && Number.isInteger(revision) && revision >= 0
        && factId && factId.length <= 256
        && summary && summary.length <= 8_000
        && sourceText && sourceText.length <= 100_000
        && createdAt !== undefined && Number.isFinite(createdAt));
      if (!valid) return json(response, 400, { error: '仅接受已提交记忆索引契约。', code: 'invalid_request', retryable: false });
      if (!pythonGatewayUrl) return json(response, 503, { error: 'RAG 服务未配置。', code: 'not_configured', retryable: false });
      await proxyCommittedMemoryRagIndex({
        memoryId: memoryId!, saveId: saveId!, revision: revision!, factId: factId!,
        summary: summary!, sourceText: sourceText!, createdAt: createdAt!,
      }, pythonGatewayUrl);
      return json(response, 200, { indexed: true });
    }
    if (request.method === 'DELETE' && request.url === '/api/rag/memory/document') {
      const body = await readJson(request) as Record<string, unknown>;
      const documentId = typeof body.documentId === 'string' ? body.documentId : undefined;
      const saveId = typeof body.saveId === 'string' ? body.saveId : undefined;
      if (!documentId || documentId.length > 256 || !saveId || saveId.length > 128) {
        return json(response, 400, { error: '仅接受当前周目的记忆文档删除契约。', code: 'invalid_request', retryable: false });
      }
      if (!pythonGatewayUrl) return json(response, 503, { error: 'RAG 服务未配置。', code: 'not_configured', retryable: false });
      await proxyCommittedMemoryRagDelete(documentId, saveId, pythonGatewayUrl);
      return json(response, 200, { deleted: true });
    }
    if (request.method === 'GET' && request.url === '/api/agent/health') {
      if (pythonGatewayUrl) {
        const health = await readPythonGatewayHealth(pythonGatewayUrl);
        return json(response, 200, { configured: health.configured, model: health.model });
      }
      return json(response, 200, { configured: Boolean(agentConfig.apiKey && agentConfig.baseUrl && agentConfig.model), model: agentConfig.model || undefined });
    }
    if (request.method === 'GET' && request.url === '/api/agent/vision/health') {
      return json(response, 200, resolveAgentVisionCapability(visionConfig));
    }
    if (request.method === 'POST' && request.url === '/api/agent/generate') {
      const body = await readJson(request) as { attemptId?: unknown; commandId?: unknown; profileVersion?: unknown; messages?: unknown; temperature?: unknown; maxOutputTokens?: unknown; responseFormat?: unknown };
      const messages = Array.isArray(body.messages) ? body.messages.map((message): AgentModelMessage => {
        if (!message || typeof message !== 'object') throw new AgentModelServiceError('invalid_request', 'messages 包含非法项目。');
        const record = message as Record<string, unknown>;
        if (!['system', 'user', 'assistant'].includes(record.role as string) || typeof record.content !== 'string') throw new AgentModelServiceError('invalid_request', 'messages 的 role/content 不符合契约。');
        return { role: record.role as AgentModelMessage['role'], content: record.content };
      }) : [];
      const input: AgentModelRequest = {
        attemptId: typeof body.attemptId === 'string' ? body.attemptId : '',
        commandId: typeof body.commandId === 'string' ? body.commandId : undefined,
        profileVersion: typeof body.profileVersion === 'string' ? body.profileVersion : undefined,
        messages,
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        maxOutputTokens: typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : undefined,
        responseFormat: body.responseFormat === 'json_object' ? 'json_object' : 'text',
      };
      const result = pythonGatewayUrl
        ? await proxyAgentGeneration(input, pythonGatewayUrl)
        : await requestAgentModel(input, agentConfig);
      return json(response, 200, result);
    }
    return json(response, 404, { error: 'Not found' });
  } catch (error) {
    if (error instanceof AgentModelServiceError) return json(response, error.code === 'invalid_request' ? 400 : error.code === 'not_configured' ? 503 : error.code === 'unauthorized' ? 401 : error.code === 'rate_limited' ? 429 : error.code === 'timeout' ? 504 : 502, { error: error.message, code: error.code, retryable: error.retryable });
    const message = error instanceof Error && error.name === 'AbortError'
      ? 'Embedding 服务请求超时。'
      : error instanceof Error ? error.message : 'Embedding 服务异常。';
    return json(response, 502, { error: message });
  }
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[embedding-server] 端口 ${port} 已被占用，请先停止旧开发服务。`);
    process.exitCode = 1;
    return;
  }
  throw error;
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[embedding-server] http://127.0.0.1:${port} · ${config.model} · ${config.apiKey ? 'configured' : 'missing key'}`);
});
