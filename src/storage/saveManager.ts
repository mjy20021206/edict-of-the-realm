// saveManager.ts · 存档管理
// 学 chronicles saveManager：save/load/rollback/listSaves
// 存档结构 SaveSlot：{id, name, state, createdAt, updatedAt, revision}
// turnSnapshots：每回合开始前存 beforeState，回滚时用某回合的 beforeState 覆盖存档
//
// revision 机制：每次保存递增，用于并发写入冲突检测（C6 §16 拒绝迟到覆盖）

import type { GameState } from '../engine/state/schema';
import type { LlmMessage } from '../engine/llm/types';
import { dbGet, dbPut, dbPutIfRevision, dbGetAll, dbDelete, type StoreName } from './indexeddb';
import type { MemoryRecord } from '../engine/memory/memoryEngine';
import { prepareSaveForWrite, readSaveSlot, type SaveIntegrity } from './saveContract';
import { cancelMemoryRagIndexJob, deleteMemoryRagIndexJobsForSave, enqueueMemoryRagRemoval } from './memoryRagOutboxRepository';

export interface SaveSlot {
  id: string;
  name: string;
  state: GameState;
  history?: LlmMessage[];    // LLM 对话历史（读档恢复用；undefined=旧档无此字段）
  createdAt: number;
  updatedAt: number;
  revision: number;
  schemaVersion?: number;
  contentVersion?: string;
  integrity?: SaveIntegrity;
}

export interface TurnSnapshot {
  id: string;          // `${saveId}#${turn}`，保证唯一
  saveId: string;
  turn: number;
  beforeState: GameState; // 该回合"应用 patch 前"的状态
  createdAt: number;
}

const SAVES: StoreName = 'saves';
const SNAPSHOTS: StoreName = 'turnSnapshots';

// 生成 ID：前缀 + 随机串，避免碰撞
export function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${rand}`;
}

// expectedRevision: null=只允许新建；number=只允许覆盖该版本。不存在无条件覆盖入口。
export async function saveGame(slot: SaveSlot, expectedRevision: number | null): Promise<SaveSlot> {
  const stored = await prepareSaveForWrite({ ...slot, updatedAt: Date.now() });
  await dbPutIfRevision(SAVES, stored, expectedRevision);
  return stored;
}

// 读档
export async function loadGame(id: string): Promise<SaveSlot | undefined> {
  const raw = await dbGet<unknown>(SAVES, id);
  return raw === undefined ? undefined : readSaveSlot(raw);
}

// 列出所有存档（按更新时间倒序）
export async function listSaves(): Promise<SaveSlot[]> {
  const all = await dbGetAll<unknown>(SAVES);
  const inspected = await Promise.all(all.map(readSaveSlot));
  return inspected.sort((a, b) => b.updatedAt - a.updatedAt);
}

// 删档（连带删除该存档的回合快照）
export async function deleteSave(id: string): Promise<void> {
  await dbDelete(SAVES, id);
  const snaps = await dbGetAll<TurnSnapshot>(SNAPSHOTS);
  for (const s of snaps) {
    if (s.saveId === id) await dbDelete(SNAPSHOTS, s.id);
  }
  const memories = await dbGetAll<MemoryRecord>('memories');
  for (const memory of memories) {
    if (memory.saveId === id) {
      await enqueueMemoryRagRemoval(memory.saveId, memory.id);
      await cancelMemoryRagIndexJob(memory);
      await dbDelete('memories', memory.id);
    }
  }
  await dbDelete('meta', `memory:${id}`);
  await deleteMemoryRagIndexJobsForSave(id);
  await dbDelete('meta', `prompt:${id}`);
}

// 写回合快照（每回合开始前调）
export async function writeTurnSnapshot(snapshot: TurnSnapshot): Promise<void> {
  await dbPut(SNAPSHOTS, snapshot);
}

// 列出某存档的所有快照（按回合升序）
export async function listTurnSnapshots(saveId: string): Promise<TurnSnapshot[]> {
  const all = await dbGetAll<TurnSnapshot>(SNAPSHOTS);
  return all.filter((s) => s.saveId === saveId).sort((a, b) => a.turn - b.turn);
}

// 回滚到指定回合：用该回合 beforeState 覆盖存档，删除之后的快照
export async function rollbackToTurn(saveId: string, turn: number): Promise<SaveSlot> {
  const snaps = await listTurnSnapshots(saveId);
  const target = snaps.find((s) => s.turn === turn);
  if (!target) throw new Error(`找不到回合 ${turn} 的快照`);
  const save = await loadGame(saveId);
  if (!save) throw new Error(`找不到存档 ${saveId}`);
  const next = { ...save, state: target.beforeState, revision: save.revision + 1 };
  const stored = await saveGame(next, save.revision);
  // 删除该回合之后的快照（回滚后这些"未来"不再有效）
  for (const s of snaps) {
    if (s.turn > turn) await dbDelete(SNAPSHOTS, s.id);
  }
  return stored;
}
