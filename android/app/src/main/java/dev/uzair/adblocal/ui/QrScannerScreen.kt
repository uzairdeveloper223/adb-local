package dev.uzair.adblocal.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import dev.uzair.adblocal.ui.components.ActionButton
import dev.uzair.adblocal.ui.components.Hairline
import dev.uzair.adblocal.ui.components.NoticeBar
import dev.uzair.adblocal.ui.components.TopBar
import java.util.concurrent.Executors

@Composable
fun QrScannerScreen(vm: AppViewModel) {
  val context = LocalContext.current
  var granted by remember {
    mutableStateOf(
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED,
    )
  }
  val permissionLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
      granted = allowed
    }
  LaunchedEffect(Unit) {
    if (!granted) permissionLauncher.launch(Manifest.permission.CAMERA)
  }

  Column(modifier = Modifier.fillMaxSize().safeDrawingPadding()) {
    TopBar(
      title = "Scan pairing QR",
      subtitle = if (granted) "Wireless debugging pairing code" else "Camera permission",
      onBack = vm::back,
    )
    NoticeBar(vm.scannerError, onDismiss = { vm.scannerError = null })
    if (!granted) {
      Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp),
      ) {
        Text(
          text = "Camera access is needed to read the pairing QR code. You can grant it here or enter the code and address manually.",
          style = MaterialTheme.typography.bodyLarge,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        ActionButton(
          text = "Allow camera",
          onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
          primary = true,
        )
        ActionButton(text = "Enter code manually", onClick = vm::back)
      }
    } else {
      Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
        CameraPreview(
          onDecoded = { text -> vm.onQrScanned(text) },
          onCameraError = { message -> vm.scannerError = message },
        )
        Box(
          modifier =
            Modifier
              .align(Alignment.Center)
              .size(240.dp)
              .border(1.dp, MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f), RoundedCornerShape(2.dp)),
        )
      }
      Hairline(strong = true)
      Column(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp),
      ) {
        Text(
          text = "Point the camera at the QR code on the other phone's Wireless debugging screen. Pairing starts as soon as the code is read.",
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        ActionButton(text = "Enter code manually", onClick = vm::back, dense = true)
      }
    }
  }
}

@Composable
private fun CameraPreview(onDecoded: (String) -> Unit, onCameraError: (String) -> Unit) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current
  val mainHandler = remember { Handler(Looper.getMainLooper()) }
  val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
  val reader = remember {
    MultiFormatReader().apply {
      setHints(
        mapOf(
          DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
          DecodeHintType.TRY_HARDER to true,
        ),
      )
    }
  }
  val lastScan = remember { longArrayOf(0L, 0L) }
  val lastText = remember { arrayOfNulls<String>(1) }

  DisposableEffect(Unit) {
    onDispose {
      analysisExecutor.shutdown()
      runCatching {
        val future = ProcessCameraProvider.getInstance(context)
        if (future.isDone) future.get().unbindAll()
      }
    }
  }

  AndroidView(
    modifier = Modifier.fillMaxSize(),
    factory = { ctx ->
      val previewView = PreviewView(ctx).apply { scaleType = PreviewView.ScaleType.FILL_CENTER }
      val providerFuture = ProcessCameraProvider.getInstance(ctx)
      providerFuture.addListener(
        {
          try {
            val provider = providerFuture.get()
            val preview =
              Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
            val analysis =
              ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
            analysis.setAnalyzer(analysisExecutor) { image ->
              try {
                val now = SystemClock.elapsedRealtime()
                if (now - lastScan[0] < 180) return@setAnalyzer
                lastScan[0] = now
                val text = decodeQr(image, reader)
                if (text != null) {
                  val previous = lastText[0]
                  if (text != previous || now - lastScan[1] > 1_500) {
                    lastText[0] = text
                    lastScan[1] = now
                    mainHandler.post { onDecoded(text) }
                  }
                }
              } finally {
                image.close()
              }
            }
            provider.unbindAll()
            provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
          } catch (e: Exception) {
            mainHandler.post {
              onCameraError("Camera could not start: ${e.message ?: e.javaClass.simpleName}. Use manual entry instead.")
            }
          }
        },
        ContextCompat.getMainExecutor(ctx),
      )
      previewView
    },
  )
}

private fun decodeQr(image: ImageProxy, reader: MultiFormatReader): String? {
  val plane = image.planes.firstOrNull() ?: return null
  val buffer = plane.buffer
  val width = image.width
  val height = image.height
  val rowStride = plane.rowStride
  val pixelStride = plane.pixelStride
  if (width <= 0 || height <= 0) return null
  val data = ByteArray(width * height)
  if (pixelStride == 1 && rowStride == width) {
    val duplicate = buffer.duplicate()
    duplicate.rewind()
    val length = minOf(duplicate.remaining(), data.size)
    duplicate.get(data, 0, length)
  } else {
    val row = ByteArray(rowStride)
    val duplicate = buffer.duplicate()
    duplicate.rewind()
    for (y in 0 until height) {
      duplicate.position(y * rowStride)
      val available = minOf(rowStride, duplicate.remaining())
      if (available <= 0) break
      duplicate.get(row, 0, available)
      var x = 0
      while (x < width) {
        data[y * width + x] = row[x * pixelStride]
        x += 1
      }
    }
  }
  return try {
    reader.decodeWithState(
      BinaryBitmap(HybridBinarizer(PlanarYUVLuminanceSource(data, width, height, 0, 0, width, height, false))),
    ).text
  } catch (_: Exception) {
    null
  } finally {
    reader.reset()
  }
}
