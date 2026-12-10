package com.rb.retroplayer

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.system.Os
import android.view.Gravity
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import androidx.webkit.WebViewAssetLoader
import com.swordfish.libretrodroid.GLRetroView
import com.swordfish.libretrodroid.GLRetroViewData
import com.swordfish.libretrodroid.Variable
import kotlinx.coroutines.launch
import java.io.File
import java.util.zip.ZipInputStream

private const val ASSETS_ZIP = "emu/cores/ppsspp-assets.zip"
private const val CORE = "libppsspp_libretro_android.so"

// Plays a PSP game with the native PPSSPP core. The on-screen controls are the same web page layout the
// user designs in the Controls editor, drawn in a transparent WebView on top of the game.
class PspActivity : ComponentActivity() {
    private var retro: GLRetroView? = null
    private var gameFd: ParcelFileDescriptor? = null
    private lateinit var root: FrameLayout
    private lateinit var status: TextView
    private var frames = 0

    // A native crash kills the app without a trace, so each step leaves a note; the library shows the last one next launch.
    private val note by lazy { File(filesDir, "psp/last.txt") }
    private fun mark(text: String) { try { note.parentFile?.mkdirs(); note.writeText(text) } catch (e: Exception) { /* diagnostics only */ } }

    // RetroPad input id (the numbers controls.js sends) to the Android key LibretroDroid maps back to that input.
    private val keys = mapOf(
        0 to KeyEvent.KEYCODE_BUTTON_B, 1 to KeyEvent.KEYCODE_BUTTON_Y, 2 to KeyEvent.KEYCODE_BUTTON_SELECT,
        3 to KeyEvent.KEYCODE_BUTTON_START, 4 to KeyEvent.KEYCODE_DPAD_UP, 5 to KeyEvent.KEYCODE_DPAD_DOWN,
        6 to KeyEvent.KEYCODE_DPAD_LEFT, 7 to KeyEvent.KEYCODE_DPAD_RIGHT, 8 to KeyEvent.KEYCODE_BUTTON_A,
        9 to KeyEvent.KEYCODE_BUTTON_X, 10 to KeyEvent.KEYCODE_BUTTON_L1, 11 to KeyEvent.KEYCODE_BUTTON_R1,
        12 to KeyEvent.KEYCODE_BUTTON_L2, 13 to KeyEvent.KEYCODE_BUTTON_R2,
    )

