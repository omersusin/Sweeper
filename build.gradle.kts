// Top-level build file. Versions chosen for a stable, KSP/Hilt-free WebView app
// so the GitHub Actions build never hits the annotation-processor breakages
// that the original module-conversion attempts ran into.
plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
