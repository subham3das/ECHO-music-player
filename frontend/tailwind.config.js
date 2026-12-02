/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        echo: {
          bg: 'var(--echo-bg)',
          surface: 'var(--echo-surface)',
          'surface-elevated': 'var(--echo-surface-elevated)',
          primary: '#7C3AED',
          secondary: '#06B6D4',
          highlight: '#FF6B6B',
          text: 'var(--echo-text)',
          muted: 'var(--echo-muted)',
          border: 'var(--echo-border)',
        },
      },
      fontFamily: {
        display: ['Space Grotesk', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
