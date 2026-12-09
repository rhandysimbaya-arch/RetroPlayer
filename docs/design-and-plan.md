# RetroPlayer: design and plan

## Goal
One Android app that plays Game Boy / GBC / GBA (Pokemon) and Neo Geo (Metal Slug) games from the user's own ROM files.

## Design (approved)
- Kotlin Android shell, single full-screen WebView, landscape-friendly.
- Bundled assets: `index.html` (library + player), EmulatorJS loader, cores: gambatte (GB/GBC), mgba (GBA), fbneo (Neo Geo).
- Flow: Add game -> Android file picker -> detect system by extension -> store in library -> tap to launch.
- Neo Geo: pick BIOS (`neogeo.zip`) once, stored and reused.
- v1 features: touch overlay, Bluetooth gamepad, save states + battery saves (on device), fast-forward.
- Not in v1: cloud sync, cheats, shaders, netplay, ROM downloads.
- Release: GitHub repo `rhandysimbaya-arch/RetroPlayer`, GitHub Actions builds a signed APK. Stable signing key, rising versionCode so updates install over the old version.
- No ROMs or BIOS are bundled. The user supplies their own.

## Tasks
1. Scaffold the Android project (Gradle, `app/`, package `com.rb.retroplayer`). Verify: `./gradlew assembleDebug` succeeds.
2. Bundle EmulatorJS loader and the three cores into `app/src/main/assets/emu/`. Verify: files present and sizes sane.
3. Write `assets/index.html`: library list, Add game button, player view. Verify: loads in a headless browser with no console errors.
4. Write the system-detection function (extension -> core) with a self-check test. RED first.
5. Kotlin `MainActivity`: WebView with file access, a local asset loader (so cores load offline), file picker bridge, ROM/BIOS storage in app files dir. Verify: debug APK installs and launches.
6. Persist library (localStorage/IndexedDB) and save states. Verify: reload keeps games and saves.
7. Touch overlay and gamepad mapping (GB: 2 buttons, GBA: +L/R, Neo Geo: 4 buttons + coin). Verify on device.
8. Signing config reading key from CI secrets, versionCode from CI run number. Verify: two builds install over each other.
9. GitHub Actions workflow to build and upload the signed APK. Verify: green run, APK artifact.
10. Final verification on the S24 Ultra with the user's own Pokemon and Metal Slug files.

## Known risks
- WebView audio/input latency is higher than native. Upgrade path: native libretro app.
- Neo Geo needs a BIOS and a ROM set matching the FBNeo version. Wrong sets will not boot.
