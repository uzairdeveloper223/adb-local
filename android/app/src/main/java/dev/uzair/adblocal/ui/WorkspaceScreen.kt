package dev.uzair.adblocal.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.uzair.adblocal.core.AdbDevice
import dev.uzair.adblocal.core.DeviceFacts
import dev.uzair.adblocal.core.LogcatEntry
import dev.uzair.adblocal.core.Snippet
import dev.uzair.adblocal.ui.components.ActionButton
import dev.uzair.adblocal.ui.components.Hairline
import dev.uzair.adblocal.ui.components.InkField
import dev.uzair.adblocal.ui.components.KeyValueRow
import dev.uzair.adblocal.ui.components.MicroLabel
import dev.uzair.adblocal.ui.components.NoticeBar
import dev.uzair.adblocal.ui.components.PillStyle
import dev.uzair.adblocal.ui.components.SectionHeader
import dev.uzair.adblocal.ui.components.StatusPill
import dev.uzair.adblocal.ui.components.TopBar
import dev.uzair.adblocal.ui.components.TypedConfirmDialog
import dev.uzair.adblocal.ui.theme.MonoStyle
import java.util.Locale

@Composable
fun WorkspaceScreen(vm: AppViewModel) {
  val serial = vm.selectedSerial ?: return
  val device = vm.devices.firstOrNull { it.serial == serial }
  val remote = vm.activeMode == AppMode.REMOTE
  Column(modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
    TopBar(
      title = device?.displayName ?: serial,
      subtitle = serial,
      onBack = vm::back,
      actions = {
        if (remote) {
          ActionButton(text = "Mirror", onClick = vm::openMirror, primary = true, dense = true)
        }
      },
    )
    NoticeBar(vm.notice, onDismiss = vm::clearNotice)
    WorkspaceTabs(current = vm.workspaceTab, onSelect = { vm.workspaceTab = it })
    Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
      when (vm.workspaceTab) {
        WorkspaceTab.INFO -> InfoTab(vm, device)
        WorkspaceTab.SHELL -> ShellTab(vm)
        WorkspaceTab.LOGCAT -> LogcatTab(vm)
      }
    }
  }
}

@Composable
private fun WorkspaceTabs(current: WorkspaceTab, onSelect: (WorkspaceTab) -> Unit) {
  Column {
    Row(modifier = Modifier.fillMaxWidth()) {
      for (tab in WorkspaceTab.entries) {
        val selected = tab == current
        Box(
          modifier =
            Modifier
              .weight(1f)
              .background(if (selected) MaterialTheme.colorScheme.primary else Color.Transparent)
              .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Tab,
                onClick = { onSelect(tab) },
              )
              .padding(vertical = 11.dp),
          contentAlignment = Alignment.Center,
        ) {
          Text(
            text = tab.label,
            style = MaterialTheme.typography.labelLarge,
            color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
          )
        }
      }
    }
    Hairline(strong = true)
  }
}

/* -------------------------------------------------------------------- info */

