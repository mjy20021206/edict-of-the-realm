import assert from 'node:assert/strict';
import { createInitialState } from '@/engine/state/initialState';
import { DEFAULT_MEMORY_CONFIG } from '@/engine/memory/memoryEngine';
import { runAdvisorAgent } from '@/engine/agent/advisorAgent';
import { SERVER_AGENT_CONFIG, ServerAgentModelGateway } from '@/engine/llm/ServerAgentModelGateway';

async function main() {
  const gatewayUrl = 'http://127.0.0.1:8787';
  const health = await ServerAgentModelGateway.health(fetch, gatewayUrl);
  assert.equal(health.configured, true, 'Agent Gateway 未配置模型。');

  const state = createInitialState();
  state.主角.所在地域 = '洛阳';
  state.势力.阵营名 = '测试势力';
  state.经济.储备_金 = 500;
  const before = JSON.stringify(state);

  const result = await runAdvisorAgent({
    query: '洛阳现状如何？',
    saveId: `real-model-validation-${Date.now()}`,
    revision: 0,
    state,
    memories: [],
    memoryConfig: DEFAULT_MEMORY_CONFIG,
    gateway: new ServerAgentModelGateway(fetch, gatewayUrl),
    config: SERVER_AGENT_CONFIG,
  });

  assert.equal(result.mode, 'llm', '模型路由未完成。');
  assert.equal(result.promptTrace.status, 'completed', 'Prompt Trace 未完成。');
  assert.deepEqual(
    result.promptTrace.attempts.map((attempt) => [attempt.stage, attempt.status]),
    [['planning', 'completed'], ['answering', 'completed']],
    '未获得规划与回答两阶段完成 Trace。',
  );
  assert.equal(JSON.stringify(state), before, '只读问答意外修改了临时状态。');

  console.log(JSON.stringify({
    configured: health.configured,
    configuredModel: health.model,
    routedMode: result.mode,
    returnedModel: result.model,
    promptTrace: result.promptTrace.attempts.map((attempt) => ({ stage: attempt.stage, status: attempt.status })),
    stateUnchanged: true,
  }));
}

void main();
