import { resolveEnginePeriod } from '@/engine/enginePeriodSettlement';
import { commitCandidate, inspectCommandReceipt, type GameCommand } from '@/storage/commitKernel';
import { loadGame, type SaveSlot } from '@/storage/saveManager';

const ports = { inspect: inspectCommandReceipt, resolve: resolveEnginePeriod, commit: commitCandidate, load: loadGame };
export type EnginePeriodCommandPorts = typeof ports;

export async function commitEnginePeriod(command: GameCommand, slot: SaveSlot, p: EnginePeriodCommandPorts = ports) {
  const admission = await p.inspect(command);
  if (admission.status === 'replayed') {
    const current = await p.load(command.saveId);
    if (!current) throw new Error(`命令 ${command.commandId} 已提交，但周目不存在`);
    return { summary: admission.fact.summary, state: current.state, slot: current, commit: { status: 'replayed' as const, slot: current, fact: admission.fact } };
  }

  const result = p.resolve(slot.state);
  const commit = await p.commit(command, slot, {
    state: result.newState,
    summary: result.log.summary,
    factType: 'engine-period-settlement',
    factPayload: result.log,
    importance: result.log.monthlySettlement?.粮秣不足 || result.log.expiredTaskIds.length > 0 ? '重要' : '常',
  });
  return { summary: result.log.summary, state: commit.slot.state, slot: commit.slot, commit };
}
