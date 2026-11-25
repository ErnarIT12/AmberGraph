# Amber design system

Source of truth for UI decisions. Tokens live in `src/styles/tokens.css` as CSS variables and are exposed to Tailwind v4 through `@theme` in `src/styles.css`. Never hard-code colours, radii or fonts in components.

## Idea

**Knowledge preserved in amber.** Amber is fossil resin that keeps things intact for millions of years. In the app, a concept you remember well glows bright amber. A concept you are forgetting dims toward "fossil" brown. A concept you have never studied stays grey obsidian. The logo shows exactly this: a dark obsidian gem with an amber core and neural paths inside.

## Principles

- **Content first, chrome recedes.** The look is a native macOS app (macOS 26 "Liquid Glass" era: Notes, System Settings, Finder), not a dev tool.
- **Glass is for the navigation layer only:** sidebar, toolbar, inspector, popovers, command palette, sheets. Never put glass behind reading content.
- **Light is first-class.** Dark follows macOS dark. The default appearance is "Auto" (follows the OS).
- **Amber is the app accent tint**, like the system accent colour: sidebar icons, the primary button, focus ring, numbered steps, memory strength.

## Colour tokens

Theme switching: `data-theme="light" | "dark"` on `<html>`. "Auto" follows `prefers-color-scheme`. Any element may set `data-theme` to preview the other theme (the appearance thumbnails do).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg-app` | `#f5f5f7` | `#1c1c1e` | window |
| `--bg-panel` | `#ffffff` | `#1e1e20` | content pane (Library, Review, Graph) |
| `--bg-grouped` | `#f2f2f7` | `#161618` | pane behind grouped lists (Home, Settings) |
| `--bg-elevated` | `#ffffff` | `#2a2a2d` | group surface, cards, tooltips |
| `--bg-hover` | `rgb(0 0 0 / .05)` | `rgb(255 255 255 / .06)` | hover |
| `--bg-active` | `rgb(0 0 0 / .08)` | `rgb(255 255 255 / .1)` | selected row, pressed |
| `--bg-control` | `rgb(0 0 0 / .06)` | `rgb(255 255 255 / .08)` | segmented track, key caps |
| `--border-subtle` | `rgb(0 0 0 / .09)` | `rgb(255 255 255 / .09)` | separators |
| `--border` / `--border-strong` | `.13` / `.22` black | `.14` / `.24` white | control outlines |
| `--fg` | `#1d1d1f` | `#f5f5f7` | label |
| `--fg-muted` | `rgb(60 60 67 / .62)` | `rgb(235 235 245 / .62)` | secondary label |
| `--fg-faint` | `rgb(60 60 67 / .32)` | `rgb(235 235 245 / .3)` | tertiary: placeholders, chevrons |
| `--accent` | `#ffb000` | `#ffb000` | fills (prominent button, badges, steps) |
| `--accent-hover` / `--accent-strong` | `#ffbb26` / `#f29a00` | same | hover / pressed |
| `--accent-fg` | `#1d1d1f` | `#1d1d1f` | text on accent fills |
| `--accent-text` | `#a35a00` | `#ffc234` | amber text and links |
| `--accent-icon` | `#e69500` | `#ffb000` | tinted sidebar and row icons |
| `--accent-soft` | `rgb(255 176 0 / .16)` | same | icon tiles, selection |
| `--accent-ring` | `rgb(255 176 0 / .5)` | same | focus ring |
| `--danger`, `--success` | `#d92d33`, `#1f9d63` | `#f2555a`, `#4cc38a` | |

**Focus ring:** 3px outer ring in `--accent-ring` hugging the control (`focus-ring`, and `focus-ring-within` for composite fields).

### Glass material

