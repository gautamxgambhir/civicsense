import type { Config } from 'tailwindcss';

/** Every themeable colour is an RGB triplet CSS variable (see styles/globals.css), so light and dark share one set of class names. */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./components/**/*.{ts,tsx}', './app/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        base: {
          950: v('base-950'), 900: v('base-900'), 850: v('base-850'), 800: v('base-800'), 750: v('base-750'),
          700: v('base-700'), 600: v('base-600'), 500: v('base-500'), 400: v('base-400'),
        },
        border: { subtle: v('border-subtle'), default: v('border-default'), strong: v('border-strong') },
        text: { primary: v('text-primary'), secondary: v('text-secondary'), muted: v('text-muted'), disabled: v('text-disabled') },
        civic: {
          50: v('civic-50'), 100: v('civic-100'), 200: v('civic-200'), 300: v('civic-300'), 400: v('civic-400'),
          500: v('civic-500'), 600: v('civic-600'), 700: v('civic-700'), 800: v('civic-800'), 900: v('civic-900'),
        },
        'accent-fg': v('accent-fg'),
        danger: { DEFAULT: '#DC2626' },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Radius by hierarchy (measured from the reference): controls 10px, thumbnails 8px,
      // cards and panels 14px, dialogs 18px; anything you press in a row of options is a pill.
      borderRadius: { sm: '0.375rem', DEFAULT: '0.5rem', md: '0.625rem', lg: '0.875rem', xl: '1.125rem', '2xl': '1.25rem' },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
        sm: 'var(--shadow-card)',
        lg: 'var(--shadow-pop)',
      },
      maxWidth: { '8xl': '88rem' },
    },
  },
  plugins: [],
};
export default config;
