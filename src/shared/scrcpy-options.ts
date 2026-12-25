import { formatCommand } from './shell-quote'
import type { ScrcpyPreset, ScrcpyState, ScrcpyValue } from './types'

export type ScrcpyGroupId =
  | 'connection'
  | 'video'
  | 'audio'
  | 'camera'
  | 'display'
  | 'control'
  | 'window'
  | 'recording'
  | 'device'

export type ScrcpyOptionKind = 'boolean' | 'string' | 'number' | 'enum' | 'optional'

export interface ScrcpyChoice {
  value: string
  label: string
  note?: string
}

export interface ScrcpyOptionDef {
  key: string
  flag: string
  short?: string
  kind: ScrcpyOptionKind
  group: ScrcpyGroupId
  label: string
  help: string
  placeholder?: string
  choices?: readonly ScrcpyChoice[]
  /** Uses --select-usb / --select-tcpip instead of --serial. */
  selector?: boolean
}

export interface ScrcpyGroup {
  id: ScrcpyGroupId
  label: string
  description: string
}

export const SCRCPY_GROUPS: readonly ScrcpyGroup[] = [
  {
    id: 'video',
    label: 'Video',
    description: 'Source, codec, bitrate, orientation and playback.',
  },
  {
    id: 'audio',
    label: 'Audio',
    description: 'Audio capture source, codec and buffering.',
  },
  {
    id: 'control',
    label: 'Control and input',
    description: 'Keyboard, mouse, gamepad, OTG and clipboard behaviour.',
  },
  {
    id: 'window',
    label: 'Window',
    description: 'scrcpy window size, position and chrome.',
  },
  {
    id: 'camera',
    label: 'Camera',
    description: 'Only used when video source is camera.',
  },
  {
    id: 'display',
    label: 'Displays',
    description: 'Virtual displays and secondary display selection.',
  },
  {
    id: 'recording',
    label: 'Recording and streaming',
    description: 'Save to a file or output to a v4l2loopback device.',
  },
  {
    id: 'device',
    label: 'Device and session',
    description: 'Screen power, session lifetime and logging.',
  },
  {
    id: 'connection',
    label: 'Connection',
    description: 'Device selection, adb tunnel and TCP/IP.',
  },
]

const choices = (...values: string[]): ScrcpyChoice[] =>
  values.map((value) => ({ value, label: value }))

const ORIENTATIONS = choices('0', '90', '180', '270', 'flip0', 'flip90', 'flip180', 'flip270')

