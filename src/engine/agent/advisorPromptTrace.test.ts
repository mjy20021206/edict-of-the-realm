import assert from 'node:assert/strict';
import { createAdvisorPromptTrace, recordAdvisorPromptAttempt, safeAdvisorFailureCode } from './advisorPromptTrace';

const trace = createAdvisorPromptTrace(9, 'miss');
recordAdvisorPromptAttempt(trace, {
  stage: 'planning', status: 'completed',
  config: { id: 'advisor-server', name: '不应出现', provider: 'custom', baseUrl: 'https://private.invalid', apiKey: 'secret', model: 'hidden-model' },
  model: 'server-model', messages: [{ role: 'system', content: '系统提示词正文' }, { role: 'user', content: '玩家问题正文' }],
  output: '{"tools":["read_state"]}',
});
assert.equal(trace.baseRevision, 9);
assert.equal(trace.attempts[0]?.messageCount, 2);
assert.equal(trace.attempts[0]?.inputChars, '系统提示词正文玩家问题正文'.length);
assert.equal(trace.attempts[0]?.configId, 'advisor-server');
assert.equal(JSON.stringify(trace).includes('secret'), false);
assert.equal(JSON.stringify(trace).includes('系统提示词正文'), false);
assert.equal(JSON.stringify(trace).includes('不应出现'), false);

recordAdvisorPromptAttempt(trace, { stage: 'answering', status: 'fallback', failureCode: 'rate_limited', evidenceIds: ['state-projection', 'turn-memory'] });
assert.equal(trace.status, 'fallback');
assert.deepEqual(trace.attempts[1]?.evidenceIds, ['state-projection', 'turn-memory']);
assert.equal(safeAdvisorFailureCode({ code: 'timeout' }), 'timeout');
assert.equal(safeAdvisorFailureCode(new Error('do not expose message')), 'Error');

const cached = createAdvisorPromptTrace(9, 'hit');
assert.equal(cached.status, 'cache-hit');
assert.equal(cached.attempts.length, 0);

console.log('advisorPromptTrace: all pass');
