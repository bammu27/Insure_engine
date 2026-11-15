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
          50: '#F0FDF4',
          100: '#DCFCE7',
          200: '#BBF7D0',
          300: '#86EFAC',
          400: '#4ADE80',
          500: '#0F766E', // Deep Emerald
          600: '#0D6760',
          700: '#0B5650',
          800: '#084540',
          900: '#053430',
        },
        cobalt: {
          500: '#2563EB',
          600: '#1D4ED8',
        },
        darkbg: '#0B0F19',
        darkcard: '#111827',
        darkborder: '#1F2937',
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

