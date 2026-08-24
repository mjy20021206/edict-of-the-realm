import type { GameState } from './schema';
import { getMilitaryActionAvailability, MILITARY_ACTIONS } from '../militaryActions';

export const STATE_PROJECTION_VERSION = 'game-state.v1';

export interface StateProjectionOptions {
  maxEstimatedTokens?: number;
}

export interface StateProjectionOmissions {
  armies: number;
  territories: number;
  subordinates: number;
  relationships: number;
  tasks: number;
  events: number;
}

export interface StateProjection {
  version: typeof STATE_PROJECTION_VERSION;
  text: string;
  estimatedTokens: number;
  includedPaths: string[];
  omitted: StateProjectionOmissions;
}

const LIMITS = {
  armies: 4,
  territories: 8,
  subordinates: 8,
  relationships: 6,
  tasks: 6,
  events: 5,
} as const;

const clean = (value: unknown, fallback = '无') => {
  const normalized = String(value ?? '').replace(/\s+/g, ' ').trim();
  return normalized ? normalized.slice(0, 96) : fallback;
};

export function estimateProjectionTokens(text: string): number {
  const glyphs = Array.from(text);
  const nonAscii = glyphs.reduce((count, glyph) => count + (glyph.charCodeAt(0) > 0xff ? 1 : 0), 0);
  return Math.ceil(nonAscii + (glyphs.length - nonAscii) / 4);
}

function season(month: number): string {
  if (month >= 3 && month <= 5) return '春';
  if (month >= 6 && month <= 8) return '夏';
  if (month >= 9 && month <= 11) return '秋';
  return '冬';
}

