import type { Config } from "tailwindcss"
const { fontFamily } = require("tailwindcss/defaultTheme")

const config = {
  darkMode: ["class"],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
	],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        // Theme color; the values live in src/app/globals.css
        brand: {
          50: "rgb(var(--brand-50) / <alpha-value>)",
          100: "rgb(var(--brand-100) / <alpha-value>)",
          200: "rgb(var(--brand-200) / <alpha-value>)",
          300: "rgb(var(--brand-300) / <alpha-value>)",
          400: "rgb(var(--brand-400) / <alpha-value>)",
          500: "rgb(var(--brand-500) / <alpha-value>)",
          600: "rgb(var(--brand-600) / <alpha-value>)",
          700: "rgb(var(--brand-700) / <alpha-value>)",
          800: "rgb(var(--brand-800) / <alpha-value>)",
          900: "rgb(var(--brand-900) / <alpha-value>)",
          950: "rgb(var(--brand-950) / <alpha-value>)",
        },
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
        // Journal world (DESIGN.md); values are in src/app/globals.css (--j-*)
        mat: "rgb(var(--j-mat) / <alpha-value>)",
        paper: {
          DEFAULT: "rgb(var(--j-paper) / <alpha-value>)",
          warm: "rgb(var(--j-paper-warm) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--j-ink) / <alpha-value>)",
          soft: "rgb(var(--j-ink-soft) / <alpha-value>)",
          muted: "rgb(var(--j-ink-muted) / <alpha-value>)",
        },
        peach: {
          DEFAULT: "rgb(var(--j-peach) / <alpha-value>)",
          deep: "rgb(var(--j-peach-deep) / <alpha-value>)",
        },
        mint: {
          DEFAULT: "rgb(var(--j-mint) / <alpha-value>)",
          deep: "rgb(var(--j-mint-deep) / <alpha-value>)",
          button: "rgb(var(--j-mint-button) / <alpha-value>)",
        },
        butter: {
          DEFAULT: "rgb(var(--j-butter) / <alpha-value>)",
          deep: "rgb(var(--j-butter-deep) / <alpha-value>)",
        },
        sky: {
          DEFAULT: "rgb(var(--j-sky) / <alpha-value>)",
          deep: "rgb(var(--j-sky-deep) / <alpha-value>)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        // Journal world radii (DESIGN.md: rounded)
        cover: "4px",
        sheet: "8px",
        code: "10px",
        card: "12px",
        control: "14px",
        field: "18px",
      },
      boxShadow: {
        sheet: "var(--j-shadow-sheet)",
        card: "var(--j-shadow-card)",
        lift: "var(--j-shadow-lift)",
        // Key press: only under the one "press and something happens" button of a view (Press Not Float Rule)
        press: "var(--j-shadow-press)",
        "press-mint": "var(--j-shadow-press-mint)",
        pressed: "var(--j-shadow-pressed)",
        pill: "var(--j-shadow-pill)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
      // Motion tokens; the CSS variables in src/app/globals.css hold the same values
      transitionTimingFunction: {
        "out-expo": "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      transitionProperty: {
        // `scale` (the individual property, not transform) carries the press feedback from globals.css,
        // so buttons that only ask for a colour transition still ease into and out of a press
        DEFAULT:
          "color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter, scale",
        colors: "color, background-color, border-color, text-decoration-color, fill, stroke, scale",
      },
      fontFamily: {
        // Journal world: one face, one job (DESIGN.md: The Three Hands Rule)
        display: ["var(--j-font-display)"],
        round: ["var(--j-font-round)"],
        hand: ["var(--j-font-hand)"],
        // Latin glyphs come from Onest; Chinese falls through to PingFang on Apple devices,
        // locally installed Source Han / Noto CJK, then the self-hosted Noto Sans SC.
        // Microsoft YaHei only shows if the web font fails to load.
        sans: [
          "var(--font-latin)",
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Source Han Sans SC"',
          '"Noto Sans CJK SC"',
          "var(--font-cjk)",
          '"Microsoft YaHei"',
          ...fontFamily.sans,
        ],
      },
      fontSize: {
        // Chinese needs more leading than Latin; the defaults (16px / 20px) crowd two-line Chinese copy
        xs: ["0.75rem", { lineHeight: "1.125rem" }],
        sm: ["0.875rem", { lineHeight: "1.375rem" }],
        // Map chips, cover badges, stop counts (DESIGN.md: Micro)
        micro: ["0.6875rem", { lineHeight: "1rem" }],
      },
      letterSpacing: {
        // Set per language in globals.css: Latin headings tighten, Chinese ones stay at their natural set
        display: "var(--tracking-display)",
        heading: "var(--tracking-heading)",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config

export default config