import { z } from 'zod';

import type { LlmMessage } from '@/engine/llm/types';
import { Schema, type GameState } from '@/engine/state/schema';

export const CURRENT_SAVE_SCHEMA_VERSION = 1;
export const CURRENT_CONTENT_VERSION = '2026.08.13';
export const CURRENT_EXPORT_FORMAT_VERSION = 1;

export type SaveIntegrity = {
  algorithm: 'SHA-256';
  digest: string;
};

export type SaveSlotData = {
  id: string;
  name: string;
  state: GameState;
  history?: LlmMessage[];
  createdAt: number;
  updatedAt: number;
  revision: number;
  schemaVersion?: number;
  contentVersion?: string;
  integrity?: SaveIntegrity;
};

export type CurrentSaveSlot = SaveSlotData & {
  schemaVersion: typeof CURRENT_SAVE_SCHEMA_VERSION;
  contentVersion: string;
  integrity: SaveIntegrity;
};

export type SaveInspection =
  | { status: 'valid' | 'migratable'; sourceSchemaVersion: number; slot: CurrentSaveSlot; warnings: string[] }
  | { status: 'invalid' | 'unsupported'; sourceSchemaVersion?: number; errors: string[] };

const envelopeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  state: z.unknown(),
  history: z.array(z.object({ role: z.enum(['system', 'user', 'assistant']), content: z.string() })).optional(),
  createdAt: z.number().finite().nonnegative(),
  updatedAt: z.number().finite().nonnegative(),
  revision: z.number().int().nonnegative(),
  schemaVersion: z.number().int().nonnegative().optional(),
  contentVersion: z.string().min(1).optional(),
  integrity: z.object({ algorithm: z.literal('SHA-256'), digest: z.string().regex(/^[a-f0-9]{64}$/u) }).optional(),
}).passthrough();

function normalizeForJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeForJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, child]) => child !== undefined)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, child]) => [key, normalizeForJson(child)]),
    );
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('存档包含非有限数值');
  return value;
}

export function canonicalizeSave(value: unknown): string {
  return JSON.stringify(normalizeForJson(value));
}

function digestPayload(slot: SaveSlotData): Omit<SaveSlotData, 'integrity'> {
  const { integrity: _integrity, ...payload } = slot;
  return payload;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function calculateSaveDigest(slot: SaveSlotData): Promise<string> {
  return sha256Hex(canonicalizeSave(digestPayload(slot)));
}

export async function prepareSaveForWrite(slot: SaveSlotData): Promise<CurrentSaveSlot> {
  const versioned: SaveSlotData & { schemaVersion: 1; contentVersion: string } = {
    ...structuredClone(slot),
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    contentVersion: slot.contentVersion ?? CURRENT_CONTENT_VERSION,
    integrity: undefined,
  };
  return {
    ...versioned,
    integrity: { algorithm: 'SHA-256', digest: await calculateSaveDigest(versioned) },
  };
}

export async function inspectSaveSlot(raw: unknown): Promise<SaveInspection> {
  const envelope = envelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return { status: 'invalid', errors: envelope.error.issues.map((issue) => `${issue.path.join('.') || 'save'}: ${issue.message}`) };
  }

  const sourceSchemaVersion = envelope.data.schemaVersion ?? 0;
  if (sourceSchemaVersion > CURRENT_SAVE_SCHEMA_VERSION) {
    return { status: 'unsupported', sourceSchemaVersion, errors: [`存档 Schema v${sourceSchemaVersion} 高于当前支持的 v${CURRENT_SAVE_SCHEMA_VERSION}`] };
  }

  const state = Schema.safeParse(envelope.data.state);
  if (!state.success) {
    return {
      status: 'invalid',
      sourceSchemaVersion,
      errors: state.error.issues.map((issue) => `state.${issue.path.join('.') || 'root'}: ${issue.message}`),
    };
  }

  if (sourceSchemaVersion === CURRENT_SAVE_SCHEMA_VERSION) {
    if (!envelope.data.integrity) {
      return { status: 'invalid', sourceSchemaVersion, errors: ['当前版本存档缺少 SHA-256 完整性摘要'] };
    }
    const actualDigest = await calculateSaveDigest(envelope.data as SaveSlotData);
    if (actualDigest !== envelope.data.integrity.digest) {
      return { status: 'invalid', sourceSchemaVersion, errors: ['存档 SHA-256 完整性校验失败'] };
    }
  }

  const prepared = await prepareSaveForWrite({
    ...envelope.data,
    state: state.data,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    contentVersion: envelope.data.contentVersion ?? CURRENT_CONTENT_VERSION,
  });
  const migrated = sourceSchemaVersion < CURRENT_SAVE_SCHEMA_VERSION;
  return {
    status: migrated ? 'migratable' : 'valid',
    sourceSchemaVersion,
    slot: prepared,
    warnings: migrated ? [`旧档 Schema v${sourceSchemaVersion} 已在内存预演为 v${CURRENT_SAVE_SCHEMA_VERSION}，未写回原档`] : [],
  };
}

export class SaveContractError extends Error {
  readonly inspection: Exclude<SaveInspection, { status: 'valid' | 'migratable' }>;

  constructor(inspection: Exclude<SaveInspection, { status: 'valid' | 'migratable' }>) {
    super(inspection.errors.join('；'));
    this.name = 'SaveContractError';
    this.inspection = inspection;
  }
}

export async function readSaveSlot(raw: unknown): Promise<CurrentSaveSlot> {
  const inspection = await inspectSaveSlot(raw);
  if ('slot' in inspection) return inspection.slot;
  throw new SaveContractError(inspection);
}
