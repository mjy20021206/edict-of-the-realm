import assert from 'node:assert/strict';
import { CITIES } from '@/content/cityData';
import { getCitySubLocations } from '@/content/cityGeography';
import { buildStrategicRoutes, isLandAtMapPoint, mapToWorld, positionSubLocations, terrainHeightAt } from './worldTerrain';

for (const city of CITIES) {
  assert.equal(isLandAtMapPoint(city.x, city.y), true, `${city.名称} should be inside the terrain outline`);
  assert.ok(terrainHeightAt(city.x, city.y) > 0);
}

const luoyang = CITIES.find((city) => city.名称 === '洛阳')!;
const first = positionSubLocations(luoyang, getCitySubLocations('洛阳'));
const second = positionSubLocations(luoyang, getCitySubLocations('洛阳'));
assert.deepEqual(first, second);
assert.ok(first.every((location) => isLandAtMapPoint(location.x, location.y)));
assert.equal(mapToWorld(50, 42.5, 0)[0], 0);
assert.equal(mapToWorld(50, 42.5, 0)[2], 0);
assert.ok(buildStrategicRoutes(CITIES).length >= 40);

console.log('worldTerrain tests passed');
