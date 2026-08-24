import assert from 'node:assert/strict';
import { CITIES } from '@/content/cityData';
import {
  createSan14HexMap,
  getCityHexOffset,
  getSubLocationHexOffset,
  hexOffsetToMapPoint,
  HEX_GRID_COLUMNS,
  HEX_GRID_ROWS,
  HEX_SIZE,
  mapPointToHexOffset,
  resolveSan14TerrainAt,
  SAN14_TERRAIN,
  sanitizeHexLayoutOverrides,
  createSan14HexLayout,
  hexOffsetToWorld,
} from './san14HexMap';

const map = createSan14HexMap();
assert.equal(createSan14HexLayout().orientation.startAngle, 0, 'the base grid uses flat-top orientation');
const layout = createSan14HexLayout();
const evenColumnTop = hexOffsetToWorld(layout, { col: 10, row: 0 });
const evenColumnBottom = hexOffsetToWorld(layout, { col: 10, row: 1 });
const oddColumnTop = hexOffsetToWorld(layout, { col: 11, row: 0 });
assert.equal(evenColumnTop.x, evenColumnBottom.x, 'flat-top columns keep a vertical row axis');
assert.ok(Math.abs((oddColumnTop.x - evenColumnTop.x) - HEX_SIZE * 1.5) < 1e-9, 'adjacent columns use flat-top spacing');
assert.ok(Math.abs((oddColumnTop.z - evenColumnTop.z) - HEX_SIZE * Math.sqrt(3) * 0.5) < 1e-9, 'only adjacent odd columns are staggered');
assert.equal(map.width, HEX_GRID_COLUMNS);
assert.equal(map.height, HEX_GRID_ROWS);
assert.equal(map.cellCount, HEX_GRID_COLUMNS * HEX_GRID_ROWS);

for (const city of CITIES) {
  const offset = getCityHexOffset(city.名称);
  assert.ok(offset.col >= 0 && offset.col < HEX_GRID_COLUMNS, `${city.名称} column should be in bounds`);
  assert.ok(offset.row >= 0 && offset.row < HEX_GRID_ROWS, `${city.名称} row should be in bounds`);
  assert.notEqual(map.getTerrain(offset.col, offset.row), SAN14_TERRAIN.Ocean, `${city.名称} cannot start in the ocean`);
}

const original = { x: 52, y: 58 };
const roundTrip = hexOffsetToMapPoint(mapPointToHexOffset(original.x, original.y));
assert.ok(Math.abs(roundTrip.x - original.x) < 2);
assert.ok(Math.abs(roundTrip.y - original.y) < 2);
assert.equal(resolveSan14TerrainAt(10, 35), SAN14_TERRAIN.Desert);
assert.equal(resolveSan14TerrainAt(99, 42), SAN14_TERRAIN.Ocean);
assert.deepEqual(getSubLocationHexOffset('洛阳', '洛阳-sub-1', 0), getSubLocationHexOffset('洛阳', '洛阳-sub-1', 0));
assert.deepEqual(sanitizeHexLayoutOverrides({ 洛阳: { col: 25, row: 37 }, 未知城池: { col: 2, row: 2 }, 邺: { col: -1, row: 3 } }), { 洛阳: { col: 25, row: 37 } });
assert.deepEqual(sanitizeHexLayoutOverrides({ 洛阳: { col: 25.5, row: 37 } }), {});

console.log('san14HexMap tests passed');
