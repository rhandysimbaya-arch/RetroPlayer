const assert = require('assert');
const { layoutFor } = require('../app/src/main/assets/app/layouts.js');

const byId = (layout, id) => layout.find((c) => c.id === id);
const inputs = (layout) => Object.fromEntries(layout.filter((c) => c.type === 'button').map((c) => [c.id, c.input_value]));

assert.strictEqual(layoutFor('nope'), null);

for (const core of ['gambatte', 'mgba', 'fbneo']) {
  const layout = layoutFor(core);
  assert.ok(Array.isArray(layout), core);

  // The movement control is the rotating joystick zone, never the cross-shaped dpad.
  assert.strictEqual(layout.filter((c) => c.type === 'dpad').length, 0, core + ' has a dpad');
  const zones = layout.filter((c) => c.type === 'zone');
  assert.strictEqual(zones.length, 1, core + ' needs exactly one joystick');
  assert.deepStrictEqual(zones[0].inputValues, [4, 5, 6, 7]);
  assert.strictEqual(zones[0].joystickInput, false);

  // EmulatorJS rejects the whole layout (and falls back to its default) if a button is malformed.
  const ids = layout.map((c) => c.id);
  assert.strictEqual(new Set(ids).size, ids.length, core + ' has duplicate ids');
  for (const c of layout.filter((c) => c.type === 'button')) {
    assert.ok(['left', 'right', 'center', 'top'].includes(c.location), c.id);
    assert.ok(Number.isInteger(c.input_value), c.id);
  }
  for (const id of ['start', 'select', 'speed_fast', 'speed_slow']) assert.ok(byId(layout, id), core + ' missing ' + id);
}

// RetroPad ids: B=0, A=8, Y=1, X=9, L=10, R=11, select=2, start=3.
assert.deepStrictEqual(
  { a: inputs(layoutFor('mgba')).a, b: inputs(layoutFor('mgba')).b, l: inputs(layoutFor('mgba')).l, r: inputs(layoutFor('mgba')).r },
  { a: 8, b: 0, l: 10, r: 11 });
assert.deepStrictEqual({ a: inputs(layoutFor('gambatte')).a, b: inputs(layoutFor('gambatte')).b }, { a: 8, b: 0 });
assert.strictEqual(byId(layoutFor('gambatte'), 'l'), undefined);

// Neo Geo A/B/C/D map to RetroPad B, A, Y, X.
const neo = inputs(layoutFor('fbneo'));
assert.deepStrictEqual({ a: neo.a, b: neo.b, c: neo.c, d: neo.d }, { a: 0, b: 8, c: 1, d: 9 });

console.log('layouts: all checks passed');
