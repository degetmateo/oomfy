/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: 'rgb(var(--oomfy-brand-50) / <alpha-value>)',
          100: 'rgb(var(--oomfy-brand-100) / <alpha-value>)',
          200: 'rgb(var(--oomfy-brand-200) / <alpha-value>)',
          300: 'rgb(var(--oomfy-brand-300) / <alpha-value>)',
          400: 'rgb(var(--oomfy-brand-400) / <alpha-value>)',
          500: 'rgb(var(--oomfy-brand-500) / <alpha-value>)',
          600: 'rgb(var(--oomfy-brand-600) / <alpha-value>)',
          700: 'rgb(var(--oomfy-brand-700) / <alpha-value>)',
          800: 'rgb(var(--oomfy-brand-800) / <alpha-value>)',
          900: 'rgb(var(--oomfy-brand-900) / <alpha-value>)',
          950: 'rgb(var(--oomfy-brand-950) / <alpha-value>)',
        },
        dark: {
          bg: 'rgb(var(--oomfy-bg) / <alpha-value>)',
          card: 'rgb(var(--oomfy-card) / <alpha-value>)',
          border: 'rgb(var(--oomfy-border) / <alpha-value>)',
          input: 'rgb(var(--oomfy-input) / <alpha-value>)',
          text: 'rgb(var(--oomfy-text) / <alpha-value>)',
          muted: 'rgb(var(--oomfy-muted) / <alpha-value>)',
        },
      },
      fontFamily: {
        mono: ['JetBrainsMono', 'monospace', 'Courier New'],
        pixel: ['JetBrainsMono', 'monospace'],
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      boxShadow: {
        pixel: 'var(--oomfy-shadow-pixel)',
        'pixel-brand': '2px 2px 0px 0px rgb(var(--oomfy-brand-700))',
      },
    },
  },
  plugins: [],
};
