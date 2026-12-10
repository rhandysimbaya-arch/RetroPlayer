// On-screen controls per core, in EmulatorJS's VirtualGamepadSettings format.
// Landscape layout: rotating joystick on the left, big face buttons low on the right (sizes are in player.html's CSS).
// Offsets are relative to the left/right control containers, which player.html enlarges to 190px tall.
// shortcut: positions are tuned for a ~850x400 css-px landscape phone screen, upgrade if other sizes look off.

const stick = { type: 'zone', id: 'dpad', location: 'left', left: '50%', top: '50%', joystickInput: false, inputValues: [4, 5, 6, 7] };

const face = (id, text, input_value, left, top) =>
  ({ type: 'button', text, id, location: 'right', left, top, bold: true, fontSize: 38, input_value });

const menu = [
  { type: 'button', text: 'Select', id: 'select', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 },
  { type: 'button', text: 'Start', id: 'start', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 },
  { type: 'button', text: 'Fast', id: 'speed_fast', location: 'center', left: -35, top: 50, fontSize: 15, block: true, input_value: 27 },
  { type: 'button', text: 'Slow', id: 'speed_slow', location: 'center', left: 95, top: 50, fontSize: 15, block: true, input_value: 29 },
];

// A sits up and to the right, B down and to the left, like the thumb's natural arc.
const gb = [stick, face('a', 'A', 8, 124, 14), face('b', 'B', 0, 24, 84), ...menu];

const LAYOUTS = {
  gambatte: gb,
  mgba: [
    ...gb,
    { type: 'button', text: 'L', id: 'l', location: 'left', left: -11, top: -63, bold: true, block: true, input_value: 10 },
    { type: 'button', text: 'R', id: 'r', location: 'right', right: -11, top: -63, bold: true, block: true, input_value: 11 },
  ],
  // Neo Geo A, B, C, D = RetroPad B, A, Y, X. A/B on the bottom row, C/D above.
  fbneo: [stick, face('c', 'C', 1, 6, 4), face('d', 'D', 9, 128, 1), face('a', 'A', 0, 6, 106), face('b', 'B', 8, 128, 98), ...menu],
};

function layoutFor(core) {
  return LAYOUTS[core] || null;
}

if (typeof module !== 'undefined') module.exports = { layoutFor };
