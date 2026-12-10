# RetroPlayer

Android app that plays Game Boy / Game Boy Color / Game Boy Advance (Pokemon) and Neo Geo (Metal Slug) games from your own files.

The app is a WebView around [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) (GPL-3.0, see `LICENSE-EmulatorJS`) with the Gambatte (Game Boy), mGBA (GBA), Snes9x (SNES), FCEUmm (NES), Genesis Plus GX (Genesis, Master System, Game Gear), PCSX ReARMed (PlayStation) and FBNeo (Neo Geo) cores bundled, so it works offline.

## Using it
1. Install the APK from the latest GitHub Actions run (artifact `RetroPlayer-apk`). Later builds install over the old one.
2. Tap **Add game** and pick `.gb`, `.gbc`, `.gba` files, or Neo Geo game sets as `.zip` (for example `mslug.zip`).
3. For Neo Geo, tap **Neo Geo BIOS** once and pick `neogeo.zip`.
4. Tap a game to play. The on-screen menu has save state, load state, fast-forward and controls. Bluetooth gamepads work.

No games or BIOS files are included. Use files you own. Neo Geo game sets must match the FBNeo version bundled here.

## Layout
- `app/src/main/assets/index.html`, `player.html`, `app/` : library and player pages
- `app/src/main/assets/emu/` : EmulatorJS and the three cores
- `app/src/main/java/.../MainActivity.kt` : WebView shell and file picker
- `test/detect.test.js`, `test/e2e.py` : ROM detection test and a headless-browser smoke test (`python3 test/e2e.py`)
- `docs/design-and-plan.md` : design and task plan

## Notes
- `emu/src/emulator.js` has one small patch (marked `RetroPlayer patch`) so a BIOS picked in the app is written as `neogeo.zip`.
- Updates install over the old version only if the signing key stays the same: keep `app/release.keystore`.

PlayStation games (for example Tekken 1 to 3) must be one disc file: .chd, .pbp or .iso. Convert .bin/.cue pairs to .chd first. PSP games (.iso, .cso, .pbp) are experimental: the app tells PSP and PlayStation files apart by looking inside them. PS2 and newer consoles are not supported.
