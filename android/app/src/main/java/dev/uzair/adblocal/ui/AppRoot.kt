package dev.uzair.adblocal.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat

@Composable
fun AppRoot(vm: AppViewModel) {
  val context = LocalContext.current
  val notificationPermission =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
  val sessionActive = vm.sessionSerial != null
  LaunchedEffect(sessionActive) {
    if (
      sessionActive &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
          PackageManager.PERMISSION_GRANTED
    ) {
      notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
  }

  BackHandler(enabled = vm.screen != AppScreen.HOME) { vm.back() }

  Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
    when (vm.screen) {
      AppScreen.HOME -> HomeScreen(vm)
      AppScreen.LOCAL, AppScreen.REMOTE -> PairingScreen(vm)
      AppScreen.WORKSPACE -> WorkspaceScreen(vm)
      AppScreen.MIRROR -> MirrorScreen(vm)
      AppScreen.SCANNER -> QrScannerScreen(vm)
    }
  }
}
