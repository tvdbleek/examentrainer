import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        cvte: {
          blue: '#1d4ed8',
          navy: '#1e3a8a',
          paper: '#ffffff',
          cream: '#faf6e9',
        },
      },
      fontFamily: {
        serifCvte: ['Georgia', 'Cambria', '"Times New Roman"', 'Times', 'serif'],
        dyslexia: ['Verdana', '"Atkinson Hyperlegible"', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
