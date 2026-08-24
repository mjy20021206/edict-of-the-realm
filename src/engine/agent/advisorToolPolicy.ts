/**
 * 军师模型可见工具的最小权限表。正式 Commit 工具不在此表中：
 * 它只能从玩家确认后的 Domain Command 工作流进入。
 */
export type AdvisorToolName = 'read_state' | 'search_memory' | 'search_worldbook' | 'search_knowledge' | 'inspect_city' | 'simulate_command';
export type AdvisorToolCapability = 'read' | 'simulate';

export interface AdvisorToolPolicyEntry {
  name: AdvisorToolName;
  capability: AdvisorToolCapability;
  playerVisible: boolean;
  rule: string;
}

export const ADVISOR_TOOL_POLICY: Record<AdvisorToolName, AdvisorToolPolicyEntry> = {
  read_state: { name: 'read_state', capability: 'read', playerVisible: true, rule: '当前公开状态是唯一正式事实源，始终允许读取。' },
  search_memory: { name: 'search_memory', capability: 'read', playerVisible: true, rule: '只读当前 saveId 的已提交记忆，关闭记忆时返回禁用状态。' },
  search_worldbook: { name: 'search_worldbook', capability: 'read', playerVisible: true, rule: '只读 narrative 目标的已启用世界书条目。' },
  search_knowledge: { name: 'search_knowledge', capability: 'read', playerVisible: true, rule: '只读 SAN14 静态资料，不能覆盖当前周目事实。' },
  inspect_city: { name: 'inspect_city', capability: 'read', playerVisible: true, rule: '只读城池资料与当前周目归属的合并视图。' },
  simulate_command: { name: 'simulate_command', capability: 'simulate', playerVisible: true, rule: '仅在确定性路由识别到明确预演意图与合法动作时允许。' },
};

export interface AdvisorToolPolicyInput {
  requested: AdvisorToolName[];
  required: AdvisorToolName[];
  hasSimulationCommand: boolean;
}

export interface AdvisorToolPolicyResult {
  allowed: AdvisorToolName[];
  blocked: Array<{ tool: AdvisorToolName; reason: string }>;
}

/** Required deterministic routes are the safety floor; model routes can only add permitted read tools. */
export function applyAdvisorToolPolicy(input: AdvisorToolPolicyInput): AdvisorToolPolicyResult {
  const allowed: AdvisorToolName[] = [];
  const blocked: Array<{ tool: AdvisorToolName; reason: string }> = [];
  for (const tool of [...new Set([...input.requested, ...input.required])]) {
    const policy = ADVISOR_TOOL_POLICY[tool];
    if (!policy) continue;
    if (tool === 'simulate_command' && !input.hasSimulationCommand) {
      blocked.push({ tool, reason: '未识别到明确且合法的预演动作。' });
      continue;
    }
    allowed.push(tool);
  }
  if (!allowed.includes('read_state')) allowed.unshift('read_state');
  return { allowed, blocked };
}
