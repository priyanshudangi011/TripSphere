import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 50:'#eef4fb',100:'#d9e7f5',200:'#b3cde9',300:'#84abd8',400:'#5585c0',500:'#3565a3',600:'#244e84',700:'#1a3c66',800:'#122a4a',900:'#0a1c33',950:'#061222' },
        ocean: { 50:'#ecf9fc',100:'#d2f0f7',200:'#a9e1ef',300:'#74c9e2',400:'#3da9cd',500:'#1f8ab3',600:'#1a6f94',700:'#1a5a78',800:'#1a4b63',900:'#193f53' },
        sand: { 50:'#faf7f2',100:'#f3ecdf',200:'#e7d7bd',300:'#d9bc92',400:'#c99f68',500:'#bb854a',600:'#a16d3c',700:'#845633' },
      },
      fontFamily: { sans: ['Inter','ui-sans-system','system-ui','-apple-system','Segoe UI','Roboto','sans-serif'] },
      boxShadow: { soft: '0 10px 40px -12px rgb(10 28 51 / 0.18)', card: '0 2px 14px -4px rgb(10 28 51 / 0.14)' },
      borderRadius: { '2xl': '1rem', '3xl': '1.5rem' },
    },
  },
  plugins: [],
};
export default config;
