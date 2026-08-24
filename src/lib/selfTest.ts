/// <reference types="node" />
// selfTest.ts · Day1 状态层自测（运行证据）
// 测试：createInitialState 12容器 / applyPatch 四op / validatePatch 规则 / autoTick 钱粮 / trimRecordRight

import { createInitialState } from '../engine/state/initialState';
import { applyPatch, validatePatch, trimRecordRight } from '../engine/state/patch';
import { autoTick } from '../engine/sim/sim_core';

export function runSelfTest(): { ok: boolean; results: string[] } {
  const results: string[] = [];
  let ok = true;

  // 1. createInitialState 返回 12 容器
  const state = createInitialState();
  const containers = ['基础信息', '主角', '武将能力', '经济', '势力', '军事', '家族', '内宅', '属地', '人际', '任务', '事件'];
  const hasAll = containers.every((c) => c in state);
  results.push(`1. createInitialState 12容器: ${hasAll ? 'PASS' : 'FAIL'}`);
  if (!hasAll) ok = false;
  results.push(`   主角=${state.主角.姓名} | 年份=${state.基础信息.年份} | 剧本=${state.基础信息.剧本ID}`);

  // 2. applyPatch replace
  const r1 = applyPatch(state, [{ op: 'replace', path: '/主角/姓名', value: '曹操' }]);
  const t2 = r1.newState.主角.姓名 === '曹操';
  results.push(`2. replace /主角/姓名->曹操: ${t2 ? 'PASS' : 'FAIL'} (applied=${r1.applied})`);
  if (!t2) ok = false;

  // 3. applyPatch add
  const r2 = applyPatch(state, [{ op: 'add', path: '/人际/部下/典韦', value: { 姓名: '典韦' } }]);
  const t3 = '典韦' in r2.newState.人际.部下;
  results.push(`3. add /人际/部下/典韦: ${t3 ? 'PASS' : 'FAIL'}`);
  if (!t3) ok = false;

  // 4. applyPatch remove
  const r3 = applyPatch(r2.newState, [{ op: 'remove', path: '/人际/部下/典韦' }]);
  const t4 = !('典韦' in r3.newState.人际.部下);
  results.push(`4. remove /人际/部下/典韦: ${t4 ? 'PASS' : 'FAIL'}`);
  if (!t4) ok = false;

  // 5. applyPatch move
  const r4 = applyPatch(state, [
    { op: 'add', path: '/人际/关系网/张辽', value: { 姓名: '张辽' } },
    { op: 'move', from: '/人际/关系网/张辽', path: '/人际/部下/张辽' },
  ]);
  const t5 = '张辽' in r4.newState.人际.部下 && !('张辽' in r4.newState.人际.关系网);
  results.push(`5. move 关系网->部下 张辽: ${t5 ? 'PASS' : 'FAIL'}`);
  if (!t5) ok = false;

  // 6. validatePatch 非法容器
  const v1 = validatePatch(state, [{ op: 'replace', path: '/非法容器/x', value: 1 }]);
  results.push(`6. validate 非法容器拦截: ${v1.length > 0 ? 'PASS' : 'FAIL'}`);
  if (v1.length === 0) ok = false;

  // 7. validatePatch 五维不可 add 新键
  const v2 = validatePatch(state, [{ op: 'add', path: '/武将能力/五维/新键', value: 50 }]);
  results.push(`7. validate 五维不可add新键: ${v2.length > 0 ? 'PASS' : 'FAIL'}`);
  if (v2.length === 0) ok = false;

  // 8. validatePatch 阵型只留 AB
  const v3 = validatePatch(state, [{ op: 'add', path: '/武将能力/阵型/鱼鳞', value: 'C' }]);
  results.push(`8. validate 阵型只留AB: ${v3.length > 0 ? 'PASS' : 'FAIL'}`);
  if (v3.length === 0) ok = false;

  // 9. autoTick 跑通钱粮（sim_core）
  const simState = {
    回合: 1,
    月份: 9,
    城市: { 洛阳: { 商业值: 800, 农业值: 600, 开发率: 0.6, 人口: 50000 } },
    部队: { 曹操: { 兵力: 3000, 伤兵: 100 } },
    资源: { 钱: 1000, 石: 500 },
  };
  const tickRes = autoTick(simState as any);
  const t9 = tickRes.log.type === 'autotick';
  results.push(`9. autoTick 钱粮: ${t9 ? 'PASS' : 'FAIL'} | 钱收入=${tickRes.log.钱收入} 粮收入=${tickRes.log.粮收入}`);
  if (!t9) ok = false;

  // 10. trimRecordRight 事件取右20
  const big: any = { ...state };
  big.事件 = {};
  for (let i = 0; i < 25; i++) (big.事件 as any)[`ev${i}`] = { 摘要: `事件${i}` };
  const trimmed = trimRecordRight(big);
  const t10 = Object.keys(trimmed.事件).length === 20;
  results.push(`10. trimRecordRight 事件取右20: ${t10 ? 'PASS' : 'FAIL'} (剩${Object.keys(trimmed.事件).length})`);
  if (!t10) ok = false;

  results.push(`\n=== 总计: ${ok ? 'ALL PASS ✅' : 'SOME FAIL ❌'} ===`);
  return { ok, results };
}

// 直接运行时自动执行（npx tsx src/lib/selfTest.ts）
const isMain = typeof process !== 'undefined' && process.argv[1]?.includes('selfTest');
if (isMain) {
  const { ok, results } = runSelfTest();
  results.forEach((r) => console.log(r));
  process.exit(ok ? 0 : 1);
}
