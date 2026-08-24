import type { GameState } from '../state/schema';

export const ENGINE_PERIOD_DAYS = 10;
export const STORY_PRIORITY_MAX_PENDING_DAYS = ENGINE_PERIOD_DAYS - 1;

export type EnginePeriod = '上旬' | '中旬' | '下旬';
export type BridgeMode = 'system-priority' | 'story-priority';
export type NarrativeScope = 'local' | 'regional' | 'global';

export interface EngineClock {
  year: number;
  month: number;
  period: EnginePeriod;
}

export interface NarrativeTimeClaim {
  requestedDays: number;
  minDays: number;
  maxDays: number;
  scope: NarrativeScope;
  reason: string;
}

export type NoStrategyDecision = 'confirm-local' | 'defer';

export interface BridgeRequest {
  engineClock: EngineClock;
  pendingNarrativeDays: number;
  claim: NarrativeTimeClaim;
  mode: BridgeMode;
  strategySubmitted: boolean;
  noStrategyDecision?: NoStrategyDecision;
}

export type BridgeDecisionKind =
  | 'awaiting-no-strategy-confirmation'
  | 'local-facts-only'
  | 'engine-settlement-required'
  | 'engine-settlement-ready';

export interface BridgeDecision {
  kind: BridgeDecisionKind;
  acceptedDays: number;
  nextPendingNarrativeDays: number;
  engineClock: EngineClock;
  nextEngineClock?: EngineClock;
  engineShouldAdvance: boolean;
  warnings: string[];
  reason: string;
}

export interface WorldDigestItem {
  id: string;
  time: string;
  type: string;
  summary: string;
  impact: string;
}

export interface WorldDigest {
  title: '天下大事速览';
  clock: string;
  player: string;
  location: string;
  resources: string;
  items: WorldDigestItem[];
  text: string;
}

const PERIODS: EnginePeriod[] = ['上旬', '中旬', '下旬'];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeDays(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value * 2) / 2);
}

export function periodFromDate(date: number): EnginePeriod {
  if (date >= 21) return '下旬';
  if (date >= 11) return '中旬';
  return '上旬';
}

export function engineClockFromState(state: GameState): EngineClock {
  return {
    year: state.基础信息.年份,
    month: state.基础信息.月份,
    period: periodFromDate(state.基础信息.日期),
  };
}

