/// <reference types="node" />

import { createInitialState } from '@/engine/state/initialState';
import { createLegacySaveV0 } from './__fixtures__/legacySaveV0';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  calculateSaveDigest,
  canonicalizeSave,
  inspectSaveSlot,
  prepareSaveForWrite,
  readSaveSlot,
  SaveContractError,
  type SaveSlotData,
} from './saveContract';

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.error(`FAIL ${name}`); }
}

const canonicalA = canonicalizeSave({ z: 1, nested: { b: 2, a: 1 }, a: 0 });
const canonicalB = canonicalizeSave({ a: 0, nested: { a: 1, b: 2 }, z: 1 });
check('规范化序列化不受对象键顺序影响', canonicalA === canonicalB);
check('规范化键顺序不依赖系统语言环境', canonicalizeSave({ 中: 4, ä: 3, a: 2, Z: 1 }) === '{"Z":1,"a":2,"ä":3,"中":4}');

const legacy = createLegacySaveV0();
const legacyBefore = JSON.stringify(legacy);
const preview = await inspectSaveSlot(legacy);
check('无版本旧档识别为可迁移', preview.status === 'migratable' && preview.sourceSchemaVersion === 0);
check('迁移预演不修改输入', JSON.stringify(legacy) === legacyBefore);
check('迁移预演补齐版本和摘要', preview.status === 'migratable'
  && preview.slot.schemaVersion === CURRENT_SAVE_SCHEMA_VERSION
  && preview.slot.integrity.digest.length === 64);

const base: SaveSlotData = {
  id: 'save-current', name: '当前档', state: createInitialState(), history: [],
  createdAt: 10, updatedAt: 20, revision: 2,
};
const current = await prepareSaveForWrite(base);
const valid = await inspectSaveSlot(current);
check('当前版本存档通过完整性校验', valid.status === 'valid');
check('摘要可重复计算', current.integrity.digest === await calculateSaveDigest(current));

const tampered = structuredClone(current);
tampered.name = '被篡改的名称';
const tamperedResult = await inspectSaveSlot(tampered);
check('内容变化触发 SHA-256 失败', tamperedResult.status === 'invalid' && tamperedResult.errors.some((error) => error.includes('SHA-256')));

const future = { ...current, schemaVersion: CURRENT_SAVE_SCHEMA_VERSION + 1 };
const futureResult = await inspectSaveSlot(future);
check('未来 Schema 只读拒绝', futureResult.status === 'unsupported');

const invalid = { ...structuredClone(legacy as Record<string, unknown>), state: { 基础信息: { 年份: '错误类型' } } };
const invalidResult = await inspectSaveSlot(invalid);
check('非法 GameState 不进入正式状态', invalidResult.status === 'invalid');

let typedError = false;
try { await readSaveSlot(tampered); }
catch (error) { typedError = error instanceof SaveContractError && error.inspection.status === 'invalid'; }
check('读取失败提供可诊断错误类型', typedError);

console.log(`\n${passed} pass, ${failed} fail`);
if (failed > 0) process.exitCode = 1;
