import { createInitialState } from '@/engine/state/initialState';
import type { SaveSlot } from '@/storage/saveManager';
import { buildSaveCardView } from './saveViewModel';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean) {
  if (condition) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.error(`FAIL ${name}`);
  }
}

const state = createInitialState();
state.主角.姓名 = '曹操';
state.主角.所在地域 = '陈留';
state.势力.阵营名 = '曹操军';
state.属地.陈留 = {
  _户数: 5_000, _人口: 20_000, _耕地面积: 5_000, _亩产: 2, _总产量: 10_000,
  商业值: 500, 开发率: 0.5, 动向: '', 归属阵营: '曹操军', 郡: {},
};
state.军事.兵马.本部 = {
  数量: 8_000, 驻地: '陈留', 主将: '曹操', 忠诚状况: '', 补给状态: '', 士气: '平稳',
  训练: '普通', 装备: '', 兵马动态: '', 说明: '',
};

const slot: SaveSlot = {
  id: 'save-test', name: '曹操 · 黄巾之乱', state,
  createdAt: 100, updatedAt: 200, revision: 3,
};
const view = buildSaveCardView(slot);

check('存档摘要主角与势力', view.ruler === '曹操' && view.faction === '曹操军');
check('存档摘要时间与地点', view.date === '184年2月' && view.location === '陈留');
check('存档摘要城池数', view.cityCount === 1);
check('存档摘要兵力求和', view.troopCount === 8_000);
check('存档摘要版本元数据', view.revision === 3 && view.updatedAt === 200);

console.log(`\n${passed} pass, ${failed} fail`);
if (failed > 0) process.exitCode = 1;
