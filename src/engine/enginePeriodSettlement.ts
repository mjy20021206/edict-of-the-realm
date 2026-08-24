import type { GameState } from './state/schema';
import { resolveMissionDeadlines } from './missionActions';
import { resolveMonthlySettlement, type MonthlySettlementLog } from './monthlySettlement';
import { advanceEngineClock, engineClockFromState, formatEngineClock, type EngineClock, type EnginePeriod } from './bridge/narrativeEngineBridge';

export interface EnginePeriodSettlementLog {
  previousClock: EngineClock;
  nextClock: EngineClock;
  monthlySettlement: MonthlySettlementLog | null;
  expiredTaskIds: string[];
  summary: string;
}

function dateForPeriod(period: EnginePeriod): number {
  return period === '上旬' ? 1 : period === '中旬' ? 11 : 21;
}

/**
 * Advance exactly one ten-day period. Monthly economy and task deadlines only
 * run when 下旬 rolls into the next month's 上旬.
 */
export function resolveEnginePeriod(state: GameState): { newState: GameState; log: EnginePeriodSettlementLog } {
  const previousClock = engineClockFromState(state);
  const nextClock = advanceEngineClock(previousClock);
  let draft = structuredClone(state);
  let monthlySettlement: MonthlySettlementLog | null = null;
  let expiredTaskIds: string[] = [];

  if (nextClock.month !== previousClock.month || nextClock.year !== previousClock.year) {
    const monthly = resolveMonthlySettlement(draft);
    draft = monthly.newState;
    monthlySettlement = monthly.log;
    const deadline = resolveMissionDeadlines(draft);
    if (!deadline.ok) throw new Error(`任务期限结算失败：${deadline.errors.join('；')}`);
    draft = deadline.newState;
    expiredTaskIds = deadline.expiredTaskIds;
  }

  draft.基础信息.年份 = nextClock.year;
  draft.基础信息.月份 = nextClock.month;
  draft.基础信息.日期 = dateForPeriod(nextClock.period);

  const periodText = formatEngineClock(nextClock);
  const summary = monthlySettlement
    ? `${periodText}：${monthlySettlement.summary}${expiredTaskIds.length ? `；期限到期 ${expiredTaskIds.length} 项` : ''}`
    : `${periodText}：本旬策略结算完成，月度钱粮将在下月上旬统一结算。`;
  const eventId = `${nextClock.year}${String(nextClock.month).padStart(2, '0')}${nextClock.period}`;
  draft.事件[eventId] = {
    时间: periodText,
    地点: draft.主角.所在地域,
    类型: '时令',
    参与者: draft.主角.姓名,
    摘要: summary,
    影响: monthlySettlement?.粮秣不足 ? '军粮不足，部队补给与士气受损' : '引擎推进一旬',
    后续钩子: monthlySettlement?.粮秣不足 ? '补充军粮' : '',
    重要度: monthlySettlement?.粮秣不足 || expiredTaskIds.length > 0 ? '重要' : '常',
    更新时间: new Date().toISOString(),
  };

  return { newState: draft, log: { previousClock, nextClock, monthlySettlement, expiredTaskIds, summary } };
}
