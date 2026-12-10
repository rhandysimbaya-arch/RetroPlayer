plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Every CI run gets a higher number, so each new APK installs over the previous one.
val runNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.rb.retroplayer"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.rb.retroplayer"
        minSdk = 24
        targetSdk = 34
        versionCode = runNumber
        versionName = "1.0.$runNumber"
        ndk { abiFilters += "arm64-v8a" } // the PSP core is arm64 only; every current phone is arm64
    }

    // shortcut: key and passwords live in the repo (personal sideloaded app), move them to CI secrets if the repo goes public or the app goes on the Play Store.
    // Keep this same key forever: a different key makes Android refuse to update the installed app.
    signingConfigs {
        create("release") {
            storeFile = file("release.keystore")
            storePassword = "f5626b42673d4962cf277577"
            keyAlias = "retroplayer"
            keyPassword = "f5626b42673d4962cf277577"
        }
    }

    buildTypes {
        release { signingConfig = signingConfigs.getByName("release") }
        debug { signingConfig = signingConfigs.getByName("release") }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // The emulator cores are already compressed; storing them as-is avoids a second pass.
    androidResources { noCompress += "data" }

    // The PSP core is loaded by file path, so it must be unpacked on install instead of read from inside the APK.
    packaging { jniLibs { useLegacyPackaging = true } }
}

dependencies {
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.activity:activity-ktx:1.9.0")
    implementation("com.github.Swordfish90:libretrodroid:0.14.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
}
