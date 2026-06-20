package com.omersusin.sweeper

import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.topjohnwu.superuser.Shell
import org.json.JSONObject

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