export function advanceEngineClock(clock: EngineClock, periods = 1): EngineClock {
  const count = Math.max(0, Math.floor(periods));
  let year = clock.year;
  let month = clock.month;
  let periodIndex = PERIODS.indexOf(clock.period);
  for (let index = 0; index < count; index += 1) {
    periodIndex += 1;
    if (periodIndex >= PERIODS.length) {
      periodIndex = 0;
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }
  return { year, month, period: PERIODS[periodIndex] };
}

export function formatEngineClock(clock: EngineClock): string {
  return `${clock.year}年${clock.month}月${clock.period}`;
}

export function normalizeNarrativeClaim(claim: NarrativeTimeClaim): { acceptedDays: number; warnings: string[] } {
  const warnings: string[] = [];
  const minDays = clamp(normalizeDays(claim.minDays), 0, ENGINE_PERIOD_DAYS);
  const maxDays = clamp(normalizeDays(claim.maxDays), minDays, ENGINE_PERIOD_DAYS);
  const acceptedDays = clamp(normalizeDays(claim.requestedDays), minDays, maxDays);
  if (claim.requestedDays !== acceptedDays) {
    warnings.push(`叙事时间已限制为${acceptedDays}天，原声明为${claim.requestedDays}天。`);
  }
  return { acceptedDays, warnings };
}

/**
 * Decide whether a narrative turn can remain local or must hand control back
 * to the deterministic engine. This function never changes GameState.
 */
export function resolveBridge(request: BridgeRequest): BridgeDecision {
  const { acceptedDays, warnings } = normalizeNarrativeClaim(request.claim);
  const pending = clamp(normalizeDays(request.pendingNarrativeDays), 0, ENGINE_PERIOD_DAYS);
  const nextPending = pending + acceptedDays;
  const reachedEnginePeriod = nextPending >= ENGINE_PERIOD_DAYS;
  const hasNonLocalScope = request.claim.scope !== 'local';

  if (!request.strategySubmitted && !request.noStrategyDecision) {
    return {
      kind: 'awaiting-no-strategy-confirmation',
      acceptedDays,
      nextPendingNarrativeDays: nextPending,
      engineClock: request.engineClock,
      engineShouldAdvance: false,
      warnings,
      reason: '本轮没有策略命令，需要确认是否只提交剧情与局部变量。',
    };
  }

  if (!request.strategySubmitted && request.noStrategyDecision === 'defer') {
    return {
      kind: 'engine-settlement-required',
      acceptedDays,
      nextPendingNarrativeDays: nextPending,
      engineClock: request.engineClock,
      engineShouldAdvance: false,
      warnings: [...warnings, '玩家选择暂不提交本轮剧情；请先处理待结算的引擎时间。'],
      reason: '玩家没有确认局部提交，且策略回合尚未完成。',
    };
  }

  if (!request.strategySubmitted && (reachedEnginePeriod || hasNonLocalScope)) {
    return {
      kind: 'engine-settlement-required',
      acceptedDays,
      nextPendingNarrativeDays: nextPending,
      engineClock: request.engineClock,
      engineShouldAdvance: false,
      warnings: [...warnings, reachedEnginePeriod ? '剧情时间已达到一旬。' : '区域或天下级事实必须经过引擎结算。'],
      reason: '当前叙事结果超出局部剧情范围，需要进入策略回合。',
    };
  }

  if (request.strategySubmitted) {
    return {
      kind: 'engine-settlement-ready',
      acceptedDays,
      nextPendingNarrativeDays: 0,
      engineClock: request.engineClock,
      nextEngineClock: advanceEngineClock(request.engineClock),
      engineShouldAdvance: true,
      warnings,
      reason: '策略命令已提交，引擎负责推进一旬并结算 NPC、经济与军事。',
    };
  }

  return {
    kind: 'local-facts-only',
    acceptedDays,
    nextPendingNarrativeDays: nextPending,
    engineClock: request.engineClock,
    engineShouldAdvance: false,
    warnings,
    reason: request.mode === 'story-priority'
      ? '剧情优先：本轮只提交人物关系、私人事件和当前场景事实。'
      : '系统优先：本轮没有策略命令，暂不推进天下势力。',
  };
}

export function buildWorldDigest(state: GameState, clock = engineClockFromState(state), extraItems: WorldDigestItem[] = []): WorldDigest {
  const events = Object.entries(state.事件).slice(-5).map(([id, event]) => ({
    id,
    time: event.时间,
    type: event.类型,
    summary: event.摘要,
    impact: event.影响,
  }));
  const items = [...events, ...extraItems].slice(-8);
  const base = state.基础信息;
  const resources = `金 ${state.经济.储备_金} · 粮 ${state.经济.储备_石} · 钱 ${state.经济.储备_钱}`;
  const lines = [
    `【天下大事速览 · ${formatEngineClock(clock)}】`,
    `玩家：${state.主角.姓名} · ${base.标题}`,
    `所在：${state.主角.所在地域} · 资源：${resources}`,
    items.length ? '本旬记录：' : '本旬记录：暂无已提交的天下级事件。',
    ...items.map((item) => `- ${item.time || formatEngineClock(clock)}｜${item.type || '事件'}｜${item.summary}${item.impact ? `（${item.impact}）` : ''}`),
  ];
  return {
    title: '天下大事速览',
    clock: formatEngineClock(clock),
    player: state.主角.姓名,
    location: state.主角.所在地域,
    resources,
    items,
    text: lines.join('\n'),
  };
}
