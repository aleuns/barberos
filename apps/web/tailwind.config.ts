import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#161616',
        sand: '#f5efe4',
        copper: '#a95d2d',
        olive: '#6c7656',
        smoke: '#f7f7f5',
      },
      fontFamily: {
        display: ['Georgia', 'serif'],
        body: ['system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config;
