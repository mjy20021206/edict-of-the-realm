import { checkAgentProposal } from './agentProposal';
import type { AgentProposal } from './agentContracts';
import { commitDevAction, type DevCommandResult } from '@/engine/workflows/commitDevAction';
import { commitMilitaryAction, type MilitaryCommandResult } from '@/engine/workflows/commitMilitaryAction';
import { inspectCommandReceipt, type CommandAdmission, type GameCommand } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';

export type AgentProposalCommitResult =
  | { ok: true; status: 'committed' | 'replayed'; summary: string; slot: SaveSlot }
  | { ok: false; status: 'expired' | 'rejected' | 'persistence-error'; summary: string; slot?: SaveSlot };

export type ConfirmedAgentProposalPorts = {
  inspect: typeof inspectCommandReceipt;
  commitDev: typeof commitDevAction;
  commitMilitary: typeof commitMilitaryAction;
};

const defaultPorts: ConfirmedAgentProposalPorts = {
  inspect: inspectCommandReceipt,
  commitDev: commitDevAction,
  commitMilitary: commitMilitaryAction,
};

function commandForProposal(proposal: AgentProposal, slot: SaveSlot): GameCommand {
  const action = proposal.command;
  return {
    commandId: `agent-${proposal.id}`,
    saveId: slot.id,
    baseRevision: proposal.expectedRevision,
    type: `${action.type === 'dev' ? 'development' : 'military'}.${action.actionId}`,
    actor: 'player',
    source: 'ui',
    createdAt: proposal.createdAt ?? Date.now(),
    payload: { proposalId: proposal.id, simulationId: proposal.simulationId, action },
  };
}

/**
 * Converts an explicitly confirmed proposal into an existing domain command.
 * The agent never receives a state setter or persistence handle here.
 */
export async function commitConfirmedAgentProposal(
  proposal: AgentProposal,
  slot: SaveSlot,
  now = Date.now(),
  ports: ConfirmedAgentProposalPorts = defaultPorts,
): Promise<AgentProposalCommitResult> {
  const command = commandForProposal(proposal, slot);

  // Check the receipt before revision validation so a repeated click can be
  // reconciled as a replay even after the current slot has advanced.
  let admission: CommandAdmission;
  try {
    admission = await ports.inspect(command);
  } catch (error) {
    return { ok: false, status: 'persistence-error', summary: error instanceof Error ? error.message : '无法核对军令回执。', slot };
  }

  if (admission.status !== 'replayed') {
    const check = checkAgentProposal(proposal, slot.revision, now);
    if (!check.valid) {
      return { ok: false, status: check.status === 'expired' ? 'expired' : 'rejected', summary: check.reason, slot };
    }
    if (proposal.status !== 'confirmed') {
      return { ok: false, status: 'rejected', summary: '请先在界面确认这条军令提案。', slot };
    }
  }

  try {
    const action = proposal.command;
    const result: DevCommandResult | MilitaryCommandResult = action.type === 'dev'
      ? await ports.commitDev(command, slot, action.actionId, action.cityName)
      : await ports.commitMilitary(command, slot, action.actionId, action.armyName ?? '本部');
    if (!result.ok) return { ok: false, status: 'rejected', summary: result.summary, slot: result.slot };
    return { ok: true, status: result.commit.status, summary: result.summary, slot: result.slot };
  } catch (error) {
    return { ok: false, status: 'persistence-error', summary: error instanceof Error ? error.message : '军令提交失败，当前状态未确认。', slot };
  }
}
