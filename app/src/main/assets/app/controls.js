// Draws the touch controls from a saved layout (app/layouts.js).
// Play mode sends presses to the core. Edit mode lets the user drag, resize and switch the stick type.
// shortcut: a finger that slides from one button onto another does not press the second one, upgrade if A/B rolling is wanted.
const Controls = (() => {
  const DIRS = { up: 4, down: 5, left: 6, right: 7 };
  const TAN_22_5 = Math.tan(Math.PI / 8);

  // opts: { edit, send(value, on), onSelect(id), onChange() }
  function mount(root, system, layout, opts = {}) {
    const edit = !!opts.edit;
    const send = opts.send || (() => {});
    const onChange = opts.onChange || (() => {});
    const els = {};
    const held = new Set(); // inputs currently pressed, so they can all be released at once
    let selected = null;

    root.replaceChildren();
    root.classList.add('rp-controls');
    root.classList.toggle('edit', edit);

    const press = (value, on) => {
      if (on === held.has(value)) return;
      if (on) held.add(value); else held.delete(value);
      send(value, on);
    };

    const place = (id) => {
      const el = els[id];
      const c = id === 'stick' ? layout.stick : layout.controls[id];
      el.style.left = c.x * 100 + '%';
      el.style.top = c.y * 100 + '%';
      el.style.width = c.size + 'px';
      el.style.height = (el.classList.contains('pill') ? c.size * 0.55 : c.size) + 'px';
      el.style.fontSize = c.size * (el.classList.contains('pill') ? 0.26 : 0.42) + 'px';
    };

    const make = (id, className, text) => {
      const el = document.createElement('div');
      el.className = 'rp-ctl ' + className;
      el.dataset.id = id;
      if (text) el.textContent = text;
      root.append(el);
      els[id] = el;
      return el;
    };

    // Stick (joystick or cross). Eight directions from the touch position relative to the centre.
    const stick = make('stick', 'rp-stick');
    const arms = {};
    const buildStick = () => {
      stick.replaceChildren();
      stick.classList.toggle('cross', layout.stickKind === 'cross');
      if (layout.stickKind === 'cross') {
        for (const name of ['up', 'down', 'left', 'right', 'mid']) {
          arms[name] = document.createElement('div');
          arms[name].className = 'rp-arm ' + name;
          stick.append(arms[name]);
        }
      } else {
        arms.thumb = document.createElement('div');
        arms.thumb.className = 'rp-thumb';
        stick.append(arms.thumb);
      }
    };
    const setDirs = (next) => {
      for (const d of Object.keys(DIRS)) {
        press(DIRS[d], next[d]);
        if (arms[d]) arms[d].classList.toggle('on', next[d]);
      }
    };
    const readStick = (e) => {
      const r = stick.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const radius = r.width / 2;
      const deadZone = radius * (layout.stickKind === 'cross' ? 0.2 : 0.28);
      const far = Math.hypot(dx, dy) > deadZone;
      const ax = Math.abs(dx), ay = Math.abs(dy);
      setDirs({
        up: far && dy < 0 && ay > ax * TAN_22_5,
        down: far && dy > 0 && ay > ax * TAN_22_5,
        left: far && dx < 0 && ax > ay * TAN_22_5,
        right: far && dx > 0 && ax > ay * TAN_22_5,
      });
      if (arms.thumb) {
        const reach = radius * 0.55, len = Math.hypot(dx, dy), k = len > reach ? reach / len : 1;
        arms.thumb.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
      }
    };
    const releaseStick = () => {
      setDirs({ up: false, down: false, left: false, right: false });
      if (arms.thumb) arms.thumb.style.transform = '';
    };
    buildStick();

    if (!edit) {
      stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); readStick(e); });
      stick.addEventListener('pointermove', (e) => { if (stick.hasPointerCapture(e.pointerId)) readStick(e); });
      for (const type of ['pointerup', 'pointercancel']) stick.addEventListener(type, releaseStick);
    }

    // Buttons.
    for (const def of Layouts.controlDefs(system)) {
      const el = make(def.id, 'rp-btn ' + (def.shape === 'pill' ? 'pill' : 'round'), def.label);
      if (edit) continue;
      const release = () => { el.classList.remove('down'); press(def.value, false); };
      el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); el.classList.add('down'); press(def.value, true); });
      for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, release);
    }

    const select = (id) => {
      selected = id;
      for (const key of Object.keys(els)) els[key].classList.toggle('sel', key === id);
      if (opts.onSelect) opts.onSelect(id);
    };

    // Edit mode: drag any control; the position is stored as a fraction of the screen.
    if (edit) {
      for (const id of Object.keys(els)) {
        const el = els[id];
        let grab = null;
        el.addEventListener('pointerdown', (e) => {
          const r = el.getBoundingClientRect();
          grab = { dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
          el.setPointerCapture(e.pointerId);
          select(id);
        });
        el.addEventListener('pointermove', (e) => {
          if (!grab) return;
          const c = id === 'stick' ? layout.stick : layout.controls[id];
          const box = root.getBoundingClientRect();
          c.x = Math.min(1, Math.max(0, (e.clientX - grab.dx - box.left) / box.width));
          c.y = Math.min(1, Math.max(0, (e.clientY - grab.dy - box.top) / box.height));
          place(id);
        });
        const drop = () => { if (grab) { grab = null; onChange(); } };
        el.addEventListener('pointerup', drop);
        el.addEventListener('pointercancel', drop);
      }
    }

    for (const id of Object.keys(els)) place(id);

    return {
      select,
      selected: () => selected,
      sizeOf: (id) => (id === 'stick' ? layout.stick : layout.controls[id]).size,
      setSize(id, size) {
        const c = id === 'stick' ? layout.stick : layout.controls[id];
        c.size = Math.min(Layouts.MAX_SIZE, Math.max(Layouts.MIN_SIZE, size));
        place(id);
        onChange();
      },
      setStickKind(kind) {
        layout.stickKind = kind === 'cross' ? 'cross' : 'joystick';
        buildStick();
        onChange();
      },
      // Lets go of everything, for when the controls are hidden under a menu.
      releaseAll() {
        releaseStick();
        for (const value of [...held]) press(value, false);
        for (const el of root.querySelectorAll('.down')) el.classList.remove('down');
      },
    };
  }

  return { mount };
})();
