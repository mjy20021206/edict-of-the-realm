import type { LlmMessage } from '../llm/types';

export type LoreContentMode = 'safe' | 'adult' | 'all';
export type LoreInjectionTarget = 'all' | 'narrative' | 'writeback';
export type LoreEntryKind = 'world_rules' | 'character' | 'location' | 'topic' | 'system' | 'custom';
export type LoreTraceStatus = 'selected' | 'disabled' | 'not-matched' | 'filtered' | 'budget-dropped';

export interface LoreEntry {
  id: string;
  name: string;
  enabled: boolean;
  constant: boolean;
  keywords: string[];
  /** Keyword matching strategy for non-constant entries. */
  logic?: 'any' | 'all';
  content: string;
  priority: number;
  /** 参考内容包的分类字段；不参与正文注入。 */
  kind?: LoreEntryKind;
  /** 内容模式门控：adult 条目不会在 safe 模式进入 Prompt。 */
  contentMode?: LoreContentMode;
  /** Prompt 链路门控；默认 all 保持旧数据行为。 */
  injectionTarget?: LoreInjectionTarget;
  /** 剧本路由：条目只在该剧本的周目中参与选择（用于 [剧本]/[名录] 类条目按剧本注入）。 */
  scenarioId?: string;
  /** 来源只用于编辑器、导出和诊断，不会发送给模型。 */
  source?: 'built-in' | 'imported' | 'user';
  safetyNotes?: string[];
  /** 原始世界书来源信息；独立运行时不执行 sourceContent。 */
  sourceFile?: string;
  sourceContent?: string;
  sourceMetadata?: { position?: string; depth?: number; insertionOrder?: number; selective?: boolean };
}

export interface LoreTraceItem {
  entryId: string;
  entryName: string;
  status: LoreTraceStatus;
  matchedKeywords: string[];
  estimatedChars: number;
  reason: string;
}

export interface LoreSelection {
  context: string;
  selectedIds: string[];
  usedChars: number;
  trace: LoreTraceItem[];
}

export interface SelectLoreParams {
  entries: LoreEntry[];
  history: LlmMessage[];
  playerInput: string;
  maxChars: number;
  contentMode?: LoreContentMode;
  target?: LoreInjectionTarget;
  /** 当前周目剧本 ID；条目带 scenarioId 且不匹配时被过滤。 */
  scenarioId?: string;
  /** 关键词扫描深度：只扫最近 N 条消息（默认 10）；旧提及过期，不再触发。 */
  scanDepth?: number;
}

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('zh-CN');

// 关键词扫描深度：只扫描最近 N 条消息 + 本次输入（对齐 ST Scan Depth 语义）。
// 旧提及会过期，避免"提过一次就永久注入"；人物持续在场的事实由状态层（人际/部下）承载，不靠 prompt。
export const DEFAULT_SCAN_DEPTH = 10;

function scanText(history: LlmMessage[], playerInput: string, scanDepth: number): string {
  return normalize([...history.slice(-scanDepth).map((message) => message.content), playerInput].join('\n'));
}

// 轻量独立运行时：完整条目选择，绝不把规则截成半段。
export function selectLore({ entries, history, playerInput, maxChars, contentMode = 'safe', target = 'all', scenarioId, scanDepth }: SelectLoreParams): LoreSelection {
  const haystack = scanText(history, playerInput, scanDepth ?? DEFAULT_SCAN_DEPTH);
  const budget = Math.max(0, Math.floor(maxChars));
  const candidates: Array<{ entry: LoreEntry; matchedKeywords: string[]; cost: number }> = [];
  const traceById = new Map<string, LoreTraceItem>();

  for (const entry of entries) {
    const content = entry.content.trim();
    const keywords = entry.keywords.map((keyword) => keyword.trim()).filter(Boolean);
    const matchedKeywords = keywords.filter((keyword) => haystack.includes(normalize(keyword)));
    const matches = entry.logic === 'all'
      ? keywords.length > 0 && matchedKeywords.length === keywords.length
      : matchedKeywords.length > 0;
    const cost = content.length;

    const entryMode = entry.contentMode ?? 'all';
    const modeAllowed = contentMode === 'adult'
      ? true
      : entryMode !== 'adult';
    const targetAllowed = (entry.injectionTarget ?? 'all') === 'all'
      || (entry.injectionTarget ?? 'all') === target;
    const scenarioAllowed = !entry.scenarioId || (scenarioId !== undefined && entry.scenarioId === scenarioId);

    if (!entry.enabled || !content) {
      traceById.set(entry.id, {
        entryId: entry.id, entryName: entry.name, status: 'disabled', matchedKeywords,
        estimatedChars: cost, reason: !entry.enabled ? '条目已禁用' : '条目正文为空',
      });
      continue;
    }
    if (!modeAllowed || !targetAllowed || !scenarioAllowed) {
      traceById.set(entry.id, {
        entryId: entry.id,
        entryName: entry.name,
        status: 'filtered',
        matchedKeywords,
        estimatedChars: cost,
        reason: !modeAllowed
          ? `内容模式 ${contentMode} 不允许 ${entryMode} 条目`
          : !targetAllowed
            ? `注入目标 ${target} 与条目目标 ${entry.injectionTarget ?? 'all'} 不匹配`
            : `条目限定剧本 ${entry.scenarioId}，当前剧本 ${scenarioId ?? '未提供'}`,
      });
      continue;
    }
    if (!entry.constant && !matches) {
      traceById.set(entry.id, {
        entryId: entry.id, entryName: entry.name, status: 'not-matched', matchedKeywords: [],
        estimatedChars: cost, reason: keywords.length === 0 ? '条件条目未配置关键词' : '扫描范围内未命中关键词',
      });
      continue;
    }
    candidates.push({ entry, matchedKeywords, cost });
  }

  candidates.sort((left, right) =>
    Number(right.entry.constant) - Number(left.entry.constant)
    || right.entry.priority - left.entry.priority
    || left.entry.id.localeCompare(right.entry.id),
  );

  const selected: LoreEntry[] = [];
  let usedChars = 0;
  for (const candidate of candidates) {
    const separatorCost = selected.length === 0 ? 0 : 2;
    if (usedChars + separatorCost + candidate.cost > budget) {
      traceById.set(candidate.entry.id, {
        entryId: candidate.entry.id, entryName: candidate.entry.name, status: 'budget-dropped',
        matchedKeywords: candidate.matchedKeywords, estimatedChars: candidate.cost,
        reason: `剩余预算 ${Math.max(0, budget - usedChars)} 字符，不足以保留完整条目`,
      });
      continue;
    }
    selected.push(candidate.entry);
    usedChars += separatorCost + candidate.cost;
    traceById.set(candidate.entry.id, {
      entryId: candidate.entry.id, entryName: candidate.entry.name, status: 'selected',
      matchedKeywords: candidate.matchedKeywords, estimatedChars: candidate.cost,
      reason: candidate.entry.constant ? '常驻条目' : `命中：${candidate.matchedKeywords.join('、')}`,
    });
  }

  return {
    context: selected.map((entry) => entry.content.trim()).join('\n\n'),
    selectedIds: selected.map((entry) => entry.id),
    usedChars,
    trace: entries.map((entry) => traceById.get(entry.id)!).filter(Boolean),
  };
}

export function compileLoreContext(selection: LoreSelection): string {
  return selection.context ? `【世界书命中】\n${selection.context}` : '';
}