export const SCRCPY_OPTIONS: readonly ScrcpyOptionDef[] = [
  /* ------------------------------------------------------------ video */
  {
    key: 'no-video',
    flag: '--no-video',
    kind: 'boolean',
    group: 'video',
    label: 'Disable video',
    help: 'Disable video forwarding. Useful for audio-only sessions.',
  },
  {
    key: 'video-source',
    flag: '--video-source',
    kind: 'enum',
    group: 'video',
    label: 'Video source',
    help: 'Select the video source (display or camera). Camera mirroring requires Android 12+.',
    choices: choices('display', 'camera'),
    placeholder: 'display',
  },
  {
    key: 'video-codec',
    flag: '--video-codec',
    kind: 'enum',
    group: 'video',
    label: 'Video codec',
    help: 'Select the video codec.',
    choices: choices('h264', 'h265', 'av1', 'vp8', 'vp9'),
    placeholder: 'h264',
  },
  {
    key: 'video-bit-rate',
    flag: '--video-bit-rate',
    short: 'b',
    kind: 'string',
    group: 'video',
    label: 'Bit rate',
    help: "Encode video at the given bit rate in bits/s. Suffixes 'K' and 'M' are supported.",
    placeholder: '8M',
  },
  {
    key: 'video-encoder',
    flag: '--video-encoder',
    kind: 'string',
    group: 'video',
    label: 'Video encoder',
    help: 'Use a specific MediaCodec video encoder. List available encoders to fill this in.',
    placeholder: 'encoder name',
  },
  {
    key: 'video-codec-options',
    flag: '--video-codec-options',
    kind: 'string',
    group: 'video',
    label: 'Codec options',
    help: 'Comma-separated key[:type]=value options passed to the device video encoder.',
    placeholder: 'profile:2,level:2',
  },
  {
    key: 'max-size',
    flag: '--max-size',
    short: 'm',
    kind: 'number',
    group: 'video',
    label: 'Max size',
    help: 'Limit the width and height of the video, preserving aspect ratio.',
    placeholder: '0 (unlimited)',
  },
  {
    key: 'max-fps',
    flag: '--max-fps',
    kind: 'number',
    group: 'video',
    label: 'Max FPS',
    help: 'Limit the frame rate of screen capture.',
    placeholder: 'unlimited',
  },
  {
    key: 'video-buffer',
    flag: '--video-buffer',
    kind: 'number',
    group: 'video',
    label: 'Video buffer (ms)',
    help: 'Add a buffering delay before displaying frames to compensate for jitter.',
    placeholder: '0',
  },
  {
    key: 'crop',
    flag: '--crop',
    kind: 'string',
    group: 'video',
    label: 'Crop',
    help: 'Crop the device screen on the server: width:height:x:y in natural orientation.',
    placeholder: '1224:1440:0:0',
  },
  {
    key: 'angle',
    flag: '--angle',
    kind: 'number',
    group: 'video',
    label: 'Angle',
    help: 'Rotate the video content by a custom angle in degrees (clockwise).',
    placeholder: '0',
  },
  {
    key: 'orientation',
    flag: '--orientation',
    kind: 'enum',
    group: 'video',
    label: 'Orientation',
    help: 'Shortcut that sets both display orientation and record orientation.',
    choices: ORIENTATIONS,
  },
  {
    key: 'capture-orientation',
    flag: '--capture-orientation',
    kind: 'enum',
    group: 'video',
    label: 'Capture orientation',
    help: 'Set the capture orientation. A leading @ locks the rotation relative to the device.',
    choices: [
      ...ORIENTATIONS,
      ...choices('@', '@0', '@90', '@180', '@270', '@flip0', '@flip90', '@flip180', '@flip270'),
    ],
    placeholder: '0',
  },
  {
    key: 'display-orientation',
    flag: '--display-orientation',
    kind: 'enum',
    group: 'video',
    label: 'Display orientation',
    help: 'Set the initial display orientation.',
    choices: ORIENTATIONS,
    placeholder: '0',
  },
  {
    key: 'hwdec',
    flag: '--hwdec',
    kind: 'enum',
    group: 'video',
    label: 'Hardware decoding',
    help: 'Configure hardware video decoding on the computer. vaapi is Linux only.',
    choices: [
      { value: 'auto', label: 'auto', note: 'first available hardware decoder, else software' },
      { value: 'disabled', label: 'disabled', note: 'always software' },
      { value: 'vaapi', label: 'vaapi', note: 'Linux' },
      { value: 'd3d11va', label: 'd3d11va', note: 'Windows only' },
      { value: 'videotoolbox', label: 'videotoolbox', note: 'macOS only' },
    ],
    placeholder: 'auto',
  },
  {
    key: 'render-driver',
    flag: '--render-driver',
    kind: 'enum',
    group: 'video',
    label: 'Render driver',
    help: 'Hint to SDL for the render driver. Linux-relevant values are opengl, opengles2, vulkan, gpu and software.',
    choices: choices(
      'opengl',
      'opengles2',
      'vulkan',
      'gpu',
      'software',
      'direct3d',
      'direct3d11',
      'direct3d12',
      'metal',
    ),
  },
  {
    key: 'render-fit',
    flag: '--render-fit',
    kind: 'enum',
    group: 'video',
    label: 'Render fit',
    help: 'How the video fits the window. Default is letterbox, or unscaled with --flex-display.',
    choices: [
      { value: 'letterbox', label: 'letterbox', note: 'preserve aspect ratio' },
      { value: 'stretched', label: 'stretched', note: 'fill window, may distort' },
      { value: 'unscaled', label: 'unscaled', note: 'no scaling' },
    ],
  },
  {
    key: 'no-playback',
    flag: '--no-playback',
    short: 'N',
    kind: 'boolean',
    group: 'video',
    label: 'Disable video and audio playback',
    help: 'Mirror without playing video or audio on the computer (same as --no-video-playback --no-audio-playback).',
  },
  {
    key: 'no-video-playback',
    flag: '--no-video-playback',
    kind: 'boolean',
    group: 'video',
    label: 'Disable video playback',
    help: 'Disable video playback on the computer (the stream still decodes toward a sink such as recording).',
  },
  {
    key: 'no-window',
    flag: '--no-window',
    kind: 'boolean',
    group: 'video',
    label: 'No window',
    help: 'Disable the scrcpy window. Implies --no-video-playback.',
  },
  {
    key: 'no-mipmaps',
    flag: '--no-mipmaps',
    kind: 'boolean',
    group: 'video',
    label: 'No mipmaps',
    help: 'Disable mipmap generation used to improve downscaling quality.',
  },
  {
    key: 'print-fps',
    flag: '--print-fps',
    kind: 'boolean',
    group: 'video',
    label: 'Print FPS',
    help: 'Start the FPS counter and print frame rate logs to the console.',
  },
  {
    key: 'no-downsize-on-error',
    flag: '--no-downsize-on-error',
    kind: 'boolean',
    group: 'video',
    label: 'Do not downsize on error',
    help: 'Disable the automatic retry with a lower definition when MediaCodec fails.',
  },
  {
    key: 'ignore-video-encoder-constraints',
    flag: '--ignore-video-encoder-constraints',
    kind: 'boolean',
    group: 'video',
    label: 'Ignore encoder constraints',
    help: 'Do not consider reported video encoder capabilities. Useful if the reported capabilities are wrong.',
  },
  {
    key: 'min-size-alignment',
    flag: '--min-size-alignment',
    kind: 'enum',
    group: 'video',
    label: 'Min size alignment',
    help: 'Minimum video size alignment; a power of two. Default is 1.',
    choices: choices('1', '2', '4', '8', '16'),
  },

  /* ------------------------------------------------------------ audio */
  {
    key: 'no-audio',
    flag: '--no-audio',
    kind: 'boolean',
    group: 'audio',
    label: 'Disable audio',
    help: 'Disable audio forwarding.',
  },
  {
    key: 'audio-source',
    flag: '--audio-source',
    kind: 'enum',
    group: 'audio',
    label: 'Audio source',
    help: 'Select the audio source. Default is output.',
    choices: choices(
      'output',
      'playback',
      'mic',
      'mic-unprocessed',
      'mic-camcorder',
      'mic-voice-recognition',
      'mic-voice-communication',
      'voice-call',
      'voice-call-uplink',
      'voice-call-downlink',
      'voice-performance',
    ),
    placeholder: 'output',
  },
  {
    key: 'audio-codec',
    flag: '--audio-codec',
    kind: 'enum',
    group: 'audio',
    label: 'Audio codec',
    help: 'Select the audio codec. Default is opus.',
    choices: choices('opus', 'aac', 'flac', 'raw'),
  },
  {
    key: 'audio-bit-rate',
    flag: '--audio-bit-rate',
    kind: 'string',
    group: 'audio',
    label: 'Audio bit rate',
    help: "Encode audio at the given bit rate in bits/s. Suffixes 'K' and 'M' are supported.",
    placeholder: '128K',
  },
  {
    key: 'audio-encoder',
    flag: '--audio-encoder',
    kind: 'string',
    group: 'audio',
    label: 'Audio encoder',
    help: 'Use a specific MediaCodec audio encoder. List available encoders to fill this in.',
    placeholder: 'encoder name',
  },
  {
    key: 'audio-codec-options',
    flag: '--audio-codec-options',
    kind: 'string',
    group: 'audio',
    label: 'Codec options',
    help: 'Comma-separated key[:type]=value options passed to the device audio encoder.',
    placeholder: 'flac-compression-level=8',
  },
  {
    key: 'audio-buffer',
    flag: '--audio-buffer',
    kind: 'number',
    group: 'audio',
    label: 'Audio buffer (ms)',
    help: 'Audio buffering delay. Lower values reduce latency but risk underruns. Default is 50.',
    placeholder: '50',
  },
  {
    key: 'audio-output-buffer',
    flag: '--audio-output-buffer',
    kind: 'number',
    group: 'audio',
    label: 'SDL output buffer (ms)',
    help: 'Size of the SDL audio output buffer. Default is 10. Change only if needed.',
    placeholder: '10',
  },
  {
    key: 'audio-dup',
    flag: '--audio-dup',
    kind: 'boolean',
    group: 'audio',
    label: 'Duplicate audio',
    help: 'Capture audio and keep playing it on the device. Only with --audio-source=playback.',
  },
  {
    key: 'no-audio-playback',
    flag: '--no-audio-playback',
    kind: 'boolean',
    group: 'audio',
    label: 'Disable audio playback',
    help: 'Disable audio playback on the computer.',
  },
  {
    key: 'require-audio',
    flag: '--require-audio',
    kind: 'boolean',
    group: 'audio',
    label: 'Require audio',
    help: 'Fail if audio is enabled but does not work, instead of mirroring video only.',
  },

  /* ---------------------------------------------------------- control */
  {
    key: 'no-control',
    flag: '--no-control',
    short: 'n',
    kind: 'boolean',
    group: 'control',
    label: 'Disable control',
    help: 'Mirror the device read-only: no keyboard, mouse or touch injection.',
  },
  {
    key: 'keyboard',
    flag: '--keyboard',
    kind: 'enum',
    group: 'control',
    label: 'Keyboard mode',
    help: 'How keyboard input is sent. Shortcut: -K = uhid (or aoa with --otg).',
    choices: [
      { value: 'disabled', label: 'disabled' },
      { value: 'sdk', label: 'sdk', note: 'Android API events' },
      { value: 'uhid', label: 'uhid', note: 'emulated HID device' },
      { value: 'aoa', label: 'aoa', note: 'USB only' },
    ],
  },
  {
    key: 'mouse',
    flag: '--mouse',
    kind: 'enum',
    group: 'control',
    label: 'Mouse mode',
    help: 'How mouse input is sent. Shortcut: -M = uhid (or aoa with --otg).',
    choices: [
      { value: 'disabled', label: 'disabled' },
      { value: 'sdk', label: 'sdk', note: 'Android API events' },
      { value: 'uhid', label: 'uhid', note: 'emulated HID device' },
      { value: 'aoa', label: 'aoa', note: 'USB only' },
    ],
  },
  {
    key: 'gamepad',
    flag: '--gamepad',
    kind: 'enum',
    group: 'control',
    label: 'Gamepad mode',
    help: 'How gamepad input is sent. Shortcut: -G = uhid (or aoa with --otg).',
    choices: [
      { value: 'disabled', label: 'disabled' },
      { value: 'uhid', label: 'uhid', note: 'emulated HID device' },
      { value: 'aoa', label: 'aoa', note: 'USB only' },
    ],
  },
  {
    key: 'mouse-bind',
    flag: '--mouse-bind',
    kind: 'string',
    group: 'control',
    label: 'Mouse button bindings',
    help: "One or two sequences of exactly 4 characters: '+', '-', 'b', 'h', 's', 'n' for right, middle, 4th and 5th click.",
    placeholder: 'bhsn:++++',
  },
  {
    key: 'otg',
    flag: '--otg',
    kind: 'boolean',
    group: 'control',
    label: 'OTG mode',
    help: 'Simulate a physical keyboard and mouse over USB. Mirroring is disabled. USB only.',
  },
  {
    key: 'prefer-text',
    flag: '--prefer-text',
    kind: 'boolean',
    group: 'control',
    label: 'Prefer text events',
    help: 'Inject alpha characters and space as text instead of key events.',
  },
  {
    key: 'raw-key-events',
    flag: '--raw-key-events',
    kind: 'boolean',
    group: 'control',
    label: 'Raw key events',
    help: 'Inject key events for all input keys and ignore text events.',
  },
  {
    key: 'no-key-repeat',
    flag: '--no-key-repeat',
    kind: 'boolean',
    group: 'control',
    label: 'No key repeat',
    help: 'Do not forward repeated key events while a key is held down.',
  },
  {
    key: 'no-mouse-hover',
    flag: '--no-mouse-hover',
    kind: 'boolean',
    group: 'control',
    label: 'No mouse hover',
    help: 'Do not forward mouse hover (motion without clicks) events.',
  },
  {
    key: 'legacy-paste',
    flag: '--legacy-paste',
    kind: 'boolean',
    group: 'control',
    label: 'Legacy paste',
    help: 'Inject the computer clipboard as key events on Ctrl+v instead of setting the device clipboard.',
  },
  {
    key: 'no-clipboard-autosync',
    flag: '--no-clipboard-autosync',
    kind: 'boolean',
    group: 'control',
    label: 'No clipboard autosync',
    help: 'Disable automatic clipboard synchronization between computer and device.',
  },
  {
    key: 'shortcut-mod',
    flag: '--shortcut-mod',
    kind: 'string',
    group: 'control',
    label: 'Shortcut modifier',
    help: 'Keys used for shortcuts: lctrl, rctrl, lalt, ralt, lsuper, rsuper. Comma-separated. Default is lalt,lsuper.',
    placeholder: 'lalt,lsuper',
  },
  {
    key: 'start-app',
    flag: '--start-app',
    kind: 'string',
    group: 'control',
    label: 'Start app',
    help: "Package name to launch. Prefix '?' matches a name prefix, '+' force-stops first (for example +?firefox).",
    placeholder: 'org.mozilla.firefox',
  },

  /* ----------------------------------------------------------- window */
  {
    key: 'always-on-top',
    flag: '--always-on-top',
    kind: 'boolean',
    group: 'window',
    label: 'Always on top',
    help: 'Keep the scrcpy window above other windows.',
  },
  {
    key: 'fullscreen',
    flag: '--fullscreen',
    short: 'f',
    kind: 'boolean',
    group: 'window',
    label: 'Fullscreen',
    help: 'Start in fullscreen.',
  },
  {
    key: 'window-title',
    flag: '--window-title',
    kind: 'string',
    group: 'window',
    label: 'Window title',
    help: 'Set a custom window title.',
    placeholder: 'ADB Local',
  },
  {
    key: 'window-x',
    flag: '--window-x',
    kind: 'string',
    group: 'window',
    label: 'Window X',
    help: 'Initial window horizontal position.',
    placeholder: 'auto',
  },
  {
    key: 'window-y',
    flag: '--window-y',
    kind: 'string',
    group: 'window',
    label: 'Window Y',
    help: 'Initial window vertical position.',
    placeholder: 'auto',
  },
  {
    key: 'window-width',
    flag: '--window-width',
    kind: 'number',
    group: 'window',
    label: 'Window width',
    help: 'Initial window width. 0 means automatic.',
    placeholder: '0',
  },
  {
    key: 'window-height',
    flag: '--window-height',
    kind: 'number',
    group: 'window',
    label: 'Window height',
    help: 'Initial window height. 0 means automatic.',
    placeholder: '0',
  },
  {
    key: 'window-borderless',
    flag: '--window-borderless',
    kind: 'boolean',
    group: 'window',
    label: 'Borderless window',
    help: 'Disable window decorations.',
  },
  {
    key: 'no-window-aspect-ratio-lock',
    flag: '--no-window-aspect-ratio-lock',
    kind: 'boolean',
    group: 'window',
    label: 'No aspect ratio lock',
    help: 'Allow resizing the window to any aspect ratio.',
  },
  {
    key: 'background-color',
    flag: '--background-color',
    kind: 'string',
    group: 'window',
    label: 'Background color',
    help: 'Window background color as #RGB or #RRGGBB.',
    placeholder: '#222',
  },

  /* ----------------------------------------------------------- camera */
  {
    key: 'camera-id',
    flag: '--camera-id',
    kind: 'string',
    group: 'camera',
    label: 'Camera ID',
    help: 'Mirror a specific camera. List camera IDs to fill this in.',
    placeholder: '0',
  },
  {
    key: 'camera-facing',
    flag: '--camera-facing',
    kind: 'enum',
    group: 'camera',
    label: 'Camera facing',
    help: 'Select a camera by facing direction.',
    choices: choices('front', 'back', 'external'),
  },
  {
    key: 'camera-size',
    flag: '--camera-size',
    kind: 'string',
    group: 'camera',
    label: 'Camera size',
    help: 'Explicit camera capture size, width x height.',
    placeholder: '1920x1080',
  },
  {
    key: 'camera-ar',
    flag: '--camera-ar',
    kind: 'string',
    group: 'camera',
    label: 'Camera aspect ratio',
    help: 'Select a camera size by aspect ratio (+/- 10%): sensor, width:height, or a decimal such as 1.6.',
    placeholder: 'sensor',
  },
  {
    key: 'camera-fps',
    flag: '--camera-fps',
    kind: 'number',
    group: 'camera',
    label: 'Camera FPS',
    help: "Camera capture frame rate. Android's default (30) is used when omitted.",
    placeholder: '30',
  },
  {
    key: 'camera-high-speed',
    flag: '--camera-high-speed',
    kind: 'boolean',
    group: 'camera',
    label: 'High-speed capture',
    help: 'Enable high-speed camera capture. Restricted to sizes and frame rates listed by the device.',
  },
  {
    key: 'camera-torch',
    flag: '--camera-torch',
    kind: 'boolean',
    group: 'camera',
    label: 'Camera torch',
    help: 'Turn on the camera torch when capture starts.',
  },
  {
    key: 'camera-zoom',
    flag: '--camera-zoom',
    kind: 'string',
    group: 'camera',
    label: 'Camera zoom',
    help: 'Initial camera zoom value.',
    placeholder: '1.0',
  },

  /* ---------------------------------------------------------- display */
  {
    key: 'new-display',
    flag: '--new-display',
    kind: 'optional',
    group: 'display',
    label: 'New virtual display',
    help: 'Create a virtual display. Toggle for main display size; add a value such as 1920x1080/420 (density optional).',
    placeholder: '1920x1080/420',
  },
  {
    key: 'flex-display',
    flag: '--flex-display',
    short: 'x',
    kind: 'boolean',
    group: 'display',
    label: 'Resizable virtual display',
    help: 'Continuously resize the virtual display to match the window. Requires a new virtual display.',
  },
  {
    key: 'vd-name',
    flag: '--vd-name',
    kind: 'string',
    group: 'display',
    label: 'Virtual display name',
    help: 'Name of the virtual display created by scrcpy.',
    placeholder: 'scrcpy',
  },
  {
    key: 'vd-desktop-mode',
    flag: '--vd-desktop-mode',
    kind: 'boolean',
    group: 'display',
    label: 'Desktop mode',
    help: 'Make the virtual display eligible for desktop mode (Android 17+).',
  },
  {
    key: 'no-vd-destroy-content',
    flag: '--no-vd-destroy-content',
    kind: 'boolean',
    group: 'display',
    label: 'Keep apps when display closes',
    help: 'Move running apps to the main display instead of destroying them when the virtual display closes.',
  },
  {
    key: 'no-vd-system-decorations',
    flag: '--no-vd-system-decorations',
    kind: 'boolean',
    group: 'display',
    label: 'No system decorations',
    help: 'Disable system decorations on the virtual display.',
  },
  {
    key: 'display-id',
    flag: '--display-id',
    kind: 'string',
    group: 'display',
    label: 'Display ID',
    help: 'Mirror a specific display. List display IDs to fill this in. Default is 0.',
    placeholder: '0',
  },
  {
    key: 'display-ime-policy',
    flag: '--display-ime-policy',
    kind: 'enum',
    group: 'display',
    label: 'IME policy',
    help: 'Where the on-screen keyboard appears when using a virtual display.',
    choices: [
      { value: 'local', label: 'local', note: 'on the mirrored/virtual display' },
      { value: 'fallback', label: 'fallback', note: 'on the default display' },
      { value: 'hide', label: 'hide' },
    ],
  },

  /* -------------------------------------------------------- recording */
  {
    key: 'record',
    flag: '--record',
    short: 'r',
    kind: 'string',
    group: 'recording',
    label: 'Record to file',
    help: 'Record the screen to a file. Relative paths resolve inside the download folder.',
    placeholder: 'recording.mp4',
  },
  {
    key: 'record-format',
    flag: '--record-format',
    kind: 'enum',
    group: 'recording',
    label: 'Record format',
    help: 'Force the recording container/codec format instead of inferring it from the extension.',
    choices: choices('mp4', 'mkv', 'm4a', 'mka', 'opus', 'aac', 'flac', 'wav'),
  },
  {
    key: 'record-orientation',
    flag: '--record-orientation',
    kind: 'enum',
    group: 'recording',
    label: 'Record orientation',
    help: 'Set the recording orientation in degrees clockwise.',
    choices: choices('0', '90', '180', '270'),
    placeholder: '0',
  },
  {
    key: 'push-target',
    flag: '--push-target',
    kind: 'string',
    group: 'recording',
    label: 'Push target',
    help: 'Device directory used when files are dragged onto the scrcpy window.',
    placeholder: '/sdcard/Download/',
  },
  {
    key: 'v4l2-sink',
    flag: '--v4l2-sink',
    kind: 'string',
    group: 'recording',
    label: 'V4L2 sink',
    help: 'Output video to a v4l2loopback device. Linux only.',
    placeholder: '/dev/video2',
  },
  {
    key: 'v4l2-buffer',
    flag: '--v4l2-buffer',
    kind: 'number',
    group: 'recording',
    label: 'V4L2 buffer (ms)',
    help: 'Buffering delay before pushing frames to V4L2. Linux only. Default is 0.',
    placeholder: '0',
  },

  /* ----------------------------------------------------------- device */
  {
    key: 'stay-awake',
    flag: '--stay-awake',
    short: 'w',
    kind: 'boolean',
    group: 'device',
    label: 'Stay awake',
    help: 'Keep the device awake while scrcpy runs when plugged in.',
  },
  {
    key: 'turn-screen-off',
    flag: '--turn-screen-off',
    short: 'S',
    kind: 'boolean',
    group: 'device',
    label: 'Turn screen off',
    help: 'Turn the device screen off immediately while mirroring continues.',
  },
  {
    key: 'keep-active',
    flag: '--keep-active',
    kind: 'boolean',
    group: 'device',
    label: 'Keep active',
    help: 'Keep the screen on by simulating user activity.',
  },
  {
    key: 'power-off-on-close',
    flag: '--power-off-on-close',
    kind: 'boolean',
    group: 'device',
    label: 'Power off on close',
    help: 'Turn the device screen off when scrcpy exits.',
  },
  {
    key: 'no-power-on',
    flag: '--no-power-on',
    kind: 'boolean',
    group: 'device',
    label: 'Do not power on',
    help: 'Do not turn the device screen on when scrcpy starts.',
  },
  {
    key: 'screen-off-timeout',
    flag: '--screen-off-timeout',
    kind: 'number',
    group: 'device',
    label: 'Screen off timeout (s)',
    help: 'Screen off timeout to use while scrcpy runs; the original value is restored on exit.',
    placeholder: 'device default',
  },
  {
    key: 'show-touches',
    flag: '--show-touches',
    short: 't',
    kind: 'boolean',
    group: 'device',
    label: 'Show touches',
    help: 'Show physical touches on the device screen while running.',
  },
  {
    key: 'no-cleanup',
    flag: '--no-cleanup',
    kind: 'boolean',
    group: 'device',
    label: 'No cleanup on exit',
    help: 'Restore nothing on exit: server binary, show touches, stay awake and power mode are left as they are.',
  },
  {
    key: 'time-limit',
    flag: '--time-limit',
    kind: 'number',
    group: 'device',
    label: 'Time limit (s)',
    help: 'Maximum mirroring time in seconds. 0 means no limit.',
    placeholder: '0',
  },
  {
    key: 'disable-screensaver',
    flag: '--disable-screensaver',
    kind: 'boolean',
    group: 'device',
    label: 'Disable screensaver',
    help: 'Disable the computer screensaver while scrcpy is running.',
  },
  {
    key: 'no-terminal-title',
    flag: '--no-terminal-title',
    kind: 'boolean',
    group: 'device',
    label: 'No terminal title',
    help: 'Disable terminal title updates.',
  },
  {
    key: 'pause-on-exit',
    flag: '--pause-on-exit',
    kind: 'optional',
    group: 'device',
    label: 'Pause on exit',
    help: 'Pause on exit so terminal output can be read. Toggle for "true", or give false / if-error.',
    placeholder: 'if-error',
  },
  {
    key: 'verbosity',
    flag: '--verbosity',
    short: 'V',
    kind: 'enum',
    group: 'device',
    label: 'Log level',
    help: 'scrcpy log level. Default is info.',
    choices: choices('verbose', 'debug', 'info', 'warn', 'error'),
  },

  /* -------------------------------------------------------- connection */
  {
    key: 'select-usb',
    flag: '--select-usb',
    short: 'd',
    kind: 'boolean',
    group: 'connection',
    label: 'Select the USB device',
    help: 'Use the USB device when several are connected. Replaces the device serial selector.',
    selector: true,
  },
  {
    key: 'select-tcpip',
    flag: '--select-tcpip',
    short: 'e',
    kind: 'boolean',
    group: 'connection',
    label: 'Select the TCP/IP device',
    help: 'Use the TCP/IP device when several are connected. Replaces the device serial selector.',
    selector: true,
  },
  {
    key: 'tcpip',
    flag: '--tcpip',
    kind: 'optional',
    group: 'connection',
    label: 'Connect over TCP/IP',
    help: 'Enable TCP/IP mode and reconnect over Wi-Fi. Optionally give [+]<ip>[:<port>]; a + forces reconnection.',
    placeholder: '+192.168.1.5:5555',
  },
  {
    key: 'force-adb-forward',
    flag: '--force-adb-forward',
    kind: 'boolean',
    group: 'connection',
    label: 'Force adb forward',
    help: 'Do not attempt adb reverse to connect to the device.',
  },
  {
    key: 'tunnel-host',
    flag: '--tunnel-host',
    kind: 'string',
    group: 'connection',
    label: 'Tunnel host',
    help: 'IP address of the adb tunnel to reach the scrcpy server. Implies --force-adb-forward. Default is localhost.',
    placeholder: 'localhost',
  },
  {
    key: 'tunnel-port',
    flag: '--tunnel-port',
    kind: 'number',
    group: 'connection',
    label: 'Tunnel port',
    help: 'TCP port of the adb tunnel. Implies --force-adb-forward. Default 0 uses the local tunnel port.',
    placeholder: '0',
  },
  {
    key: 'port',
    flag: '--port',
    short: 'p',
    kind: 'string',
    group: 'connection',
    label: 'Client port',
    help: 'TCP port or port range used by the client to listen. Default 27183:27199.',
    placeholder: '27183:27199',
  },
  {
    key: 'kill-adb-on-close',
    flag: '--kill-adb-on-close',
    kind: 'boolean',
    group: 'connection',
    label: 'Kill adb on close',
    help: 'Kill the adb server when scrcpy terminates.',
  },
]

