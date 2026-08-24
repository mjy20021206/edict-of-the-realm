import { z } from 'zod';

/**
 * Agent contracts deliberately describe observations and proposals, never a
 * second source of game truth. Formal state changes remain owned by Commands.
 */
export const AGENT_CONTRACT_VERSION = '2026.08.17';

export const AgentToolNameSchema = z.enum([
  'read_state',
  'search_memory',
  'search_worldbook',
  'search_knowledge',
  'inspect_city',
  'simulate_command',
  'propose_command',
  'commit_confirmed_command',
]);
export type AgentToolName = z.infer<typeof AgentToolNameSchema>;

export type AgentToolCapability = 'read' | 'simulate' | 'propose' | 'commit';

export const AGENT_TOOL_CAPABILITIES: Record<AgentToolName, AgentToolCapability> = {
  read_state: 'read',
  search_memory: 'read',
  search_worldbook: 'read',
  search_knowledge: 'read',
  inspect_city: 'read',
  simulate_command: 'simulate',
  propose_command: 'propose',
  commit_confirmed_command: 'commit',
};

export const AgentAttachmentSchema = z.object({
  id: z.string().min(1),
  mediaType: z.enum(['image']),
  name: z.string().min(1).max(120),
  source: z.enum(['player-upload', 'game-capture']),
});
export type AgentAttachment = z.infer<typeof AgentAttachmentSchema>;

export const AgentEvidenceSchema = z.object({
  tool: AgentToolNameSchema,
  title: z.string().min(1).max(160),
  content: z.string().max(12_000),
  source: z.string().min(1).max(500),
});
export type AgentEvidence = z.infer<typeof AgentEvidenceSchema>;

export const AgentStepSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(80),
  detail: z.string().max(300),
  status: z.enum(['completed', 'skipped', 'blocked']),
});
export type AgentStep = z.infer<typeof AgentStepSchema>;

/** Only these player-facing commands may cross the agent boundary in this phase. */
export const AgentCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('dev'), actionId: z.enum(['inspect', 'develop', 'conscript', 'train']), cityName: z.string().min(1).max(80) }),
  z.object({ type: z.literal('military'), actionId: z.enum(['reorganize', 'resupply', 'drill', 'prepare']), armyName: z.string().min(1).max(80).optional() }),
]);
export type AgentCommand = z.infer<typeof AgentCommandSchema>;

export const AgentProposalSchema = z.object({
  id: z.string().min(1),
  simulationId: z.string().min(1).optional(),
  commandType: z.string().min(1),
  command: AgentCommandSchema,
  summary: z.string().min(1).max(300),
  expectedRevision: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative().optional(),
  status: z.enum(['draft', 'awaiting-confirmation', 'confirmed', 'rejected', 'committed', 'expired']),
  expiresAt: z.number().int().positive(),
});
export type AgentProposal = z.infer<typeof AgentProposalSchema>;

export type AgentResultMode = 'llm' | 'local';

export interface AgentResult {
  contractVersion: typeof AGENT_CONTRACT_VERSION;
  answer: string;
  evidence: AgentEvidence[];
  steps: AgentStep[];
  mode: AgentResultMode;
  model?: string;
  proposal?: AgentProposal;
}

/** A proposal is not a committed fact and requires an explicit player action. */
export function mayCommitAgentTool(toolName: AgentToolName, playerConfirmed: boolean): boolean {
  return AGENT_TOOL_CAPABILITIES[toolName] === 'commit' && playerConfirmed;
}