@Composable
private fun InfoTab(vm: AppViewModel, device: AdbDevice?) {
  val serial = vm.selectedSerial ?: return
  val remote = vm.activeMode == AppMode.REMOTE
  var showRebootConfirm by remember { mutableStateOf(false) }
  val apkPicker =
    rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
      if (uri != null) vm.installApk(uri)
    }
  val stateText = device?.rawState ?: "not listed"
  val stateStyle = if (device?.usable == true) PillStyle.SOLID else PillStyle.OUTLINE

  Column(
    modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    Text(
      text =
        if (remote) {
          "Remote session. Commands and mirroring target $serial over Wi-Fi."
        } else {
          "Local session. Commands run with the shell UID on this phone through loopback. Local mode does not mirror this device onto itself."
        },
      style = MaterialTheme.typography.bodyMedium,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    SectionHeader("Device")
    Row(
      modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      MicroLabel(text = "STATE", modifier = Modifier.weight(1f))
      StatusPill(text = stateText, style = stateStyle)
    }
    Hairline()
    if (vm.factsLoading) {
      Text(
        text = "Reading device facts...",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 8.dp),
      )
    }
    val facts = vm.facts
    if (facts != null) {
      FactsRows(facts)
    } else if (!vm.factsLoading) {
      Text(
        text = "Device facts could not be read. Refresh after the device is authorized and online.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 8.dp),
      )
    }
    ActionButton(
      text = if (vm.factsLoading) "Refreshing..." else "Refresh facts",
      onClick = vm::refreshFacts,
      dense = true,
      enabled = !vm.factsLoading,
    )

    SectionHeader("Quick actions")
    if (!remote || device?.usable == true) {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ActionButton(
          text = if (vm.actionBusy == "screenshot") "Capturing..." else "Screenshot",
          onClick = vm::captureScreenshot,
          enabled = vm.actionBusy == null,
        )
        ActionButton(
          text = if (vm.actionBusy == "install") "Installing..." else "Install APK",
          onClick = {
            runCatching {
              apkPicker.launch(arrayOf("application/vnd.android.package-archive", "application/octet-stream", "*/*"))
            }
          },
          enabled = vm.actionBusy == null,
        )
      }
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (remote) {
          ActionButton(text = "Mirror with scrcpy", onClick = vm::openMirror, primary = true)
        }
        ActionButton(
          text = if (vm.actionBusy == "reboot") "Requesting reboot..." else "Reboot",
          onClick = { showRebootConfirm = true },
          enabled = vm.actionBusy == null && device?.usable == true,
        )
      }
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ActionButton(text = "Disconnect", onClick = { vm.leaveSession(toHome = false) })
      }
    } else {
      Text(
        text = "Quick actions need a device in the device state. Current state: $stateText.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
      ActionButton(text = "Disconnect", onClick = { vm.leaveSession(toHome = false) })
    }

    val shot = vm.screenshot
    if (shot != null) {
      SectionHeader("Screenshot")
      Image(
        bitmap = shot.asImageBitmap(),
        contentDescription = "Screenshot from $serial",
        modifier =
          Modifier
            .fillMaxWidth()
            .heightIn(max = 420.dp)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(2.dp)),
        contentScale = ContentScale.Fit,
      )
      val saved = vm.screenshotSavedName
      MicroLabel(text = if (saved != null) "Saved to Pictures/ADB Local/$saved" else "Not saved to Pictures")
      ActionButton(text = "Dismiss screenshot", onClick = vm::dismissScreenshot, dense = true)
    }
  }

  if (showRebootConfirm) {
    TypedConfirmDialog(
      title = "Reboot device",
      body = "This restarts the phone immediately. Open apps lose their state. Type the device serial to confirm.",
      requiredText = serial,
      confirmLabel = "Reboot",
      onConfirm = {
        showRebootConfirm = false
        vm.rebootDevice()
      },
      onDismiss = { showRebootConfirm = false },
    )
  }
}

@Composable
private fun FactsRows(facts: DeviceFacts) {
  val battery =
    listOfNotNull(
      facts.battery.level?.let { "$it%" },
      facts.battery.status,
      facts.battery.temperatureC?.let { "$it C" },
    ).joinToString(" / ").ifEmpty { null }
  val storage =
    if (facts.storage.totalKb != null && facts.storage.freeKb != null) {
      val totalGb = facts.storage.totalKb / 1048576.0
      val freeGb = facts.storage.freeKb / 1048576.0
      String.format(Locale.US, "%.1f GB free of %.1f GB on /data", freeGb, totalGb)
    } else {
      null
    }
  Column {
    KeyValueRow("Model", facts.model)
    Hairline()
    KeyValueRow("Manufacturer", facts.manufacturer)
    Hairline()
    KeyValueRow("Android", facts.androidLabel)
    Hairline()
    KeyValueRow("ABI", facts.abi)
    Hairline()
    KeyValueRow("SoC", facts.soc)
    Hairline()
    KeyValueRow("Display", facts.resolution)
    Hairline()
    KeyValueRow("Battery", battery)
    Hairline()
    KeyValueRow("Storage", storage)
    Hairline()
  }
}

