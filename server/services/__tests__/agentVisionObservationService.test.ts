import assert from 'node:assert/strict';
import { MAX_VISION_IMAGE_BYTES, createMockVisionPort } from '../agentVisionObservationService.ts';

const onePixelPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL0XQAAAABJRU5ErkJggg==';
const input = { attemptId: 'vision-attempt-1', attachmentId: 'upload-1', dataUrl: onePixelPng };

const success = await createMockVisionPort().observe(input);
assert.equal(success.status, 'mock-completed');
assert.equal(success.trace.stage, 'mock-completed');
assert.equal(success.trace.stateWrite, 'forbidden');
assert.equal(success.trace.attachmentRetention, 'request-only');
assert.equal(success.candidates[0]?.label, 'Mock 图片观察候选');
assert.equal(JSON.stringify(success).includes(onePixelPng), false);
assert.equal(JSON.stringify(success).includes('upload-1'), true);

const unsupported = await createMockVisionPort().observe({ ...input, dataUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==' });
assert.equal(unsupported.status, 'rejected');
assert.equal(unsupported.trace.completionReason, 'invalid-image-input');

const disguisedText = await createMockVisionPort().observe({ ...input, dataUrl: 'data:image/png;base64,aGVsbG8=' });
assert.equal(disguisedText.status, 'rejected');

const tooLargePng = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(MAX_VISION_IMAGE_BYTES)]).toString('base64');
const tooLarge = await createMockVisionPort().observe({ ...input, dataUrl: `data:image/png;base64,${tooLargePng}` });
assert.equal(tooLarge.status, 'rejected');

const cancelledController = new AbortController();
cancelledController.abort();
const cancelled = await createMockVisionPort().observe(input, cancelledController.signal);
assert.equal(cancelled.status, 'cancelled');

const failed = await createMockVisionPort(async () => { throw new Error('private upstream detail'); }).observe(input);
assert.equal(failed.status, 'failed');
assert.equal(failed.trace.completionReason, 'mock-upstream-failed');
assert.equal(JSON.stringify(failed).includes('private upstream detail'), false);

console.log('agentVisionObservationService: 16 passed');
