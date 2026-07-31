import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: 'rgb(var(--landing-text) / <alpha-value>)',
        charcoal: 'rgb(var(--landing-primary) / <alpha-value>)',
        ember: 'rgb(var(--landing-primary) / <alpha-value>)',
        copper: 'rgb(var(--landing-secondary-accent) / <alpha-value>)',
        gold: 'rgb(var(--landing-accent) / <alpha-value>)',
        sand: 'rgb(var(--landing-background) / <alpha-value>)',
        ivory: 'rgb(var(--landing-surface) / <alpha-value>)',
        mist: 'rgb(var(--landing-muted) / <alpha-value>)',
      },
      boxShadow: {
        glow: '0 20px 60px rgb(var(--landing-accent) / 0.18)',
        panel: '0 18px 40px rgb(var(--landing-text) / 0.24)',
      },
      fontFamily: {
        display: ['Georgia', 'Times New Roman', 'serif'],
        body: ['Trebuchet MS', 'Segoe UI', 'sans-serif'],
      },
      backgroundImage: {
        grain: 'radial-gradient(circle at 20% 20%, rgb(var(--landing-accent) / 0.16), transparent 24%), radial-gradient(circle at 80% 0%, rgb(var(--landing-secondary-accent) / 0.16), transparent 22%), linear-gradient(135deg, rgb(var(--landing-surface) / 0.42), rgb(var(--landing-surface) / 0))',
      },
    },
  },
  plugins: [],
} satisfies Config;