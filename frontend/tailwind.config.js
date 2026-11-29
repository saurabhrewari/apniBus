/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#060d1a',
        surface: '#0b1528',
        panel: '#0f1d36',
        mist: '#e6f2ff',
        pulse: '#fb7185',
        ember: '#f97316',
        tide: '#38bdf8',
        moss: '#34d399'
      },
      boxShadow: {
        glow: '0 4px 12px rgba(2, 6, 23, 0.4), 0 24px 60px rgba(56, 189, 248, 0.12)',
        card: '0 2px 6px rgba(2, 6, 23, 0.35), 0 14px 32px rgba(2, 6, 23, 0.45)',
        emberGlow: '0 4px 12px rgba(2, 6, 23, 0.4), 0 20px 50px rgba(249, 115, 22, 0.14)',
        mossGlow: '0 4px 12px rgba(2, 6, 23, 0.4), 0 20px 50px rgba(52, 211, 153, 0.14)'
      }
    }
  },
  plugins: []
};
