/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "sans-serif"],
        display: ["Manrope", "sans-serif"],
      },
      colors: {
        rose: {
          950: "#6d2948",
          900: "#873554",
          800: "#a44d6e",
          700: "#bd6687",
          600: "#d47da0",
          500: "#e99ab8",
          300: "#f6c6d6",
          100: "#fff0f5",
        },
      },
    },
  },
  plugins: [],
};
