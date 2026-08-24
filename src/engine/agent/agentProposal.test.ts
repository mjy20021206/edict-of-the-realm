import assert from 'node:assert/strict';
import { createAgentProposal, checkAgentProposal } from './agentProposal';
import type { AgentSimulationResult } from './agentSimulation';

const simulation: AgentSimulationResult = {
  status: 'simulated', simulationId: 'sim-4-dev-develop-洛阳', commandType: 'dev', command: { type: 'dev', actionId: 'develop', cityName: '洛阳' }, expectedRevision: 4,
  summary: '投百金兴商贾于洛阳。', errors: [], warnings: [], resourceDelta: { gold: -100, grain: 0, troops: 0 }, candidateChanges: ['商业提升'], stateUnchanged: false,
};
const proposal = createAgentProposal(simulation, 1_000, 10_000);
assert.equal(proposal.status, 'awaiting-confirmation');
assert.equal(proposal.simulationId, simulation.simulationId);
assert.equal(checkAgentProposal(proposal, 4, 5_000).valid, true);
assert.equal(checkAgentProposal(proposal, 5, 5_000).status, 'expired');
assert.equal(checkAgentProposal(proposal, 4, 11_000).status, 'expired');

const rejected = createAgentProposal({ ...simulation, status: 'rejected', errors: ['金不足'], candidateChanges: [] }, 1_000);
assert.equal(checkAgentProposal(rejected, 4, 2_000).status, 'rejected');
console.log('agentProposal: all pass');
