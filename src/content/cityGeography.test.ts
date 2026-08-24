import assert from 'node:assert/strict';
import { CITIES } from './cityData';
import { CITY_SUBLOCATIONS, getCitySubLocations, getGeographyCityNames } from './cityGeography';

const mainCities = CITIES.filter((city) => !city.是关隘);
assert.equal(mainCities.length, 46);
assert.deepEqual(new Set(getGeographyCityNames()), new Set(mainCities.map((city) => city.名称)));

for (const city of mainCities) {
  const children = getCitySubLocations(city.名称);
  assert.ok(children.length > 0, `${city.名称} should have subordinate locations`);
  assert.ok(children.every((location) => location.parentCity === city.名称));
  assert.ok(children.every((location) => location.name !== city.名称));
}

const primaryNames = new Set(CITIES.map((city) => city.名称));
for (const children of Object.values(CITY_SUBLOCATIONS)) {
  assert.ok(children.every((location) => !primaryNames.has(location.name)));
}

assert.ok(getCitySubLocations('邺').some((location) => location.name === '鄗'));
assert.ok(getCitySubLocations('长安').some((location) => location.name === '陈仓'));
assert.ok(getCitySubLocations('建宁').some((location) => location.name === '朱提'));
assert.ok(getCitySubLocations('云南').some((location) => location.name === '滇池'));
assert.ok(!getCitySubLocations('长安').some((location) => location.name === '潼关'));

console.log('cityGeography tests passed');
