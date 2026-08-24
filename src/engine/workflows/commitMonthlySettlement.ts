import { resolveMissionDeadlines } from '@/engine/missionActions';
import { resolveMonthlySettlement } from '@/engine/monthlySettlement';
import { commitCandidate, inspectCommandReceipt, type GameCommand } from '@/storage/commitKernel';
import { loadGame, type SaveSlot } from '@/storage/saveManager';

const ports = { inspect: inspectCommandReceipt, resolve: resolveMonthlySettlement, deadlines: resolveMissionDeadlines, commit: commitCandidate, load: loadGame };
export type MonthlySettlementPorts = typeof ports;

export async function commitMonthlySettlement(command: GameCommand, slot: SaveSlot, p: MonthlySettlementPorts = ports) {
  const admission = await p.inspect(command);
  if (admission.status === 'replayed') {
    const current = await p.load(command.saveId);
    if (!current) throw new Error(`命令 ${command.commandId} 已提交，但周目不存在`);
    return { summary: admission.fact.summary, state: current.state, slot: current, commit: { status: 'replayed' as const, slot: current, fact: admission.fact } };
  }
  const settlement = p.resolve(slot.state);
  const draft = settlement.newState;
  const { 年, 月 } = settlement.log;
  draft.事件[`${年}${月}时令`] = {
    时间: `${年}年${月}月`, 地点: draft.主角.所在地域, 类型: '时令', 参与者: draft.主角.姓名,
    摘要: settlement.log.summary, 影响: settlement.log.粮秣不足 ? '军粮不足，部队补给与士气受损' : `军粮维护石${settlement.log.石维护}`,
    后续钩子: settlement.log.粮秣不足 ? '补充军粮' : '', 重要度: settlement.log.粮秣不足 ? '重要' : '常', 更新时间: new Date().toISOString(),
  };
  const deadline = p.deadlines(draft);
  if (!deadline.ok) throw new Error(`任务期限结算失败：${deadline.errors.join('；')}`);
  const summary = [settlement.log.summary, ...deadline.summaries].join('；');
  const commit = await p.commit(command, slot, { state: deadline.newState, summary, factType: 'monthly-settlement', factPayload: { year: 年, month: 月, log: settlement.log, expiredTaskIds: deadline.expiredTaskIds }, importance: settlement.log.粮秣不足 || deadline.expiredTaskIds.length > 0 ? '重要' : '常' });
  return { summary, state: commit.slot.state, slot: commit.slot, commit };
}
