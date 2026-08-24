// indexeddb.ts · IndexedDB 封装
// 学 chronicles IndexedDbStore：库名+store+事务模型
// 5 个 store：
//   saves: 存档（keyPath='id'），完整 GameState + 元数据
//   turnSnapshots: 每回合 beforeState 快照（keyPath='id'），回滚用
//   apiConfigs: 模型配置（keyPath='id'），用户在设置页配的各 provider
//   meta: 全局元数据（keyPath='key'），如当前存档ID/任务路由/useWriteback toggle
//   memories: 周目长期记忆与向量（keyPath='id'）
//
// 教学点：IndexedDB 是浏览器内置的 NoSQL 数据库，比 localStorage 大（GB级）、支持对象、异步。
// keyPath 相当于主键，put 时按它去重。

const DB_NAME = 'sgk_rpg_v1';
const DB_VERSION = 3;

export type StoreName = 'saves' | 'turnSnapshots' | 'apiConfigs' | 'meta' | 'memories' | 'commits';

let dbPromise: Promise<IDBDatabase> | null = null;

// 打开/升级数据库（单例，多次调用复用同一个连接）
function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持 IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    // onupgradeneeded 只在首次打开或版本号升级时触发，负责建表
    req.onupgradeneeded = () => {
      const db = req.result;
      // meta 用 'key' 做主键，其余用 'id'
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('turnSnapshots')) db.createObjectStore('turnSnapshots', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('apiConfigs')) db.createObjectStore('apiConfigs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('memories')) db.createObjectStore('memories', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('commits')) {
        const commits = db.createObjectStore('commits', { keyPath: 'id' });
        commits.createIndex('by-save', 'saveId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

// 按 key 取一条
export async function dbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

// 写一条（put = insert or update，按 keyPath 去重）
export async function dbPut<T>(store: StoreName, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value as unknown as Record<string, unknown>);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export class DbRevisionConflictError extends Error {
  constructor(expected: number | null, actual: number | undefined) {
    super(`存档版本冲突：期望 ${expected ?? '不存在'}，实际 ${actual ?? '不存在'}`);
    this.name = 'DbRevisionConflictError';
  }
}

// 在同一个 IndexedDB readwrite transaction 内比较 revision 并写入，防止多标签页迟到覆盖。
export async function dbPutIfRevision<T extends { id: string; revision: number }>(
  store: StoreName,
  value: T,
  expectedRevision: number | null,
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const objectStore = tx.objectStore(store);
    const request = objectStore.get(value.id);
    let rejected = false;

    request.onsuccess = () => {
      const current = request.result as T | undefined;
      const actualRevision = current?.revision;
      const matches = expectedRevision === null ? current === undefined : actualRevision === expectedRevision;
      if (!matches) {
        rejected = true;
        reject(new DbRevisionConflictError(expectedRevision, actualRevision));
        tx.abort();
        return;
      }
      objectStore.put(value);
    };
    request.onerror = () => {
      rejected = true;
      reject(request.error);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => { if (!rejected) reject(tx.error); };
    tx.onabort = () => { if (!rejected) reject(tx.error ?? new Error('IndexedDB 事务已中止')); };
  });
}

export class DbCommandConflictError extends Error {
  constructor(commandId: string) {
    super(`命令协议冲突：${commandId} 已使用但内容不同`);
    this.name = 'DbCommandConflictError';
  }
}

export type AtomicCommitRecord = {
  id: string;
  commandId: string;
  fingerprint: string;
  saveId: string;
  baseRevision: number;
  resultRevision: number;
};

// 同一事务完成 commandId 幂等检查、revision CAS、主档与正式事实写入。
export async function dbCommitSave<TSlot extends { id: string; revision: number }, TCommit extends AtomicCommitRecord>(
  slot: TSlot,
  commit: TCommit,
): Promise<{ status: 'committed' | 'replayed'; commit: TCommit }> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['saves', 'commits'], 'readwrite');
    const saves = tx.objectStore('saves');
    const commits = tx.objectStore('commits');
    let outcome: { status: 'committed' | 'replayed'; commit: TCommit } | undefined;
    let rejected = false;
    const fail = (error: unknown) => {
      if (rejected) return;
      rejected = true;
      reject(error);
      tx.abort();
    };

    const commitRequest = commits.get(commit.id);
    commitRequest.onerror = () => fail(commitRequest.error);
    commitRequest.onsuccess = () => {
      const existing = commitRequest.result as TCommit | undefined;
      if (existing) {
        if (existing.fingerprint !== commit.fingerprint) {
          fail(new DbCommandConflictError(commit.commandId));
          return;
        }
        outcome = { status: 'replayed', commit: existing };
        return;
      }

      const saveRequest = saves.get(slot.id);
      saveRequest.onerror = () => fail(saveRequest.error);
      saveRequest.onsuccess = () => {
        const current = saveRequest.result as TSlot | undefined;
        if (current?.revision !== commit.baseRevision) {
          fail(new DbRevisionConflictError(commit.baseRevision, current?.revision));
          return;
        }
        saves.put(slot);
        commits.put(commit);
        outcome = { status: 'committed', commit };
      };
    };
    tx.oncomplete = () => {
      if (outcome) resolve(outcome);
      else reject(new Error('提交事务完成但缺少结果'));
    };
    tx.onerror = () => { if (!rejected) reject(tx.error); };
    tx.onabort = () => { if (!rejected) reject(tx.error ?? new Error('提交事务已中止')); };
  });
}

// 取全部
export async function dbGetAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

// 按 key 删一条
export async function dbDelete(store: StoreName, key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
