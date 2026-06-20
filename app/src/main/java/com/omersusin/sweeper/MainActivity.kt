package com.omersusin.sweeper

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import com.topjohnwu.superuser.Shell
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val io = Executors.newSingleThreadExecutor()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        setContentView(webView)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT && BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            cacheMode = android.webkit.WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
        }

        webView.addJavascriptInterface(SweeperBridge(webView), "ksu")
        webView.webViewClient = SweeperWebViewClient()

        // Hardware-back: navigate WebView history, then confirm exit.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // Ask the SPA to handle back first (close sheet/dialog or go Home).
                webView.evaluateJavascript(
                    "(window.__sweeperBack && window.__sweeperBack()) ? '1' : '0'"
                ) { res ->
                    val handled = res != null && res.contains("1")
                    if (!handled) {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            AlertDialog.Builder(this@MainActivity)
                                .setTitle(R.string.exit_title)
                                .setMessage(R.string.exit_message)
                                .setPositiveButton(android.R.string.ok) { _, _ -> finish() }
                                .setNegativeButton(android.R.string.cancel, null)
                                .show()
                        }
                    }
                }
            }
        })

        // Deploy the shell backend, then load the UI.
        io.execute {
            deployScripts()
            runOnUiThread {
                webView.loadUrl("file:///android_asset/webroot/index.html")
            }
        }
    }

    /**
     * Copy the bundled scripts out of the APK assets and into a root-owned
     * directory the WebUI expects (`/data/adb/sweeper/scripts/`). Done once per
     * launch so updates always ship the latest backend.
     */
    private fun deployScripts() {
        try {
            val staging = File(filesDir, "scripts")
            staging.mkdirs()
            val names = assets.list("scripts") ?: emptyArray()
            for (name in names) {
                assets.open("scripts/$name").use { input ->
                    File(staging, name).outputStream().use { out -> input.copyTo(out) }
                }
            }
            // Push into the canonical location as root and make them executable.
            val dest = "/data/adb/sweeper/scripts"
            Shell.cmd(
                "mkdir -p $dest /data/adb/sweeper",
                "cp -f ${staging.absolutePath}/*.sh $dest/",
                "chmod 0755 $dest/*.sh"
            ).exec()
        } catch (e: Exception) {
            // Non-fatal: UI still loads and surfaces a no-root / error state.
        }
    }

    override fun onDestroy() {
        io.shutdownNow()
        super.onDestroy()
    }

    /** Resolves `ksu://icon/<pkg>` requests to the installed app's launcher icon. */
    private inner class SweeperWebViewClient : WebViewClient() {
        override fun shouldInterceptRequest(
            view: WebView,
            request: WebResourceRequest
        ): WebResourceResponse? {
            val uri = request.url
            if (uri.scheme == "ksu" && uri.host == "icon") {
                val pkg = uri.lastPathSegment ?: return null
                return try {
                    val d: Drawable = packageManager.getApplicationIcon(pkg)
                    val png = drawableToPng(d)
                    WebResourceResponse("image/png", null, ByteArrayInputStream(png))
                } catch (e: Exception) {
                    // Let the JS onerror handler fall back to a letter avatar.
                    null
                }
            }
            return super.shouldInterceptRequest(view, request)
        }
    }

    private fun drawableToPng(d: Drawable): ByteArray {
        val w = if (d.intrinsicWidth > 0) d.intrinsicWidth.coerceAtMost(192) else 96
        val h = if (d.intrinsicHeight > 0) d.intrinsicHeight.coerceAtMost(192) else 96
        val bmp = if (d is BitmapDrawable && d.bitmap != null) {
            d.bitmap
        } else {
            val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val c = Canvas(b)
            d.setBounds(0, 0, c.width, c.height)
            d.draw(c)
            b
        }
        val bos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 100, bos)
        return bos.toByteArray()
    }
}
