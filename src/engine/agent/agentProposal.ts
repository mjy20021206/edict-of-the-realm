import { AgentProposalSchema, type AgentProposal } from './agentContracts';
import type { AgentSimulationResult } from './agentSimulation';

export interface ProposalCheck {
  valid: boolean;
  status: 'ready' | 'expired' | 'rejected';
  reason: string;
}

export function createAgentProposal(simulation: AgentSimulationResult, now = Date.now(), ttlMs = 90_000): AgentProposal {
  const proposal = {
    id: `proposal-${simulation.simulationId}`,
    simulationId: simulation.simulationId,
    commandType: simulation.commandType,
    command: simulation.command,
    summary: simulation.summary,
    expectedRevision: simulation.expectedRevision,
    createdAt: now,
    status: simulation.status === 'simulated' ? 'awaiting-confirmation' as const : 'rejected' as const,
    expiresAt: now + Math.max(1_000, ttlMs),
  };
  return AgentProposalSchema.parse(proposal);
}

/** A proposal is only actionable on the exact revision that produced it. */
export function checkAgentProposal(proposal: AgentProposal, currentRevision: number, now = Date.now()): ProposalCheck {
  if (proposal.status === 'rejected') return { valid: false, status: 'rejected', reason: '预演未通过，不能创建正式指令。' };
  if (proposal.expiresAt <= now) return { valid: false, status: 'expired', reason: '提案已过期，请重新预演。' };
  if (proposal.expectedRevision !== currentRevision) return { valid: false, status: 'expired', reason: '周目状态已变化，提案已失效，请重新预演。' };
  return { valid: true, status: 'ready', reason: '提案可等待玩家确认。' };
}
