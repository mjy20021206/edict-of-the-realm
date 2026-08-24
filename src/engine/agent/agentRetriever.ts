/**
 * Agent 检索结果的统一外壳。
 *
 * 内容源可以继续各自实现关键词、向量或结构化查询，但交给 Agent 之后
 * 必须统一成“来源、相关度、理由、成本”四个字段，避免回答层凭标题猜可信度。
 */
export type AgentRetrievalSourceKind = 'exact-state' | 'turn-memory' | 'worldbook' | 'game-knowledge';
export type AgentRetrievalStatus = 'hit' | 'no-hit' | 'degraded';
export type AgentRetrievalConfidence = 'high' | 'medium' | 'low';

export interface AgentRetrievalItem {
  id: string;
  sourceKind: AgentRetrievalSourceKind;
  title: string;
  content: string;
  source: string;
  score: number;
  reason: string;
  budgetCost: number;
  status: AgentRetrievalStatus;
  confidence: AgentRetrievalConfidence;
}

export interface AgentRetrievalBatch {
  items: AgentRetrievalItem[];
  droppedIds: string[];
  usedChars: number;
  budgetChars: number;
  policy: string;
  notes: string[];
}

const SOURCE_PRIORITY: Record<AgentRetrievalSourceKind, number> = {
  'exact-state': 400,
  'turn-memory': 300,
  'game-knowledge': 200,
  worldbook: 100,
};

export function makeAgentRetrievalItem(input: Omit<AgentRetrievalItem, 'budgetCost' | 'score' | 'status' | 'confidence'> & { score?: number; status?: AgentRetrievalStatus }): AgentRetrievalItem {
  const content = input.content.trim();
  const score = Math.max(0, Math.min(1, Number.isFinite(input.score ?? 0) ? input.score ?? 0 : 0));
  return {
    ...input,
    content,
    score,
    budgetCost: content.length,
    status: input.status ?? (score > 0 ? 'hit' : 'no-hit'),
    confidence: score >= 0.75 ? 'high' : score >= 0.45 ? 'medium' : 'low',
  };
}

/**
 * 确定性排序 + 完整证据预算裁剪。
 * 实时状态永远优先；其他来源不足预算时整条丢弃，不截断正文。
 */
export function rankAgentRetrievalItems(items: AgentRetrievalItem[], budgetChars = 12_000): AgentRetrievalBatch {
  const budget = Math.max(0, Math.floor(budgetChars));
  const ordered = [...items].sort((left, right) =>
    SOURCE_PRIORITY[right.sourceKind] - SOURCE_PRIORITY[left.sourceKind]
    || right.score - left.score
    || left.id.localeCompare(right.id),
  );
  const selected: AgentRetrievalItem[] = [];
  const droppedIds: string[] = [];
  let usedChars = 0;
  for (const item of ordered) {
    const separatorCost = selected.length === 0 ? 0 : 2;
    const required = item.sourceKind === 'exact-state';
    if (required || usedChars + separatorCost + item.budgetCost <= budget) {
      selected.push(item);
      usedChars += separatorCost + item.budgetCost;
    } else {
      droppedIds.push(item.id);
    }
  }
  return {
    items: selected,
    droppedIds,
    usedChars,
    budgetChars: budget,
    policy: 'exact-state > turn-memory > game-knowledge > worldbook；历史、资料和世界书不能覆盖实时状态。',
    notes: buildRetrievalNotes(selected, droppedIds),
  };
}

export function buildRetrievalNotes(items: AgentRetrievalItem[], droppedIds: string[] = []): string[] {
  const hasState = items.some((item) => item.sourceKind === 'exact-state');
  const hasSecondary = items.some((item) => item.sourceKind !== 'exact-state');
  const notes: string[] = [];
  if (hasState && hasSecondary) notes.push('当前周目状态优先；记忆、资料和世界书只作为解释性证据。');
  if (droppedIds.length) notes.push(`预算不足，已完整舍弃 ${droppedIds.length} 条低优先级证据。`);
  const degraded = items.filter((item) => item.status === 'degraded').map((item) => item.sourceKind);
  if (degraded.length) notes.push(`部分来源异常，已降级：${Array.from(new Set(degraded)).join('、')}。`);
  if (!hasState) notes.push('本次结果未包含实时状态，不能用于裁定正式游戏事实。');
  return notes;
}