export function projectGameState(state: GameState, options: StateProjectionOptions = {}): StateProjection {
  const maxEstimatedTokens = Math.max(256, options.maxEstimatedTokens ?? 1800);
  const lines: string[] = [`【当前状态·${STATE_PROJECTION_VERSION}】`];
  const includedPaths: string[] = [];
  const included = { armies: 0, territories: 0, subordinates: 0, relationships: 0, tasks: 0, events: 0 };

  const push = (line: string, paths: string[], required = false): boolean => {
    const candidate = [...lines, line].join('\n');
    if (!required && estimateProjectionTokens(candidate) > maxEstimatedTokens) return false;
    lines.push(line);
    includedPaths.push(...paths);
    return true;
  };

  const base = state.基础信息;
  push(
    `时空：${base.年份}年${base.月份}月${base.日期}日（${season(base.月份)}）｜剧本 ${clean(base.剧本ID)}`,
    ['/基础信息/年份', '/基础信息/月份', '/基础信息/日期', '/基础信息/剧本ID'],
    true,
  );
  push(`危机：${clean(base.当前危机)}`, ['/基础信息/当前危机'], true);

  const protagonist = state.主角;
  push(
    `主角：${clean(protagonist.姓名)}｜${protagonist.年龄}岁｜${protagonist.身份类型}｜${clean(protagonist.官职)}｜阵营 ${clean(protagonist.阵营)}｜所在地 ${clean(protagonist.所在地域)}`,
    ['/主角/姓名', '/主角/年龄', '/主角/身份类型', '/主角/官职', '/主角/阵营', '/主角/所在地域'],
    true,
  );
  const dimensions = state.武将能力.五维;
  push(
    `能力：统${dimensions.统率} 武${dimensions.武力} 智${dimensions.智力} 政${dimensions.政治} 魅${dimensions.魅力}｜主义 ${state.武将能力.主义}`,
    ['/武将能力/五维', '/武将能力/主义'],
    true,
  );

  const force = state.势力;
  push(
    `势力：${clean(force.阵营名)}｜领袖 ${clean(force.阵营领袖)}｜态势 ${clean(force.阵营动态)}｜评价 ${clean(force.本阵营评价)}`,
    ['/势力/阵营名', '/势力/阵营领袖', '/势力/阵营动态', '/势力/本阵营评价'],
    true,
  );
  const diplomatic = Object.entries(force.外交关系).slice(0, 6);
  for (const [target, relation] of diplomatic) {
    if (!push(`外交·${clean(target)}：${clean(relation.状态)}｜关系 ${relation.关系值}｜盟约 ${relation.盟约剩余月数}月｜${clean(relation.最近往来)}`, [`/势力/外交关系/${target}`])) break;
  }
  const economy = state.经济;
  push(
    `资源：金${economy.储备_金} 石${economy.储备_石} 钱${economy.储备_钱} 匹${economy.储备_匹}｜${clean(economy.经济动态)}`,
    ['/经济/储备_金', '/经济/储备_石', '/经济/储备_钱', '/经济/储备_匹', '/经济/经济动态'],
    true,
  );

  const armies = Object.entries(state.军事.兵马);
  for (const [name, army] of armies.slice(0, LIMITS.armies)) {
    const line = `部队·${clean(name)}：${army.数量}人｜主将 ${clean(army.主将)}｜驻 ${clean(army.驻地)}｜士气 ${clean(army.士气)}｜补给 ${clean(army.补给状态)}`;
    if (!push(line, [`/军事/兵马/${name}`])) break;
    included.armies += 1;
  }

  const publicActions = MILITARY_ACTIONS.map((action) => {
    const availability = getMilitaryActionAvailability(state, action.id);
    return `${action.名称}${availability.enabled ? `（${availability.costText}）` : `（暂不可：${availability.reason}）`}`;
  });
  push(`当前可执行军务：${publicActions.join('；')}`, ['/军事/兵马/本部']);

  const territories = Object.entries(state.属地);
  for (const [name, territory] of territories.slice(0, LIMITS.territories)) {
    const line = `属地·${clean(name)}：归属 ${clean(territory.归属阵营)}｜商业 ${territory.商业值}｜开发 ${(territory.开发率 * 100).toFixed(0)}%｜动向 ${clean(territory.动向)}`;
    if (!push(line, [`/属地/${name}/归属阵营`, `/属地/${name}/商业值`, `/属地/${name}/开发率`, `/属地/${name}/动向`])) break;
    included.territories += 1;
  }

  const subordinates = Object.entries(state.人际.部下);
  for (const [name, subordinate] of subordinates.slice(0, LIMITS.subordinates)) {
    const line = `部下·${clean(name)}：${clean(subordinate.官职 || subordinate.职务)}｜忠诚 ${subordinate.忠诚}｜好感 ${subordinate.好感}｜评价 ${clean(subordinate.评价)}`;
    if (!push(line, [`/人际/部下/${name}`])) break;
    included.subordinates += 1;
  }

  const relationships = Object.entries(state.人际.关系网);
  for (const [name, relationship] of relationships.slice(0, LIMITS.relationships)) {
    const line = `关系·${clean(name)}：在 ${clean(relationship.所在)}｜好感 ${relationship.好感}｜阶段 ${clean(relationship.阶段)}｜评价 ${clean(relationship.评价)}`;
    if (!push(line, [`/人际/关系网/${name}`])) break;
    included.relationships += 1;
  }

  const tasks = Object.entries(state.任务);
  for (const [id, task] of tasks.slice(0, LIMITS.tasks)) {
    const line = `任务·${clean(id)}：${clean(task.状态)}｜${clean(task.当前阶段)}｜进度 ${clean(task.进度)}｜${clean(task.描述)}`;
    if (!push(line, [`/任务/${id}`])) break;
    included.tasks += 1;
  }

  const events = Object.entries(state.事件).slice(-LIMITS.events);
  for (const [id, event] of events) {
    const line = `事件·${clean(id)}：${clean(event.时间)}｜${clean(event.地点)}｜${clean(event.摘要)}｜影响 ${clean(event.影响)}`;
    if (!push(line, [`/事件/${id}`])) break;
    included.events += 1;
  }

  const omitted: StateProjectionOmissions = {
    armies: armies.length - included.armies,
    territories: territories.length - included.territories,
    subordinates: subordinates.length - included.subordinates,
    relationships: relationships.length - included.relationships,
    tasks: tasks.length - included.tasks,
    events: Object.keys(state.事件).length - included.events,
  };
  const omittedTotal = Object.values(omitted).reduce((sum, count) => sum + count, 0);
  if (omittedTotal > 0) {
    push(
      `省略：部队${omitted.armies} 属地${omitted.territories} 部下${omitted.subordinates} 关系${omitted.relationships} 任务${omitted.tasks} 事件${omitted.events}`,
      [],
    );
  }

  const text = lines.join('\n');
  return { version: STATE_PROJECTION_VERSION, text, estimatedTokens: estimateProjectionTokens(text), includedPaths, omitted };
}
