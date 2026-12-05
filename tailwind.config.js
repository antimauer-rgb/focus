/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: { 950: "#06050c", 900: "#090712", 850: "#0d0a1a", 800: "#120e22", 700: "#1a1530" },
        neon: { purple: "#a855f7", cyan: "#38bdf8", pink: "#e879f9" },
      },
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"],
        display: ['"Space Grotesk"', '"Inter Variable"', "sans-serif"],
        mono: ['"JetBrains Mono"', "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(168,85,247,.35), 0 0 24px -4px rgba(168,85,247,.55)",
        "glow-cyan": "0 0 0 1px rgba(56,189,248,.35), 0 0 24px -4px rgba(56,189,248,.55)",
        glass: "inset 0 1px 0 0 rgba(255,255,255,.06), 0 10px 40px -12px rgba(0,0,0,.7)",
      },
    },
  },
  plugins: [],
};
