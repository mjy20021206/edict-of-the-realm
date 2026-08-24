import { CITIES } from '@/content/cityData';

export type AgentRetrievalTarget = 'exact-state' | 'turn-memory' | 'game-knowledge' | 'worldbook';

export interface AgenticRagPlan {
  targets: AgentRetrievalTarget[];
  query: string;
  rewriteQuery?: string;
  maxRounds: 1 | 2;
  reason: string;
}

const MEMORY_CUES = /曾经|之前|此前|历史|记得|约定|承诺|上次|为何|原因|盟约|事件|当时/u;
const KNOWLEDGE_CUES = /武将|人物|能力|个性|战法|阵型|政策|主义|资料|史实|三国志|州|地区|地理|城池|关隘/u;
const WORLD_BOOK_CUES = /世界书|世界设定|背景设定|叙事规则|禁忌|时代背景|黄巾|太平道|十常侍|朝廷博弈/u;

function normalizeQuery(query: string): string {
  return query.replace(/\s+/gu, ' ').trim();
}

function conciseRewrite(query: string): string | undefined {
  const simplified = query
    .replace(/请问|劳烦|能否|帮我|一下|怎么样|如何/gu, ' ')
    .replace(/[？?！!，,。；;]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return simplified && simplified !== query ? simplified : undefined;
}

/**
 * Deterministic fallback routing. A model planner may refine it later, but the
 * real-time state read is intentionally non-optional to prevent stale RAG
 * evidence from becoming the game's truth source.
 */
export function routeAgenticRag(query: string): AgenticRagPlan {
  const normalized = normalizeQuery(query);
  const namesCity = CITIES.some((city) => normalized.includes(city.名称));
  const wantsMemory = MEMORY_CUES.test(normalized);
  const wantsKnowledge = KNOWLEDGE_CUES.test(normalized) || namesCity;
  const wantsWorldbook = WORLD_BOOK_CUES.test(normalized);
  const targets: AgentRetrievalTarget[] = ['exact-state'];
  if (wantsMemory) targets.push('turn-memory');
  if (wantsKnowledge) targets.push('game-knowledge');
  if (wantsWorldbook) targets.push('worldbook');

  const queryRewrite = wantsMemory || wantsKnowledge ? conciseRewrite(normalized) : undefined;
  return {
    targets,
    query: normalized,
    rewriteQuery: queryRewrite,
    maxRounds: wantsMemory && (wantsKnowledge || wantsWorldbook) ? 2 : 1,
    reason: wantsMemory && (wantsKnowledge || wantsWorldbook)
      ? '问题同时涉及已发生事件与游戏资料，先读取实时状态，再进行双路检索。'
      : wantsWorldbook
        ? '问题涉及当前作品的世界设定或叙事边界，读取可编辑世界书视图。'
      : wantsMemory
        ? '问题涉及此前事件或承诺，需检索当前周目的已提交记忆。'
        : wantsKnowledge
          ? '问题涉及人物、城池或规则资料，需检索游戏知识库。'
          : '问题可先依据实时状态直接分析，无需额外检索。',
  };
}
