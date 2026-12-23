import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const base = (size = 16): IconProps => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
});

export const IconDrive = ({ size = 18 }: { size?: number }) => (
  <svg {...base(size)}>
    <rect x="2" y="5" width="20" height="14" rx="2.5" />
    <path d="M2 14h20" />
    <circle cx="6.5" cy="16.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="10" cy="16.5" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export const IconFolder = ({ size = 16 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M3 6.5A2 2 0 0 1 5 4.5h4.2l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </svg>
);

export const IconFile = ({ size = 16 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4" />
  </svg>
);

export const IconTrash = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M6 6l1 14h10l1-14" />
    <path d="M10 11v5M14 11v5" />
  </svg>
);

export const IconExternal = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M14 4h6v6" />
    <path d="M20 4l-9 9" />
    <path d="M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" />
  </svg>
);

export const IconCopy = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
  </svg>
);

export const IconRefresh = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M20 11a8 8 0 1 0-2 5.3" />
    <path d="M20 4v7h-7" />
  </svg>
);

export const IconDownload = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M12 4v11" />
    <path d="M7.5 11.5L12 16l4.5-4.5" />
    <path d="M4 19h16" />
  </svg>
);

export const IconSearch = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </svg>
);

export const IconShield = ({ size = 14 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z" />
  </svg>
);

export const IconSparkle = ({ size = 16 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7z" />
  </svg>
);

export const IconArrowUp = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M12 19V5" />
    <path d="M6 11l6-6 6 6" />
  </svg>
);

export const IconChevronRight = ({ size = 14 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const IconAlert = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M12 3l10 18H2z" />
    <path d="M12 10v4" />
    <circle cx="12" cy="17.5" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

export const IconCheck = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

export const IconClose = ({ size = 15 }: { size?: number }) => (
  <svg {...base(size)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const IconLogo = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#1e293b" />
    <rect x="4" y="5" width="11" height="10" rx="2" fill="#4f8cff" />
    <rect x="16.5" y="5" width="7.5" height="6" rx="1.8" fill="#60a5fa" opacity="0.85" />
    <rect x="16.5" y="12.5" width="7.5" height="10.5" rx="1.8" fill="#34d399" opacity="0.88" />
    <rect x="4" y="16.5" width="6.2" height="6.5" rx="1.6" fill="#f59e0b" opacity="0.9" />
    <rect x="11.5" y="16.5" width="3.5" height="6.5" rx="1.4" fill="#c084fc" opacity="0.9" />
  </svg>
);
