import { HEX_GRID_COLUMNS, HEX_GRID_ROWS, type HexOffset } from './san14HexMap';

export const HEX_REGION_DRAFT_STORAGE_KEY = 'sgk-rpg.san14-hex-region-draft.v1';
export const HEX_REGION_DRAFT_VERSION = 1 as const;

export type HexRegionDraft = {
  id: string;
  name: string;
  cells: HexOffset[];
};

export type HexRegionDraftFile = {
  version: typeof HEX_REGION_DRAFT_VERSION;
  grid: { columns: number; rows: number };
  regions: HexRegionDraft[];
};

export function hexCellKey(cell: HexOffset): string {
  return `C${cell.col}/R${cell.row}`;
}

export function createHexRegionDraftFile(regions: readonly HexRegionDraft[]): HexRegionDraftFile {
  return {
    version: HEX_REGION_DRAFT_VERSION,
    grid: { columns: HEX_GRID_COLUMNS, rows: HEX_GRID_ROWS },
    regions: sanitizeHexRegionDraft(regions),
  };
}

export function sanitizeHexRegionDraft(value: unknown): HexRegionDraft[] {
  const rawRegions = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { regions?: unknown }).regions)
      ? (value as { regions: unknown[] }).regions
      : [];

  const usedIds = new Set<string>();
  return rawRegions.flatMap((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
    const candidate = raw as { id?: unknown; name?: unknown; cells?: unknown };
    const cells = sanitizeCells(candidate.cells);
    if (cells.length === 0) return [];
    const baseId = typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id.trim().slice(0, 80) : `region-${index + 1}`;
    const id = uniqueId(baseId, usedIds);
    const name = typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim().slice(0, 40) : `未命名区域 ${index + 1}`;
    usedIds.add(id);
    return [{ id, name, cells }];
  });
}

function sanitizeCells(value: unknown): HexOffset[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const cells: HexOffset[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const candidate = raw as { col?: unknown; row?: unknown };
    if (!Number.isInteger(candidate.col) || !Number.isInteger(candidate.row)) continue;
    const col = candidate.col as number;
    const row = candidate.row as number;
    if (col < 0 || col >= HEX_GRID_COLUMNS || row < 0 || row >= HEX_GRID_ROWS) continue;
    const key = `${col}:${row}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cells.push({ col, row });
  }
  return cells;
}

function uniqueId(baseId: string, usedIds: Set<string>): string {
  if (!usedIds.has(baseId)) return baseId;
  let suffix = 2;
  while (usedIds.has(`${baseId}-${suffix}`)) suffix += 1;
  return `${baseId}-${suffix}`;
}