export const SCRCPY_OPTION_MAP: ReadonlyMap<string, ScrcpyOptionDef> = new Map(
  SCRCPY_OPTIONS.map((option) => [option.key, option]),
)

/** Launch presets. Applying a preset replaces the current option state. */
export const SCRCPY_PRESETS: readonly ScrcpyPreset[] = [
  {
    id: 'mirror',
    name: 'Mirror and control',
    summary: 'scrcpy defaults: video and audio forwarded, keyboard and mouse control enabled.',
    state: {},
  },
  {
    id: 'readonly',
    name: 'Mirror only',
    summary: 'View the device without sending any input.',
    state: { 'no-control': true },
  },
  {
    id: 'low-bandwidth',
    name: 'Low bandwidth',
    summary: '1024 px, 2 Mbps and 30 fps for congested Wi-Fi.',
    state: { 'max-size': '1024', 'video-bit-rate': '2M', 'max-fps': '30' },
  },
  {
    id: 'virtual-display',
    name: 'Virtual display',
    summary: 'Create a separate virtual display on the device.',
    state: { 'new-display': true },
  },
  {
    id: 'camera',
    name: 'Camera',
    summary: 'Mirror the back camera instead of the screen.',
    state: { 'video-source': 'camera', 'camera-facing': 'back' },
  },
  {
    id: 'otg',
    name: 'OTG keyboard and mouse',
    summary: 'Simulate a USB keyboard and mouse. No mirroring; USB only.',
    state: { otg: true },
  },
  {
    id: 'record-only',
    name: 'Record only',
    summary: 'Record to recording.mp4 without opening a scrcpy window.',
    state: { 'no-window': true, record: 'recording.mp4' },
  },
  {
    id: 'audio-only',
    name: 'Audio only',
    summary: 'Forward audio without video (plays on the computer).',
    state: { 'no-video': true },
  },
]

