/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#ecfeff',
          100: '#cffafe',
          200: '#a5f3fc',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#06b6d4',
          600: '#0891b2',
          700: '#0e7490',
          800: '#155e75',
          900: '#164e63',
          primary: 'var(--brand-primary)',
          darkPrimary: 'var(--brand-primary-dark)',
          soft: 'var(--brand-primary-soft)',
          ink: 'var(--brand-ink)',
          teal: '#14B8A6',
          cyan: '#0D9488',
          dark: '#0F3D4C',
        }
      }
    },
  },
  plugins: [],
}
