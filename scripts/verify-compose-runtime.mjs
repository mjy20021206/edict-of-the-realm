import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const projectName = `edict-proof-${randomUUID().slice(0, 8)}`;
const overrideDirectory = mkdtempSync(join(tmpdir(), 'edict-compose-proof-'));
const overridePath = join(overrideDirectory, 'offline.override.yml');
writeFileSync(overridePath, `services:\n  ai-gateway:\n    environment:\n      SILICONFLOW_API_KEY: ""\n      AGENT_MODEL_API_KEY: ""\n      AGENT_MODEL_BASE_URL: ""\n      AGENT_MODEL_ID: ""\n`, 'utf8');
const composeArgs = ['compose', '-p', projectName, '-f', 'docker-compose.yml', '-f', overridePath];
const proofDocumentId = `${projectName}-memory`;
const rebuiltDocumentId = `${projectName}-rebuild`;
const proofSaveId = `${projectName}-save`;

function docker(args, options = {}) {
  try {
    return execFileSync('docker', [...composeArgs, ...args], {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: options.capture === false ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      timeout: options.timeout ?? 180_000,
    });
  } catch (error) {
    const stderr = error?.stderr?.toString().trim();
    const stdout = error?.stdout?.toString().trim();
    const detail = stderr || stdout || error?.message || 'unknown docker error';
    throw new Error(`docker compose ${args.join(' ')} failed: ${detail}`);
  }
}

async function gatewayJson(path, init) {
  const response = await fetch(`http://127.0.0.1:8790${path}`, init);
  const body = await response.json();
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForHealth() {
  const deadline = Date.now() + 120_000;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    try {
      const health = await gatewayJson('/health');
      if (health.status === 'ok') return health;
      lastError = `unexpected health payload: ${JSON.stringify(health)}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await wait(2_000);
  }
  throw new Error(`health check timed out: ${lastError}`);
}

async function run() {
  let started = false;
  try {
    docker(['up', '--build', '-d', 'ai-gateway']);
    started = true;
    const firstHealth = await waitForHealth();

    const document = {
      document_id: proofDocumentId,
      source: 'memory',
      content: 'Docker Compose persistence proof: 洛阳粮仓巡察完成，开发率提升六点。',
      content_version: 'compose-proof-v1',
      visibility: 'player',
      save_id: proofSaveId,
      revision: 1,
      title: 'compose persistence proof',
    };
    const indexed = await gatewayJson('/v1/rag/index', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-index` },
      body: JSON.stringify({ documents: [document] }),
    });
    const beforeRestart = await gatewayJson('/v1/rag/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-query-1` },
      body: JSON.stringify({ query: '洛阳粮仓巡察', save_id: proofSaveId, sources: ['memory'], top_k: 3 }),
    });
    if (!beforeRestart.hits.some((hit) => hit.document_id === proofDocumentId)) {
      throw new Error('proof document was not returned before restart');
    }

    docker(['restart', 'ai-gateway']);
    const afterRestartHealth = await waitForHealth();
    const afterRestart = await gatewayJson('/v1/rag/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-query-2` },
      body: JSON.stringify({ query: '洛阳粮仓巡察', save_id: proofSaveId, sources: ['memory'], top_k: 3 }),
    });
    if (!afterRestart.hits.some((hit) => hit.document_id === proofDocumentId)) {
      throw new Error('proof document did not survive container restart');
    }

    const rebuilt = await gatewayJson('/v1/rag/index', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-rebuild` },
      body: JSON.stringify({
        replace_collection: true,
        documents: [{
          ...document,
          document_id: rebuiltDocumentId,
          content: 'Docker Compose rebuild proof: 朔方军粮索引由权威资料重建。',
          content_version: 'compose-proof-v2',
          title: 'compose rebuild proof',
        }],
      }),
    });
    const afterRebuild = await gatewayJson('/v1/rag/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-query-rebuild` },
      body: JSON.stringify({ query: '朔方军粮索引重建', save_id: proofSaveId, sources: ['memory'], top_k: 3 }),
    });
    if (!afterRebuild.hits.some((hit) => hit.document_id === rebuiltDocumentId)
      || afterRebuild.hits.some((hit) => hit.document_id === proofDocumentId)) {
      throw new Error('replace_collection did not isolate the rebuilt authoritative document');
    }

    const deleted = await gatewayJson('/v1/rag/documents', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-delete` },
      body: JSON.stringify({ document_id: rebuiltDocumentId, save_id: proofSaveId }),
    });
    const afterDelete = await gatewayJson('/v1/rag/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': `${projectName}-query-3` },
      body: JSON.stringify({ query: '朔方军粮索引重建', save_id: proofSaveId, sources: ['memory'], top_k: 3 }),
    });
    if (afterDelete.hits.some((hit) => hit.document_id === rebuiltDocumentId)) {
      throw new Error('proof document remained after scoped delete');
    }

    console.log(JSON.stringify({
      status: 'passed',
      projectName,
      firstHealth,
      indexedChunks: indexed.indexed_chunks,
      collectionRevisionBeforeRestart: indexed.collection_revision,
      afterRestartHealth,
      rebuiltChunks: rebuilt.indexed_chunks,
      collectionRevisionAfterRebuild: rebuilt.collection_revision,
      persistedDocumentId: proofDocumentId,
      rebuiltDocumentId,
      deletedChunks: deleted.deleted_chunks,
      cleanup: 'docker compose down --volumes',
    }, null, 2));
  } finally {
    if (started) {
      try {
        docker(['down', '--volumes'], { capture: false, timeout: 120_000 });
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
      }
    }
    rmSync(overrideDirectory, { recursive: true, force: true });
  }
}

run().catch((error) => {
  console.error(JSON.stringify({ status: 'blocked-or-failed', projectName, error: error instanceof Error ? error.message : String(error) }, null, 2));
  process.exit(2);
});
