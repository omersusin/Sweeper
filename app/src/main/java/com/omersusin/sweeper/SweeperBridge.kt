package com.omersusin.sweeper

import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.topjohnwu.superuser.Shell
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * JavaScript bridge injected as `ksu` so the existing Sweeper WebUI runs
 * unmodified. It replicates the KernelSU `ksu.exec` contract:
 *
 *   ksu.exec(command, optionsJson, callbackName)   // async (primary)
 *   ksu.exec(command, callbackName)                // async (fallback)
 *   ksu.exec(command)                              // sync, returns stdout
 *
 * The async forms invoke `window[callbackName](errno, stdout, stderr)` on the
 * WebView thread. Commands run as root through topjohnwu/libsu.
 */
class SweeperBridge(private val webView: WebView) {

    private val net = Executors.newFixedThreadPool(3)

    /**
     * Native HTTP(S) downloader. The app has the INTERNET permission, so this
     * works even on devices whose root shell has no curl/wget/busybox — which
     * is exactly why the shell-based blocklist/debloat-DB fetches were failing.
     * Downloads to app cache (no root needed), then root-copies into [destPath]
     * (typically under /data/adb/sweeper/...). Calls
     *   window[callbackName](errno, destPath, error)
     * with errno 0 on success.
     */
    @JavascriptInterface
    fun download(url: String, destPath: String, callbackName: String) {
        net.execute {
            var err = ""
            var ok = false
            try {
                val tmp = File(webView.context.cacheDir, "dl_" + System.nanoTime() + ".tmp")
                var u = URL(url)
                var redirects = 0
                var conn: HttpURLConnection
                while (true) {
                    conn = (u.openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        connectTimeout = 15000
                        readTimeout = 45000
                        setRequestProperty("User-Agent", "Sweeper/4.2 (Android)")
                        setRequestProperty("Accept", "*/*")
                    }
                    val code = conn.responseCode
                    if (code in 301..308 && redirects < 6) {
                        val loc = conn.getHeaderField("Location") ?: break
                        conn.disconnect()
                        u = URL(u, loc)
                        redirects++
                        continue
                    }
                    if (code != 200) { err = "HTTP $code"; conn.disconnect(); break }
                    conn.inputStream.use { input ->
                        tmp.outputStream().use { out -> input.copyTo(out) }
                    }
                    conn.disconnect()
                    ok = tmp.length() > 0
                    break
                }
                if (ok) {
                    val dir = destPath.substringBeforeLast('/', "")
                    val res = Shell.cmd(
                        if (dir.isNotEmpty()) "mkdir -p ${shellQuote(dir)}" else ":",
                        "cp -f ${shellQuote(tmp.absolutePath)} ${shellQuote(destPath)}",
                        "chmod 0644 ${shellQuote(destPath)}"
                    ).exec()
                    if (!res.isSuccess) { ok = false; err = "root copy failed" }
                }
                tmp.delete()
            } catch (e: Exception) {
                ok = false
                err = e.message ?: e.toString()
            }
            dispatch(callbackName, if (ok) 0 else 1, if (ok) destPath else "", err)
        }
    }

    @JavascriptInterface
    fun exec(command: String, optionsJson: String?, callbackName: String) {
        runAsync(command, optionsJson, callbackName)
    }

    @JavascriptInterface
    fun exec(command: String, callbackName: String) {
        runAsync(command, null, callbackName)
    }

    /** Synchronous variant — blocks the JS call and returns stdout only. */
    @JavascriptInterface
    fun exec(command: String): String {
        val out = ArrayList<String>()
        Shell.cmd(wrap(command, null)).to(out).exec()
        return out.joinToString("\n")
    }

    private fun runAsync(command: String, optionsJson: String?, callbackName: String) {
        val full = wrap(command, optionsJson)
        // Collect STDOUT and STDERR into separate lists so script JSON on stdout
        // stays clean while warnings/errors remain available on stderr.
        val out = ArrayList<String>()
        val err = ArrayList<String>()
        Shell.cmd(full).to(out, err).submit { result ->
            dispatch(callbackName, result.code, out.joinToString("\n"), err.joinToString("\n"))
        }
    }

    /**
     * Apply the few KernelSU exec options the WebUI may pass (cwd, env).
     * Everything else is ignored. The command itself is left intact.
     */
    private fun wrap(command: String, optionsJson: String?): String {
        if (optionsJson.isNullOrBlank()) return command
        return try {
            val opts = JSONObject(optionsJson)
            val sb = StringBuilder()
            opts.optJSONObject("env")?.let { env ->
                val it = env.keys()
                while (it.hasNext()) {
                    val k = it.next()
                    sb.append("export ").append(k).append('=')
                        .append(shellQuote(env.optString(k))).append('\n')
                }
            }
            val cwd = opts.optString("cwd", "")
            if (cwd.isNotEmpty()) sb.append("cd ").append(shellQuote(cwd)).append('\n')
            sb.append(command)
            sb.toString()
        } catch (e: Exception) {
            command
        }
    }

    private fun shellQuote(s: String): String = "'" + s.replace("'", "'\\''") + "'"

    private fun dispatch(callbackName: String, errno: Int, stdout: String, stderr: String) {
        // org.json quoting yields a valid JS string literal (with surrounding quotes).
        val outLit = JSONObject.quote(stdout)
        val errLit = JSONObject.quote(stderr)
        val js = "javascript:(function(){var f=window[" + JSONObject.quote(callbackName) +
                "];if(typeof f==='function'){f($errno,$outLit,$errLit);}})();"
        webView.post { webView.evaluateJavascript(js, null) }
    }
}
