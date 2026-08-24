import assert from 'node:assert/strict';
import {
  findSan14Officer,
  getSan14OfficerRelation,
  listSan14Officers,
  listSan14ScenarioNames,
  loadSan14OfficerData,
} from './san14Officers';

const data = await loadSan14OfficerData();
assert.equal(data.manifest.contractVersion, 1);
assert.equal(data.manifest.officerCount, 1104);
assert.equal(data.manifest.scenarioCount, 36);
assert.ok(data.manifest.sourceSha256.length === 64);

const firstLoad = loadSan14OfficerData();
const secondLoad = loadSan14OfficerData();
assert.equal(firstLoad, secondLoad, '重复加载应复用同一 Promise');

const caoCao = await findSan14Officer('曹操');
assert.ok(caoCao);
assert.equal(caoCao.id, 'san14.officer.12dfeac49dc2');
assert.equal(caoCao.stats.leadership, 98);
assert.ok(caoCao.formations.includes('鱼鳞'));
assert.ok(caoCao.traits.includes('奸雄'));
assert.equal(caoCao.scenarios['184/2 黄巾起义']?.force, '何进');

const zhangJiao = await findSan14Officer('san14.officer.4c6a0870b1aa');
assert.equal(zhangJiao?.name, '张角');
assert.equal(zhangJiao?.scenarios['184/2 黄巾起义']?.status, 'serving');

const scenarioOfficers = await listSan14Officers({ scenario: '184/2 黄巾起义', status: 'serving', limit: 30 });
assert.equal(scenarioOfficers.length, 30);
assert.ok(scenarioOfficers.every((officer) => officer.scenarios['184/2 黄巾起义']?.status === 'serving'));

const heJinOfficers = await listSan14Officers({ scenario: '184/2 黄巾起义', force: '何进' });
assert.ok(heJinOfficers.some((officer) => officer.name === '曹操'));
assert.ok(heJinOfficers.every((officer) => officer.scenarios['184/2 黄巾起义']?.force === '何进'));

const relations = await getSan14OfficerRelation('曹操');
assert.equal(relations?.officerId, caoCao.id);
assert.ok(relations?.loves.includes('荀彧'));
assert.equal((await getSan14OfficerRelation('不存在的武将')), undefined);

const scenarios = await listSan14ScenarioNames();
assert.equal(scenarios.length, 36);
assert.ok(scenarios.includes('184/2 黄巾起义'));

const duplicateNames = data.officers.filter((officer) => officer.name === '刘备');
assert.equal(duplicateNames.length, 1, '同名人物应聚合为一个稳定档案');
assert.equal(new Set(data.officers.map((officer) => officer.id)).size, data.officers.length);

console.log('san14Officers: all pass', {
  officers: data.officers.length,
  relations: data.relations.length,
  scenarios: scenarios.length,
});
