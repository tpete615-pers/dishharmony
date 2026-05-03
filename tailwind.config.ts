import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        brand: {
          forest: "hsl(var(--brand-forest))",
          dark:   "hsl(var(--brand-dark))",
          soft:   "hsl(var(--brand-soft))",
          orange: "hsl(var(--brand-orange))",
          purple: "hsl(var(--brand-purple))",
          cream:  "hsl(var(--brand-cream))",
        },
        wellness: {
          green: "hsl(var(--wellness-green))",
          "green-light": "hsl(var(--wellness-green-light))",
          cream: "hsl(var(--wellness-cream))",
          warm: "hsl(var(--wellness-warm))",
          charcoal: "hsl(var(--wellness-charcoal))",
          muted: "hsl(var(--wellness-muted))",
          gold: "hsl(var(--wellness-gold))",
          blue: "hsl(var(--wellness-blue))",
          orange: "hsl(var(--wellness-orange))",
          red: "hsl(var(--wellness-red))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "2xl": "1.25rem",
        "3xl": "1.75rem",
      },
      boxShadow: {
        wellness:      "var(--shadow-md)",
        "wellness-lg": "var(--shadow-lg)",
        "glow-orange": "var(--shadow-glow-orange)",
        "glow-soft":   "var(--shadow-glow-soft)",
        "glow-purple": "var(--shadow-glow-purple)",
      },
      backgroundImage: {
        "gradient-forest": "var(--gradient-forest)",
        "gradient-orange": "var(--gradient-orange)",
        "gradient-soft":   "var(--gradient-soft)",
        "gradient-purple": "var(--gradient-purple)",
      },
      keyframes: {
        "accordion-down": { from: { height: "0" }, to: { height: "var(--radix-accordion-content-height)" } },
        "accordion-up":   { from: { height: "var(--radix-accordion-content-height)" }, to: { height: "0" } },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up":   "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
