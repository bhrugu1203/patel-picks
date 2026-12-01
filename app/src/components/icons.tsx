import type { SVGProps } from 'react'

// Small stroke icon set (24px grid, currentColor) so the UI needs no icon font or extra package.
const base = (d: React.ReactNode) =>
  function Icon(p: SVGProps<SVGSVGElement>) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"
        strokeLinejoin="round" width={16} height={16} aria-hidden {...p}>
        {d}
      </svg>
    )
  }

export const IGrid = base(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>)
export const IUser = base(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>)
export const IChart = base(<path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-6" />)
export const IPulse = base(<path d="M3 12h4l3-8 4 16 3-8h4" />)
export const ILayers = base(<><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></>)
export const ICheck = base(<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2h9" /></>)
export const IWallet = base(<><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 15h2" /></>)
export const IShield = base(<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />)
export const IImage = base(<><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1.5" /><path d="M20 15l-5-5-9 10" /></>)
export const ISettings = base(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></>)
export const IMoon = base(<path d="M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z" />)
export const ISun = base(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>)
export const ISearch = base(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>)
export const IPlus = base(<path d="M12 5v14M5 12h14" />)
export const IDownload = base(<path d="M12 3v12M7 10l5 5 5-5M5 21h14" />)
export const IUpload = base(<path d="M12 21V9M7 14l5-5 5 5M5 3h14" />)
export const IArrowUp = base(<path d="M12 19V5M5 12l7-7 7 7" />)
export const IArrowDown = base(<path d="M12 5v14M19 12l-7 7-7-7" />)
export const IChevron = base(<path d="M9 18l6-6-6-6" />)
export const IBack = base(<path d="M15 18l-6-6 6-6" />)
export const IX = base(<path d="M18 6L6 18M6 6l12 12" />)
export const IInfo = base(<><circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" /></>)
export const IClock = base(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>)
export const ITrash = base(<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13a2 2 0 002 2h8a2 2 0 002-2l1-13M9 7V4h6v3" />)
export const IStar = base(<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />)
export const IAlert = base(<><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>)
export const ICheckSm = base(<path d="M5 12l5 5L20 7" />)
