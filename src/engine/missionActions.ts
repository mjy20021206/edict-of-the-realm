import { applyPatch, trimRecordRight, type JsonPatch } from './state/patch';
import type { GameState } from './state/schema';

export type MissionActionId = 'accept' | 'advance' | 'complete' | 'fail' | 'expire';

export interface MissionActionResult {
  ok: boolean;
  newState: GameState;
  errors: string[];
  applied: number;
  summary: string;
}

export interface MissionHookResult {
  ok: boolean;
  newState: GameState;
  advancedTaskIds: string[];
  errors: string[];
  summaries: string[];
}

export interface MissionDeadlineResult {
  ok: boolean;
  newState: GameState;
  expiredTaskIds: string[];
  errors: string[];
  summaries: string[];
}

type MissionRule = GameState['任务'][string]['_规则'];

const ACTIVE = new Set(['进行中', '执行中']);
const READY = new Set(['可结算', '待结算']);
const TERMINAL = new Set(['已完成', '已失败']);
const WAITING = new Set(['待接受', '未接受']);

function rewardForDifficulty(difficulty: string): MissionRule {
  if (['高', '困难'].includes(difficulty)) return { 目标: 3, 当前: 0, 奖励_金: 200, 奖励_石: 400, 奖励_钱: 0, 奖励_匹: 0, 推进钩子: [], 期限月数: 0, 剩余月数: 0, 已结算: false };
  if (['极难', '地狱'].includes(difficulty)) return { 目标: 4, 当前: 0, 奖励_金: 300, 奖励_石: 600, 奖励_钱: 0, 奖励_匹: 1, 推进钩子: [], 期限月数: 0, 剩余月数: 0, 已结算: false };
  if (['低', '简单'].includes(difficulty)) return { 目标: 1, 当前: 0, 奖励_金: 50, 奖励_石: 100, 奖励_钱: 0, 奖励_匹: 0, 推进钩子: [], 期限月数: 0, 剩余月数: 0, 已结算: false };
  return { 目标: 2, 当前: 0, 奖励_金: 100, 奖励_石: 200, 奖励_钱: 0, 奖励_匹: 0, 推进钩子: [], 期限月数: 0, 剩余月数: 0, 已结算: false };
}

function normalizedRule(task: GameState['任务'][string]): MissionRule {
  const rule = task._规则 as MissionRule | undefined;
  if (!rule) return rewardForDifficulty(task.难度);
  if (rule.奖励_金 > 0 || rule.奖励_石 > 0 || rule.奖励_钱 > 0 || rule.奖励_匹 > 0) return { ...rule };
  const fallback = rewardForDifficulty(task.难度);
  return {
    ...fallback,
    ...rule,
    目标: Math.max(1, rule.目标),
    奖励_金: rule.奖励_金 || fallback.奖励_金,
    奖励_石: rule.奖励_石 || fallback.奖励_石,
    奖励_钱: rule.奖励_钱 || fallback.奖励_钱,
    奖励_匹: rule.奖励_匹 || fallback.奖励_匹,
    推进钩子: rule.推进钩子 ?? [],
    期限月数: rule.期限月数 ?? 0,
    剩余月数: rule.剩余月数 ?? rule.期限月数 ?? 0,
  };
}

function nextEventId(state: GameState, action: MissionActionId): string {
  const prefix = `mission_${state.基础信息.年份}_${state.基础信息.月份}_${action}_`;
  let sequence = Object.keys(state.事件).length + 1;
  while (`${prefix}${sequence}` in state.事件) sequence += 1;
  return `${prefix}${sequence}`;
}

function eventPatch(state: GameState, taskId: string, action: MissionActionId, summary: string): JsonPatch {
  return {
    op: 'add',
    path: `/事件/${nextEventId(state, action)}`,
    value: {
      时间: `${state.基础信息.年份}年${state.基础信息.月份}月`,
      地点: state.主角.所在地域,
      类型: '任务',
      参与者: state.主角.姓名,
      摘要: summary,
      影响: `任务：${taskId}`,
      后续钩子: action === 'complete' || action === 'fail' || action === 'expire' ? '' : taskId,
      重要度: action === 'complete' || action === 'expire' ? '重要' : '常',
      更新时间: new Date().toISOString(),
    },
  };
}