`.glass` utility: `--glass-bg` (light `rgb(250 250 252 / .72)`, dark `rgb(38 38 41 / .62)`), `backdrop-filter: blur(28px) saturate(180%)`, 0.5px `--glass-border` hairline (light `rgb(255 255 255 / .55)`, dark `rgb(255 255 255 / .08)`) and `--glass-shadow` (`0 8px 30px` at .08, dark .35, plus an inner top highlight). `--scrim` dims the window behind sheets.

### Wallpaper

Until native vibrancy exists, `--wallpaper` paints a soft stand-in for the desktop on `<body>`: a warm amber haze top-left and a cool grey haze bottom-right on `#ececef` (dark: `#141416`, low saturation). It exists so the glass blur is perceptible. Remove it when the window gets native vibrancy.

### Memory scale

These colours encode FSRS retrievability R on graph nodes, progress bars and badges. They are the same in both themes; in light mode, add a `--border` stroke to dim nodes.

| Token | R range | Value | Meaning |
|---|---|---|---|
| `--mem-strong` | R ≥ 0.9 | `#ffd166` + glow | fresh, solid |
| `--mem-good` | 0.7–0.9 | `#ffb703` | holding |
| `--mem-fading` | 0.5–0.7 | `#c98a1a` | review soon |
| `--mem-weak` | < 0.5 | `#7a6340` | fossilising, review now |
| `--mem-new` | not studied | `#3a3d45` | obsidian |

Never rely on colour alone. Pair it with size, glow or an icon, and include the percentage in tooltips.

## Typography

UI font stack (`--font-ui`): `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", "Inter Variable", system-ui, sans-serif`. Inter Variable stays bundled as the fallback for Linux and for Kazakh glyphs.

| Style (Tailwind class) | Size / line | Weight | Use |
|---|---|---|---|
| `text-body` | 13 / 1.45 | 400 | default UI text |
| `text-callout` | 12 / 1.4 | 400 | row subtitles, small buttons |
| `text-footnote` | 11 / 1.35 | 400–500 | section headers, captions, badges |
| `text-headline` | 13 / 1.45 | 600 | emphasised body |
| `text-title3` | 15 | 600 | toolbar title, panel titles |
| `text-title2` | 17 | 600 | palette input, dialog titles |
| `text-title1` | 22 | 700 | page headings |
| `text-largetitle` | 26 | 700 | Home greeting, Settings title |

Titles use tracking -0.01em. Section headers are footnote size, secondary colour, sentence case (`section-label`); no uppercase.

| Role | Font | Notes |
|---|---|---|
| Reading (lessons, notes, sources) | Literata, 16px / 1.65, max 68ch | reading content only, never UI chrome |
| Mono | JetBrains Mono, 12px | code only. It lacks 12 Kazakh letters, so never use it for translated text. Key caps use the UI font |

Bundled fonts work offline through `@fontsource`. Every font used for translated text must cover the Kazakh letters Ә Ғ Қ Ң Ө Ұ Ү Һ І, and you must load both the `cyrillic` and `cyrillic-ext` subsets. Coverage was checked against the cmap tables on 2026-11-25: Inter, Literata and Onest pass; JetBrains Mono and Manrope fail. SF Pro and Segoe UI cover Cyrillic including Kazakh. Set `lang` on `<html>` from the active locale (`en`, `ru`, `kk`).

## Shape, space, depth, motion

- **Concentric corners:** window content pane and groups/cards 12 (`rounded-card`), floating sidebar and inspector 14 (`rounded-panel`), palette and sheets 16 (`rounded-dialog`), inner controls 7 (`rounded-control`). Buttons, badges and the search fields are capsules (`rounded-full`).
- **Hairlines:** 0.5px borders (`border-[0.5px]`) with `--border-subtle`. List separators are hairlines inset from the leading edge.
- **Spacing:** 4px grid, generous. Content padding 28–32px. Rows at least 44px in forms, 28px in the sidebar. Buttons 24 (sm) or 32px.
- **Depth:** surfaces separate by tone and hairline; shadows are soft (`shadow-card`, `shadow-pane`). Glass carries its own shadow.
- **Motion:** sidebar and inspector animate width and opacity with `cubic-bezier(0.32, 0.72, 0, 1)` over 320ms (`ease-spring`); UI state changes 150ms ease-out. The logo "breathes" only on Home. `prefers-reduced-motion: reduce` turns off every animation and transition.

