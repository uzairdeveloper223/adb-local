plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("org.jetbrains.kotlin.plugin.compose")
}

android {
  namespace = "dev.uzair.adblocal"
  compileSdk = 35

  defaultConfig {
    applicationId = "dev.uzair.adblocal"
    minSdk = 30
    targetSdk = 35
    versionCode = 1
    versionName = "0.1.0"
  }

  signingConfigs {
    // Release signing is enabled when the keystore and credentials are provided
    // through the environment (CI secrets). Local debug builds need nothing.
    val keystorePath = System.getenv("ADBLOCAL_KEYSTORE_FILE")
    if (!keystorePath.isNullOrBlank() && file(keystorePath).isFile) {
      create("release") {
        storeFile = file(keystorePath)
        storePassword = System.getenv("ADBLOCAL_KEYSTORE_PASSWORD")
        keyAlias = System.getenv("ADBLOCAL_KEY_ALIAS")
        keyPassword = System.getenv("ADBLOCAL_KEY_PASSWORD")
      }
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(
        getDefaultProguardFile("proguard-android-optimize.txt"),
        "proguard-rules.pro",
      )
      signingConfigs.findByName("release")?.let { signingConfig = it }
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
    compose = true
    buildConfig = true
  }

  androidResources {
    noCompress += "scrcpy-server"
  }

  packaging {
    resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    jniLibs {
      // libadb.so and its neighbours are prebuilt upstream binaries that are
      // already stripped; never let AGP's NDK strip task rewrite them.
      keepDebugSymbols += "**/*.so"
      keepDebugSymbols += "**/*.so.*"
      // adb is executed from nativeLibraryDir, so the libraries must be
      // extracted at install time rather than mapped straight from the APK.
      useLegacyPackaging = true
    }
  }
}

dependencies {
  val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
  implementation(composeBom)
  implementation("androidx.activity:activity-compose:1.9.3")
  implementation("androidx.compose.ui:ui")
  implementation("androidx.compose.ui:ui-tooling-preview")
  implementation("androidx.compose.material3:material3")
  implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
  implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")

  // Remote mode: CameraX preview + ZXing core for QR pairing, no Play Services.
  val cameraX = "1.4.1"
  implementation("androidx.camera:camera-core:$cameraX")
  implementation("androidx.camera:camera-camera2:$cameraX")
  implementation("androidx.camera:camera-lifecycle:$cameraX")
  implementation("androidx.camera:camera-view:$cameraX")
  implementation("com.google.zxing:core:3.5.3")

  debugImplementation("androidx.compose.ui:ui-tooling")
  testImplementation("junit:junit:4.13.2")
}
