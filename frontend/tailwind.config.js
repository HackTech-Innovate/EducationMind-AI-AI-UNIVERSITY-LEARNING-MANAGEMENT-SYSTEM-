/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["Fraunces", "'Iowan Old Style'", "Georgia", "ui-serif", "serif"],
        serif: ["Fraunces", "'Iowan Old Style'", "Georgia", "ui-serif", "serif"],
      },
      colors: {
        // Academic blue — the ink of a university press.
        brand: {
          50: "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#60a5fa",
          500: "#3b82f6",
          600: "#2563eb",
          700: "#1d4ed8",
          800: "#1e40af",
          900: "#1e3a8a",
          950: "#172554",
        },
        // Marigold — highlighter, honours and achievement.
        gold: {
          50: "#fffbeb",
          100: "#fef3c7",
          200: "#fde68a",
          300: "#fcd34d",
          400: "#fbbf24",
          500: "#f59e0b",
          600: "#d97706",
          700: "#b45309",
          800: "#92400e",
          900: "#78350f",
          950: "#451a03",
        },
        // Warm parchment for light mode.
        paper: {
          50: "#fbf8f1",
          100: "#f6f0e3",
          200: "#ede2cc",
          300: "#dfcfae",
          400: "#cdb689",
          500: "#b99b66",
        },
        // Navy-tinted neutrals so text feels inked, not grey.
        ink: {
          50: "#f5f7fa",
          100: "#eaeef4",
          200: "#d3dbe6",
          300: "#aebccd",
          400: "#8296ad",
          500: "#566d85",
          600: "#4d6279",
          700: "#3f5064",
          800: "#2c3a4a",
          900: "#182433",
          950: "#0b1524",
        },
      },
      borderRadius: {
        "4xl": "2rem",
        "5xl": "2.5rem",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(11, 21, 36, 0.04), 0 12px 32px -12px rgba(30, 58, 138, 0.16)",
        glow: "0 18px 48px -18px rgba(37, 99, 235, 0.5)",
        card: "0 1px 1px rgba(11, 21, 36, 0.03), 0 10px 30px -18px rgba(11, 21, 36, 0.24)",
        gold: "0 14px 40px -18px rgba(217, 119, 6, 0.45)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.45s cubic-bezier(0.22, 1, 0.36, 1) both",
        "fade-in": "fade-in 0.3s ease both",
        shimmer: "shimmer 1.6s infinite",
        float: "float 6s ease-in-out infinite",
      },
      backgroundImage: {
        "brand-gradient": "linear-gradient(135deg, #172554 0%, #1d4ed8 55%, #3b82f6 100%)",
        "gold-gradient": "linear-gradient(135deg, #fbbf24 0%, #f59e0b 60%, #d97706 100%)",
        aurora:
          "radial-gradient(1200px 600px at 10% -10%, #fdf0c4 0%, transparent 55%), radial-gradient(900px 500px at 95% 0%, #dbeafe 0%, transparent 50%), radial-gradient(700px 500px at 50% 110%, #f6f0e3 0%, transparent 60%)",
        chalkboard:
          "radial-gradient(1000px 520px at 15% -10%, rgba(37, 99, 235, 0.22), transparent 55%), radial-gradient(800px 400px at 100% 0%, rgba(245, 158, 11, 0.1), transparent 50%), radial-gradient(700px 420px at 50% 115%, rgba(30, 64, 175, 0.18), transparent 60%)",
        "paper-grid":
          "linear-gradient(to right, rgba(30, 58, 138, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(30, 58, 138, 0.045) 1px, transparent 1px)",
      },
      backgroundSize: {
        "paper-grid": "28px 28px",
      },
    },
  },
  plugins: [],
};
