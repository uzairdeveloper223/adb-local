package dev.uzair.adblocal

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import dev.uzair.adblocal.ui.AppRoot
import dev.uzair.adblocal.ui.AppViewModel
import dev.uzair.adblocal.ui.theme.AdbLocalTheme

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    setContent {
      AdbLocalTheme {
        val vm: AppViewModel = viewModel()
        AppRoot(vm)
      }
    }
  }
}
