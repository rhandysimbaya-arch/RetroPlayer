"""Browser smoke test: library -> add ROM -> launch -> core boots.

Uses a synthetic Game Boy ROM (an infinite loop with a valid header), so no real game is needed.
Neo Geo is checked only up to the BIOS being placed next to the game; real Neo Geo boot needs real files.
Run: python3 test/e2e.py
"""
import functools, http.server, os, sys, threading, tempfile, zipfile

from playwright.sync_api import sync_playwright

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'src', 'main', 'assets')
LOGO = bytes.fromhex('CEED6666CC0D000B03730083000C000D0008111F8889000EDCCC6EE6DDDDD999BBBB67636E0EECCCDDDC999FBBB9333E')


# EmulatorJS shows the touch controls by default only for mobile user agents, like the phone's.
PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'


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


def controls(page, shot=None):
    """Sizes and positions of the on-screen controls, in css pixels."""
    page.wait_for_selector('.ejs_virtualGamepad_button.b_a', timeout=30000)
    if shot:
        page.screenshot(path=shot)
    return page.evaluate("""() => {
        const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect();
            return { w: b.width, h: b.height, top: b.top, bottom: b.bottom }; };
        return { dpad: document.querySelectorAll('.ejs_dpad_main').length, nipple: document.querySelectorAll('.nipple').length,
                 a: r('.b_a'), b: r('.b_b'), c: r('.b_c'), d: r('.b_d'), l: r('.b_l'), r: r('.b_r'), vh: innerHeight };
    }""")


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ASSETS)
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_port}'


def main():
    tmp = tempfile.mkdtemp()
    gb = os.path.join(tmp, 'Test Game.gb')
    make_gb_rom(gb)
    fake_set, fake_bios = os.path.join(tmp, 'mslug.zip'), os.path.join(tmp, 'neogeo.zip')
    for p in (fake_set, fake_bios):
        with zipfile.ZipFile(p, 'w') as z:
            z.writestr('dummy.bin', b'\0' * 64)

    srv, base = serve()
    # A non-localhost host name, like the app's own: EmulatorJS only calls its online version check on localhost.
    host = f'rp.test:{srv.server_port}'
    base = f'http://{host}'
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=[
            '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
            '--host-resolver-rules=MAP rp.test 127.0.0.1', f'--unsafely-treat-insecure-origin-as-secure={base}'])
        page = browser.new_context(has_touch=True, is_mobile=True, viewport={'width': 860, 'height': 396}, user_agent=PHONE_UA).new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))

        # 1. Library starts empty, rejects unsupported files, accepts a Game Boy ROM.
        page.goto(base + '/index.html')
        page.wait_for_selector('#empty:not([hidden])')
        page.set_input_files('#add', os.path.join(tmp, 'neogeo.zip'))  # a .zip is accepted as Neo Geo set
        page.wait_for_selector('li')
        page.click('li .del')
        page.wait_for_selector('#empty:not([hidden])')
        notes = os.path.join(tmp, 'notes.txt')
        open(notes, 'w').write('not a game')
        page.set_input_files('#add', notes)  # a failure must be visible, never silent
        page.wait_for_selector('#msg:text("unsupported")')
        page.set_input_files('#add', gb)
        page.wait_for_selector('#msg:text("Added 1 game")')
        page.wait_for_selector('li .sys:text("Game Boy / GBC")')
        print('ok  library add/remove + detection')

        # 2. Launch the Game Boy ROM and wait for the core to start.
        page.click('li .play')
        page.wait_for_url('**/player.html?id=*')
        page.wait_for_function('window.EJS_emulator && window.EJS_emulator.started === true', timeout=90000)
        page.wait_for_selector('#game canvas')
        page.wait_for_timeout(1500)
        print('ok  Game Boy core booted the test ROM')
        c = controls(page, os.path.join(tmp, 'gb.png'))
        assert c['dpad'] == 0 and c['nipple'] >= 1, c  # rotating joystick, not the cross
        assert c['a']['w'] >= 90 and c['b']['w'] >= 90, c  # big A/B
        assert c['vh'] - c['b']['bottom'] < 60, c  # low on the screen
        print('ok  Game Boy controls: joystick + big low A/B')

        # GBA: same controls plus L/R.
        gba = os.path.join(tmp, 'Pocket Test.gba')
        make_gba_rom(gba)
        page.goto(base + '/index.html')
        page.set_input_files('#add', gba)
        page.wait_for_selector('li:has-text("Pocket Test.gba") .play')
        page.click('li:has-text("Pocket Test.gba") .play')
        page.wait_for_function('window.EJS_emulator && window.EJS_emulator.started === true', timeout=90000)
        c = controls(page, os.path.join(tmp, 'gba.png'))
        assert c['dpad'] == 0 and c['nipple'] >= 1 and c['l'] and c['r'], c
        assert c['a']['w'] >= 90 and c['b']['w'] >= 90, c
        print('ok  GBA controls: joystick + big low A/B + L/R')

        # 3. Neo Geo gate: playing a Neo Geo set without a BIOS is refused with a message.
        page.goto(base + '/index.html')
        page.set_input_files('#add', fake_set)
        page.wait_for_selector('li .sys:text("Neo Geo")')
        page.click('li:has-text("mslug") .play')
        page.wait_for_selector('#msg:text("BIOS")')
        print('ok  Neo Geo blocked until BIOS is added')

        # 4. With a BIOS, the player starts and neogeo.zip is written next to the game.
        page.set_input_files('#bios', fake_bios)
        page.wait_for_selector('#biosLabel:text("✓")')
        page.click('li:has-text("mslug") .play')
        page.wait_for_url('**/player.html?id=*')
        page.wait_for_function(
            "window.EJS_emulator && window.EJS_emulator.gameManager && "
            "window.EJS_emulator.gameManager.FS.analyzePath('/neogeo.zip').exists", timeout=90000)
        print('ok  Neo Geo BIOS written as /neogeo.zip next to the game')
        c = controls(page, os.path.join(tmp, 'neo.png'))
        assert c['dpad'] == 0 and c['nipple'] >= 1 and c['c'] and c['d'], c
        assert min(c['a']['w'], c['b']['w'], c['c']['w'], c['d']['w']) >= 76, c
        assert c['vh'] - c['a']['bottom'] < 60, c
        print('ok  Neo Geo controls: joystick + A/B/C/D big and low')
        browser.close()

    srv.shutdown()
    if errors:
        print('page errors:', *errors, sep='\n  ')
        sys.exit(1)
    print('e2e: all checks passed; screenshot in', tmp)


if __name__ == '__main__':
    main()
