import assert from 'node:assert/strict';
import { clampOrbPlacement, DEFAULT_ORB_PLACEMENT, parseOrbPlacement, settleOrbPlacement } from './advisorOrbState';

assert.deepEqual(clampOrbPlacement({ x: -1, y: 2, docked: false }), { x: 0.06, y: 0.94, docked: false });
assert.deepEqual(settleOrbPlacement({ x: 0.31, y: 0.8, docked: false }), { x: 0.06, y: 0.8, docked: true });
assert.deepEqual(settleOrbPlacement({ x: 0.7, y: 0.2, docked: false }), { x: 0.94, y: 0.2, docked: true });
assert.deepEqual(parseOrbPlacement('{bad'), DEFAULT_ORB_PLACEMENT);
assert.deepEqual(parseOrbPlacement('{"x":0.4,"y":0.7,"docked":false}'), { x: 0.4, y: 0.7, docked: false });
assert.deepEqual(parseOrbPlacement('{"x":3,"y":-2,"docked":true}'), { x: 0.94, y: 0.06, docked: true });

console.log('advisorOrbState: 6 passed');

