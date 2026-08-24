import assert from 'node:assert/strict';
import { getSan14CharacterArchive, listSan14OpeningOfficerCandidates, listSan14RulerRelations } from './san14OpeningCandidates';

const candidates = await listSan14OpeningOfficerCandidates('184');
assert.ok(candidates.length > 100);
assert.ok(candidates.every((candidate) => candidate.都市.length > 0));
assert.ok(candidates.every((candidate) => candidate.姓名 !== '张角'));
assert.equal(candidates.find((candidate) => candidate.姓名 === '曹操')?.势力, '何进');
assert.equal(candidates.find((candidate) => candidate.姓名 === '张角'), undefined);
assert.ok(candidates.some((candidate) => candidate.势力 === '在野'));
assert.ok(candidates.every((candidate) => Object.keys(candidate.五维).length === 5));
assert.ok(candidates.some((candidate) => candidate.战法.length > 0));
const traitColors = candidates.flatMap((candidate) => candidate.个性.map((trait) => trait.颜色));
assert.ok(traitColors.includes('金'));
assert.ok(traitColors.includes('蓝'));
assert.ok(traitColors.includes('红'));
assert.ok(candidates.find((candidate) => candidate.姓名 === '曹操')?.个性.some((trait) => trait.名称 === '奸雄' && trait.颜色 === '金'));

const heJin = await getSan14CharacterArchive('何进');
assert.equal(heJin?.姓名, '何进');
assert.equal(heJin?.五维.统率, 40);
assert.ok(heJin?.政策.名.length);
assert.ok(heJin?.阵型 && Object.keys(heJin.阵型).length > 0);
assert.ok(heJin?.个性.every((trait) => ['金', '蓝', '红'].includes(trait.颜色)));

const caoCaoRelations = await listSan14RulerRelations('曹操');
assert.ok(caoCaoRelations.some((item) => item.name === '荀彧' && item.relation === '亲爱'));
assert.deepEqual(await listSan14RulerRelations('不存在的武将'), []);

console.log('san14OpeningCandidates: all pass', { candidates: candidates.length });
