// devActions.test.ts · 地图内政动作自测（tsx 风格 PASS/FAIL）
// 跑法：npx tsx src/engine/devActions.test.ts

import { Schema, type GameState } from './state/schema';
import { resolveDevAction } from './devActions';

function makeState(): GameState {
  const s = Schema.parse({});
  s.属地 = {
    洛阳: { _户数: 5000, _人口: 20000, _耕地面积: 1000, _亩产: 3, _总产量: 3000, 商业值: 500, 开发率: 0.5, 动向: '', 归属阵营: '何进', 郡: {} },
  };
  s.经济.储备_金 = 1000;
  s.经济.储备_石 = 1000;
  s.武将能力.五维 = { 统率: 60, 武力: 50, 智力: 70, 政治: 80, 魅力: 75 };
  s.主角.姓名 = '测试主';
  return s;
}

let pass = 0, fail = 0;
function ok(name: string, cond: boolean) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
}

// 1. inspect
let s = makeState();
let r = resolveDevAction(s, 'inspect', '洛阳');
ok('inspect ok', r.ok && r.applied === 1);
ok('inspect 开发率提升', r.newState.属地.洛阳.开发率 > 0.5);

// 2. develop
s = makeState();
r = resolveDevAction(s, 'develop', '洛阳');
ok('develop ok', r.ok && r.applied === 3);
ok('develop 金减', r.newState.经济.储备_金 === 900);
ok('develop 商业加', r.newState.属地.洛阳.商业值 > 500);

// 3. develop 金不足
s = makeState(); s.经济.储备_金 = 50;
r = resolveDevAction(s, 'develop', '洛阳');
ok('develop 金不足', !r.ok && r.applied === 0);

// 4. conscript
s = makeState();
r = resolveDevAction(s, 'conscript', '洛阳');
ok('conscript ok', r.ok);
ok('conscript 兵力', (r.newState.军事.兵马.本部?.数量 ?? 0) > 0);
ok('conscript 人口减', r.newState.属地.洛阳._人口 === 19900);
ok('conscript 金减', r.newState.经济.储备_金 === 950);

// 5. conscript 石不足
s = makeState(); s.经济.储备_石 = 100;
r = resolveDevAction(s, 'conscript', '洛阳');
ok('conscript 石不足', !r.ok && r.applied === 0);

// 6. train（先征兵得本部，再训练升档）
s = makeState();
const s2 = resolveDevAction(s, 'conscript', '洛阳').newState;
r = resolveDevAction(s2, 'train', '洛阳');
ok('train ok', r.ok);
ok('train 士气升', r.newState.军事.兵马.本部!.士气 === '可用');
ok('train 训练升', r.newState.军事.兵马.本部!.训练 === '可用');

// 7. train 无本部
s = makeState();
r = resolveDevAction(s, 'train', '洛阳');
ok('train 无本部', !r.ok && r.applied === 0);

// 8. 不存在的城
s = makeState();
r = resolveDevAction(s, 'inspect', '不存在城');
ok('unknown city', !r.ok && r.applied === 0);

// 9. 连续 develop 叠加
s = makeState();
const r1 = resolveDevAction(s, 'develop', '洛阳');
const r2 = resolveDevAction(r1.newState, 'develop', '洛阳');
ok('develop 叠加', r2.newState.属地.洛阳.商业值 > r1.newState.属地.洛阳.商业值);

// 10. train 档位封顶（连训5次到锐利后不再升）
s = makeState();
let cur = resolveDevAction(s, 'conscript', '洛阳').newState;
for (let i = 0; i < 6; i++) {
  cur = resolveDevAction(cur, 'train', '洛阳').newState;
}
ok('train 封顶锐利', cur.军事.兵马.本部!.士气 === '锐利');

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
