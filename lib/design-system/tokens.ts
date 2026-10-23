/**
 * Design System Tokens — DE TODO UN POQUITO
 * Centralized theme, colors, spacing, typography
 * Replaces scattered Tailwind literals
 */

export const TOKENS = {
  // ============================================
  // COLOR SEMANTIC
  // ============================================
  colors: {
    // Primary: blue, used for CTAs, active states, accents
    primary: '#2563eb',
    primary_light: '#dbeafe',
    primary_dark: '#1e40af',

    // Success: green, confirmations, approved states
    success: '#16a34a',
    success_light: '#dcfce7',
    success_dark: '#15803d',

    // Warning: orange, attention, caution, pending
    warning: '#ea580c',
    warning_light: '#fed7aa',
    warning_dark: '#c2410c',

    // Error: red, destruction, failures, alerts
    error: '#dc2626',
    error_light: '#fee2e2',
    error_dark: '#b91c1c',

    // Neutral scale
    neutral: {
      50: '#fafafa',
      100: '#f5f5f5',
      200: '#e5e5e5',
      300: '#d4d4d4',
      400: '#a3a3a3',
      500: '#737373',
      600: '#525252',
      700: '#404040',
      800: '#262626',
      900: '#171717',
      950: '#0a0a0a',
    },

    // Alias: match existing Tailwind config
    accent: '#2563eb', // = primary
    line: '#e5e5e5', // = neutral-200
    panel: '#fafafa', // = neutral-50 (light mode), neutral-900 (dark)
    muted: '#737373', // = neutral-500
    fg: '#171717', // = neutral-900 (light), neutral-50 (dark)
  },

  // ============================================
  // TYPOGRAPHY
  // ============================================
  typography: {
    // Display: large, bold, hero text
    display: {
      size: '32px',
      weight: '700',
      lineHeight: '1.2',
      family: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    },
    // Heading: section titles
    heading: {
      lg: { size: '24px', weight: '600', lineHeight: '1.4' },
      md: { size: '20px', weight: '600', lineHeight: '1.4' },
      sm: { size: '18px', weight: '600', lineHeight: '1.4' },
    },
    // Body: paragraphs, content
    body: {
      lg: { size: '16px', weight: '400', lineHeight: '1.6' },
      base: { size: '14px', weight: '400', lineHeight: '1.6' },
      sm: { size: '12px', weight: '400', lineHeight: '1.5' },
    },
    // Label: data, tokens, small captions
    label: {
      lg: { size: '12px', weight: '500', lineHeight: '1.4', family: '"Geist Mono", monospace' },
      base: { size: '11px', weight: '500', lineHeight: '1.4', family: '"Geist Mono", monospace' },
      sm: { size: '10px', weight: '500', lineHeight: '1.3', family: '"Geist Mono", monospace' },
    },
  },

  // ============================================
  // SPACING SCALE
  // ============================================
  spacing: {
    xs: '4px',  // Minimal
    sm: '8px',  // Small gaps
    md: '16px', // Default
    lg: '24px', // Large sections
    xl: '32px', // Extra large
    '2xl': '48px', // Page margins
  },

  // ============================================
  // BORDER RADIUS
  // ============================================
  radius: {
    none: '0px',
    sm: '4px',
    md: '8px',
    lg: '12px',
    xl: '16px',
    full: '9999px',
  },

  // ============================================
  // SHADOWS
  // ============================================
  shadows: {
    none: 'none',
    sm: '0 1px 2px rgba(0, 0, 0, 0.05)',
    md: '0 4px 6px rgba(0, 0, 0, 0.1)',
    lg: '0 10px 15px rgba(0, 0, 0, 0.1)',
    xl: '0 20px 25px rgba(0, 0, 0, 0.1)',
  },

  // ============================================
  // TRANSITIONS
  // ============================================
  transitions: {
    fast: '100ms',
    base: '200ms',
    slow: '300ms',
  },

  // ============================================
  // Z-INDEX SCALE
  // ============================================
  zIndex: {
    hide: '-1',
    base: '0',
    dropdown: '10',
    sticky: '20',
    fixed: '30',
    modal: '40',
    tooltip: '50',
  },
} as const;

// ============================================
// UTILITY: Color system for semantic states
// ============================================
export const SEMANTIC_COLORS = {
  success: TOKENS.colors.success,
  warning: TOKENS.colors.warning,
  error: TOKENS.colors.error,
  info: TOKENS.colors.primary,
};

export const SEMANTIC_BG = {
  success: TOKENS.colors.success_light,
  warning: TOKENS.colors.warning_light,
  error: TOKENS.colors.error_light,
  info: TOKENS.colors.primary_light,
};
