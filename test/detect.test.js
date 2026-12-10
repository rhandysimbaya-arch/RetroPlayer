const assert = require('assert');
const { detectCore, prettyName } = require('../app/src/main/assets/app/detect.js');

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

// Tile titles: no extension, region/version tags moved out of the title.
assert.deepStrictEqual(prettyName('Super Mario Advance 2 - Super Mario World (USA, Australia).gba'),
  { title: 'Super Mario Advance 2 - Super Mario World', tags: 'USA, Australia' });
assert.deepStrictEqual(prettyName('Pokemon Red.gb'), { title: 'Pokemon Red', tags: '' });
assert.deepStrictEqual(prettyName('Game (Rev 1) (Europe).GBC'), { title: 'Game', tags: 'Rev 1, Europe' });
assert.deepStrictEqual(prettyName('mslug.zip'), { title: 'mslug', tags: '' });
assert.deepStrictEqual(prettyName('(USA).gba'), { title: '(USA)', tags: '' }); // never an empty title
console.log('prettyName: 5 cases passed');
