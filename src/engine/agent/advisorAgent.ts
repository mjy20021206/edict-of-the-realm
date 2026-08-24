import { tool } from '@langchain/core/tools';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';
import { CITIES } from '@/content/cityData';
import type { ApiConfig, ModelGateway } from '@/engine/llm/types';
import type { MemoryConfig, MemoryRecord } from '@/engine/memory/memoryEngine';
import type { GameState } from '@/engine/state/schema';
import { loadSan14OfficerData } from '@/content/san14Officers';
import { routeAgenticRag, type AgenticRagPlan } from './agenticRagRouter';
import { AGENT_CONTRACT_VERSION } from './agentContracts';
import type { LoreProfile } from '@/storage/loreRepository';
import { makeAgentRetrievalItem, rankAgentRetrievalItems, type AgentRetrievalItem } from './agentRetriever';
import { simulateAgentCommand, type AgentSimulationCommand, type AgentSimulationResult } from './agentSimulation';
import { createAgentProposal } from './agentProposal';
import { createAdvisorContextBroker, type AdvisorContextTrace } from './advisorContextBroker';
import { advisorResultCache, createAdvisorResultCacheKey, getAdvisorCacheEligibility, type AdvisorCacheTrace } from './advisorResultCache';
import { createAdvisorPromptTrace, recordAdvisorPromptAttempt, safeAdvisorFailureCode, type AdvisorPromptTrace } from './advisorPromptTrace';
import { applyAdvisorToolPolicy, type AdvisorToolName } from './advisorToolPolicy';
import type { KnowledgeRagPort } from './knowledgeRagClient';

export type { AdvisorToolName } from './advisorToolPolicy';

export type AdvisorEvidence = AgentRetrievalItem & {
  tool: AdvisorToolName;
};

export type AdvisorStep = {
  id: 'plan' | AdvisorToolName | 'answer';
  label: string;
  detail: string;
  status: 'completed' | 'skipped';
};

export type AdvisorResult = {
  contractVersion: typeof AGENT_CONTRACT_VERSION;
  answer: string;
  evidence: AdvisorEvidence[];
  steps: AdvisorStep[];
  mode: 'llm' | 'local';
  model?: string;
  ragPlan: AgenticRagPlan;
  simulation?: AgentSimulationResult;
  proposal?: ReturnType<typeof createAgentProposal>;
  context: AdvisorContextTrace[];
  promptTrace: AdvisorPromptTrace;
  retrieval: {
    usedChars: number;
    budgetChars: number;
    droppedIds: string[];
    policy: string;
    notes: string[];
    rounds: number;
    queries: string[];
    rewriteApplied: boolean;
    noHitSources: AdvisorToolName[];
    degradedSources: AdvisorToolName[];
    cache: AdvisorCacheTrace;
  };
};

export type RunAdvisorInput = {
  query: string;
  /** Per-surface instruction from the persisted advisor profile. It augments, never replaces, tool policy. */
  surfaceInstruction?: string;
  saveId?: string;
  state: GameState;
  memories: MemoryRecord[];
  memoryConfig: MemoryConfig;
  loreProfile?: LoreProfile;
  revision?: number;
  remoteQueryVector?: number[];
  gateway?: ModelGateway;
  config?: ApiConfig;
  /** Optional derived-data reader. It is intentionally limited to static SAN14 material. */
  knowledgeRag?: KnowledgeRagPort;
  signal?: AbortSignal;
};

type ToolPlan = {
  tools: AdvisorToolName[];
  cityName?: string;
  memoryQuery: string;
  knowledgeQuery: string;
  reason: string;
  ragPlan: AgenticRagPlan;
  simulationCommand?: AgentSimulationCommand;
};

const AgentState = Annotation.Root({
  plan: Annotation<ToolPlan>(),
  evidence: Annotation<AdvisorEvidence[]>({ reducer: (left, right) => [...left, ...right], default: () => [] }),
  answer: Annotation<string>(),
  steps: Annotation<AdvisorStep[]>({ reducer: (left, right) => [...left, ...right], default: () => [] }),
  mode: Annotation<'llm' | 'local'>(),
  model: Annotation<string | undefined>(),
  retrieval: Annotation<{ queries: string[]; rounds: number; rewriteApplied: boolean; noHitSources: AdvisorToolName[]; degradedSources: AdvisorToolName[] }>(),
  simulation: Annotation<AgentSimulationResult | undefined>(),
  context: Annotation<AdvisorContextTrace[]>({ reducer: (left, right) => [...left, ...right], default: () => [] }),
});

