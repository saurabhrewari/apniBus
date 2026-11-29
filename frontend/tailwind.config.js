/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0b0b0e',
        surface: '#131317',
        panel: '#1a1a20',
        mist: '#f5f5f7',
        // Calm Apple Natural Titanium & Luxury Hospitality Accents
        tide: '#d6c7b2',
        moss: '#8fb9a3',
        ember: '#c8a27e',
        pulse: '#d48b8b',
        // Remap slate to warm macOS neutral graphite so all surfaces feel cohesive and never cold/neon
        slate: {
          50: '#fafafa',
          100: '#f5f5f7',
          200: '#e5e5ea',
          300: '#c7c7cc',
          400: '#98989f',
          500: '#6e6e73',
          600: '#48484a',
          700: '#323236',
          800: '#222226',
          900: '#16161a',
          950: '#101013'
        }
      },
      boxShadow: {
        glow: '0 4px 20px rgba(0, 0, 0, 0.45), 0 24px 60px rgba(214, 199, 178, 0.07)',
        card: '0 2px 8px rgba(0, 0, 0, 0.35), 0 18px 40px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
        emberGlow: '0 4px 20px rgba(0, 0, 0, 0.45), 0 20px 50px rgba(200, 162, 126, 0.09)',
        mossGlow: '0 4px 20px rgba(0, 0, 0, 0.45), 0 20px 50px rgba(143, 185, 163, 0.09)'
      }
    }
  },
  plugins: []
};
