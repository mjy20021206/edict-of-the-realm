// narrativeSegments.test.ts · 解析器单测
// 验证 4 种说话人识别模式 + 旁白 + 边界（空行/时间/独立标签继承）
// 跑法：npx tsx src/engine/narrativeSegments.test.ts

import { parseNarrativeSegments } from './narrativeSegments';

let pass = 0, fail = 0;
function assert(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else {
    fail++;
    console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  }
}

// 1. 【人名】对白
assert('1. 括号说话人', parseNarrativeSegments('【曹操】你来迟了。'),
  [{ type: 'dialogue', speaker: '曹操', text: '你来迟了。' }]);

// 2. 人名：对白
assert('2. 冒号说话人', parseNarrativeSegments('刘备：备虽不才，愿往。'),
  [{ type: 'dialogue', speaker: '刘备', text: '备虽不才，愿往。' }]);

// 3. 人名 + cue词 + 引号
assert('3. cue词+引号', parseNarrativeSegments('曹操道："天下英雄，唯使君与操耳。"'),
  [{ type: 'dialogue', speaker: '曹操', text: '天下英雄，唯使君与操耳。' }]);

// 3b. 笑道 + 「」
assert('3b. 笑道+直角引号', parseNarrativeSegments('貂蝉笑道：「奉先何故迟来？」'),
  [{ type: 'dialogue', speaker: '貂蝉', text: '奉先何故迟来？' }]);

// 4. 纯引号对白（无上下文 -> ??）
assert('4. 纯引号无上下文', parseNarrativeSegments('"何人敢闯营寨！"'),
  [{ type: 'dialogue', speaker: '??', text: '何人敢闯营寨！' }]);

// 5. 旁白
assert('5. 旁白', parseNarrativeSegments('却说天下大乱，黄巾起事。'),
  [{ type: 'narration', speaker: '', text: '却说天下大乱，黄巾起事。' }]);

// 6. 【旁白】归入旁白
assert('6. 旁白标签', parseNarrativeSegments('【旁白】风起云涌。'),
  [{ type: 'narration', speaker: '', text: '风起云涌。' }]);

// 7. 多行混合
assert('7. 多行混合', parseNarrativeSegments('却说曹操宴请刘备。\n曹操道："天下英雄，唯使君与操耳。"\n刘备大惊，手中箸落。'),
  [
    { type: 'narration', speaker: '', text: '却说曹操宴请刘备。' },
    { type: 'dialogue', speaker: '曹操', text: '天下英雄，唯使君与操耳。' },
    { type: 'narration', speaker: '', text: '刘备大惊，手中箸落。' },
  ]);

// 8. 独立括号标签 + 后续引号继承说话人
assert('8. 独立标签继承', parseNarrativeSegments('【张飞】\n"俺也一样！"'),
  [{ type: 'dialogue', speaker: '张飞', text: '俺也一样！' }]);

// 9. 时间 10:30 不误匹配为冒号说话人（纯数字排除）
assert('9. 时间不误匹配', parseNarrativeSegments('10:30 攻城。'),
  [{ type: 'narration', speaker: '', text: '10:30 攻城。' }]);

// 10. 空行跳过
assert('10. 空行跳过', parseNarrativeSegments('第一段。\n\n第二段。'),
  [
    { type: 'narration', speaker: '', text: '第一段。' },
    { type: 'narration', speaker: '', text: '第二段。' },
  ]);

// 11. 连续对白不同说话人
assert('11. 连续对白', parseNarrativeSegments('曹操：来人！\n士兵：在！'),
  [
    { type: 'dialogue', speaker: '曹操', text: '来人！' },
    { type: 'dialogue', speaker: '士兵', text: '在！' },
  ]);

// 12. 旁白后跟对白（currentSpeaker 不污染）
assert('12. 旁白后对白无继承', parseNarrativeSegments('曹操大笑。\n"天下谁人不识君！"'),
  [
    { type: 'narration', speaker: '', text: '曹操大笑。' },
    { type: 'dialogue', speaker: '??', text: '天下谁人不识君！' },
  ]);

if (fail === 0) console.log(`\n=== narrativeSegments 自测: ALL PASS (${pass}/${pass + fail}) ===`);
else console.log(`\n=== ${fail} FAILED (${pass}/${pass + fail} pass) ===`);
process.exit(fail === 0 ? 0 : 1);
