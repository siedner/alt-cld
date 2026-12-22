/** @type {import('tailwindcss').Config} */

// Every color lives in src/index.css as space-separated RGB channels, so opacity
// modifiers (bg-brand/15) keep working and both themes share one set of names.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

module.exports = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Planes, back to front
        frame: token('frame'),
        background: token('background'),
        sunken: token('sunken'),
        scrim: token('scrim'),
        control: token('control'),
        card: { DEFAULT: token('card'), foreground: token('foreground') },
        popover: { DEFAULT: token('popover'), foreground: token('foreground') },

        // Text
        foreground: token('foreground'),
        muted: { DEFAULT: token('sunken'), foreground: token('muted-foreground') },
        subtle: token('subtle'),

        // Brand: `brand` reads as text or line, `brand-fill` is the Aqua Splash swatch
        brand: {
          DEFAULT: token('brand'),
          fill: token('brand-fill'),
          'fill-hover': token('brand-fill-hover'),
        },
        'on-brand': token('on-brand'),

        // Status
        success: token('success'),
        warning: token('warning'),
        danger: { DEFAULT: token('danger'), solid: token('danger-solid') },

        // Hairlines and hover washes (alpha is part of the token)
        line: { DEFAULT: 'var(--line)', strong: 'var(--line-strong)' },
        fill: { DEFAULT: 'var(--fill)', strong: 'var(--fill-strong)' },

        // Names the shadcn/ui primitives expect
        primary: { DEFAULT: token('brand-fill'), foreground: token('on-brand') },
        secondary: { DEFAULT: token('control'), foreground: token('foreground') },
        accent: { DEFAULT: 'var(--fill-strong)', foreground: token('foreground') },
        destructive: { DEFAULT: token('danger-solid'), foreground: 'rgb(255 255 255 / <alpha-value>)' },
        border: 'var(--line)',
        input: 'var(--line-strong)',
        ring: token('brand'),
        chart: {
          1: token('chart-1'),
          2: token('chart-2'),
          3: token('chart-3'),
          4: token('chart-4'),
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-md)',
        xl: 'var(--shadow-lg)',
        '2xl': 'var(--shadow-lg)',
      },
      // Dense-tool scale. Line height is inherited so single-line controls stay compact.
      fontSize: {
        '2xs': '0.6875rem',
        xs: '0.75rem',
        sm: '0.8125rem',
        base: '0.875rem',
        lg: '1rem',
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        shimmer: 'shimmer 1.1s ease-in-out infinite',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