## Layout (desktop shell)

```
wallpaper
┌──────────────┐ ┌────────────────────────────────┐ ┌─────────┐
│ glass sidebar│ │ toolbar 52 (transparent)        │ │ glass   │
│ 236, inset 8 │ │ [toggle] Title       [Search][i]│ │inspector│
│ [28 spacer]  │ │────────────────────────────────│ │ 300     │
│ logo Amber   │ │                                │ │ (closed │
│ Learn        │ │ content pane, radius 12        │ │  by     │
│  Home Review │ │                                │ │ default)│
│  Graph       │ │                                │ │         │
│ Materials    │ │                                │ │         │
│  Library     │ │                                │ │         │
│ Settings     │ │                                │ │         │
│ Local only · │ │                                │ │         │
│ No AI        │ │                                │ │         │
└──────────────┘ └────────────────────────────────┘ └─────────┘
```

- **Sidebar:** one floating `.glass` panel, 236px wide, 8px from the window edges. A 28px spacer on top is reserved for the macOS traffic lights (added with native window chrome). Rows are 28px with a 16px accent-tinted icon (lucide, stroke 1.6); the selected row is a quiet grey fill with weight 500, not an amber block. The footer holds Settings, the "Local only" privacy pill and the provider line, so what leaves the device is always visible. Collapse with `Ctrl/Cmd+\`.
- **Toolbar:** unified title bar over the content: sidebar toggle and screen title on the left; a capsule "Search" button (`Ctrl/Cmd+K`) and the inspector toggle on the right. When content scrolls beneath it, it blurs and shows a hairline. No breadcrumb.
- **Content pane:** radius 12; `--bg-grouped` for grouped screens (Home, Settings), `--bg-panel` otherwise.
- **Inspector:** collapsed by default; a floating `.glass` panel like the sidebar when open.
- **Command palette:** Spotlight-like centred `.glass` sheet, radius 16, 17px input.
- No status bar: session cost lives in Settings › AI models.

## Components

- **Button:** `prominent` (accent capsule), `bordered` (group surface + hairline), `plain` (accent text), `danger`.
- **SegmentedControl:** grey track, raised thumb with a tiny shadow that slides to the selection.
- **Group / GroupRow:** grouped inset list, rows ≥ 44px, hairline separators inset to the text (or past a leading icon). Used by Home and Settings.
- **Badge:** capsule. **Kbd:** subtle key cap. **Card:** group surface.
- Settings: appearance is chosen with three window thumbnails (Light, Dark, Auto) built from the tokens of each theme.

## Logo usage

- **Full animated logo** (`assets/brand/amber-logo-animated.svg`): Home hero and splash only, at 64–160px (72px on Home).
- **Small mark** (≤ 32px: sidebar, favicon, tray): use the simplified static variant `LogoMark`. Keep the gem silhouette, facets and amber core. Drop the astrolabe rings, bubbles and neural lines, because sub-pixel details turn into noise at that size. Use thicker strokes.
- Inline SVG needs unique gradient and filter ids per instance (use React `useId`), otherwise two logos on one screen break each other.
- Do not recolour the logo, add effects or place it on busy backgrounds.

## Writing and localisation

- Every user-visible string goes through i18next (`en`, `ru`, `kk`). Do not concatenate strings; use interpolation and plural keys.
- Kazakh is written in Cyrillic by default. A native speaker reviews Kazakh copy, so mark unsure strings in `docs/i18n-review.md`.
- Tone: calm, direct, encouraging, never gamified or shouty.
