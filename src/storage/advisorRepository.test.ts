import assert from 'node:assert/strict';
import { defaultAdvisorProfile, defaultAdvisorSession, normalizeAdvisorProfile, normalizeAdvisorSession } from './advisorRepository';

const defaults = defaultAdvisorProfile();
assert.equal(defaults.enabled, true);
assert.equal(defaults.modelSource, 'inherit-main');
assert.ok(defaults.taskSystemPrompt.length > 20);

const profile = normalizeAdvisorProfile({ enabled: false, modelSource: 'server-gateway', qaRecentReportCount: 99, taskPlaceholder: '  任务  ' });
assert.equal(profile.enabled, false);
assert.equal(profile.modelSource, 'server-gateway');
assert.equal(profile.qaRecentReportCount, 10);
assert.equal(profile.taskPlaceholder, '任务');

const session = normalizeAdvisorSession('save-a', { taskMessages: [{ role: 'user', content: '  整备军械  ', createdAt: 1 }], qaMessages: [{ role: 'bad', content: 'drop' }] });
assert.equal(session.saveId, 'save-a');
assert.equal(session.taskMessages[0]?.content, '整备军械');
assert.equal(session.qaMessages.length, 0);
assert.equal(defaultAdvisorSession('save-a').taskMessages.length, 0);

console.log('advisorRepository tests passed');
