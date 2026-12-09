import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--color-canvas)',
        surface: 'var(--color-surface)',
        'surface-2': 'var(--color-surface-2)',
        border: 'var(--color-border)',
        'border-strong': 'var(--color-border-strong)',
        ink: 'var(--color-ink)',
        'ink-2': 'var(--color-ink-2)',
        'ink-3': 'var(--color-ink-3)',
        'on-ink': 'var(--color-on-ink)',
        'on-accent': 'var(--color-on-accent)',
        accent: {
          DEFAULT: 'var(--color-accent)',
          hover: 'var(--color-accent-hover)',
          soft: 'var(--color-accent-soft)',
          border: 'var(--color-accent-border)',
          foreground: 'var(--color-on-accent)',
        },
        success: {
          DEFAULT: 'var(--color-success)',
          soft: 'var(--color-success-soft)',
        },
        warning: {
          DEFAULT: 'var(--color-warning)',
          soft: 'var(--color-warning-soft)',
        },
        danger: {
          DEFAULT: 'var(--color-danger)',
          soft: 'var(--color-danger-soft)',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      fontSize: {
        display: ['var(--text-display)', { lineHeight: 'var(--lh-display)', fontWeight: '600' }],
        title: ['var(--text-title)', { lineHeight: 'var(--lh-title)', fontWeight: '600' }],
        heading: ['var(--text-heading)', { lineHeight: 'var(--lh-heading)', fontWeight: '600' }],
        body: ['var(--text-body)', { lineHeight: 'var(--lh-body)', fontWeight: '400' }],
        label: ['var(--text-label)', { lineHeight: 'var(--lh-label)', fontWeight: '500' }],
        caption: ['var(--text-caption)', { lineHeight: 'var(--lh-caption)', fontWeight: '400' }],
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
      },
      minHeight: {
        touch: 'var(--size-touch-min)',
      },
      minWidth: {
        touch: 'var(--size-touch-min)',
      },
      boxShadow: {
        sheet: 'var(--shadow-sheet)',
      },
    },
  },
  plugins: [],
} satisfies Config;
