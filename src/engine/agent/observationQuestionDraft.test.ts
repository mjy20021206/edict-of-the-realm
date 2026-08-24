import assert from 'node:assert/strict';
import { AgentObservationSchema } from './agentObservation';
import { createObservationQuestionDraft } from './observationQuestionDraft';

const ready = AgentObservationSchema.parse({
  observationId: 'observation-1', attachment: { id: 'attachment-1', mediaType: 'image', name: 'private-map.png', source: 'player-upload' }, status: 'ready', stateWrite: 'forbidden', model: 'vision-model', warnings: [],
  candidates: [{ kind: 'place', label: '洛阳', confidence: 0.82, evidence: '城门与城墙轮廓', uncertainties: ['具体时点未知'] }],
  trace: { attemptId: 'attempt-1', stage: 'model-completed', modelStatus: 'completed', attachmentRetention: 'browser-session', completionReason: 'completed', stateWrite: 'forbidden' },
});
const available = createObservationQuestionDraft(ready);
assert.equal(available.status, 'available');
if (available.status === 'available') {
  assert.equal(available.question.includes('洛阳'), true);
  assert.equal(available.question.includes('private-map.png'), false);
  assert.equal(available.question.includes('attachment-1'), false);
}

const degraded = createObservationQuestionDraft({ ...ready, status: 'degraded' });
assert.equal(degraded.status, 'blocked');
const lowConfidence = createObservationQuestionDraft({ ...ready, candidates: [{ ...ready.candidates[0], confidence: 0.4 }] });
assert.equal(lowConfidence.status, 'blocked');
console.log('observationQuestionDraft: 7 passed');
