const assert = require('assert');
const { detectCore } = require('../app/src/main/assets/app/detect.js');

const cases = [
  ['Pokemon Red.gb', 'gambatte'],
  ['Pokemon Gold.GBC', 'gambatte'],
  ['Pokemon Emerald.gba', 'mgba'],
  ['mslug.zip', 'fbneo'],
  ['MSLUG3.ZIP', 'fbneo'],
  ['archive.tar.gz', null],
  ['readme.txt', null],
  ['noextension', null],
  ['', null],
];

for (const [name, expected] of cases) {
  assert.strictEqual(detectCore(name), expected, `detectCore(${JSON.stringify(name)})`);
}
console.log(`detect: ${cases.length} cases passed`);