    inner class Bridge {
        @JavascriptInterface fun input(value: Int, on: Boolean) {
            val key = keys[value] ?: return
            runOnUiThread { retro?.sendKeyEvent(if (on) KeyEvent.ACTION_DOWN else KeyEvent.ACTION_UP, key, 0) }
        }
        @JavascriptInterface fun exit() = runOnUiThread { finish() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }

        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        status = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 16f; gravity = Gravity.CENTER; setPadding(48, 48, 48, 48)
            text = "Preparing PSP…"
        }
        root.addView(status, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = finish()
        })

        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e -> mark("Java crash in ${t.name}: $e"); previous?.uncaughtException(t, e) }
        mark("Opening the game file")

        val uri = intent.getStringExtra("uri")
        val name = intent.getStringExtra("name") ?: "game.iso"
        if (uri == null) return fail("No game was given.")

        // Copying assets and opening the file can be slow, so not on the main thread.
        Thread {
            try {
                val system = File(filesDir, "psp/system").apply { mkdirs() }
                val saves = File(filesDir, "psp/saves").apply { mkdirs() }
                prepareAssets(system)
                mark("Preparing the emulator")
                val path = linkGame(uri, name)
                runOnUiThread { start(path, system, saves) }
            } catch (e: Exception) {
                val gone = e is java.io.FileNotFoundException || e.message?.contains("Missing file") == true
                runOnUiThread {
                    fail(if (gone) "The game file was not found. It was moved or deleted since the last scan. Go back and tap Scan ROMS folder."
                         else "Could not open the game: ${e.message}")
                }
            }
        }.start()
    }

    // PPSSPP looks for its fonts and UI files in <system>/PPSSPP; they ship inside the app.
    private fun prepareAssets(system: File) {
        val ready = File(system, "PPSSPP/.ready")
        if (ready.exists()) return
        val target = File(system, "PPSSPP").apply { mkdirs() }
        ZipInputStream(assets.open(ASSETS_ZIP)).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                val out = File(target, entry.name)
                if (!out.canonicalPath.startsWith(target.canonicalPath + File.separator)) continue // ignore entries outside the folder
                if (entry.isDirectory) out.mkdirs() else { out.parentFile?.mkdirs(); out.outputStream().use { zip.copyTo(it) } }
            }
        }
        ready.writeText("ok")
    }

    // The core needs a file path with the right extension. The game stays where it is: a link in the cache
    // folder points at the open file, so a multi-hundred-MB disc image is never copied.
    private fun linkGame(uri: String, name: String): String {
        val fd = contentResolver.openFileDescriptor(android.net.Uri.parse(uri), "r") ?: throw IllegalStateException("file not readable")
        gameFd = fd
        val link = File(cacheDir, "game." + name.substringAfterLast('.', "iso").lowercase())
        link.delete()
        Os.symlink("/proc/self/fd/${fd.fd}", link.path)
        return link.path
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun start(gamePath: String, system: File, saves: File) {
        val data = GLRetroViewData(this).apply {
            coreFilePath = File(applicationInfo.nativeLibraryDir, CORE).path
            gameFilePath = gamePath
            systemDirectory = system.path
            savesDirectory = saves.path
            variables = arrayOf(
                Variable("ppsspp_backend", "opengl"), // this view only supports OpenGL ES
                Variable("ppsspp_cpu_core", "IR JIT"), // the plain JIT crashed right after the first frame; this one is more portable
            )
        }
        mark("Emulator core starting")
        val view = GLRetroView(this, data)
        retro = view
        lifecycle.addObserver(view)
        root.removeView(status)
        root.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        lifecycleScope.launch {
            view.getGLRetroErrors().collect { code -> fail("The PSP emulator reported error $code.") }
        }

        // Small status line on top of everything, so a black screen can be told apart: still loading or not drawing.
        val diag = TextView(this).apply {
            setTextColor(Color.WHITE); setBackgroundColor(0x88000000.toInt()); textSize = 11f; setPadding(12, 4, 12, 4)
            text = "PSP: starting…"
        }
        val started = System.currentTimeMillis()
        lifecycleScope.launch {
            view.getGLRetroEvents().collect { event ->
                if (event is GLRetroView.GLRetroEvents.SurfaceCreated) { mark("Core loaded, waiting for the first frame"); diag.text = "PSP: core loaded, waiting for the first frame…" }
                else if (event is GLRetroView.GLRetroEvents.FrameRendered) {
                    frames++
                    if (frames % 120 == 1) mark("Running, $frames frames")
                    if (frames % 30 == 0) diag.text = "PSP: running, $frames frames, ${(System.currentTimeMillis() - started) / 1000}s"
                    if (frames == 600) diag.visibility = android.view.View.GONE // 10 s of frames: it works, get out of the way
                }
            }
        }

        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val overlay = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true // the controls layout the user saved lives in localStorage
            settings.allowFileAccess = false
            setOnLongClickListener { true }
            isHapticFeedbackEnabled = false
            addJavascriptInterface(Bridge(), "Psp")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse? =
                    loader.shouldInterceptRequest(request.url)
            }
        }
        root.addView(overlay, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        overlay.loadUrl("https://appassets.androidplatform.net/assets/psp.html")
        root.addView(diag, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.START))
    }

    private fun fail(message: String) {
        retro?.let { root.removeView(it) }
        if (status.parent == null) root.addView(status)
        status.text = "$message\n\nPress back to return."
    }

    override fun onDestroy() {
        mark("Closed normally after $frames frames")
        gameFd?.close()
        super.onDestroy()
    }
}
