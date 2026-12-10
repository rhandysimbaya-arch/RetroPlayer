package com.rb.retroplayer

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.webkit.JavascriptInterface
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader

private const val HOST = "appassets.androidplatform.net"
private const val PREFS = "retroplayer"
private const val TREE_KEY = "romsTree"
private const val MAX_FILES = 5000

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private var pendingPick: ValueCallback<Array<Uri>>? = null

    // The page's "Add game" and "BIOS" buttons are <input type=file>; Android needs us to open the picker for them.
    private val picker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        pendingPick?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        pendingPick = null
    }

    // The ROMS folder the user picked once; Android remembers the permission across restarts.
    private val folderPicker = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(TREE_KEY, uri.toString()).apply()
            scan(uri)
        }
    }

    private fun treeUri(): Uri? = getSharedPreferences(PREFS, MODE_PRIVATE).getString(TREE_KEY, null)?.let(Uri::parse)

    private fun pickFolder() =
        folderPicker.launch(DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents/ROMS"))

    // Lists every file under the folder (sub-folders like "GBA Games" included) and hands the list to the page.
    private fun scan(tree: Uri) = Thread {
        val files = JSONArray()
        val cols = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE,
        )
        fun walk(docId: String, depth: Int) {
            if (depth > 6) return
            val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)
            contentResolver.query(children, cols, null, null, null)?.use { c ->
                while (c.moveToNext() && files.length() < MAX_FILES) {
                    val id = c.getString(0)
                    if (c.getString(2) == DocumentsContract.Document.MIME_TYPE_DIR) walk(id, depth + 1)
                    else files.put(
                        JSONObject().put("name", c.getString(1)).put("size", c.getLong(3))
                            .put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString()),
                    )
                }
            }
        }
        try { walk(DocumentsContract.getTreeDocumentId(tree), 0) } catch (e: Exception) { /* the page gets what was found */ }
        runOnUiThread { web.evaluateJavascript("window.onRomScan(${JSONObject.quote(files.toString())})", null) }
    }.start()

    // Streams one file of the picked folder to the page. Anything outside that folder is refused.
    private fun romResponse(raw: String?): WebResourceResponse {
        val tree = treeUri()
        if (tree != null && raw != null && raw.startsWith("$tree/document/")) {
            try {
                contentResolver.openInputStream(Uri.parse(raw))?.let { return WebResourceResponse("application/octet-stream", null, it) }
            } catch (e: Exception) { /* falls through to 404 */ }
        }
        return WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }

    // Android keeps a record of native crashes; its readable strings (signal, library, function names) show where it died.
    private fun crashDetails(since: Long): String {
        if (Build.VERSION.SDK_INT < 30) return ""
        try {
            val am = getSystemService(ActivityManager::class.java)
            val info = am.getHistoricalProcessExitReasons(packageName, 0, 5)
                .firstOrNull { it.reason == ApplicationExitInfo.REASON_CRASH_NATIVE && it.timestamp >= since - 10_000 } ?: return ""
            val bytes = info.traceInputStream?.use { it.readBytes() } ?: ByteArray(0)
            // idle threads fill the trace; keep only the signal and our own native code
            val strings = Regex("[ -~]{6,}").findAll(String(bytes, Charsets.ISO_8859_1)).map { it.value.take(120) }
                .filter { Regex("SIG|signal|abort|Abort|assert|fault|FATAL|ppsspp|libretro|retrodroid|GLES|EGL|vulkan|libc\\+\\+|Cause", RegexOption.IGNORE_CASE).containsMatchIn(it) }
                .filter { !it.contains("libc.so") }
                .distinct().take(20).toList()
            return "\nAndroid says: ${info.description ?: "native crash"}\n" + strings.joinToString("\n")
        } catch (e: Exception) {
            return ""
        }
    }

    inner class Bridge {
        @JavascriptInterface fun hasFolder(): Boolean = treeUri() != null
        @JavascriptInterface fun scanFolder() = runOnUiThread { treeUri()?.let { scan(it) } ?: pickFolder() }
        // The last PSP session's note, once, and only if that session did not end normally.
        @JavascriptInterface fun pspReport(): String {
            val f = File(filesDir, "psp/last.txt")
            if (!f.exists()) return ""
            val text = f.readText()
            val when_ = f.lastModified()
            f.delete()
            return if (text.startsWith("Closed normally")) "" else text + crashDetails(when_)
        }
        @JavascriptInterface fun changeFolder() = runOnUiThread { pickFolder() }
        @JavascriptInterface fun playPsp(uri: String, name: String) = runOnUiThread {
            startActivity(Intent(this@MainActivity, PspActivity::class.java).putExtra("uri", uri).putExtra("name", name))
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }

        // Serves the bundled app from a fake https origin so IndexedDB and the cores work offline.
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true // also enables IndexedDB, where ROMs and saves live
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            addJavascriptInterface(Bridge(), "Android") // only our own pages load here (see shouldOverrideUrlLoading)
            setOnLongClickListener { true } // no text-selection menu while holding on-screen buttons
            isHapticFeedbackEnabled = false

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    if (request.url.host == HOST && request.url.path == "/rom") romResponse(request.url.getQueryParameter("u"))
                    else assets.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    request.url.host != HOST // never leave the app's own pages
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams,
                ): Boolean {
                    pendingPick?.onReceiveValue(null)
                    pendingPick = callback
                    return try {
                        picker.launch(params.createIntent())
                        true
                    } catch (e: Exception) {
                        pendingPick = null
                        false
                    }
                }
            }
        }
        setContentView(web)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, web).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }

        // Back goes from the game to the library, then closes the app.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        web.loadUrl("https://$HOST/assets/index.html")
    }

    // Pausing the WebView also pauses the emulator's timers and audio when the app is in the background.
    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }
}
