import assert from 'node:assert/strict';
import { resolveAgentVisionCapability } from '../agentVisionCapability.ts';

const missing = resolveAgentVisionCapability({});
assert.equal(missing.status, 'not-configured');
assert.equal(missing.supportsImages, false);

const undeclared = resolveAgentVisionCapability({ apiKey: 'key', baseUrl: 'https://example.invalid/v1', model: 'agent' });
assert.equal(undeclared.status, 'capability-not-declared');
assert.equal(undeclared.configured, true);
assert.equal(undeclared.supportsImages, false);

const protocolMissing = resolveAgentVisionCapability({ apiKey: 'key', baseUrl: 'https://example.invalid/v1', model: 'vision', provider: 'test', supportsImages: true });
assert.equal(protocolMissing.status, 'protocol-not-declared');
assert.equal(protocolMissing.supportsImages, false);

const ready = resolveAgentVisionCapability({ apiKey: 'key', baseUrl: 'https://example.invalid/v1', model: 'vision', provider: 'test', supportsImages: true, protocol: 'openai-chat-completions-image-url' });
assert.equal(ready.status, 'ready');
assert.equal(ready.supportsImages, true);
assert.equal(ready.model, 'vision');
assert.equal(ready.protocol, 'openai-chat-completions-image-url');

console.log('agentVisionCapability: 8 passed');
