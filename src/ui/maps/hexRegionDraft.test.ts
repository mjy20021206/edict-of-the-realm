import assert from 'node:assert/strict';
import {
  createHexRegionDraftFile,
  hexCellKey,
  sanitizeHexRegionDraft,
} from './hexRegionDraft';

const regions = sanitizeHexRegionDraft({
  version: 1,
  regions: [
    { id: '中原', name: ' 中原样板区 ', cells: [{ col: 1, row: 2 }, { col: 1, row: 2 }, { col: -1, row: 2 }] },
    { id: '中原', name: '', cells: [{ col: 4, row: 5 }] },
    { id: '空区', name: '不应出现', cells: [] },
  ],
});

assert.deepEqual(regions, [
  { id: '中原', name: '中原样板区', cells: [{ col: 1, row: 2 }] },
  { id: '中原-2', name: '未命名区域 2', cells: [{ col: 4, row: 5 }] },
]);
assert.equal(hexCellKey({ col: 1, row: 2 }), 'C1/R2');
assert.deepEqual(createHexRegionDraftFile(regions).grid, { columns: 112, rows: 152 });

console.log('hexRegionDraft tests passed');
