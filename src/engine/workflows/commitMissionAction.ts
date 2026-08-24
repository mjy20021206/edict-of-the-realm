import { resolveMissionAction, type MissionActionId } from '@/engine/missionActions';
import { commitCandidate, inspectCommandReceipt, type GameCommand } from '@/storage/commitKernel';
import { loadGame, type SaveSlot } from '@/storage/saveManager';

const ports = { inspect: inspectCommandReceipt, resolve: resolveMissionAction, commit: commitCandidate, load: loadGame };
export type MissionCommandPorts = typeof ports;

export async function commitMissionAction(command: GameCommand, slot: SaveSlot, taskId: string, action: MissionActionId, p: MissionCommandPorts = ports) {
  const admission = await p.inspect(command);
  if (admission.status === 'replayed') {
    const current = await p.load(command.saveId);
    if (!current) throw new Error(`命令 ${command.commandId} 已提交，但周目不存在`);
    return { ok: true as const, summary: admission.fact.summary, state: current.state, slot: current, commit: { status: 'replayed' as const, slot: current, fact: admission.fact } };
  }
  const result = p.resolve(slot.state, taskId, action);
  if (!result.ok || result.applied === 0) return { ok: false as const, summary: result.summary, state: slot.state, slot };
  const importance = action === 'complete' || action === 'expire' ? '重要' as const : '常' as const;
  const commit = await p.commit(command, slot, { state: result.newState, summary: result.summary, factType: 'mission', factPayload: { taskId, action }, importance });
  return { ok: true as const, summary: result.summary, state: commit.slot.state, slot: commit.slot, commit };
}