export function resolveMissionAction(
  state: GameState,
  taskId: string,
  action: MissionActionId,
  amount = 1,
): MissionActionResult {
  const task = state.任务[taskId];
  if (!task) return { ok: false, newState: state, errors: [`任务不存在: ${taskId}`], applied: 0, summary: '任务已不存在。' };
  const basePath = `/任务/${taskId}`;
  const rule = normalizedRule(task);
  const ruleOp: JsonPatch['op'] = task._规则 ? 'replace' : 'add';
  const patches: JsonPatch[] = [];
  let summary = '';

  if (action === 'accept') {
    if (!WAITING.has(task.状态)) {
      return { ok: false, newState: state, errors: ['任务当前不可接受'], applied: 0, summary: `${taskId}当前不可接受。` };
    }
    patches.push(
      { op: 'replace', path: `${basePath}/状态`, value: '进行中' },
      { op: 'replace', path: `${basePath}/进度`, value: `0/${rule.目标}` },
      { op: ruleOp, path: `${basePath}/_规则`, value: { ...rule, 当前: 0, 已结算: false } },
    );
    summary = `已接受任务「${taskId}」，目标进度 0/${rule.目标}。`;
  } else if (action === 'advance') {
    if (!ACTIVE.has(task.状态)) {
      return { ok: false, newState: state, errors: ['任务未在进行中'], applied: 0, summary: `${taskId}尚不可推进。` };
    }
    if (!Number.isInteger(amount) || amount <= 0) {
      return { ok: false, newState: state, errors: ['推进量必须为正整数'], applied: 0, summary: '任务推进量无效。' };
    }
    const current = Math.min(rule.目标, rule.当前 + amount);
    const ready = current >= rule.目标;
    patches.push(
      { op: 'replace', path: `${basePath}/状态`, value: ready ? '可结算' : '进行中' },
      { op: 'replace', path: `${basePath}/进度`, value: `${current}/${rule.目标}` },
      { op: ruleOp, path: `${basePath}/_规则`, value: { ...rule, 当前: current } },
    );
    summary = ready ? `任务「${taskId}」目标达成，可以结算。` : `任务「${taskId}」推进至 ${current}/${rule.目标}。`;
  } else if (action === 'complete') {
    if (task.状态 === '已完成' || rule.已结算) {
      return { ok: false, newState: state, errors: ['任务奖励已结算'], applied: 0, summary: `${taskId}已经结算。` };
    }
    if (!READY.has(task.状态) || rule.当前 < rule.目标) {
      return { ok: false, newState: state, errors: ['任务目标尚未达成'], applied: 0, summary: `${taskId}目标尚未达成。` };
    }
    patches.push(
      { op: 'replace', path: `${basePath}/状态`, value: '已完成' },
      { op: 'replace', path: `${basePath}/当前阶段`, value: '已完成' },
      { op: 'replace', path: `${basePath}/进度`, value: `${rule.目标}/${rule.目标}` },
      { op: ruleOp, path: `${basePath}/_规则`, value: { ...rule, 当前: rule.目标, 已结算: true } },
      { op: 'replace', path: '/经济/储备_金', value: state.经济.储备_金 + rule.奖励_金 },
      { op: 'replace', path: '/经济/储备_石', value: state.经济.储备_石 + rule.奖励_石 },
      { op: 'replace', path: '/经济/储备_钱', value: state.经济.储备_钱 + rule.奖励_钱 },
      { op: 'replace', path: '/经济/储备_匹', value: state.经济.储备_匹 + rule.奖励_匹 },
    );
    summary = `任务「${taskId}」完成，入库金${rule.奖励_金}、石${rule.奖励_石}${rule.奖励_匹 ? `、匹${rule.奖励_匹}` : ''}。`;
  } else if (action === 'fail' || action === 'expire') {
    if (TERMINAL.has(task.状态)) {
      return { ok: false, newState: state, errors: ['终局任务不可失败'], applied: 0, summary: `${taskId}已经结束。` };
    }
    patches.push(
      { op: 'replace', path: `${basePath}/状态`, value: '已失败' },
      { op: 'replace', path: `${basePath}/当前阶段`, value: '已终止' },
    );
    summary = action === 'expire'
      ? `任务「${taskId}」已逾期失败，未获得奖励。`
      : `任务「${taskId}」已放弃，未获得奖励。`;
  }

  patches.push(eventPatch(state, taskId, action, summary));
  const result = applyPatch(state, patches, { actor: 'script' });
  return {
    ok: result.errors.length === 0,
    newState: result.errors.length === 0 ? trimRecordRight(result.newState) : state,
    errors: result.errors,
    applied: result.applied,
    summary,
  };
}

export function advanceMissionsForHook(state: GameState, hook: string): MissionHookResult {
  let nextState = state;
  const advancedTaskIds: string[] = [];
  const summaries: string[] = [];

  for (const [taskId, task] of Object.entries(state.任务)) {
    const rule = normalizedRule(task);
    if (!ACTIVE.has(task.状态) || !(rule.推进钩子 ?? []).includes(hook)) continue;

    const result = resolveMissionAction(nextState, taskId, 'advance');
    if (!result.ok) {
      return { ok: false, newState: state, advancedTaskIds: [], errors: result.errors, summaries: [] };
    }
    nextState = result.newState;
    advancedTaskIds.push(taskId);
    summaries.push(result.summary);
  }

  return { ok: true, newState: nextState, advancedTaskIds, errors: [], summaries };
}

export function resolveMissionDeadlines(state: GameState): MissionDeadlineResult {
  let nextState = state;
  const expiredTaskIds: string[] = [];
  const summaries: string[] = [];

  for (const [taskId, originalTask] of Object.entries(state.任务)) {
    const task = nextState.任务[taskId];
    const rule = normalizedRule(task ?? originalTask);
    if (!task || !ACTIVE.has(task.状态) || rule.期限月数 <= 0) continue;

    const remainingBeforeTick = rule.剩余月数 ?? rule.期限月数;
    const remaining = Math.max(0, remainingBeforeTick - 1);
    const ruleOp: JsonPatch['op'] = task._规则 ? 'replace' : 'add';
    const updated = applyPatch(nextState, [
      { op: ruleOp, path: `/任务/${taskId}/_规则`, value: { ...rule, 剩余月数: remaining } },
      { op: 'replace', path: `/任务/${taskId}/截止时间`, value: `${remaining}个月内` },
    ], { actor: 'script' });
    if (updated.errors.length > 0) {
      return { ok: false, newState: state, expiredTaskIds: [], errors: updated.errors, summaries: [] };
    }
    nextState = trimRecordRight(updated.newState);

    if (remaining === 0 && rule.当前 < rule.目标) {
      const expired = resolveMissionAction(nextState, taskId, 'expire');
      if (!expired.ok) return { ok: false, newState: state, expiredTaskIds: [], errors: expired.errors, summaries: [] };
      nextState = expired.newState;
      expiredTaskIds.push(taskId);
      summaries.push(expired.summary);
    }
  }

  return { ok: true, newState: nextState, expiredTaskIds, errors: [], summaries };
}
