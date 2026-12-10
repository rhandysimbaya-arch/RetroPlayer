"""Browser test of the whole app on a phone-sized landscape screen.

Uses synthetic Game Boy / GBA ROMs (infinite loops with valid headers), so no real game is needed.
Neo Geo is checked only up to the BIOS being placed next to the game; a real boot needs real files.
Run: python3 test/e2e.py
"""
import functools, http.server, os, sys, threading, tempfile, zipfile, json

from playwright.sync_api import sync_playwright

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'src', 'main', 'assets')
LOGO = bytes.fromhex('CEED6666CC0D000B03730083000C000D0008111F8889000EDCCC6EE6DDDDD999BBBB67636E0EECCCDDDC999FBBB9333E')
# The phone's user agent: EmulatorJS and the app treat mobile browsers differently.
PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
VIEW = {'width': 860, 'height': 396}  # the S24 Ultra in landscape, in css pixels


def make_gb_rom(path):
    rom = bytearray(0x8000)
    rom[0x100:0x104] = b'\x00\xc3\x50\x01'  # nop; jp 0x0150
    rom[0x104:0x134] = LOGO
    rom[0x134:0x13B] = b'RPTEST\x00'
    x = 0
    for b in rom[0x134:0x14D]:
        x = (x - b - 1) & 0xFF
    rom[0x14D] = x
    rom[0x150:0x152] = b'\x18\xfe'  # jr -2 (spin forever)
    open(path, 'wb').write(rom)


def make_gba_rom(path):
    rom = bytearray(0x4000)
    rom[0:4] = b'\x2e\x00\x00\xea'  # b 0xC0
    rom[0xA0:0xAC] = b'RPTEST\x00\x00\x00\x00\x00\x00'
    rom[0xAC:0xB0] = b'ARPT'
    rom[0xB0:0xB2] = b'01'
    rom[0xB2] = 0x96
    rom[0xBD] = (-sum(rom[0xA0:0xBD]) - 0x19) & 0xFF
    rom[0xC0:0xC4] = b'\xfe\xff\xff\xea'  # b . (spin forever)
    open(path, 'wb').write(rom)


def make_psp_iso(path):
    # Minimal ISO9660: volume descriptor at sector 16, root directory (with a PSP_GAME folder) at sector 20.
    b = bytearray(24 * 2048)
    b[16 * 2048] = 1
    b[16 * 2048 + 1:16 * 2048 + 6] = b'CD001'
    b[16 * 2048 + 158:16 * 2048 + 162] = (20).to_bytes(4, 'little')
    b[16 * 2048 + 166:16 * 2048 + 170] = (2048).to_bytes(4, 'little')
    b[20 * 2048:20 * 2048 + 8] = b'PSP_GAME'
    open(path, 'wb').write(b)


def make_nes_rom(path):
    rom = bytearray(16 + 0x4000)
    rom[0:4] = b'NES\x1a'
    rom[4] = 1  # one 16 KB program bank, no character bank
    prg = 16
    rom[prg:prg + 3] = b'\x4c\x00\x80'  # jmp $8000 (spin forever)
    rom[prg + 0x3FFA:prg + 0x4000] = b'\x00\x80\x00\x80\x00\x80'  # nmi, reset, irq vectors
    open(path, 'wb').write(rom)


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ASSETS)
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_port}'


def box(page, selector):
    return page.evaluate("""(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }""", selector)


def wait_started(page):
    page.wait_for_function('window.EJS_emulator && window.EJS_emulator.started === true', timeout=90000)
    # EmulatorJS shows its menu bar for ~3s at start; the controls step aside until it closes.
    page.wait_for_function("EJS_emulator.elements.menu.classList.contains('ejs_menu_bar_hidden') && !document.getElementById('controls').hidden && !!document.querySelector('.rp-stick')", timeout=30000)
    page.wait_for_timeout(500)


def spy_inputs(page):
    """Records every input the touch controls send to the core, as [input id, 1 or 0]."""
    page.evaluate("""() => { window.__in = []; const gm = EJS_emulator.gameManager; const orig = gm.simulateInput.bind(gm);
        gm.simulateInput = (p, v, on) => { window.__in.push([v, on]); return orig(p, v, on); }; }""")


