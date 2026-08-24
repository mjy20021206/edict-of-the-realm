import { resolveDevAction, type DevActionId } from '@/engine/devActions';
import { resolveMilitaryAction, type MilitaryActionId } from '@/engine/militaryActions';
import type { GameState } from '@/engine/state/schema';
import type { AgentCommand } from './agentContracts';

export type AgentSimulationCommand = AgentCommand & (
  | { type: 'dev'; actionId: DevActionId; cityName: string }
  | { type: 'military'; actionId: MilitaryActionId; armyName?: string }
);

export interface AgentSimulationResult {
  status: 'simulated' | 'rejected' | 'unsupported';
  simulationId: string;
  commandType: AgentSimulationCommand['type'];
  command: AgentSimulationCommand;
  expectedRevision: number;
  summary: string;
  errors: string[];
  warnings: string[];
  resourceDelta: { gold: number; grain: number; troops: number };
  candidateChanges: string[];
  stateUnchanged: boolean;
}

function simulationId(command: AgentSimulationCommand, expectedRevision: number): string {
  return `sim-${expectedRevision}-${command.type}-${command.actionId}-${command.type === 'dev' ? command.cityName : command.armyName ?? '本部'}`;
}

function resourceDelta(before: GameState, after: GameState): AgentSimulationResult['resourceDelta'] {
  return {
    gold: after.经济.储备_金 - before.经济.储备_金,
    grain: after.经济.储备_石 - before.经济.储备_石,
    troops: (after.军事.兵马.本部?.数量 ?? 0) - (before.军事.兵马.本部?.数量 ?? 0),
  };
}

export function simulateAgentCommand(input: { state: GameState; expectedRevision: number; currentRevision?: number; command: AgentSimulationCommand }): AgentSimulationResult {
  const { state, expectedRevision, currentRevision, command } = input;
  const id = simulationId(command, expectedRevision);
  if (currentRevision !== undefined && currentRevision !== expectedRevision) {
    return {
      status: 'rejected',
      simulationId: id,
      commandType: command.type,
      command,
      expectedRevision,
      summary: '预演所依据的周目版本已过期，请先刷新当前状态。',
      errors: [`REVISION_CONFLICT: 当前 revision=${currentRevision}，预期 revision=${expectedRevision}`],
      warnings: ['旧版本预演不会继续计算，也不会写入任何状态。'],
      resourceDelta: { gold: 0, grain: 0, troops: 0 },
      candidateChanges: [],
      stateUnchanged: true,
    };
  }
  const result = command.type === 'dev'
    ? resolveDevAction(state, command.actionId, command.cityName)
    : resolveMilitaryAction(state, command.actionId, command.armyName ?? '本部');
  const delta = resourceDelta(state, result.newState);
  const unchanged = JSON.stringify(state) === JSON.stringify(result.newState) || !result.ok;
  return {
    status: result.ok ? 'simulated' : 'rejected',
    simulationId: id,
    commandType: command.type,
    command,
    expectedRevision,
    summary: result.summary,
    errors: result.errors,
    warnings: ['这是只读预演，不会写入 GameState、Commit Kernel 或存档。'],
    resourceDelta: delta,
    candidateChanges: result.ok ? [result.summary] : [],
    stateUnchanged: unchanged,
  };
}
