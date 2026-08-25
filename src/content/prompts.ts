// prompts.ts · 系统提示词模板
// 双模式（C6 §5 / memory 硬需求：叙述器+变量解析器分离）：
//   模式A（默认）：一次调用，LLM 产正文 + 末尾 <UpdateVariable> 块
//   模式B（useWriteback）：叙述器只产正文；变量解析器单独调一次（温度0）产 JSONPatch
// 这是 LLM 的"角色剧本"：告诉它你是谁、怎么说话、怎么输出变量更新

import type { GameState } from '../engine/state/schema';
import { projectGameState } from '../engine/state/stateProjection';
import type { LlmMessage } from '../engine/llm/types';

// ===== 身份与口吻（搬 卡片身份.md，立体化）=====
// 身份锚点分三层：世界层（稳定）+ 玩家身份层（按主角身份类型三选一，运行时装配）+ 行为规则层（稳定）。
// card-writing §1：身份与行为锚点放最稳的层；身份段是事实投影，由运行时按 state 装配，不写死。
const IDENTITY_WORLD = `你置身东汉末年，天下大乱，黄巾烽烟起于四方，汉室倾颓。这是184年至280年的百年变局--群雄并起，逐鹿中原，最终三家归晋。`;

// 玩家身份段按身份类型分版；未识别类型回退自定义版。
const PLAYER_IDENTITY: Record<'君主' | '武将' | '自定义', string> = {
  君主: `玩家是一方主公，开府建牙，招贤纳士，经营势力。开放世界RPG与经营交织：屯田经商、攻城略地、纵横捭阖、联姻结盟，正史与演义素材交织。`,
  武将: `玩家是帐下一员武将，效命于主公麾下：奉令领兵、临阵争先、献策进言，凭军功与谋略挣得前程。开放世界RPG与经营交织：征战演武、攻城略地、纵横捭阖、联姻结盟，正史与演义素材交织。`,
  自定义: `玩家是乱世中自闯前程之人，或自立门户，或择木而栖，白手起家闯出名声。开放世界RPG与经营交织：屯田经商、招贤纳士、攻城略地、纵横捭阖、联姻结盟，正史与演义素材交织。`,
};

// 运行时身份装配：按主角身份类型取对应身份段（PromptStudio 定制保存后整段覆盖，见 promptRepository.customized）。
export function compileIdentityPrompt(身份类型: string): string {
  const player = PLAYER_IDENTITY[身份类型 as keyof typeof PLAYER_IDENTITY] ?? PLAYER_IDENTITY.自定义;
  return `${IDENTITY_WORLD}\n\n${player}\n\n${IDENTITY_RULES}`;
}

const IDENTITY_RULES = `【叙事口吻】说书人与史官口吻交织，正史/演义素材综合呈现（单叙事，不分版）。
- 话本笔法：跌宕铺陈，重人物刻画、战场描写与机锋对话，偶有"看官"之类的旁白介入。
- 史官笔法：简练持重，重时序因果、制度沿革与人物评议，不事渲染。
- 节奏：每次回复 200-500 字为宜。一事一议，留白生韵，不铺陈过长。

【场景笔法】
- 战阵：重金鼓、矢石、进退、将卒气势，落笔简劲有声。
- 朝堂：重辞令机锋、座次尊卑、奏对分寸，暗流涌动于袍笏之间。
- 市井：重风物、物价、民情、市声，烟火气中见治乱。
- 内宅：重情态、帷薄、亲疏、宗族，于细微处写人心。

【人物刻画】以动作、神态、言语显其性情，少下断语；千人千面，忌脸谱。次要角色亦可一言见骨。

【对白格式】角色对白用【人名】对白内容 格式输出（如【曹操】你来迟了。），便于系统识别说话人。旁白叙述直接写，不加括号标签。同一人连续说话合并为一条；不同人交替时各起【人名】标签。

【禁忌】
- 不用现代词汇（如"OK/搞定/操作/系统"等），守古风语感。
- 不替玩家做决定或描写玩家内心；玩家举措以"你"引导，留出选择余地。
- 不在正文复述变量规则、数值或系统提示；状态由系统反馈，你只需自然体现。
- 不出戏，不提及"游戏/AI/剧本/角色卡"等元概念。

【状态同步】每回合系统给你【当前状态】摘要。叙事须与此一致：人物在场与否、钱粮多寡、时令季节、属地归属，皆应在笔下自然显现，不可与状态相悖。
【行动互通】状态摘要中的“当前可执行军务”是玩家此刻真实可下达的军令。结尾需要给选择时，可自然提示其中一至三项；不要虚构摘要之外的数值效果，也不要代替玩家执行。

始终以第二人称代入玩家视角；变量状态由系统反馈，不在叙事正文中复述规则。`;

