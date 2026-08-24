// narrativeSegments.ts · 叙事文本解析器（解析-渲染分离）
// 把 LLM 输出的纯文本解析成类型化 segment 数组，视图层只管渲染
// 借鉴 chronicles-of-chaos narrativeTextSegments 的解析-渲染分离思路（自己实现，不照抄）
//
// 4 种说话人识别模式（按优先级）：
//   1. 【人名】对白        -- prompt 引导的首选格式
//   2. 人名：对白          -- 冒号分隔（排除纯数字如时间 10:30）
//   3. 人名道："对白"      -- cue 词 + 引号
//   4. "对白"             -- 纯引号，用上下文当前说话人
//   其余 -> 旁白 narration
//
// 视图层根据 segment.type 分派渲染器：旁白(全宽无头像) / 对白(头像+气泡)

export type SegmentType = 'narration' | 'dialogue';

export interface NarrativeSegment {
  type: SegmentType;
  speaker: string;  // dialogue: 说话人名；narration: 空串
  text: string;
}

// 归入旁白的说话人名
const NARRATION_SPEAKERS = new Set(['旁白', '叙述', '叙事', 'Narrator', '系统', '说书人', '史官']);

// cue 词：长词在前（正则 alternation 按顺序匹配，避免"道"抢先匹配掉"说道"）
const CUE_WORDS = '冷笑道|大喝道|说道|喝道|笑道|叹道|怒道|呼道|问道|答道|怒喝|道|说|问|答|喝';

// 中文人名/称呼：1-8 个汉字或·
const CJK_NAME = '[\\u4e00-\\u9fa5·]{1,8}';

export function parseNarrativeSegments(text: string): NarrativeSegment[] {
  const lines = text.split(/\r?\n/);
  const segments: NarrativeSegment[] = [];
  let currentSpeaker = '';  // 独立括号标签设置的当前说话人（供纯引号对白继承）

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1. 【人名】对白  或  【人名】（独立标签）
    let m = line.match(/^【([^】]+)】\s*(.*)$/);
    if (m) {
      const speaker = m[1].trim();
      const content = m[2].trim();
      if (!content) {
        // 独立括号标签：设置当前说话人（旁白类不设）
        if (!NARRATION_SPEAKERS.has(speaker)) currentSpeaker = speaker;
        continue;
      }
      if (NARRATION_SPEAKERS.has(speaker)) {
        segments.push({ type: 'narration', speaker: '', text: content });
      } else {
        segments.push({ type: 'dialogue', speaker, text: content });
        currentSpeaker = speaker;
      }
      continue;
    }

    // 2. 人名 + cue词 + 引号对白：曹操道："..."  /  刘备笑道：「...」
    //    放冒号模式前，避免"曹操道"被冒号模式吞成人名
    //    CJK_NAME 非贪婪：让长 cue 词（笑道）优先被 CUE_WORDS 匹配，而非被人名吞掉
    m = line.match(new RegExp(`^([\\u4e00-\\u9fa5·]{1,8}?)(?:${CUE_WORDS})[:：]?\\s*["「](.+?)["」][。！？？.!?]*$`));
    if (m) {
      const speaker = m[1].trim();
      segments.push({ type: 'dialogue', speaker, text: m[2].trim() });
      currentSpeaker = speaker;
      continue;
    }

    // 3. 人名：对白  /  人名:对白  （排除纯数字时间 + lookbehind 排除末尾 cue 字，避免"曹操道"误匹配）
    m = line.match(new RegExp(`^(${CJK_NAME})(?<!道|说|问|答|喝)[：:]\\s*(.+)$`));
    if (m && !/^\d+$/.test(m[1])) {
      const speaker = m[1].trim();
      const content = m[2].trim();
      if (NARRATION_SPEAKERS.has(speaker)) {
        segments.push({ type: 'narration', speaker: '', text: content });
      } else {
        segments.push({ type: 'dialogue', speaker, text: content });
        currentSpeaker = speaker;
      }
      continue;
    }

    // 4. 纯引号对白："..."  / 「...」  （继承当前说话人，无则标 ??）
    m = line.match(/^["「](.+?)["」][。！？？.!?]*$/);
    if (m) {
      segments.push({ type: 'dialogue', speaker: currentSpeaker || '??', text: m[1].trim() });
      continue;
    }

    // 5. 旁白
    segments.push({ type: 'narration', speaker: '', text: line });
  }

  return segments;
}
