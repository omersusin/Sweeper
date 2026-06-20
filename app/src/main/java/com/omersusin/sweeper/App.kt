package com.omersusin.sweeper

import android.app.Application
import com.topjohnwu.superuser.Shell

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        // Configure libsu: mount-master so we see the real (root) filesystem,
        // generous timeout because some dumpsys/batterystats calls are slow.
        Shell.enableVerboseLogging = false
        // NOTE: do NOT redirect STDERR into STDOUT — the backend scripts print
        // JSON to STDOUT and merging stderr would corrupt that JSON. We collect
        // stderr separately in the bridge instead.
        Shell.setDefaultBuilder(
            Shell.Builder.create()
                .setFlags(Shell.FLAG_MOUNT_MASTER)
                .setTimeout(60)
        )
    }
}
