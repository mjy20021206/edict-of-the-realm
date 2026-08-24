import {
  avatarUrl,
  getCharacterAsset,
  getCharacterAssetById,
  getCharacterAssetId,
  portraitUrl,
} from './portrait';
import { listOfficerCandidates } from './officerCandidates';

const lords184 = ['何进', '张角', '孙坚', '公孙瓒', '董卓', '丁原', '刘焉', '士燮', '马腾'];
const officers184 = listOfficerCandidates('184');

const checks: [string, boolean][] = [
  ['何进使用稳定项目资产 ID', getCharacterAsset('何进').assetId === 'officer.he-jin'],
  ['张角使用项目内置立绘', portraitUrl('张角') === '/characters/officer.zhang-jiao/portrait.png'],
  ['未收录人物仍有确定性回退 ID', getCharacterAsset('测试人物').assetId === 'officer.name.%E6%B5%8B%E8%AF%95%E4%BA%BA%E7%89%A9'],
  ['未收录人物回退到姓名 CDN', portraitUrl('测试人物').includes(encodeURIComponent('测试人物'))],
  ['184 君主资产 ID 唯一', new Set(lords184.map((name) => getCharacterAsset(name).assetId)).size === lords184.length],
  ['丁原拥有头像与立绘两个入口', avatarUrl('丁原') === '/characters/officer.ding-yuan/avatar.png' && portraitUrl('丁原') === '/characters/officer.ding-yuan/portrait.png'],
  ['头像与立绘使用同一资产清单', avatarUrl('曹操') === portraitUrl('曹操')],
  ['可由稳定资产 ID 反查角色资源', getCharacterAssetById('officer.liu-bei')?.portraitUrl === '/characters/officer.liu-bei/portrait.png'],
  ['档案中的张合别名映射到张郃资产', getCharacterAssetId('张合') === 'officer.zhang-he'],
  ['设置页角色也使用本地资产清单', portraitUrl('郭嘉') === '/characters/officer.guojia/portrait.png'],
  ['184 武将候选全部拥有唯一资产 ID', new Set(officers184.map((officer) => getCharacterAssetId(officer.姓名))).size === officers184.length],
  ['184 武将候选全部拥有可加载头像和立绘地址', officers184.every((officer) => {
    const asset = getCharacterAsset(officer.姓名);
    return asset.avatarUrl.length > 0 && asset.portraitUrl.length > 0;
  })],
];

for (const [name, passed] of checks) {
  if (!passed) throw new Error(`FAIL: ${name}`);
  console.log(`PASS: ${name}`);
}