export const DEFAULT_SCRCPY_STATE: ScrcpyState = {}

export interface BuildScrcpyOptions {
  /** Device serial. Used as -s unless a selector flag overrides it. */
  serial?: string
}

function enabled(value: ScrcpyValue | undefined): boolean {
  return value === true
}

function nonEmpty(value: ScrcpyValue | undefined): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Build the scrcpy argument vector from option state. Pure: no process is spawned.
 * Values equal to the scrcpy default are omitted, leaving scrcpy's own defaults intact.
 */
export function buildScrcpyArgs(state: ScrcpyState, options: BuildScrcpyOptions = {}): string[] {
  const args: string[] = []

  const usesUsbSelector = enabled(state['select-usb'])
  const usesTcpipSelector = enabled(state['select-tcpip'])
  if (usesUsbSelector) {
    args.push('--select-usb')
  } else if (usesTcpipSelector) {
    args.push('--select-tcpip')
  } else if (options.serial) {
    args.push('-s', options.serial)
  }

  for (const option of SCRCPY_OPTIONS) {
    if (option.selector) continue
    const value = state[option.key]
    switch (option.kind) {
      case 'boolean': {
        if (enabled(value)) args.push(option.flag)
        break
      }
      case 'optional': {
        if (value === true) {
          args.push(option.flag)
        } else {
          const text = nonEmpty(value)
          if (text) args.push(`${option.flag}=${text}`)
        }
        break
      }
      case 'enum': {
        const text = nonEmpty(value)
        if (text && (!option.choices || option.choices.some((choice) => choice.value === text))) {
          args.push(`${option.flag}=${text}`)
        }
        break
      }
      case 'number':
      case 'string': {
        const text = nonEmpty(value)
        if (text) args.push(`${option.flag}=${text}`)
        break
      }
    }
  }

  return args
}

