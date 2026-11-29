/** Stroke icons, drawn inline so they take the text colour. */
const props = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  'aria-hidden': true,
} as const;

export const IconBack = () => (
  <svg {...props}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);
export const IconClose = () => (
  <svg {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const IconStats = () => (
  <svg {...props}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </svg>
);
export const IconSettings = () => (
  <svg {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
  </svg>
);
export const IconGrid = () => (
  <svg {...props}>
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
  </svg>
);
export const IconKeypad = () => (
  <svg {...props}>
    <path d="M4 5h4M10 5h4M16 5h4M4 11h4M10 11h4M16 11h4M4 17h4M10 17h4M16 17h4" />
  </svg>
);
export const IconHandle = () => (
  <svg {...props} width={18} height={18}>
    <path d="M5 9h14M5 15h14" />
  </svg>
);
export const IconUp = () => (
  <svg {...props} width={18} height={18}>
    <path d="M6 15l6-6 6 6" />
  </svg>
);
export const IconDown = () => (
  <svg {...props} width={18} height={18}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
export const IconBoard = () => (
  <svg {...props}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.2" />
  </svg>
);
