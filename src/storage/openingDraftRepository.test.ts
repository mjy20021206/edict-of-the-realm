import assert from 'node:assert/strict';
import { normalizeCustomOpeningDraft } from './openingDraftRepository';

const draft = normalizeCustomOpeningDraft('184', { step: 99, name: '  马佳宇  ', age: 200, gender: '女', service: '仕官', ideology: '不存在', archetype: '谋士', openingBody: 'a'.repeat(1300) });
assert.equal(draft.step, 4);
assert.equal(draft.age, 80);
assert.equal(draft.gender, '女');
assert.equal(draft.service, '仕官');
assert.equal(draft.ideology, '我道');
assert.equal(draft.archetype, '谋士');
assert.equal(draft.openingBody.length, 1200);
console.log('openingDraftRepository tests passed');
