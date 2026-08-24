import { findSan14Formation, findSan14Terrain, SAN14_REFERENCE, san14SourceIsComplete } from './san14Data';

if (!san14SourceIsComplete()) throw new Error('SAN14 来源清单不完整');
if (SAN14_REFERENCE.manifest.sheets['资金收入']?.status !== 'unavailable' || SAN14_REFERENCE.manifest.sheets['军粮收入']?.status !== 'unavailable') {
  throw new Error('空白收入表未标记为 unavailable');
}
if (SAN14_REFERENCE.formations.length < 13 || SAN14_REFERENCE.traits.length < 150 || SAN14_REFERENCE.tactics.length < 200) {
  throw new Error('SAN14 参考数据生成物数量异常');
}
const fengShi = findSan14Formation('锋矢');
if (!fengShi || fengShi.armyAttack !== 45 || fengShi.mobility !== 20) throw new Error('锋矢阵数据未正确解析');
const cityTerrain = findSan14Terrain('都市');
if (!cityTerrain || cityTerrain.mobilityCost !== 1.5) throw new Error('都市地形机动消耗未正确解析');
if (SAN14_REFERENCE.doctrines.levels.length !== 10) throw new Error('主义等级数据未完整解析');

console.log('san14Data: all pass', {
  source: SAN14_REFERENCE.manifest.sourceSha256,
  formations: SAN14_REFERENCE.formations.length,
  traits: SAN14_REFERENCE.traits.length,
  tactics: SAN14_REFERENCE.tactics.length,
});
