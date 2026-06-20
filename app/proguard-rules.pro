# Keep the JS bridge — names are referenced from app.js (ksu.exec).
-keepclassmembers class com.omersusin.sweeper.SweeperBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.topjohnwu.superuser.** { *; }
