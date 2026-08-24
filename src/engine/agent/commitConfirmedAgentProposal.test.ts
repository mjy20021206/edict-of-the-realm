import assert from 'node:assert/strict';
import { createInitialState } from '@/engine/state/initialState';
import { createAgentProposal } from './agentProposal';
import { commitConfirmedAgentProposal, type ConfirmedAgentProposalPorts } from './commitConfirmedAgentProposal';
import type { AgentSimulationResult } from './agentSimulation';
import type { CommittedFact, CommitResult } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';

const state = createInitialState();
const slot: SaveSlot = { id: 'save-agent', name: 'Agent test', state, history: [], createdAt: 1, updatedAt: 1, revision: 4 };
const simulation: AgentSimulationResult = {
  status: 'simulated', simulationId: 'sim-4-dev-develop-洛阳', commandType: 'dev',
  command: { type: 'dev', actionId: 'develop', cityName: '洛阳' }, expectedRevision: 4,
  summary: '洛阳开发预演', errors: [], warnings: [], resourceDelta: { gold: -100, grain: 0, troops: 0 },
  candidateChanges: ['洛阳开发'], stateUnchanged: true,
};
const confirmed = { ...createAgentProposal(simulation, 1_000), status: 'confirmed' as const };

function fakeCommit(base: SaveSlot, status: 'committed' | 'replayed' = 'committed'): CommitResult {
  const fact = { id: 'receipt', factId: 'fact-5', commandId: `agent-${confirmed.id}`, fingerprint: 'f'.repeat(64), saveId: base.id, baseRevision: 4, resultRevision: 5, commandType: 'development.develop', actor: 'player', source: 'ui', summary: '洛阳开发预演', factType: 'development', factPayload: {}, importance: '常', committedAt: 2 } as CommittedFact;
  return { status, slot: { ...base, revision: 5 }, fact };
}

const commitPorts = (overrides: Partial<ConfirmedAgentProposalPorts> = {}): ConfirmedAgentProposalPorts => ({
  inspect: async () => ({ status: 'new', fingerprint: 'fingerprint' }),
  commitDev: async (_command, base) => ({ ok: true, summary: '已提交洛阳开发', state: base.state, slot: { ...base, revision: 5 }, commit: fakeCommit(base) }),
  commitMilitary: async (_command, base) => ({ ok: true, summary: '已提交军务', state: base.state, slot: { ...base, revision: 5 }, commit: fakeCommit(base) }),
  ...overrides,
});

const committed = await commitConfirmedAgentProposal(confirmed, slot, 2_000, commitPorts());
assert.equal(committed.ok, true);
if (committed.ok) assert.equal(committed.status, 'committed');

let capturedCommandId = '';
const captured = await commitConfirmedAgentProposal(confirmed, slot, 2_000, commitPorts({
  commitDev: async (command, base) => {
    capturedCommandId = command.commandId;
    return { ok: true, summary: '已提交洛阳开发', state: base.state, slot: { ...base, revision: 5 }, commit: fakeCommit(base) };
  },
}));
assert.equal(captured.ok, true);
assert.equal(capturedCommandId, `agent-${confirmed.id}`);

const expired = await commitConfirmedAgentProposal(confirmed, slot, 100_000, commitPorts());
assert.equal(expired.ok, false);
if (!expired.ok) assert.equal(expired.status, 'expired');

const conflict = await commitConfirmedAgentProposal(confirmed, { ...slot, revision: 5 }, 2_000, commitPorts());
assert.equal(conflict.ok, false);
if (!conflict.ok) assert.equal(conflict.status, 'expired');

const replayed = await commitConfirmedAgentProposal(confirmed, { ...slot, revision: 5 }, 100_000, commitPorts({
  inspect: async () => ({ status: 'replayed', fingerprint: 'fingerprint', fact: fakeCommit(slot).fact }),
  commitDev: async (_command, base) => ({ ok: true, summary: '按回执恢复', state: base.state, slot: { ...base, revision: 5 }, commit: fakeCommit(base, 'replayed') }),
}));
assert.equal(replayed.ok, true);
if (replayed.ok) assert.equal(replayed.status, 'replayed');

const saveFailure = await commitConfirmedAgentProposal(confirmed, slot, 2_000, commitPorts({
  commitDev: async () => { throw new Error('Save ACK failed'); },
}));
assert.equal(saveFailure.ok, false);
if (!saveFailure.ok) assert.equal(saveFailure.status, 'persistence-error');

console.log('commitConfirmedAgentProposal: 6 passed');