const TOOL_NAMES = new Set<AdvisorToolName>(['read_state', 'search_memory', 'search_worldbook', 'search_knowledge', 'inspect_city', 'simulate_command']);
const KNOWLEDGE_RAG_MIN_SCORE = 0.5;

function detectCity(query: string): string | undefined {
  return CITIES.find((city) => query.includes(city.名称))?.名称;
}

function detectSimulationCommand(query: string): AgentSimulationCommand | undefined {
  const text = query.replaceAll(' ', '');
  if (!/(模拟|预演|估算|看看.*代价|先算算|会消耗)/u.test(text)) return undefined;
  const cityName = detectCity(query);
  if (cityName) {
    const actionId = text.includes('开发') ? 'develop' : text.includes('征兵') ? 'conscript' : text.includes('视察') ? 'inspect' : text.includes('训练') ? 'train' : undefined;
    if (actionId) return { type: 'dev', actionId, cityName };
  }
  const actionId = text.includes('整编') ? 'reorganize' : text.includes('补给') ? 'resupply' : text.includes('训练') ? 'drill' : text.includes('出征准备') || text.includes('出征') ? 'prepare' : undefined;
  return actionId ? { type: 'military', actionId, armyName: text.includes('先锋营') ? '先锋营' : '本部' } : undefined;
}

export function buildLocalPlan(query: string): ToolPlan {
  const cityName = detectCity(query);
  const simulationCommand = detectSimulationCommand(query);
  const ragPlan = routeAgenticRag(query);
  const tools: AdvisorToolName[] = ['read_state'];
  if (ragPlan.targets.includes('turn-memory')) tools.push('search_memory');
  if (ragPlan.targets.includes('worldbook')) tools.push('search_worldbook');
  if (ragPlan.targets.includes('game-knowledge')) tools.push('search_knowledge');
  if (cityName) tools.push('inspect_city');
  if (simulationCommand) tools.push('simulate_command');
  return {
    tools,
    cityName,
    memoryQuery: ragPlan.query,
    knowledgeQuery: ragPlan.query,
    reason: ragPlan.reason,
    ragPlan,
    simulationCommand,
  };
}

function parsePlan(content: string, query: string): ToolPlan {
  const fallback = buildLocalPlan(query);
  try {
    const block = content.match(/\{[\s\S]*\}/u)?.[0];
    if (!block) return fallback;
    const parsed = JSON.parse(block) as Partial<ToolPlan>;
    const requested = Array.isArray(parsed.tools)
      ? parsed.tools.filter((name): name is AdvisorToolName => TOOL_NAMES.has(name as AdvisorToolName))
      : [];
    const tools = applyAdvisorToolPolicy({ requested, required: fallback.tools, hasSimulationCommand: Boolean(fallback.simulationCommand) }).allowed;
    const cityName = typeof parsed.cityName === 'string' && CITIES.some((city) => city.名称 === parsed.cityName)
      ? parsed.cityName
      : fallback.cityName;
    if (cityName && !tools.includes('inspect_city')) tools.push('inspect_city');
    return {
      tools: Array.from(new Set(tools)),
      cityName,
      memoryQuery: typeof parsed.memoryQuery === 'string' && parsed.memoryQuery.trim() ? parsed.memoryQuery.trim() : query.trim(),
      knowledgeQuery: typeof parsed.knowledgeQuery === 'string' && parsed.knowledgeQuery.trim() ? parsed.knowledgeQuery.trim() : fallback.knowledgeQuery,
      reason: typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim().slice(0, 120) : fallback.reason,
      ragPlan: fallback.ragPlan,
      simulationCommand: fallback.simulationCommand,
    };
  } catch {
    return fallback;
  }
}

function localAnswer(query: string, evidence: AdvisorEvidence[]): string {
  const state = evidence.find((item) => item.tool === 'read_state')?.content;
  const memory = evidence.find((item) => item.tool === 'search_memory')?.content;
  const worldbook = evidence.find((item) => item.tool === 'search_worldbook')?.content;
  const city = evidence.find((item) => item.tool === 'inspect_city')?.content;
  const simulation = evidence.find((item) => item.tool === 'simulate_command')?.content;
  const facts = [simulation, city, memory, worldbook].filter(Boolean).join('\n');
  return [
    `主公所问“${query.trim()}”，可先据当前军情处置。`,
    facts || state?.split('\n').slice(1, 7).join('\n') || '当前没有足够的可读军情。',
    '建议先确认目标与可承受成本，再从军务或内政面板执行；军师只提供分析，不会直接改动兵力、钱粮或存档。',
  ].join('\n\n');
}

