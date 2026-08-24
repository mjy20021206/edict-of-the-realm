import type { LoreContentMode, LoreEntry, LoreEntryKind, LoreInjectionTarget } from '../engine/lore/loreRuntime';
import { dbGet, dbPut } from './indexeddb';
import { IMPORTED_WORLD_BOOK } from '../content/generated/worldbook';

export const LORE_PROFILE_VERSION = 1;
export const GLOBAL_LORE_KEY = 'lore:global';

export interface LoreBook {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  exportable: boolean;
  builtIn: boolean;
  entries: LoreEntry[];
}

export interface LoreProfile {
  version: typeof LORE_PROFILE_VERSION;
  enabled: boolean;
  maxContextChars: number;
  /** Canonical nested representation. `entries` is kept as a runtime compatibility projection. */
  worldbooks: LoreBook[];
  activeWorldbookId: string;
  entries: LoreEntry[];
  contentMode: LoreContentMode;
  updatedAt: number;
}

type LoreRecord = { key: string; value: unknown };

const DEFAULT_ENTRIES: LoreEntry[] = [
  {
    id: 'sgk-world-boundary', name: '汉末世界边界', enabled: true, constant: true, logic: 'any', keywords: [], priority: 1000,
    kind: 'world_rules', contentMode: 'all', injectionTarget: 'all', source: 'built-in',
    content: '时代限定为东汉末年至三国归晋。人物的言行、制度、地理与物资应符合当时条件；未知处宁可留白，不引入现代制度和知识。',
  },
  {
    id: 'sgk-yellow-turban', name: '黄巾之乱', enabled: true, constant: false,
    kind: 'topic', contentMode: 'all', injectionTarget: 'narrative', source: 'built-in',
    keywords: ['黄巾', '太平道', '张角', '张宝', '张梁'], logic: 'any', priority: 300,
    content: '中平元年黄巾起事，太平道以张角为首，张宝、张梁分领其众。朝廷命各地募兵守备，地方豪强与州郡由此扩张武力。',
  },
  {
    id: 'sgk-luoyang', name: '洛阳与朝廷', enabled: true, constant: false,
    kind: 'location', contentMode: 'all', injectionTarget: 'narrative', source: 'built-in',
    keywords: ['洛阳', '雒阳', '朝廷', '何进', '十常侍'], logic: 'any', priority: 200,
    content: '洛阳为汉廷中枢。外戚何进与宦官集团矛盾深重，朝令、征辟与军权都受宫廷博弈影响；地方人物不应无故知晓宫中密议。',
  },
];

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function normalizeEntry(input: unknown, index: number): LoreEntry | null {
  const value = object(input);
  const sourceMetadataValue = object(value.sourceMetadata);
  const id = typeof value.id === 'string' && value.id.trim() ? value.id.trim() : `lore-${index + 1}`;
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : `未命名条目 ${index + 1}`;
  const content = typeof value.content === 'string' ? value.content.trim().slice(0, 12000) : '';
  if (!content) return null;
  return {
    id, name, content,
    enabled: value.enabled !== false,
    constant: value.constant === true,
    logic: value.logic === 'all' ? 'all' : 'any',
    keywords: Array.isArray(value.keywords)
      ? [...new Set(value.keywords.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))].slice(0, 40)
      : [],
    priority: typeof value.priority === 'number' && Number.isFinite(value.priority)
      ? Math.max(-10000, Math.min(10000, Math.round(value.priority))) : 100,
    kind: (['world_rules', 'character', 'location', 'topic', 'system', 'custom'] as LoreEntryKind[]).includes(value.kind as LoreEntryKind)
      ? value.kind as LoreEntryKind : 'custom',
    contentMode: value.contentMode === 'safe' || value.contentMode === 'adult' || value.contentMode === 'all'
      ? value.contentMode as LoreContentMode : 'all',
    injectionTarget: value.injectionTarget === 'narrative' || value.injectionTarget === 'writeback' || value.injectionTarget === 'all'
      ? value.injectionTarget as LoreInjectionTarget : 'all',
    scenarioId: typeof value.scenarioId === 'string' && value.scenarioId.trim() ? value.scenarioId.trim().slice(0, 32) : undefined,
    source: value.source === 'built-in' || value.source === 'imported' || value.source === 'user'
      ? value.source : 'user',
    safetyNotes: Array.isArray(value.safetyNotes)
      ? [...new Set(value.safetyNotes.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))].slice(0, 12)
      : [],
    sourceFile: typeof value.sourceFile === 'string' ? value.sourceFile.trim().slice(0, 260) : undefined,
    sourceContent: typeof value.sourceContent === 'string' ? value.sourceContent.slice(0, 16000) : undefined,
    sourceMetadata: value.sourceMetadata && typeof value.sourceMetadata === 'object'
      ? {
        position: typeof sourceMetadataValue.position === 'string' ? sourceMetadataValue.position : undefined,
        depth: typeof sourceMetadataValue.depth === 'number' ? sourceMetadataValue.depth : undefined,
        insertionOrder: typeof sourceMetadataValue.insertionOrder === 'number' ? sourceMetadataValue.insertionOrder : undefined,
        selective: typeof sourceMetadataValue.selective === 'boolean' ? sourceMetadataValue.selective : undefined,
      }
      : undefined,
  };
}

