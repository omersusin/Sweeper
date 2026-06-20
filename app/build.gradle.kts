plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.omersusin.sweeper"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.omersusin.sweeper"
        minSdk = 26
        targetSdk = 34
        versionCode = 40200
        versionName = "4.2.0"
    }

    // CI passes a generated keystore via env vars so the release APK is
    // properly signed and installable. Locally (no env) release stays unsigned.
    val ciKeystore: String? = System.getenv("SWEEPER_KEYSTORE")
    signingConfigs {
        create("ci") {
            if (ciKeystore != null) {
                storeFile = file(ciKeystore)
                storePassword = System.getenv("SWEEPER_STORE_PASS")
                keyAlias = System.getenv("SWEEPER_KEY_ALIAS")
                keyPassword = System.getenv("SWEEPER_KEY_PASS")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            isMinifyEnabled = false
        }
        release {
            // No shrinking to keep the build dead-simple and crash-free.
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (ciKeystore != null) {
                signingConfig = signingConfigs.getByName("ci")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    // Keep the bundled .woff2 / .png assets uncompressed-safe; no special rules
    // needed, but make sure nothing strips the shell scripts.
    androidResources {
        noCompress += listOf("woff2")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")

    // topjohnwu libsu — root shell execution (the ksu.exec backend).
    implementation("com.github.topjohnwu.libsu:core:6.0.0")
}
