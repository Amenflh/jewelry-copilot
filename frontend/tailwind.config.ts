import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "rgb(var(--ink) / <alpha-value>)", 2: "rgb(var(--ink-2) / <alpha-value>)", 3: "rgb(var(--ink-3) / <alpha-value>)", 4: "rgb(var(--ink-4) / <alpha-value>)" },
        line: { DEFAULT: "rgb(var(--line) / <alpha-value>)", soft: "rgb(var(--line-soft) / <alpha-value>)" },
        paper: { DEFAULT: "rgb(var(--paper) / <alpha-value>)", dim: "rgb(var(--paper-dim) / <alpha-value>)", mute: "rgb(var(--paper-mute) / <alpha-value>)" },
        gold: { DEFAULT: "rgb(var(--gold) / <alpha-value>)", bright: "rgb(var(--gold-bright) / <alpha-value>)", deep: "rgb(var(--gold-deep) / <alpha-value>)", wash: "rgb(var(--gold) / 0.1)" },
        sev: { critical: "#e8604f", high: "#e39446", medium: "#6aa7dc", low: "#7e8ba6" },
        ok: "rgb(var(--ok) / <alpha-value>)",
      },
      fontFamily: {
        sans: ['"Hanken Grotesk Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ['"Newsreader Variable"', "Georgia", "serif"],
      },
      borderRadius: { panel: "10px" },
      keyframes: { rise: { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } }, sweep: { from: { transform: "scaleX(0)" }, to: { transform: "scaleX(1)" } } },
      animation: { rise: "rise .6s cubic-bezier(.2,.7,.2,1) both", sweep: "sweep .7s cubic-bezier(.2,.7,.2,1) both" },
    },
  },
  plugins: [],
};
export default config;
