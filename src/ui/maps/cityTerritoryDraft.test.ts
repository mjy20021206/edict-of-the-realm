import assert from 'node:assert/strict';
import { CITIES } from '@/content/cityData';
import {
  cityTerritoryCells,
  cityTerritoryUnitId,
  createEmptyCityTerritoryDraft,
  getTerritoryUnits,
  passTerritoryUnitId,
  sanitizeCityTerritoryDraft,
  subLocationTerritoryUnitId,
} from './cityTerritoryDraft';

const empty = createEmptyCityTerritoryDraft();
const units = getTerritoryUnits();
assert.equal(units.filter((unit) => unit.kind === 'city').length, CITIES.filter((city) => !city.是关隘).length);
assert.ok(units.some((unit) => unit.id === cityTerritoryUnitId('洛阳') && unit.kind === 'city'));
assert.ok(units.some((unit) => unit.id === subLocationTerritoryUnitId('洛阳', '洛阳-sub-1')));
assert.ok(units.some((unit) => unit.id === passTerritoryUnitId('虎牢关') && unit.cityName === '洛阳'));
assert.equal(Object.keys(empty.units).length, units.length);

const draft = sanitizeCityTerritoryDraft({
  units: {
    [cityTerritoryUnitId('洛阳')]: [{ col: 10, row: 11 }, { col: 10, row: 11 }],
    [subLocationTerritoryUnitId('洛阳', '洛阳-sub-1')]: [{ col: 10, row: 11 }, { col: 12, row: 13 }],
    [passTerritoryUnitId('虎牢关')]: [{ col: 14, row: 15 }],
    unknown: [{ col: 1, row: 1 }],
  },
});
assert.deepEqual(draft.units[cityTerritoryUnitId('洛阳')], [{ col: 10, row: 11 }]);
assert.deepEqual(draft.units[subLocationTerritoryUnitId('洛阳', '洛阳-sub-1')], [{ col: 12, row: 13 }]);
assert.deepEqual(cityTerritoryCells(draft, '洛阳'), [{ col: 10, row: 11 }, { col: 12, row: 13 }, { col: 14, row: 15 }]);

console.log('cityTerritoryDraft tests passed');