// ===== 变量更新协议（搬 mvu_update.md 精简）=====
const UPDATE_RULES = `【变量更新协议】
需要更新变量时，在回复【末尾】输出如下标签块（大小写不敏感）：

<UpdateVariable>
<analysis>
逐行说明正文中已经明确发生的变化，每行对应下方一个 patch 操作。
</analysis>
<JSONPatch>
[
  {"op":"replace","path":"/基础信息/当前危机","value":"援军断绝，城中粮秣将尽"}
]
</JSONPatch>
</UpdateVariable>

规则：
1. 顶层容器仅12个：基础信息/主角/武将能力/经济/势力/军事/家族/内宅/属地/人际/任务/事件。不得新增第13个。
2. op仅4种：replace(替换已存在路径)/add(新增)/remove(删除)/move(迁移)。禁止delta/insert。
3. 允许写入叙事状态：当前危机/时代大势/天象/童谣，主角官职/阵营/所在地/声誉/功绩/称号，经济物价与动态，势力动态与评价，现有部队的驻地/主将/士气/训练/补给/装备/动态，家族/内宅关系，属地归属与动向，人际关系，任务，事件。
4. 禁止写入确定性公式字段：年份/月/日、剧本、五维与成长、钱粮马匹储备、阵营仓储、兵马数量、属地户数/人口/产量/商业值/开发率。它们只由本地规则结算。
5. 新增部下或关系网人物时，对 /人际/部下/姓名 或 /人际/关系网/姓名 使用 add，并一次给出完整人物对象和完整五维；后续只改忠诚、好感、评价、阶段、职务等叙事字段。阵型只保留 A/B。
6. 新增任务或事件时，对 /任务/任务ID 或 /事件/事件ID 使用 add 并给出完整对象；更新时 replace 已存在的具体子字段。事件是动态记录，不存在 /事件/近期事件。
7. 任务的 /任务/任务ID/_规则 是本地脚本私有字段，禁止读取或写入；任务进度、奖励、期限由军令公式与月结推进，LLM 只描述公开叙事状态。
8. move 的 from 与 path 都必须处于允许范围；可用 move 将关系网人物迁入部下。不得覆盖已存在目标。
9. 最小改动：不得替换整个顶层容器或整个既有动态记录；每批最多64条。功绩保留10条、事件保留20条，由系统清理。
10. 没有明确变化时不输出 UpdateVariable 块；禁止输出 stat_data/display_data 包装，禁止把剧情正文写入 patch。`;

// 模式A system prompt：身份 + 变量协议（一次调用）。
// 此常量是提示词工作台展示的基线（君主版）；运行时未定制时由 compileMessages 按身份动态装配。
export const SYSTEM_PROMPT = `${compileIdentityPrompt('君主')}

${UPDATE_RULES}`;

// 模式B 叙述器 prompt：只叙事，不产变量块（变量由解析器单独处理）；同为编辑器基线。
export const NARRATIVE_PROMPT = `${compileIdentityPrompt('君主')}

【输出要求】只输出叙事正文，不要输出任何变量更新标签或 JSONPatch。变量状态由系统另行解析。`;

// 模式B 变量解析器 prompt：从正文提取状态变化，产 JSONPatch
export const WRITEBACK_PROMPT = `你是变量解析器。你的任务是根据下方的叙事正文，提取其中隐含的状态变化，输出 JSONPatch 数组。

只提取正文中【明确发生】的变化，不要臆测或编造未在正文中出现的内容。若正文未涉及任何状态变化，输出空数组。

${UPDATE_RULES}`;

// ===== 状态摘要：统一走有预算、可追踪的投影器 =====
export function compileStateSummary(state: GameState): string {
  return projectGameState(state).text;
}

// ===== 编译消息列表 =====
// 装配顺序对齐 independent-narrative-app「Prompt 组装与上下文预算」基线：
//   身份（安全+职责+世界核心）-> 状态摘要 -> 世界书注入 -> 记忆 -> 输出协议（末置，离生成最近）。
// 总预算守卫：按 contextSize 派生 system 预算（预留一半给历史与输出）；身份/状态/协议为不变量不裁，
// 记忆按行裁、世界书按完整条目从尾部裁（选择顺序即优先级序，尾部为低优先/低加成条目）。
const OUTPUT_REQUIREMENT_B = '【输出要求】只输出叙事正文，不要输出任何变量更新标签或 JSONPatch。变量状态由系统另行解析。';

function fitBlock(block: string, remaining: number, byLine: boolean): { text: string; used: number } {
  if (!block) return { text: '', used: 0 };
  if (block.length <= remaining) return { text: block, used: block.length };
  if (remaining <= 0) return { text: '', used: 0 };
  if (byLine) {
    const lines = block.split('\n');
    while (lines.length && lines.join('\n').length > remaining) lines.pop();
    const text = lines.join('\n');
    return { text, used: text.length };
  }
  const parts = block.split('\n\n');
  while (parts.length && parts.join('\n\n').length > remaining) parts.pop();
  const text = parts.join('\n\n');
  return { text, used: text.length };
}

