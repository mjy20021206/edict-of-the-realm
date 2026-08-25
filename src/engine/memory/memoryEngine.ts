export interface MemoryRecord {
  id: string;
  saveId: string;
  turn: number;
  createdAt: number;
  summary: string;
  sourceText: string;
  tags: string[];
  importance: number;
  embedding: number[];
  embeddingModel: 'local-feature-v1' | string;
  /** Revision of the committed fact that produced this derived record. */
  sourceRevision?: number;
  sourceFactId?: string;
}

export interface MemoryConfig {
  enabled: boolean;
  autoSummarize: boolean;
  vectorSearch: boolean;
  topK: number;
  minScore: number;
  maxContextChars: number;
}

export interface RetrievalHit {
  record: MemoryRecord;
  score: number;
  keywordScore: number;
  vectorScore: number;
  recencyScore: number;
}

export const DEFAULT_MEMORY_CONFIG: MemoryConfig = {
  enabled: true,
  autoSummarize: true,
  vectorSearch: true,
  topK: 4,
  minScore: 0.08,
  maxContextChars: 1400,
};

const VECTOR_SIZE = 128;

function tokens(text: string): string[] {
  const normalized = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const chars = Array.from(normalized);
  const result = [...chars];
  for (let index = 0; index < chars.length - 1; index += 1) result.push(chars[index] + chars[index + 1]);
  return result;
}

function hashToken(token: string): number {
  let hash = 2166136261;
  for (const char of token) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function embedLocal(text: string): number[] {
  const vector = Array<number>(VECTOR_SIZE).fill(0);
  for (const token of tokens(text)) vector[hashToken(token) % VECTOR_SIZE] += 1;
  const norm = Math.hypot(...vector) || 1;
  return vector.map((value) => Number((value / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0, aNorm = 0, bNorm = 0;
  for (let index = 0; index < length; index += 1) {
    dot += a[index] * b[index];
    aNorm += a[index] ** 2;
    bNorm += b[index] ** 2;
  }
  return aNorm && bNorm ? dot / Math.sqrt(aNorm * bNorm) : 0;
}

function normalizeVectorScore(score: number, model: string): number {
  if (model === 'local-feature-v1') return score;
  // BGE-M3 中文短文本的余弦基线较高，将 0.82 以下视作无语义增益。
  return Math.max(0, Math.min(1, (score - 0.82) / 0.18));
}

export function summarizeTurn(playerInput: string, narrative: string, maxChars = 260): string {
  const clean = narrative.replace(/\s+/g, ' ').trim();
  const sentences = clean.split(/(?<=[。！？!?])/u).filter(Boolean);
  // 摘要策略（runtime-memory-context-and-history §3）：优先保留决定、关系变化与关键结果，
  // 而非叙事开头的铺垫。按决策信号词给句子计分取前二（保持原文顺序）；无信号时回退前两句。
  const DECISION_SIGNALS = /死亡|阵亡|斩|擒|俘|结盟|背叛|攻占|失守|任命|册封|完成|失败|成婚|登基|称帝|托孤|约定|盟|归降|叛|大胜|大败|夺|弃城|撤退|密谈|来使|赠|封/gu;
  const ranked = sentences
    .map((sentence, index) => ({ index, sentence, weight: (sentence.match(DECISION_SIGNALS) ?? []).length }))
    .sort((left, right) => right.weight - left.weight || left.index - right.index)
    .filter((item) => item.weight > 0)
    .slice(0, 2)
    .sort((left, right) => left.index - right.index);
  const picked = ranked.length ? ranked.map((item) => item.sentence) : sentences.slice(0, 2);
  const selected = picked.join('').slice(0, maxChars);
  return `玩家：${playerInput.trim().slice(0, 80)}；结果：${selected || '本轮未形成有效叙事。'}`;
}

export function createMemoryRecord(input: {
  id: string; saveId: string; turn: number; playerInput: string; narrative: string; createdAt?: number;
  embedding?: number[]; embeddingModel?: string;
  sourceRevision?: number; sourceFactId?: string;
}): MemoryRecord {
  const summary = summarizeTurn(input.playerInput, input.narrative);
  const tags = Array.from(new Set(tokens(`${input.playerInput}${input.narrative}`).filter((token) => token.length === 2))).slice(0, 12);
  const importance = /死亡|结盟|背叛|攻占|失守|任命|完成|失败|成婚|登基/u.test(summary) ? 0.9 : 0.55;
  return {
    id: input.id, saveId: input.saveId, turn: input.turn, createdAt: input.createdAt ?? Date.now(),
    summary, sourceText: `${input.playerInput}\n${input.narrative}`.slice(0, 2200), tags, importance,
    embedding: input.embedding ?? embedLocal(summary), embeddingModel: input.embeddingModel ?? 'local-feature-v1',
    sourceRevision: input.sourceRevision,
    sourceFactId: input.sourceFactId,
  };
}

export function retrieveMemories(records: MemoryRecord[], query: string, config: MemoryConfig, remoteQueryVector?: number[]): RetrievalHit[] {
  if (!config.enabled || !query.trim()) return [];
  const queryTokens = new Set(tokens(query));
  const localQueryVector = embedLocal(query);
  // 检索维度（runtime-memory-context-and-history §4）：相关性为主，时间新近度作小幅加权。
  // 新近度按候选集内最大回合归一，权重 0.1--只破平衡，不压倒强相关。
  const latestTurn = records.reduce((max, record) => Math.max(max, record.turn), 0);
  return records.map((record) => {
    const recordTokens = new Set(tokens(`${record.summary}${record.tags.join('')}`));
    const overlap = [...queryTokens].filter((token) => recordTokens.has(token)).length;
    const keywordScore = queryTokens.size ? overlap / queryTokens.size : 0;
    const queryVector = record.embeddingModel === 'local-feature-v1' ? localQueryVector : remoteQueryVector;
    const vectorScore = config.vectorSearch && queryVector?.length === record.embedding.length
      ? normalizeVectorScore(cosineSimilarity(queryVector, record.embedding), record.embeddingModel)
      : 0;
    const recencyScore = latestTurn > 0 ? record.turn / latestTurn : 1;
    const score = keywordScore * 0.4 + vectorScore * 0.4 + record.importance * 0.1 + recencyScore * 0.1;
    return { record, score, keywordScore, vectorScore, recencyScore };
  }).filter((hit) => hit.score >= config.minScore)
    .sort((a, b) => b.score - a.score || b.record.createdAt - a.record.createdAt)
    .slice(0, config.topK);
}

export function compileMemoryContext(hits: RetrievalHit[], maxChars: number): string {
  if (!hits.length) return '';
  const lines = ['【召回的长期记忆】', '以下内容仅作历史一致性参考；若与当前状态冲突，以当前状态为准。'];
  // 呈现按回合升序：检索按相关度挑选，呈现按因果时序排列，避免事件链前后颠倒。
  for (const hit of [...hits].sort((a, b) => a.record.turn - b.record.turn)) {
    const line = `- [回合${hit.record.turn}｜相关度${hit.score.toFixed(2)}] ${hit.record.summary}`;
    if ([...lines, line].join('\n').length > maxChars) break;
    lines.push(line);
  }
  return lines.length > 2 ? lines.join('\n') : '';
}
