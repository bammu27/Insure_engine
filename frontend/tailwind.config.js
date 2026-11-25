/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#F0FDF9',
          100: '#CCFBF1',
          200: '#99F6E4',
          300: '#5EEAD4',
          400: '#2DD4BF',
          500: '#0F766E', // Halden Signature Deep Pine Emerald
          600: '#0D6760',
          700: '#0B5650',
          800: '#084540',
          900: '#053430',
          950: '#02201D',
        },
        warm: {
          50: '#FAF9F5', // Claude warm alabaster
          100: '#F5F4EE',
          200: '#EBE8DF',
          300: '#DDD8CB',
          400: '#C7C0B0',
          800: '#2B2925',
          900: '#1C1B18',
        },
        darkbg: '#0A0D14',    // Deep obsidian
        darkcard: '#121622',  // Subtle elevated midnight card
        darkborder: 'rgba(255, 255, 255, 0.08)',
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        'subtle': '0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px -1px rgba(0, 0, 0, 0.02)',
        'elevated': '0 4px 20px -2px rgba(0, 0, 0, 0.06), 0 2px 6px -1px rgba(0, 0, 0, 0.03)',
        'float': '0 12px 32px -4px rgba(0, 0, 0, 0.12), 0 4px 12px -2px rgba(0, 0, 0, 0.04)',
        'glow-brand': '0 0 25px -4px rgba(15, 118, 110, 0.35)',
        'dark-float': '0 12px 32px -4px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08)',
      },
    },
  },
  plugins: [],
}
