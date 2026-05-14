import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#090909',
        charcoal: '#161616',
        ember: '#2d1e18',
        copper: '#b07a46',
        gold: '#d7b071',
        sand: '#efe2cb',
        ivory: '#fff7eb',
        mist: '#cbc0b0',
      },
      boxShadow: {
        glow: '0 20px 60px rgba(176, 122, 70, 0.18)',
        panel: '0 18px 40px rgba(0, 0, 0, 0.24)',
      },
      fontFamily: {
        display: ['Georgia', 'Times New Roman', 'serif'],
        body: ['Trebuchet MS', 'Segoe UI', 'sans-serif'],
      },
      backgroundImage: {
        grain: 'radial-gradient(circle at 20% 20%, rgba(215, 176, 113, 0.16), transparent 24%), radial-gradient(circle at 80% 0%, rgba(176, 122, 70, 0.16), transparent 22%), linear-gradient(135deg, rgba(255, 247, 235, 0.03), rgba(255, 247, 235, 0))',
      },
    },
  },
  plugins: [],
} satisfies Config;