/* ------------------------------------------------------------------- shell */

@Composable
private fun ShellTab(vm: AppViewModel) {
  val scroll = rememberScrollState()
  var showEditor by remember { mutableStateOf(false) }
  var snippetName by remember { mutableStateOf("") }
  var snippetCommand by remember { mutableStateOf("") }
  var snippetMessage by remember { mutableStateOf<String?>(null) }

  LaunchedEffect(vm.shellTranscript) {
    if (vm.shellTranscript.isNotEmpty()) {
      scroll.scrollTo(scroll.maxValue)
    }
  }

  Column(modifier = Modifier.fillMaxSize()) {
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      MicroLabel(text = "Shell", modifier = Modifier.weight(1f))
      StatusPill(
        text = if (vm.shellRunning) "running" else "idle",
        style = if (vm.shellRunning) PillStyle.SOLID else PillStyle.OUTLINE,
      )
      ActionButton(text = "Clear", onClick = vm::clearShell, dense = true, enabled = !vm.shellRunning)
      if (vm.shellRunning) {
        ActionButton(text = "Stop", onClick = vm::stopShell, dense = true, primary = true)
      }
    }
    Hairline()
    SelectionContainer(modifier = Modifier.fillMaxWidth().weight(1f)) {
      Text(
        text =
          vm.shellTranscript.ifEmpty {
            "Commands run through adb shell on the selected device. Output is plain text.\n" +
              "Try: getprop ro.product.model, pm list packages -3, dumpsys battery, df -h /data."
          },
        modifier = Modifier.fillMaxSize().verticalScroll(scroll).padding(horizontal = 16.dp, vertical = 10.dp),
        style = MonoStyle.copy(fontSize = 12.sp, lineHeight = 17.sp),
        color =
          if (vm.shellTranscript.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant
          else MaterialTheme.colorScheme.onBackground,
      )
    }
    Hairline()
    Column(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
      verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MicroLabel(text = "Snippets", modifier = Modifier.weight(1f))
        ActionButton(
          text = if (showEditor) "Close editor" else "Edit snippets",
          onClick = { showEditor = !showEditor },
          dense = true,
        )
      }
      Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        for (snippet in vm.snippets) {
          ActionButton(
            text = snippet.name,
            onClick = { vm.runShellCommand(snippet.command) },
            enabled = !vm.shellRunning,
            dense = true,
          )
        }
      }
      if (showEditor) {
        MicroLabel(text = "New snippet")
        InkField(
          value = snippetName,
          onValueChange = { snippetName = it },
          placeholder = "Name",
          mono = false,
        )
        InkField(
          value = snippetCommand,
          onValueChange = { snippetCommand = it },
          placeholder = "Shell command",
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          ActionButton(
            text = "Save snippet",
            onClick = {
              if (vm.addSnippet(snippetName, snippetCommand)) {
                snippetName = ""
                snippetCommand = ""
                snippetMessage = null
              } else {
                snippetMessage = "Enter both a name and a command."
              }
            },
            primary = true,
            dense = true,
          )
          if (snippetMessage != null) {
            Text(
              text = snippetMessage ?: "",
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
        }
        val custom = vm.snippets.filter { !it.builtIn }
        if (custom.isNotEmpty()) {
          MicroLabel(text = "Custom snippets")
          for (snippet in custom) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              Text(
                text = snippet.name,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
              )
              ActionButton(text = "Remove", onClick = { vm.removeSnippet(snippet) }, dense = true)
            }
          }
        }
      }
      if (vm.history.isNotEmpty()) {
        MicroLabel(text = "Recent commands")
        Row(
          modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
          for (command in vm.history.take(12)) {
            ActionButton(
              text = command,
              onClick = { vm.shellInput = command },
              enabled = !vm.shellRunning,
              dense = true,
            )
          }
        }
      }
    }
    Hairline()
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      InkField(
        value = vm.shellInput,
        onValueChange = { vm.shellInput = it },
        placeholder = "Command, for example getprop ro.product.model",
        modifier = Modifier.weight(1f),
        enabled = !vm.shellRunning,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
        keyboardActions = KeyboardActions(onSend = { vm.runShellCommand(vm.shellInput) }),
      )
      ActionButton(
        text = "Run",
        onClick = { vm.runShellCommand(vm.shellInput) },
        primary = true,
        enabled = !vm.shellRunning && vm.shellInput.isNotBlank(),
      )
    }
  }
}

