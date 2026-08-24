import { resolveDiplomacyAction, type DiplomacyActionId } from '@/engine/diplomacyActions';
import { commitCandidate, inspectCommandReceipt, type GameCommand } from '@/storage/commitKernel';
import { loadGame, type SaveSlot } from '@/storage/saveManager';

const ports = { inspect: inspectCommandReceipt, resolve: resolveDiplomacyAction, commit: commitCandidate, load: loadGame };
export type DiplomacyCommandPorts = typeof ports;

export async function commitDiplomacyAction(command: GameCommand, slot: SaveSlot, target: string, actionId: DiplomacyActionId, p: DiplomacyCommandPorts = ports) {
  const admission = await p.inspect(command);
  if (admission.status === 'replayed') {
    const current = await p.load(command.saveId);
    if (!current) throw new Error(`命令 ${command.commandId} 已提交，但周目不存在`);
    return { ok: true as const, summary: admission.fact.summary, state: current.state, slot: current, commit: { status: 'replayed' as const, slot: current, fact: admission.fact } };
  }
  const result = p.resolve(slot.state, target, actionId);
  if (!result.ok || result.applied === 0) return { ok: false as const, summary: result.summary, state: slot.state, slot };
  const eventId = `${result.newState.基础信息.年份}${result.newState.基础信息.月份}${result.hook}${Object.keys(result.newState.事件).length + 1}`;
  result.newState.事件[eventId] = {
    时间: `${result.newState.基础信息.年份}年${result.newState.基础信息.月份}月`, 地点: result.newState.主角.所在地域,
    类型: '外交', 参与者: `${result.newState.主角.姓名}、${target}`, 摘要: result.summary, 影响: `对${target}关系变化`,
    后续钩子: '', 重要度: actionId === 'alliance' || actionId === 'breakAlliance' ? '重要' : '常', 更新时间: new Date().toISOString(),
  };
  const commit = await p.commit(command, slot, { state: result.newState, summary: result.summary, factType: 'diplomacy', factPayload: { target, actionId, hook: result.hook }, importance: actionId === 'alliance' || actionId === 'breakAlliance' ? '重要' : '常' });
  return { ok: true as const, summary: result.summary, state: commit.slot.state, slot: commit.slot, commit };
}