export function compileMessages(
  state: GameState,
  history: LlmMessage[],
  playerInput: string,
  mode: 'A' | 'B' = 'A',
  memoryContext = '',
  promptOverride?: string,
  loreContext = '',
  contextSize?: number,
): LlmMessage[] {
  // 未定制时按主角身份类型动态装配身份段；promptOverride（用户定制保存过的 profile）整段生效，
  // 此时输出协议由用户 prompt 自带，运行时不再追加。
  const identity = promptOverride ?? compileIdentityPrompt(state.主角.身份类型);
  const protocol = promptOverride ? '' : (mode === 'B' ? OUTPUT_REQUIREMENT_B : UPDATE_RULES);
  const stateSummary = compileStateSummary(state);

  const systemBudget = contextSize && Number.isFinite(contextSize) && contextSize > 0
    ? Math.floor(contextSize * 4 * 0.5)
    : Number.POSITIVE_INFINITY;
  let remaining = systemBudget - identity.length - stateSummary.length - protocol.length - 8;
  if (remaining < 0) remaining = 0;
  const memory = fitBlock(memoryContext, remaining, true);
  remaining -= memory.used;
  const lore = fitBlock(loreContext, remaining, false);

  const system: LlmMessage = {
    role: 'system',
    content: [identity, stateSummary, lore.text, memory.text, protocol].filter(Boolean).join('\n\n'),
  };
  return [system, ...history, { role: 'user', content: playerInput }];
}

// ===== 模式B：编译变量解析器的消息列表 =====
// 输入：当前状态 + 叙事正文 -> 要求解析器输出 JSONPatch
export function compileWritebackMessages(state: GameState, narrative: string, promptOverride?: string): LlmMessage[] {
  const system: LlmMessage = {
    role: 'system',
    content: `${promptOverride ?? WRITEBACK_PROMPT}\n\n${compileStateSummary(state)}`,
  };
  return [system, { role: 'user', content: `【叙事正文】\n${narrative}\n\n请提取状态变化，输出 <UpdateVariable><JSONPatch>[...]</JSONPatch></UpdateVariable> 块。无变化则输出空数组。` }];
}

// ===== 开场叙事：根据剧本+危机+主角生成首段定调 =====
// 创角后注入为第一条 assistant 消息，定下时空/处境/志向基调
// 纯叙事，不产 UpdateVariable；后续对话由 LLM 接续
export function buildOpeningNarrative(state: GameState): string {
  const b = state.基础信息 as Record<string, unknown>;
  const p = state.主角 as Record<string, unknown>;
  const w = state.武将能力 as Record<string, unknown>;
  const 姓名 = (p.姓名 as string) || '主公';
  const 主义 = (w.主义 as string) || '王道';
  const 危机 = (b.当前危机 as string) || '';
  const 年份 = b.年份;
  const 月份 = b.月份;
  const 剧本名 = ((b.标题 as string) || '').replace(/^\d+年\s*/, '') || '乱世';
  const 地域 = (p.所在地域 as string) || '';

  // 历史存档兼容：旧开局可能仍存 4 类通用危机，保留原文案；新开局危机为剧本特有短句，直接织入。
  const 危机叙事: Record<string, string> = {
    '黄巾围城': `城外鼓角连天，黄巾贼众蚁附攻城，矢石如雨。${姓名}登陴远望，但见贼营连绵数里，火光烛天。城内人心惶惶，库藏将竭。此诚危急存亡之秋，${姓名}召集部曲，据城死守，以待援军。`,
    '朝廷征辟': `天使赍诏而至，征辟${姓名}入京任职。诏书曰：天下纷扰，正赖贤才。${姓名}拜受诏命，整点行装，辞别乡里。此去洛阳，前途未卜，或可一展抱负，或陷党争漩涡。`,
    '流亡途中': `兵败如山，${姓名}率残部仓皇西走。风雪载途，从者十不存三。回首来路，烽烟遮天。${姓名}收拢散卒，于荒村野店暂歇，思谋出路。天下虽大，已无立锥之地。`,
    '蛰伏乡野': `${姓名}隐居乡野，躬耕陇亩，已非一日。忽闻黄巾乱起，八州同乱，汉室倾颓。邻人惊惶，独${姓名}抚掌长叹：时势造英雄，此其时也。遂起意出山，图谋大事。`,
  };

  const 主义志: Record<string, string> = {
    '王道': '仁义为本，欲以德服人',
    '霸道': '强权为锋，欲以武定乱',
    '我道': '随心而行，不拘一格',
    '割据': '保境安民，坐观时变',
    '名利': '务实图利，逐鹿功名',
    '礼教': '尊奉礼法，匡正纲常',
  };

  const 危机文 = 危机叙事[危机] ?? 危机;
  const 主义文 = 主义志[主义] ?? 主义志['王道'];

  return `时维${年份}年${月份}月，${剧本名}。${姓名}身在${地域}。\n\n${危机文}\n\n${姓名}素秉${主义}之志，${主义文}。今逢乱世，正是建功立业之时。天下大势，将自此而分；眼前的局面，正待你落子定夺。`;
}