export async function runAdvisorAgent(input: RunAdvisorInput): Promise<AdvisorResult> {
  const query = input.query.trim();
  if (!query) throw new Error('请输入要咨询的军情。');
  const localPlan = buildLocalPlan(query);
  const cacheEligibility = getAdvisorCacheEligibility(query, Boolean(localPlan.simulationCommand));
  const cacheKey = cacheEligibility.cacheable ? createAdvisorResultCacheKey({
    saveId: input.saveId,
    revision: input.revision ?? 0,
    query,
    memoryConfig: input.memoryConfig,
    loreProfile: input.loreProfile,
  }) : undefined;
  const cacheTrace: AdvisorCacheTrace = cacheKey
    ? { status: 'miss', reason: cacheEligibility.reason }
    : { status: 'bypassed', reason: cacheEligibility.cacheable ? '未传入稳定周目 ID，不缓存跨作用域结果。' : cacheEligibility.reason };
  const promptTrace = createAdvisorPromptTrace(input.revision ?? 0, cacheTrace.status);
  if (cacheKey) {
    const cachedEntry = advisorResultCache.get(cacheKey) as { value: AdvisorResult; ageMs: number } | undefined;
    if (cachedEntry) {
      cachedEntry.value.retrieval.cache = { status: 'hit', reason: '同一周目、revision、检索配置和问题的短期缓存命中。', ageMs: cachedEntry.ageMs };
      cachedEntry.value.promptTrace = createAdvisorPromptTrace(input.revision ?? 0, 'hit');
      return cachedEntry.value;
    }
  }
  const broker = createAdvisorContextBroker({
    state: input.state,
    memories: input.memories,
    memoryConfig: input.memoryConfig,
    loreProfile: input.loreProfile,
    revision: input.revision ?? 0,
    saveId: input.saveId,
    remoteQueryVector: input.remoteQueryVector,
  });

  const readStateTool = tool(async () => {
    const { projection, trace } = broker.readState();
    return JSON.stringify({ text: projection.text, paths: projection.includedPaths, tokens: projection.estimatedTokens, trace });
  }, {
    name: 'read_state',
    description: '读取当前周目的公开状态投影。实时状态是数值与归属的唯一事实源。',
    schema: z.object({}),
  });

  const searchMemoryTool = tool(async ({ query: memoryQuery }: { query: string }) => {
    const { hits, trace } = broker.searchMemory(memoryQuery);
    return JSON.stringify({ hits: hits.map((hit) => ({
      id: hit.record.id,
      turn: hit.record.turn,
      summary: hit.record.summary,
      score: Number(hit.score.toFixed(3)),
    })), trace });
  }, {
    name: 'search_memory',
    description: '按关键词、向量相似度和重要度检索当前周目的长期记忆。',
    schema: z.object({ query: z.string().min(1) }),
  });

  const searchWorldbookTool = tool(async ({ query: loreQuery }: { query: string }) => {
    const { selection, trace } = broker.searchWorldbook(loreQuery);
    const profile = input.loreProfile;
    const selected = profile
      ? selection.selectedIds.map((id) => profile.entries.find((entry) => entry.id === id)).filter(Boolean).map((entry) => ({ id: entry!.id, name: entry!.name, content: entry!.content }))
      : [];
    return JSON.stringify({ entries: selected, context: selection.context, source: trace.detail, trace });
  }, {
    name: 'search_worldbook',
    description: '检索当前已启用世界书的可编辑条目。世界书是设定证据，不是正式状态事实。',
    schema: z.object({ query: z.string().min(1) }),
  });

  const inspectCityTool = tool(async ({ cityName }: { cityName: string }) => {
    const base = CITIES.find((item) => item.名称 === cityName);
    const territory = input.state.属地[cityName];
    const owner = territory?.归属阵营 || base?.归属 || '';
    return JSON.stringify(base ? {
      name: base.名称, region: base.地区, province: base.州, owner: owner || '无主',
      current: input.state.主角.所在地域 === base.名称, owned: Boolean(territory),
      stats: territory ? { population: territory._人口, commerce: territory.商业值, development: territory.开发率, production: territory._总产量 } : undefined,
    } : null);
  }, {
    name: 'inspect_city',
    description: '查询城池的地区、归属和本势力已知经营数据。',
    schema: z.object({ cityName: z.string().min(1) }),
  });

  const simulateCommandTool = tool(async ({ command }: { command: AgentSimulationCommand }) => {
    return JSON.stringify(simulateAgentCommand({
      state: input.state,
      expectedRevision: input.revision ?? 0,
      currentRevision: input.revision ?? 0,
      command,
    }));
  }, {
    name: 'simulate_command',
    description: '只读预演内政或军务动作，返回资源变化和候选结果；不会提交正式状态。仅在玩家明确要求模拟、预演或估算时使用。',
    schema: z.object({
      command: z.object({
        type: z.enum(['dev', 'military']),
        actionId: z.string(),
        cityName: z.string().optional(),
        armyName: z.string().optional(),
      }),
    }),
  });

  const searchKnowledgeTool = tool(async ({ query: knowledgeQuery }: { query: string }) => {
    if (input.knowledgeRag) {
      try {
        const remote = await input.knowledgeRag.querySan14(knowledgeQuery, input.signal);
        if (remote.hits.some((hit) => hit.score >= KNOWLEDGE_RAG_MIN_SCORE)) {
          return JSON.stringify({
            source: `Chroma SAN14 静态资料 · 索引 ${remote.collectionRevision}`,
            retrieval: 'chroma',
            degraded: false,
            hits: remote.hits,
          });
        }
        // Chroma's top-k is not a relevance guarantee. Continue to the
        // deterministic entity index instead of presenting weak evidence.
        const fallbackReason = 'low-relevance';
        const cities = CITIES.filter((city) => knowledgeQuery.includes(city.名称)).slice(0, 5).map((city) => ({ name: city.名称, region: city.地区, province: city.州, pass: Boolean(city.是关隘) }));
        const officerData = await loadSan14OfficerData();
        const officers = officerData.officers.filter((officer) => knowledgeQuery.includes(officer.name)).slice(0, 5).map((officer) => ({ name: officer.name, stats: officer.stats, traits: officer.traits.slice(0, 5), tactics: officer.tactics.slice(0, 5), doctrine: officer.doctrine }));
        return JSON.stringify({ source: `SAN14 本地生成资料（Chroma ${fallbackReason}）`, retrieval: 'local', fallbackReason, cities, officers });
      } catch (error) {
        if (input.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
        // The static local dataset remains a valid read-only fallback when the
        // derived index or its network boundary is unavailable.
      }
    }
    const cities = CITIES
      .filter((city) => knowledgeQuery.includes(city.名称))
      .slice(0, 5)
      .map((city) => ({ name: city.名称, region: city.地区, province: city.州, pass: Boolean(city.是关隘) }));
    const officerData = await loadSan14OfficerData();
    const officers = officerData.officers
      .filter((officer) => knowledgeQuery.includes(officer.name))
      .slice(0, 5)
      .map((officer) => ({ name: officer.name, stats: officer.stats, traits: officer.traits.slice(0, 5), tactics: officer.tactics.slice(0, 5), doctrine: officer.doctrine }));
    return JSON.stringify({ source: input.knowledgeRag ? 'SAN14 本地生成资料（Chroma 降级）' : 'SAN14 本地生成资料', retrieval: 'local', degraded: Boolean(input.knowledgeRag), cities, officers });
  }, {
    name: 'search_knowledge',
    description: '检索三国志14人物、城池、地区与能力资料，只返回来源证据，不改变周目状态。',
    schema: z.object({ query: z.string().min(1) }),
  });

  const graph = new StateGraph(AgentState)
    .addNode('plan_node', async () => {
      if (!input.gateway || !input.config) {
        const plan = localPlan;
        recordAdvisorPromptAttempt(promptTrace, { stage: 'local-router', status: 'skipped' });
        return { plan, mode: 'local' as const, steps: [{ id: 'plan' as const, label: '规划检索', detail: plan.reason, status: 'completed' as const }] };
      }
      try {
        const planningMessages = [
          { role: 'system' as const, content: '你是三国策略游戏的只读军师路由器。只输出 JSON：{"tools":["read_state","search_memory","search_worldbook","search_knowledge","inspect_city"],"cityName":"可选城名","memoryQuery":"检索词","knowledgeQuery":"资料检索词","reason":"一句话"}。read_state 必选；历史承诺、既往事件才选 search_memory；世界设定、叙事边界才选 search_worldbook；人物、能力、规则、地理资料才选 search_knowledge；明确城池现状才选 inspect_city。不得虚构工具。' },
          { role: 'user' as const, content: query },
        ];
        const result = await input.gateway.generate({
          config: input.config,
          temperature: 0,
          maxOutputTokens: 500,
          responseFormat: 'json_object',
          signal: input.signal,
          messages: planningMessages,
        });
        recordAdvisorPromptAttempt(promptTrace, { stage: 'planning', status: 'completed', config: input.config, model: result.model, messages: planningMessages, output: result.content });
        const plan = parsePlan(result.content, query);
        return { plan, mode: 'llm' as const, model: result.model, steps: [{ id: 'plan' as const, label: '规划检索', detail: plan.reason, status: 'completed' as const }] };
      } catch (error) {
        if (input.signal?.aborted) {
          recordAdvisorPromptAttempt(promptTrace, { stage: 'planning', status: 'cancelled', config: input.config, failureCode: safeAdvisorFailureCode(error) });
          throw error;
        }
        recordAdvisorPromptAttempt(promptTrace, { stage: 'planning', status: 'fallback', config: input.config, failureCode: safeAdvisorFailureCode(error) });
        const plan = localPlan;
        return { plan, mode: 'local' as const, steps: [{ id: 'plan' as const, label: '规划检索', detail: '模型路由不可用，已切换本地策略。', status: 'completed' as const }] };
      }
    })
    .addNode('tools_node', async (state) => {
      const evidence: AdvisorEvidence[] = [];
      const steps: AdvisorStep[] = [];
      const context: AdvisorContextTrace[] = [];
      const queries = Array.from(new Set([state.plan.memoryQuery, state.plan.ragPlan.rewriteQuery].filter((value): value is string => Boolean(value?.trim())))).slice(0, state.plan.ragPlan.maxRounds);
      const noHitSources: AdvisorToolName[] = [];
      const degradedSources: AdvisorToolName[] = [];
      if (state.plan.tools.includes('read_state')) {
        const raw = JSON.parse(String(await readStateTool.invoke({}))) as { text: string; paths: string[]; trace: AdvisorContextTrace };
        context.push(raw.trace);
        evidence.push({ tool: 'read_state', ...makeAgentRetrievalItem({ id: 'state-projection', sourceKind: 'exact-state', title: '当前周目投影', content: raw.text, source: `${raw.paths.length} 个公开状态路径`, score: 1, reason: '实时状态是钱粮、兵力、时间和归属的唯一事实源' }) });
        steps.push({ id: 'read_state', label: '读取实时状态', detail: '只读取模型可见投影', status: 'completed' });
      }
      if (state.plan.tools.includes('search_memory')) {
        let raw: { hits: Array<{ id: string; turn: number; summary: string; score: number }>; trace: AdvisorContextTrace } | undefined;
        let failed = false;
        try {
          for (const retrievalQuery of queries) {
            raw = JSON.parse(String(await searchMemoryTool.invoke({ query: retrievalQuery }))) as { hits: Array<{ id: string; turn: number; summary: string; score: number }>; trace: AdvisorContextTrace };
            if (raw.hits.length) break;
          }
        } catch {
          failed = true;
        }
        if (failed) degradedSources.push('search_memory');
        else if (!raw?.hits.length) noHitSources.push('search_memory');
        if (raw?.trace) context.push(raw.trace);
        const memoryHits = raw?.hits ?? [];
        const content = memoryHits.length ? memoryHits.map((item) => `[回合${item.turn}｜${item.score.toFixed(2)}] ${item.summary}`).join('\n') : '没有达到当前阈值的历史记录。';
        evidence.push({
          tool: 'search_memory', ...makeAgentRetrievalItem({ id: 'turn-memory', sourceKind: 'turn-memory', title: failed ? '长期记忆暂时不可用' : memoryHits.length ? `召回 ${memoryHits.length} 条长期记忆` : '长期记忆未命中',
          content: failed ? '长期记忆检索源异常，已降级；本次回答不引用历史记忆。' : content, source: memoryHits.length ? memoryHits.map((item) => item.id).join('、') : '当前周目记忆库', score: memoryHits.length ? Math.max(...memoryHits.map((item) => item.score)) : 0, status: failed ? 'degraded' : undefined, reason: failed ? '记忆源失败，保留其他来源继续回答' : '历史证据仅用于连续性参考，与当前状态冲突时让位' }) });
        steps.push({ id: 'search_memory', label: '检索长期记忆', detail: memoryHits.length ? `命中 ${memoryHits.length} 条` : '无相关命中', status: 'completed' });
      }
      if (state.plan.tools.includes('search_worldbook')) {
        let raw: { entries: Array<{ id: string; name: string; content: string }>; context: string; source: string; trace: AdvisorContextTrace } | undefined;
        let failed = false;
        try {
          for (const retrievalQuery of queries) {
            raw = JSON.parse(String(await searchWorldbookTool.invoke({ query: retrievalQuery }))) as { entries: Array<{ id: string; name: string; content: string }>; context: string; source: string; trace: AdvisorContextTrace };
            if (raw.entries.length) break;
          }
        } catch {
          failed = true;
        }
        if (failed) degradedSources.push('search_worldbook');
        else if (!raw?.entries.length) noHitSources.push('search_worldbook');
        if (raw?.trace) context.push(raw.trace);
        const loreEntries = raw?.entries ?? [];
        const content = loreEntries.length ? loreEntries.map((entry) => `【${entry.name}】\n${entry.content}`).join('\n\n') : '当前检索词没有命中已启用世界书条目。';
        evidence.push({ tool: 'search_worldbook', ...makeAgentRetrievalItem({ id: 'worldbook', sourceKind: 'worldbook', title: failed ? '世界书暂时不可用' : loreEntries.length ? `世界书命中 ${loreEntries.length} 条` : '世界书未命中', content: failed ? '世界书检索源异常，已降级；本次回答不引用该来源。' : content, source: loreEntries.length ? loreEntries.map((entry) => entry.id).join('、') : raw?.source ?? '当前可编辑世界书视图', score: loreEntries.length ? 0.7 : 0, status: failed ? 'degraded' : undefined, reason: failed ? '世界书源失败，保留其他来源继续回答' : '可编辑设定证据，不是正式状态事实' }) });
        steps.push({ id: 'search_worldbook', label: '检索世界书', detail: loreEntries.length ? `命中 ${loreEntries.length} 条可编辑设定` : '无明确设定命中', status: 'completed' });
      }
      if (state.plan.tools.includes('search_knowledge')) {
        let raw: { source: string; retrieval: 'chroma' | 'local'; degraded?: boolean; fallbackReason?: 'low-relevance'; hits?: Array<{ chunkId: string; documentId: string; title?: string; content: string; score: number; vectorScore: number; keywordScore: number }>; cities?: Array<{ name: string; region: string; province: string; pass: boolean }>; officers?: Array<{ name: string; stats: unknown; traits: string[]; tactics: string[]; doctrine: string | number | null }> } = { source: 'SAN14 本地生成资料', retrieval: 'local', cities: [], officers: [] };
        let failed = false;
        try {
          for (const retrievalQuery of queries) {
            raw = JSON.parse(String(await searchKnowledgeTool.invoke({ query: retrievalQuery }))) as typeof raw;
            if (raw.hits?.length || raw.cities?.length || raw.officers?.length) break;
          }
        } catch {
          failed = true;
        }
        if (failed || raw.degraded) degradedSources.push('search_knowledge');
        // RAG returns a fixed top-k list even when every candidate is weak.
        // A low score is therefore treated as no evidence, not as permission
        // to let a tangential tactic enter a strategist's answer.
        const remoteHits = (raw.hits ?? []).filter((item) => item.score >= KNOWLEDGE_RAG_MIN_SCORE);
        const cities = raw.cities ?? [];
        const officers = raw.officers ?? [];
        if (!failed && !remoteHits.length && !cities.length && !officers.length) noHitSources.push('search_knowledge');
        const content = [
          remoteHits.length ? remoteHits.map((item) => `【${item.title ?? item.documentId}｜${item.score.toFixed(2)}】\n${item.content}`).join('\n\n') : '',
          officers.length ? `人物：${officers.map((item) => `${item.name}｜五维 ${JSON.stringify(item.stats)}｜个性 ${item.traits.join('、') || '无'}｜战法 ${item.tactics.join('、') || '无'}`).join('\n')}` : '',
          cities.length ? `地点：${cities.map((item) => `${item.name}｜${item.province}·${item.region}${item.pass ? '｜关隘' : ''}`).join('\n')}` : '',
        ].filter(Boolean).join('\n');
        const bestScore = remoteHits.length ? Math.max(...remoteHits.map((item) => item.score)) : content ? 0.65 : 0;
        evidence.push({ tool: 'search_knowledge', ...makeAgentRetrievalItem({ id: 'game-knowledge', sourceKind: 'game-knowledge', title: failed ? 'SAN14资料暂时不可用' : content ? 'SAN14 资料命中' : 'SAN14 资料未命中', content: failed ? 'SAN14 资料检索源异常，已降级；本次回答不引用该来源。' : content || '当前资料索引未找到明确条目。', source: raw.source, score: bestScore, status: failed || raw.degraded ? 'degraded' : undefined, reason: failed ? '知识库源失败，保留其他来源继续回答' : raw.retrieval === 'chroma' ? 'Chroma 只读检索 SAN14 静态资料，不覆盖当前周目状态' : raw.degraded ? 'Chroma 不可用，已使用本地 SAN14 静态资料回退；不覆盖当前周目状态' : '本地 SAN14 静态资料，用于解释人物、地点和规则，不覆盖当前周目状态' }) });
        steps.push({ id: 'search_knowledge', label: '检索游戏知识库', detail: content ? raw.retrieval === 'chroma' ? `Chroma 命中 ${remoteHits.length} 条静态资料` : raw.fallbackReason === 'low-relevance' ? 'Chroma 低相关，已命中本地精确资料' : '命中人物或地点资料（本地回退）' : '无明确资料命中', status: 'completed' });
      }
      if (state.plan.tools.includes('inspect_city') && state.plan.cityName) {
        const raw = JSON.parse(String(await inspectCityTool.invoke({ cityName: state.plan.cityName }))) as { name: string; region: string; province: string; owner: string; current: boolean; stats?: { population: number; commerce: number; development: number; production: number } } | null;
        const content = raw ? `${raw.province}·${raw.region}｜归属 ${raw.owner}${raw.current ? '｜主公当前所在' : ''}${raw.stats ? `｜人口 ${raw.stats.population}｜商业 ${raw.stats.commerce}｜开发 ${(raw.stats.development * 100).toFixed(0)}%` : '｜详细经营数据未知'}` : '城池资料库没有找到该名称。';
        evidence.push({ tool: 'inspect_city', ...makeAgentRetrievalItem({ id: `city-${state.plan.cityName}`, sourceKind: 'exact-state', title: raw ? `${raw.name}城情报` : `${state.plan.cityName}未收录`, content, source: '城池资料与当前周目归属合并视图', score: raw ? 0.95 : 0, reason: '城池现状优先采用当前周目归属与经营投影' }) });
        steps.push({ id: 'inspect_city', label: '核对城池情报', detail: state.plan.cityName, status: 'completed' });
      }
      if (state.plan.tools.includes('simulate_command') && state.plan.simulationCommand) {
        const simulation = JSON.parse(String(await simulateCommandTool.invoke({ command: state.plan.simulationCommand }))) as AgentSimulationResult;
        evidence.push({
          tool: 'simulate_command',
          ...makeAgentRetrievalItem({
            id: simulation.simulationId,
            sourceKind: 'exact-state',
            title: simulation.status === 'simulated' ? '动作预演结果' : '动作预演未通过',
            content: `${simulation.summary}\n资源变化：金 ${simulation.resourceDelta.gold >= 0 ? '+' : ''}${simulation.resourceDelta.gold}，石 ${simulation.resourceDelta.grain >= 0 ? '+' : ''}${simulation.resourceDelta.grain}，兵力 ${simulation.resourceDelta.troops >= 0 ? '+' : ''}${simulation.resourceDelta.troops}\n${simulation.errors.length ? `错误：${simulation.errors.join('、')}` : '当前没有规则错误。'}`,
            source: `revision ${simulation.expectedRevision}`,
            score: simulation.status === 'simulated' ? 1 : 0.8,
            reason: '预演只读取当前状态，正式写入仍需玩家确认与后续 Command 流程',
          }),
        });
        steps.push({ id: 'simulate_command', label: '预演动作成本', detail: simulation.status === 'simulated' ? '已生成等待确认的只读结果' : '动作被规则拒绝', status: 'completed' });
        const ranked = rankAgentRetrievalItems(evidence, 12_000);
        return {
          evidence: ranked.items,
          steps,
          simulation,
          context,
          retrieval: {
            queries,
            rounds: queries.length,
            rewriteApplied: queries.length > 1,
            noHitSources,
            degradedSources,
          },
        };
      }
      const ranked = rankAgentRetrievalItems(evidence, 12_000);
      return {
        evidence: ranked.items,
        steps,
        context,
        retrieval: {
          queries,
          rounds: queries.length,
          rewriteApplied: queries.length > 1,
          noHitSources,
          degradedSources,
        },
      };
    })
    .addNode('answer_node', async (state) => {
      if (!input.gateway || !input.config || state.mode === 'local') {
        return { answer: localAnswer(query, state.evidence), steps: [{ id: 'answer' as const, label: '形成建议', detail: '本地证据摘要', status: 'completed' as const }] };
      }
      try {
        const answerMessages = [
          { role: 'system' as const, content: `你是谨慎的三国军师。仅依据给出的工具证据回答，先给结论，再列依据与下一步。历史记忆若和当前状态冲突，以当前状态为准。不得声称已经执行行动，不展示思维链，不编造未提供的数值。控制在 450 字以内。${input.surfaceInstruction ? `\n\n【当前界面工作约束】\n${input.surfaceInstruction.slice(0, 12_000)}` : ''}` },
          { role: 'user' as const, content: `问题：${query}\n\n工具证据：\n${state.evidence.map((item) => `【${item.title}】\n${item.content}`).join('\n\n')}` },
        ];
        const result = await input.gateway.generate({
          config: input.config,
          temperature: 0.35,
          maxOutputTokens: 900,
          signal: input.signal,
          messages: answerMessages,
        });
        recordAdvisorPromptAttempt(promptTrace, { stage: 'answering', status: 'completed', config: input.config, model: result.model, messages: answerMessages, evidenceIds: state.evidence.map((item) => item.id), output: result.content });
        return { answer: result.content.trim(), model: result.model, steps: [{ id: 'answer' as const, label: '形成建议', detail: '基于工具证据生成', status: 'completed' as const }] };
      } catch (error) {
        if (input.signal?.aborted) {
          recordAdvisorPromptAttempt(promptTrace, { stage: 'answering', status: 'cancelled', config: input.config, evidenceIds: state.evidence.map((item) => item.id), failureCode: safeAdvisorFailureCode(error) });
          throw error;
        }
        recordAdvisorPromptAttempt(promptTrace, { stage: 'answering', status: 'fallback', config: input.config, evidenceIds: state.evidence.map((item) => item.id), failureCode: safeAdvisorFailureCode(error) });
        return { answer: localAnswer(query, state.evidence), mode: 'local' as const, steps: [{ id: 'answer' as const, label: '形成建议', detail: '模型回答失败，使用本地摘要', status: 'completed' as const }] };
      }
    })
    .addEdge(START, 'plan_node')
    .addEdge('plan_node', 'tools_node')
    .addEdge('tools_node', 'answer_node')
    .addEdge('answer_node', END)
    .compile();

  const result = await graph.invoke({ evidence: [], steps: [], context: [], mode: input.gateway && input.config ? 'llm' : 'local' });
  const retrieval = rankAgentRetrievalItems(result.evidence, 12_000);
  const finalResult: AdvisorResult = {
    contractVersion: AGENT_CONTRACT_VERSION,
    answer: result.answer,
    evidence: retrieval.items.map((item) => result.evidence.find((candidate) => candidate.id === item.id)!).filter(Boolean),
    steps: result.steps,
    mode: result.mode,
    model: result.model,
    ragPlan: result.plan.ragPlan,
    simulation: result.simulation,
    proposal: result.simulation ? createAgentProposal(result.simulation) : undefined,
    context: result.context,
    promptTrace,
    retrieval: {
      usedChars: retrieval.usedChars,
      budgetChars: retrieval.budgetChars,
      droppedIds: retrieval.droppedIds,
      policy: retrieval.policy,
      notes: retrieval.notes,
      rounds: result.retrieval.rounds,
      queries: result.retrieval.queries,
      rewriteApplied: result.retrieval.rewriteApplied,
      noHitSources: result.retrieval.noHitSources,
      degradedSources: result.retrieval.degradedSources,
      cache: cacheTrace,
    },
  };
  if (cacheKey && !finalResult.simulation && !finalResult.proposal) advisorResultCache.set(cacheKey, finalResult);
  return finalResult;
}
