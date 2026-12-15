/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#090909',
        panel: '#141414',
        surface: '#1C1C1C',
        line: '#292929',
        muted: '#A3A3A3',
        teal: '#00C2A8',
      },
      boxShadow: { soft: '0 18px 60px rgba(0,0,0,.28)' },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
