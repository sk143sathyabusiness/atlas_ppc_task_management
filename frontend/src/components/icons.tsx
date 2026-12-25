import type { SVGProps } from 'react'

// A small, dependency-free stroke icon set. Every icon inherits `currentColor`
// so it can sit on any surface without extra styling.
const PATHS = {
  dashboard: 'M3 10.5 12 3l9 7.5M5.5 9.5V20h13V9.5',
  insights: 'M4 19V5M4 19h16M8 16V11M12.5 16V7M17 16v-3',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  users:
    'M16 19v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V19M9.5 9.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM21 19v-1.5a4 4 0 0 0-3-3.87M16.5 3.13a4 4 0 0 1 0 7.75',
  shield: 'M12 3l7.5 3v5.4c0 4.4-3 8.1-7.5 9.6-4.5-1.5-7.5-5.2-7.5-9.6V6L12 3Z',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  calendar: 'M7 3v3M17 3v3M3.5 9.5h17M4 5.5h16v15H4z',
  clock: 'M12 7v5l3.5 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  alert: 'M12 8.5v4.5M12 17h.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z',
  activity: 'M3 12h4l2.5-6 4 12L16 12h5',
  archive: 'M3.5 7.5h17M5.5 7.5V19h13V7.5M9 3.5h6v4H9zM9.5 12h5',
  revoke: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  key: 'M14.5 9.5a4 4 0 1 1-4.1 4.9L4 20.8l-1.3-1.3 1.8-1.8 1.6 1.6 1.6-1.6-1.6-1.6 2.4-2.4a4 4 0 0 1 5.9-4.2',
  lock: 'M6.5 10.5h11V20h-11zM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3',
  plus: 'M12 5v14M5 12h14',
  check: 'M4.5 12.5 9.5 17.5 20 7',
  checkCircle: 'M21 11.5V12a9 9 0 1 1-5.3-8.2M8.5 11.5l3 3 8.5-8.5',
  x: 'M6 6l12 12M18 6 6 18',
  chevronRight: 'M9 5l7 7-7 7',
  chevronDown: 'M5 9l7 7 7-7',
  chevronLeft: 'M15 5l-7 7 7 7',
  arrowRight: 'M4 12h15M13 6l6 6-6 6',
  search: 'M20 20l-3.6-3.6M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  filter: 'M3.5 5.5h17l-6.5 7.5V20l-4-2v-5L3.5 5.5Z',
  logout: 'M9 20H4.5V4H9M15.5 8l4 4-4 4M9.5 12h10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm0 3.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  trending: 'M3 17l5.5-5.5 3.5 3.5L21 6M15.5 6H21v5.5',
  layers: 'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5',
  building: 'M5 20V5.5h9V20M14 9.5h5V20M8 8.5h3M8 12h3M8 15.5h3M17 12.5h.01M17 16h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5a7.5 7.5 0 0 1 15 0',
  mail: 'M3.5 6.5h17v11h-17zM3.5 7l8.5 6 8.5-6',
  external: 'M14 4h6v6M20 4l-8.5 8.5M18 14v5.5H4.5V5.5H10',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  play: 'M8 5.5v13l11-6.5-11-6.5Z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  inbox: 'M3.5 13.5h4l1.5 3h6l1.5-3h4M4.5 13.5 6.5 5h11l2 8.5V20h-15v-6.5Z',
  flame: 'M12 3s5 4.2 5 8.5A5 5 0 0 1 7 11.5C7 8.4 9 6.5 9 6.5s.5 2 1.5 2.5S12 6 12 3Z',
  book: 'M4 4.5h6a3 3 0 0 1 3 3V20a2.5 2.5 0 0 0-2.5-2.5H4v-13ZM20 4.5h-3.5A3.5 3.5 0 0 0 13 8v12a2.5 2.5 0 0 1 2.5-2.5H20v-13Z',
  settings:
    'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z',
} as const

export type IconName = keyof typeof PATHS

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.75,
  ...rest
}: { name: IconName; size?: number; strokeWidth?: number } & Omit<
  SVGProps<SVGSVGElement>,
  'name' | 'width' | 'height'
>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
