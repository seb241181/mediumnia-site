/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#FAFAF7',
        deep:  '#201810',
        gold:  '#C9A84C',
        mist:  '#534331',
      },
      fontFamily: {
        georgia: ['Georgia', 'Times New Roman', 'serif'],
        bodoni: ['"Bodoni Moda"', 'Didot', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