def inputs(page):
    return page.evaluate('window.__in')


def main():
    tmp = tempfile.mkdtemp()
    gb, gba = os.path.join(tmp, 'Pocket Boy (USA).gb'), os.path.join(tmp, 'Pocket Advance (USA, Australia).gba')
    make_gb_rom(gb)
    make_gba_rom(gba)
    nes = os.path.join(tmp, 'Pocket Plumber (USA).nes')
    make_nes_rom(nes)
    extra = {n: os.path.join(tmp, n) for n in ('a.sfc', 'a.md', 'a.chd')}
    for path in extra.values():
        open(path, 'wb').write(b'\0' * 64)
    notes = os.path.join(tmp, 'notes.txt')
    open(notes, 'w').write('not a game')
    fake_set, fake_bios = os.path.join(tmp, 'mslug.zip'), os.path.join(tmp, 'neogeo.zip')
    for p in (fake_set, fake_bios):
        with zipfile.ZipFile(p, 'w') as z:
            z.writestr('dummy.bin', b'\0' * 64)

    srv, _ = serve()
    # A non-localhost host name, like the app's own: EmulatorJS only calls its online version check on localhost.
    base = f'http://rp.test:{srv.server_port}'
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=[
            '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
            '--host-resolver-rules=MAP rp.test 127.0.0.1', f'--unsafely-treat-insecure-origin-as-secure={base}'])
        ctx = browser.new_context(has_touch=True, is_mobile=True, viewport=VIEW, user_agent=PHONE_UA)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        cdp = ctx.new_cdp_session(page)

        def touch(kind, x, y):
            cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y, 'id': 1}]})

        # 1. Home page: empty state, visible failures, adding games, one tile per system.
        page.goto(base + '/index.html')
        page.wait_for_selector('#empty:not([hidden])')
        page.set_input_files('#add', fake_bios)  # a .zip is accepted as a Neo Geo set
        page.wait_for_selector('.sys:has-text("Neo Geo")')
        page.click('.sys')
        page.wait_for_url('**/games.html?core=fbneo')
        page.click('.item .del')
        page.wait_for_url('**/index.html')  # removing the last game goes home
        page.wait_for_selector('#empty:not([hidden])')
        page.set_input_files('#add', notes)
        page.wait_for_selector('#msg:text("unsupported")')
        page.set_input_files('#add', [gb, gba, fake_set])
        page.wait_for_selector('#msg:text("Added 3 game")')
        print('ok  home: add/remove, unsupported files reported')

        # 2. Systems home and games page fit the screen, in landscape and portrait, with no sideways scroll.
        names = page.eval_on_selector_all('.sys b', 'els => els.map(e => e.textContent)')
        assert names == ['Game Boy Advance', 'Game Boy / Color', 'Neo Geo'], names

        def assert_fits(label):
            fit = page.evaluate('({sw: document.documentElement.scrollWidth, vw: innerWidth, bw: document.body.scrollWidth})')
            assert fit['sw'] <= fit['vw'] and fit['bw'] <= fit['vw'], (label, fit)

        for size in (VIEW, {'width': 412, 'height': 915}):
            page.set_viewport_size(size)
            page.goto(base + '/index.html')
            page.wait_for_selector('.sys')
            assert_fits('home ' + str(size))
            hdr = box(page, 'header')
            assert hdr['bottom'] < size['height'] * 0.4, hdr
            page.goto(base + '/games.html?core=mgba')
            page.wait_for_selector('.item')
            assert_fits('games ' + str(size))
        page.set_viewport_size(VIEW)
        page.goto(base + '/index.html')
        page.screenshot(path=os.path.join(tmp, 'home.png'))
        page.click('.sys:has-text("Game Boy Advance")')
        page.wait_for_selector('.item')
        titles = page.eval_on_selector_all('.item .title', 'els => els.map(e => e.textContent)')
        assert titles == ['Pocket Advance'], titles
        page.screenshot(path=os.path.join(tmp, 'games_tiles.png'))
        page.click('#vList')
        page.wait_for_selector('#games.list')
        assert page.evaluate("localStorage.getItem('rp.view')") == 'list'
        page.reload()
        page.wait_for_selector('#games.list .item')  # the choice is remembered
        page.screenshot(path=os.path.join(tmp, 'games_list.png'))
        page.click('#vTiles')
        print('ok  systems home + games page (tiles/list), fit landscape and portrait')

        # 3. Game Boy: our controls replace EmulatorJS's; sizes; presses reach the core.
        page.goto(base + '/games.html?core=gambatte')
        page.click('.item:has-text("Pocket Boy") .play')
        page.wait_for_url('**/player.html?id=*')
        wait_started(page)
        assert page.evaluate("getComputedStyle(EJS_emulator.virtualGamepad).display") == 'none'
        assert page.evaluate("EJS_emulator.getSettingValue('save-state-location')") == 'browser'
        assert page.evaluate("EJS_emulator.getSettingValue('save-save-interval')") == '30'
        stick, a = box(page, '.rp-stick'), box(page, '.rp-btn[data-id=a]')
        assert stick['w'] >= 140 and a['w'] <= 72, (stick, a)  # big joystick, modest buttons
        page.screenshot(path=os.path.join(tmp, 'gb.png'))
        spy_inputs(page)
        page.touchscreen.tap(a['x'], a['y'])
        page.wait_for_timeout(200)
        assert inputs(page) == [[8, 1], [8, 0]], inputs(page)
        page.evaluate('window.__in.length = 0')
        touch('touchStart', stick['x'], stick['y'])
        touch('touchMove', stick['x'] + 60, stick['y'])
        page.wait_for_timeout(100)
        assert [7, 1] in inputs(page), inputs(page)
        touch('touchMove', stick['x'] - 50, stick['y'] - 50)  # up-left: a diagonal presses two directions
        page.wait_for_timeout(100)
        assert [4, 1] in inputs(page) and [6, 1] in inputs(page) and [7, 0] in inputs(page), inputs(page)
        touch('touchEnd', 0, 0)
        page.wait_for_timeout(100)
        assert [4, 0] in inputs(page) and [6, 0] in inputs(page), inputs(page)
        print('ok  Game Boy: own controls, joystick 8-way, A reaches the core')

        # 4. Controls step aside while the EmulatorJS menu is open.
        page.evaluate('EJS_emulator.menu.open(true)')
        page.wait_for_selector('#controls[hidden]', state='attached')
        page.evaluate('EJS_emulator.menu.close()')
        page.wait_for_selector('#controls:not([hidden])')
        print('ok  controls hide while the menu is open')

        # 5. Exit goes back to the library instead of freezing.
        page.evaluate("EJS_emulator.callEvent('exit')")
        page.wait_for_url('**/games.html?core=gambatte')
        page.wait_for_selector('.item')
        print('ok  exit returns to the games list')

        # 5b. Saving: the next launch offers to continue from the snapshot taken on exit.
        page.click('.item:has-text("Pocket Boy") .play')
        wait_started(page)
        page.wait_for_selector('#resume:not([hidden])')
        page.click('#cont')
        page.wait_for_selector('#resume', state='hidden')
        print('ok  reopening the game offers Continue')
        page.goto(base + '/index.html')

        # 6. Controls editor: pick GBA, move A, resize it, switch to the cross; all saved and reloaded.
        page.click('a:has-text("Controls")')
        page.wait_for_url('**/controls.html')
        page.click('#systems button[data-s=gba]')
        a = box(page, '.rp-btn[data-id=a]')
        page.mouse.move(a['x'], a['y'])
        page.mouse.down()
        page.mouse.move(a['x'] - 150, a['y'] - 60, steps=6)
        page.mouse.up()
        page.wait_for_selector('#sizeBox:not([hidden])')
        page.fill('#size', '90')
        page.click('#kinds button[data-k=cross]')
        saved = json.loads(page.evaluate("localStorage.getItem('rp.controls.v1.gba')"))
        assert saved['stickKind'] == 'cross' and saved['controls']['a']['size'] == 90, saved
        assert saved['controls']['a']['x'] < 0.8 and saved['controls']['a']['y'] < 0.55, saved['controls']['a']
        page.screenshot(path=os.path.join(tmp, 'editor.png'))
        page.reload()
        page.wait_for_selector('.rp-stick.cross')
        assert abs(box(page, '.rp-btn[data-id=a]')['w'] - 90) < 1
        assert page.evaluate("localStorage.getItem('rp.controls.v1.gb')") is None  # other systems untouched
        print('ok  editor: move, resize, cross; saved and restored')

        # 7. The GBA player uses the saved layout, and has L/R.
        page.click('#back')
        page.wait_for_url('**/index.html')
        page.goto(base + '/games.html?core=mgba')
        page.click('.item:has-text("Pocket Advance") .play')
        wait_started(page)
        assert box(page, '.rp-stick.cross') and abs(box(page, '.rp-btn[data-id=a]')['w'] - 90) < 1
        assert box(page, '.rp-btn[data-id=l]') and box(page, '.rp-btn[data-id=r]')
        page.screenshot(path=os.path.join(tmp, 'gba.png'))
        print('ok  GBA player uses the saved layout (cross, A at 90px, L/R)')

        # 8. Reset brings the defaults back.
        page.goto(base + '/controls.html')
        page.click('#reset')
        assert page.evaluate("localStorage.getItem('rp.controls.v1.gba')") is None
        page.wait_for_selector('.rp-stick:not(.cross)')
        print('ok  reset restores defaults')

        # 8b. More systems: they get their own tiles, and the NES core really boots with its own controls.
        page.goto(base + '/index.html')
        page.set_input_files('#add', [nes, *extra.values()])
        page.wait_for_selector('#msg:text("Added 4 game")')
        names = page.eval_on_selector_all('.sys b', 'els => els.map(e => e.textContent)')
        assert names == ['Game Boy Advance', 'Game Boy / Color', 'Super Nintendo', 'Nintendo (NES)',
                         'Sega Genesis / Master System', 'PlayStation', 'Neo Geo'], names
        page.goto(base + '/games.html?core=fceumm')
        page.click('.item:has-text("Pocket Plumber") .play')
        wait_started(page)
        assert box(page, '.rp-btn[data-id=a]') and box(page, '.rp-btn[data-id=b]') and not box(page, '.rp-btn[data-id=l]')
        print('ok  more systems listed; NES core boots with A/B controls')

        # 8c. PSP: the picker cannot add PSP games (the native player needs the file's location),
        #     and an old entry filed as PlayStation moves to PSP by itself.
        psp = os.path.join(tmp, 'Pocket Fighter PSP.iso')
        make_psp_iso(psp)
        page.goto(base + '/index.html')
        page.set_input_files('#add', psp)
        page.wait_for_selector('#msg:text("Scan ROMS folder")')
        assert not page.query_selector('.sys:has-text("PSP")')
        page.evaluate("""async (bytes) => { await DB.addRom({ name: 'Old Entry.iso', core: 'pcsx_rearmed', blob: new Blob([new Uint8Array(bytes)]) }); }""", list(open(psp, 'rb').read()))
        page.goto(base + '/games.html?core=ppsspp')
        page.wait_for_selector('.item:has-text("Old Entry")')
        page.evaluate("window.Android = { playPsp() {} }")  # pretend to be inside the app
        page.click('.item:has-text("Old Entry") .play')
        page.wait_for_selector('#msg:text("Scan ROMS folder")')  # no location yet: asks to add it again by scanning
        print('ok  PSP: picker refuses, old entry moved to PSP and asks to be re-added')

        # 9. Neo Geo: blocked until a BIOS exists; then the BIOS is placed next to the game.
        page.goto(base + '/games.html?core=fbneo')
        page.click('.item:has-text("mslug") .play')
        page.wait_for_selector('#msg:text("BIOS")')
        page.goto(base + '/index.html')
        page.set_input_files('#bios', fake_bios)
        page.wait_for_selector('#biosLabel:text("✓")')
        page.goto(base + '/games.html?core=fbneo')
        page.click('.item:has-text("mslug") .play')
        page.wait_for_function(
            "window.EJS_emulator && window.EJS_emulator.gameManager && "
            "window.EJS_emulator.gameManager.FS.analyzePath('/neogeo.zip').exists", timeout=90000)
        wait_started(page)
        page.wait_for_selector('.rp-btn[data-id=d]')
        assert min(box(page, f'.rp-btn[data-id={i}]')['w'] for i in 'abcd') <= 64
        page.screenshot(path=os.path.join(tmp, 'neo.png'))
        print('ok  Neo Geo: BIOS gate, BIOS placed, A/B/C/D controls')

        # 10. Scan the ROMS folder (the Android side is faked: a file list and the file bytes).
        gba_bytes = open(gba, 'rb').read()
        listing = [
            {'name': 'Fresh Game (Europe).gba', 'size': len(gba_bytes), 'uri': 'content://fake/tree/document/fresh'},
            {'name': 'Pocket Boy (USA).gb', 'size': 0x8000, 'uri': 'content://fake/tree/document/dup'},  # already in the library
            {'name': 'Gone.gba', 'size': 5, 'uri': 'content://fake/tree/document/missing'},  # the phone cannot read it
            {'name': 'Native Fight (USA).iso', 'size': 24 * 2048, 'uri': 'content://fake/tree/document/psp'},  # a PSP disc: kept by location
            {'name': 'readme.txt', 'size': 3, 'uri': 'content://fake/tree/document/txt'},  # not a game
        ]
        page.route('**/rom?u=*', lambda route: route.fulfill(body=gba_bytes) if 'fresh' in route.request.url else route.fulfill(body=open(psp, 'rb').read()) if 'psp' in route.request.url else route.fulfill(status=404, body=''))
        page.add_init_script("window.Android = { hasFolder: () => true, pspReport: () => 'Core loaded, waiting for the first frame', changeFolder() {}, playPsp(uri, name) { window.__psp = [uri, name]; }, scanFolder() { setTimeout(() => window.onRomScan(%s), 50); } };" % json.dumps(json.dumps(listing)))
        page.goto(base + '/index.html')
        page.evaluate("DB.addRom({ name: 'Gone PSP.iso', core: 'ppsspp', sniffed: true, uri: 'content://fake/tree/document/gone', size: 9, blob: new Blob([]) })")  # its file left the folder
        page.wait_for_selector('#msg:text("stopped unexpectedly. Last step: Core loaded")')
        page.click('#scan')
        page.wait_for_selector('#msg:text("Imported 2 new game")')
        msg = page.inner_text('#msg')
        assert 'removed 1 missing' in msg and '1 already in your library' in msg and 'Gone.gba (could not read the file)' in msg and 'readme' not in msg, msg
        page.goto(base + '/games.html?core=mgba')
        page.wait_for_selector('.item:has-text("Fresh Game")')
        page.goto(base + '/games.html?core=ppsspp')
        page.click('.item:has-text("Native Fight") .play')
        assert page.evaluate('window.__psp') == ['content://fake/tree/document/psp', 'Native Fight (USA).iso'], page.evaluate('window.__psp')
        # the old PSP entry without a location is replaced by the scanned one, not left as a duplicate
        assert page.eval_on_selector_all('.item .title', 'els => els.length') == 2
        print('ok  scan ROMS folder: imports new, keeps PSP discs by location and hands them to the native player')
        browser.close()

    srv.shutdown()
    # Leaving the page while the emulator runs (Exit, Back) makes its filesystem raise ErrnoError (or a wasm trap, with the fake Neo Geo set) during teardown; harmless.
    errors = [e for e in errors if 'ErrnoError' not in e and 'table index is out of bounds' not in e]
    if errors:
        print('page errors:', *errors, sep='\n  ')
        sys.exit(1)
    print('e2e: all checks passed; screenshots in', tmp)


if __name__ == '__main__':
    main()
