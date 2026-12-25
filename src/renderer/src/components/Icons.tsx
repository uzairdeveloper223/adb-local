import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function Icon({ size = 16, children, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export const IconLink = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 14 14 10" />
    <path d="M8 12H4V4H12V8" />
    <path d="M12 20H20V12H16" />
  </Icon>
)

export const IconPhone = (p: IconProps) => (
  <Icon {...p}>
    <rect x="6" y="3" width="12" height="18" />
    <path d="M10 18H14" />
  </Icon>
)

export const IconMirror = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="4" width="14" height="12" />
    <path d="M7 21H21V9" />
    <path d="M7 21V16M7 21L17 10" />
  </Icon>
)

export const IconTerminal = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="4" width="18" height="16" />
    <path d="M7 9L10 12L7 15" />
    <path d="M12 15H17" />
  </Icon>
)

export const IconLogcat = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 6H20M4 12H20M4 18H20" />
    <path d="M7 4V8M12 10V14M16 16V20" />
  </Icon>
)

export const IconFastboot = (p: IconProps) => (
  <Icon {...p}>
    <path d="M13 3L5 14H11L10 21L19 9H13L13 3Z" />
  </Icon>
)

export const IconSettings = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 7H20M4 17H20" />
    <rect x="8" y="4" width="4" height="6" />
    <rect x="13" y="14" width="4" height="6" />
  </Icon>
)

export const IconSun = (p: IconProps) => (
  <Icon {...p}>
    <rect x="9" y="9" width="6" height="6" />
    <path d="M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M19 5L17 7M7 17L5 19" />
  </Icon>
)

export const IconMoon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 14A8 8 0 1 1 10 4A7 7 0 0 0 20 14Z" />
  </Icon>
)

export const IconRefresh = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 12A8 8 0 1 1 17 6" />
    <path d="M17 2V6H21" />
  </Icon>
)

export const IconPlay = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4L19 12L7 20V4Z" />
  </Icon>
)

export const IconStop = (p: IconProps) => (
  <Icon {...p}>
    <rect x="6" y="6" width="12" height="12" />
  </Icon>
)

export const IconCopy = (p: IconProps) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" />
    <path d="M5 15V4H16" />
  </Icon>
)

export const IconCheck = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 12L10 18L20 6" />
  </Icon>
)

export const IconX = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6L18 18M18 6L6 18" />
  </Icon>
)

export const IconChevronRight = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 5L16 12L9 19" />
  </Icon>
)

export const IconChevronDown = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 9L12 16L19 9" />
  </Icon>
)

export const IconPlus = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5V19M5 12H19" />
  </Icon>
)

export const IconTrash = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7M10 11V16M14 11V16" />
  </Icon>
)

export const IconFolder = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 6H10L12 8H21V19H3V6Z" />
  </Icon>
)

export const IconCamera = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 8H7L9 5H15L17 8H21V19H3V8Z" />
    <rect x="9" y="10" width="6" height="6" />
  </Icon>
)

export const IconQr = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <path d="M14 14H17V17H14ZM17 17H21V21H17ZM14 20H17M20 14H21" />
  </Icon>
)

export const IconUsb = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21V4" />
    <path d="M12 4L9 7H15L12 4Z" />
    <path d="M12 15L7 11V8M12 17L17 13V10" />
    <rect x="4" y="6" width="3" height="3" />
    <rect x="16" y="8" width="3" height="3" />
  </Icon>
)

export const IconWifi = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 9C8 4 16 4 21 9" />
    <path d="M6 12.5C9.5 9 14.5 9 18 12.5" />
    <path d="M9 16C10.8 14.2 13.2 14.2 15 16" />
    <rect x="11" y="18" width="2" height="2" />
  </Icon>
)

export const IconInfo = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="3" width="18" height="18" />
    <path d="M12 11V17M12 7V8" />
  </Icon>
)

export const IconAlert = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3L22 20H2L12 3Z" />
    <path d="M12 9V14M12 17V18" />
  </Icon>
)

export const IconSave = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 4H17L20 7V20H4V4Z" />
    <path d="M8 4V9H15V4M8 20V14H16V20" />
  </Icon>
)

export const IconExternal = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 4H20V10" />
    <path d="M20 4L11 13" />
    <path d="M18 14V20H4V6H10" />
  </Icon>
)

export const IconDownload = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3V15M7 10L12 15L17 10" />
    <path d="M4 19H20" />
  </Icon>
)

export const IconLogo = ({ size = 20, ...props }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    stroke="currentColor"
    strokeWidth={6}
    strokeLinecap="butt"
    strokeLinejoin="miter"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    <path d="M25 12H10V52H25" />
    <path d="M39 12H54V52H39" />
    <rect x="28" y="28" width="8" height="8" fill="currentColor" stroke="none" />
  </svg>
)
