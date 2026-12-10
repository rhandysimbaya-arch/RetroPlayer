const assert = require('assert');
const L = require('../app/src/main/assets/app/layouts.js');

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

// Cores map to systems; unknown cores are not playable.
assert.deepStrictEqual(['gambatte', 'mgba', 'fbneo'].map(L.systemOf), ['gb', 'gba', 'neogeo']);
assert.strictEqual(L.systemOf('nope'), null);

const idsOf = (system) => L.controlDefs(system).map((c) => c.id);
const valueOf = (system, id) => L.controlDefs(system).find((c) => c.id === id).value;

for (const system of ['gb', 'gba', 'neogeo']) {
  const layout = L.defaultLayout(system);
  assert.strictEqual(layout.stickKind, 'joystick', system);
  const ids = idsOf(system);
  assert.strictEqual(new Set(ids).size, ids.length, system + ' duplicate ids');
  for (const id of ['select', 'start', 'fast', 'slow']) assert.ok(ids.includes(id), system + ' missing ' + id);
  for (const [id, c] of Object.entries({ stick: layout.stick, ...layout.controls })) {
    assert.ok(c.x >= 0 && c.x <= 1 && c.y >= 0 && c.y <= 1, `${system}.${id} position`);
    assert.ok(c.size >= L.MIN_SIZE && c.size <= L.MAX_SIZE, `${system}.${id} size`);
  }
  assert.deepStrictEqual(Object.keys(layout.controls).sort(), ids.slice().sort(), system + ' layout/def mismatch');
  // The stick is the biggest thing on screen and the face buttons are modest.
  assert.ok(layout.stick.size >= 140, system + ' stick too small');
}
assert.ok(L.defaultLayout('gb').controls.a.size <= 72 && L.defaultLayout('gba').controls.b.size <= 72);
assert.ok(L.defaultLayout('neogeo').controls.c.size <= 64);

// RetroPad ids: B=0, A=8, Y=1, X=9, L=10, R=11, select=2, start=3, fast=27, slow=29.
assert.deepStrictEqual(['a', 'b', 'l', 'r'].map((i) => valueOf('gba', i)), [8, 0, 10, 11]);
assert.deepStrictEqual(['a', 'b'].map((i) => valueOf('gb', i)), [8, 0]);
assert.ok(!idsOf('gb').includes('l'));
assert.deepStrictEqual(['a', 'b', 'c', 'd'].map((i) => valueOf('neogeo', i)), [0, 8, 1, 9]); // Neo Geo A,B,C,D
assert.deepStrictEqual(['select', 'start', 'fast', 'slow'].map((i) => valueOf('gba', i)), [2, 3, 27, 29]);

// Saving, loading, resetting: each system keeps its own layout.
const store = memoryStorage();
assert.deepStrictEqual(L.loadLayout('gba', store), L.defaultLayout('gba'));
const mine = L.defaultLayout('gba');
mine.stickKind = 'cross';
mine.controls.a = { x: 0.5, y: 0.25, size: 90 };
L.saveLayout('gba', mine, store);
assert.deepStrictEqual(L.loadLayout('gba', store), mine);
assert.deepStrictEqual(L.loadLayout('gb', store), L.defaultLayout('gb'));
L.resetLayout('gba', store);
assert.deepStrictEqual(L.loadLayout('gba', store), L.defaultLayout('gba'));

// Bad saved data never breaks the player: junk is clamped or replaced by defaults.
store.setItem(L.storageKey('gb'), '{not json');
assert.deepStrictEqual(L.loadLayout('gb', store), L.defaultLayout('gb'));
store.setItem(L.storageKey('gb'), JSON.stringify({ stickKind: 'wheel', stick: { x: 5, y: -2, size: 9999 }, controls: { a: { x: 'no', y: 0.4, size: 1 }, zzz: { x: 0, y: 0, size: 50 } } }));
const fixed = L.loadLayout('gb', store);
assert.strictEqual(fixed.stickKind, 'joystick');
assert.deepStrictEqual(fixed.stick, { x: 1, y: 0, size: L.MAX_SIZE });
assert.deepStrictEqual(fixed.controls.a, { x: L.defaultLayout('gb').controls.a.x, y: 0.4, size: L.MIN_SIZE });
assert.strictEqual(fixed.controls.zzz, undefined);

console.log('layouts: all checks passed');
