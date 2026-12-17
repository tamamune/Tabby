import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        mint: {
          DEFAULT: '#00C7BE',
          dark: '#009992',
          light: '#63E6E2',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
