import assert from 'node:assert/strict';
import { listOfficerCandidates } from './officerCandidates';

const officers = listOfficerCandidates('184');
assert.ok(officers.length > 20);
assert.equal(officers.some((item) => item.姓名 === '何进'), false);
assert.equal(officers.some((item) => item.姓名 === '张角'), false);
const luZhi = officers.find((item) => item.姓名 === '卢植');
assert.equal(luZhi?.势力, '何进');
assert.equal(luZhi?.都市, '邺');
assert.equal(luZhi?.五维.统率, 86);
console.log('officerCandidates tests passed');
