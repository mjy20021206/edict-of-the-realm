import assert from 'node:assert/strict';
import { createDegradedImageObservation, ObservationCandidateSchema } from './agentObservation';

const observation = createDegradedImageObservation({ id: 'upload-1', mediaType: 'image', name: 'map.png', source: 'player-upload' });
assert.equal(observation.status, 'degraded');
assert.equal(observation.stateWrite, 'forbidden');
assert.equal(observation.candidates[0]?.confidence, 0);
assert.equal(observation.candidates[0]?.kind, 'unknown');
assert.equal(observation.warnings.length, 1);
assert.equal(observation.trace.stage, 'local-degraded');
assert.equal(observation.trace.modelStatus, 'not-configured');
assert.equal(observation.trace.attachmentRetention, 'browser-session');
assert.equal(observation.trace.stateWrite, 'forbidden');
assert.doesNotThrow(() => ObservationCandidateSchema.parse(observation.candidates[0]));

const rejected = createDegradedImageObservation({ id: 'capture-1', mediaType: 'image', name: 'capture.jpg', source: 'game-capture' });
assert.equal(rejected.observationId, 'observation-capture-1');
console.log('agentObservation: 10 passed');