function cloneEntries(entries: LoreEntry[]): LoreEntry[] {
  return entries.map((entry) => ({ ...entry, keywords: [...entry.keywords] }));
}

function normalizeBook(input: unknown, index: number): LoreBook | null {
  const value = object(input);
  const id = typeof value.id === 'string' && value.id.trim() ? value.id.trim() : `worldbook-${index + 1}`;
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : `未命名世界书 ${index + 1}`;
  const rawEntries = Array.isArray(value.entries) ? value.entries : [];
  const entries = rawEntries.map(normalizeEntry).filter((entry): entry is LoreEntry => entry !== null).slice(0, 500);
  return {
    id,
    name,
    description: typeof value.description === 'string' ? value.description.trim().slice(0, 500) : '',
    enabled: value.enabled !== false,
    exportable: value.exportable !== false,
    builtIn: value.builtIn === true,
    entries,
  };
}

export function defaultLoreProfile(): LoreProfile {
  const importedBook: LoreBook = {
    ...IMPORTED_WORLD_BOOK,
    entries: cloneEntries(IMPORTED_WORLD_BOOK.entries),
  };
  // 旧的三条最小规则作为独立兼容书保留，避免已有调用方依赖固定 ID；源世界书是新的正式基本盘。
  const fallbackBook: LoreBook = {
    id: 'sgk-default-worldbook',
    name: '三国令兼容规则',
    description: '独立端运行时的最小兼容规则，源世界书已作为正式基本盘导入。',
    enabled: true,
    exportable: true,
    builtIn: true,
    entries: cloneEntries(DEFAULT_ENTRIES),
  };
  const worldbooks: LoreBook[] = [importedBook, fallbackBook];
  const entries = worldbooks.flatMap((book) => book.entries).filter((entry) => entry.enabled).slice(0, 500);
  return { version: 1, enabled: true, maxContextChars: 12000, worldbooks, activeWorldbookId: importedBook.id, entries, contentMode: 'safe', updatedAt: 0 };
}

export function normalizeLoreProfile(input: unknown): LoreProfile {
  const fallback = defaultLoreProfile();
  const value = object(input);
  const legacyEntries = Array.isArray(value.entries)
    ? value.entries.map(normalizeEntry).filter((entry): entry is LoreEntry => entry !== null).slice(0, 500)
    : fallback.entries;
  const rawBooks = Array.isArray(value.worldbooks) ? value.worldbooks : [];
  const normalizedBooks = rawBooks.map(normalizeBook).filter((book): book is LoreBook => book !== null).slice(0, 100);
  const worldbooks = normalizedBooks.length > 0
    ? normalizedBooks
    : [{ ...fallback.worldbooks[0], entries: cloneEntries(legacyEntries), builtIn: true }];
  const activeWorldbookId = typeof value.activeWorldbookId === 'string' && worldbooks.some((book) => book.id === value.activeWorldbookId)
    ? value.activeWorldbookId
    : worldbooks[0].id;
  const entries = worldbooks.filter((book) => book.enabled).flatMap((book) => cloneEntries(book.entries)).slice(0, 500);
  return {
    version: LORE_PROFILE_VERSION,
    enabled: value.enabled !== false,
    maxContextChars: typeof value.maxContextChars === 'number' && Number.isFinite(value.maxContextChars)
      ? Math.max(500, Math.min(24000, Math.round(value.maxContextChars))) : fallback.maxContextChars,
    worldbooks,
    activeWorldbookId,
    entries,
    contentMode: value.contentMode === 'adult' || value.contentMode === 'all' ? value.contentMode : 'safe',
    updatedAt: typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? Math.max(0, value.updatedAt) : 0,
  };
}

function attachImportedWorldbook(profile: LoreProfile): LoreProfile {
  if (profile.worldbooks.some((book) => book.id === IMPORTED_WORLD_BOOK.id)) return profile;
  const importedBook: LoreBook = { ...IMPORTED_WORLD_BOOK, entries: cloneEntries(IMPORTED_WORLD_BOOK.entries) };
  const worldbooks = [...profile.worldbooks, importedBook];
  return {
    ...profile,
    worldbooks,
    entries: worldbooks.filter((book) => book.enabled).flatMap((book) => cloneEntries(book.entries)).slice(0, 500),
  };
}

export async function loadLoreProfile(): Promise<LoreProfile> {
  const record = await dbGet<LoreRecord>('meta', GLOBAL_LORE_KEY);
  return record ? attachImportedWorldbook(normalizeLoreProfile(record.value)) : defaultLoreProfile();
}

export async function saveLoreProfile(profile: LoreProfile): Promise<LoreProfile> {
  const normalized = normalizeLoreProfile({ ...profile, updatedAt: Date.now() });
  await dbPut('meta', { key: GLOBAL_LORE_KEY, value: normalized });
  return normalized;
}

export function exportLoreProfile(profile: LoreProfile): string {
  return JSON.stringify(normalizeLoreProfile(profile), null, 2);
}