/** Copyable command line for the preview. */
export function buildScrcpyCommand(state: ScrcpyState, options: BuildScrcpyOptions = {}): string {
  return formatCommand('scrcpy', buildScrcpyArgs(state, options))
}

export function countActiveOptions(state: ScrcpyState): number {
  let count = 0
  for (const option of SCRCPY_OPTIONS) {
    const value = state[option.key]
    if (option.kind === 'boolean') {
      if (enabled(value)) count += 1
    } else if (nonEmpty(value) || value === true) {
      count += 1
    }
  }
  return count
}

/** Non-blocking hints about combinations scrcpy ignores or rejects. */
export function scrcpyWarnings(state: ScrcpyState): string[] {
  const warnings: string[] = []
  const has = (key: string) => enabled(state[key])
  const isSet = (key: string) => {
    const v = state[key]
    return v === true || (typeof v === 'string' && v.trim().length > 0)
  }
  const text = (key: string) => nonEmpty(state[key])
  const virtualDisplay = isSet('new-display')

  if (has('select-usb') && has('select-tcpip')) {
    warnings.push('Select USB and Select TCP/IP cannot both be on; the USB selector is used.')
  }
  if (has('otg') && virtualDisplay) {
    warnings.push('OTG mode disables mirroring; virtual display options have no effect.')
  }
  if (has('flex-display') && !virtualDisplay) {
    warnings.push(
      'Resizable virtual display needs New virtual display to be enabled with a value or bare toggle.',
    )
  }
  for (const key of [
    'vd-name',
    'vd-desktop-mode',
    'no-vd-destroy-content',
    'no-vd-system-decorations',
  ]) {
    if (isSet(key) && !virtualDisplay) {
      warnings.push(
        `"${SCRCPY_OPTION_MAP.get(key)?.label ?? key}" only applies to a new virtual display.`,
      )
    }
  }

  const cameraKeys = SCRCPY_OPTIONS.filter((o) => o.group === 'camera' && isSet(o.key)).map(
    (o) => o.label,
  )
  if (cameraKeys.length > 0 && text('video-source') !== 'camera') {
    warnings.push('Camera options are set but Video source is not camera; scrcpy will ignore them.')
  }
  if (text('video-source') === 'camera' && has('no-video')) {
    warnings.push('Disable video is on, so camera mirroring is disabled too.')
  }
  if (has('audio-dup') && text('audio-source') !== 'playback') {
    warnings.push('Duplicate audio only works with Audio source set to playback.')
  }
  if (text('record-format') && !text('record')) {
    warnings.push('Record format is set but no recording file is chosen.')
  }
  if (text('record-orientation') && !text('record')) {
    warnings.push('Record orientation is set but no recording file is chosen.')
  }
  return warnings
}

/** Every long flag the generated argument builder can emit. Used by the coverage test. */
export function emitterFlags(): string[] {
  return SCRCPY_OPTIONS.map((option) => option.flag)
}

/** Keys that are actions rather than launch options; exposed as buttons in the Mirror panel. */
export const SCRCPY_LIST_ACTIONS: readonly {
  kind: 'apps' | 'displays' | 'cameras' | 'camera-sizes' | 'encoders'
  flag: string
  label: string
}[] = [
  { kind: 'apps', flag: '--list-apps', label: 'List apps' },
  { kind: 'displays', flag: '--list-displays', label: 'List displays' },
  { kind: 'cameras', flag: '--list-cameras', label: 'List cameras' },
  { kind: 'camera-sizes', flag: '--list-camera-sizes', label: 'List camera sizes' },
  { kind: 'encoders', flag: '--list-encoders', label: 'List encoders' },
]

export function listActionArgs(kind: string, serial?: string): string[] {
  const action = SCRCPY_LIST_ACTIONS.find((a) => a.kind === kind)
  const args = serial ? ['-s', serial] : []
  if (action) args.push(action.flag)
  return args
}