/* ------------------------------------------------------------------ logcat */

@Composable
private fun LogcatTab(vm: AppViewModel) {
  val listState = rememberLazyListState()
  val levels = listOf(
    null to "All",
    'V' to "V",
    'D' to "D",
    'I' to "I",
    'W' to "W",
    'E' to "E",
    'F' to "F",
  )
  val query = vm.logcatQuery.trim()
  val filtered =
    remember(vm.logcatRevision, vm.logcatLevel, query) {
      vm.logcatEntries.filter { entry ->
        val levelOk = vm.logcatLevel == null || entry.level == vm.logcatLevel
        val queryOk =
          query.isEmpty() ||
            entry.tag.contains(query, ignoreCase = true) ||
            entry.message.contains(query, ignoreCase = true)
        levelOk && queryOk
      }
    }
  LaunchedEffect(vm.logcatRevision, filtered.size) {
    if (vm.logcatRunning && filtered.isNotEmpty()) {
      listState.scrollToItem(filtered.lastIndex)
    }
  }

  Column(modifier = Modifier.fillMaxSize()) {
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      MicroLabel(text = "Logcat", modifier = Modifier.weight(1f))
      StatusPill(
        text = if (vm.logcatRunning) "streaming" else "stopped",
        style = if (vm.logcatRunning) PillStyle.SOLID else PillStyle.OUTLINE,
      )
      ActionButton(text = "Clear", onClick = vm::clearLogcat, dense = true)
      if (vm.logcatRunning) {
        ActionButton(text = "Stop", onClick = vm::stopLogcat, dense = true, primary = true)
      } else {
        ActionButton(text = "Start", onClick = vm::startLogcat, dense = true, primary = true)
      }
    }
    Hairline()
    Row(
      modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      for ((level, label) in levels) {
        ActionButton(
          text = label,
          onClick = { vm.logcatLevel = level },
          primary = vm.logcatLevel == level,
          dense = true,
        )
      }
    }
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
      InkField(
        value = vm.logcatQuery,
        onValueChange = { vm.logcatQuery = it },
        placeholder = "Filter by tag or message",
      )
    }
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      MicroLabel(
        text = "${filtered.size} of ${vm.logcatEntries.size} lines",
        modifier = Modifier.weight(1f),
      )
      if (vm.logcatEntries.size >= 1_500) {
        MicroLabel(text = "newest 1500 kept")
      }
    }
    Hairline()
    if (filtered.isEmpty()) {
      Text(
        text =
          if (vm.logcatRunning) {
            if (vm.logcatEntries.isEmpty()) "Waiting for logcat output..."
            else "No lines match the current filter."
          } else {
            "No logcat entries yet. Start logcat to stream the device log with -v threadtime."
          },
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(16.dp),
      )
    } else {
      SelectionContainer(modifier = Modifier.fillMaxWidth().weight(1f)) {
        LazyColumn(
          state = listState,
          modifier = Modifier.fillMaxSize(),
          contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        ) {
          items(filtered) { entry -> LogcatLine(entry) }
        }
      }
    }
  }
}

@Composable
private fun LogcatLine(entry: LogcatEntry) {
  val emphatic = entry.level == 'E' || entry.level == 'F'
  Text(
    text =
      if (entry.time.isEmpty()) {
        entry.message
      } else {
        "${entry.time}  ${entry.level}  ${entry.tag}: ${entry.message}"
      },
    style =
      MonoStyle.copy(
        fontSize = 11.sp,
        lineHeight = 16.sp,
        fontWeight = if (emphatic) FontWeight.SemiBold else FontWeight.Normal,
      ),
    color = MaterialTheme.colorScheme.onBackground,
    modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
  )
}
