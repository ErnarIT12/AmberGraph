# Amber design system

Source of truth for UI decisions. Tokens live in `src/styles/tokens.css` as CSS variables and are exposed to Tailwind v4 through `@theme`. Never hard-code colours, radii or fonts in components.

## Idea

**Knowledge preserved in amber.** Amber is fossil resin that keeps things intact for millions of years. In the app, a concept you remember well glows bright amber. A concept you are forgetting dims toward "fossil" brown. A concept you have never studied stays grey obsidian. The logo shows exactly this: a dark obsidian gem with an amber core and neural paths inside.

Look and feel: a minimal, dense desktop tool in the spirit of Obsidian and LearnHarness, with its own identity. Dark first, quiet chrome, and amber used only where it carries meaning (focus, progress, memory strength, primary action).

## Colour tokens

### Dark (default)

| Token | Value | Use |
|---|---|---|
| `--bg-app` | `#0c0d10` | window background |
| `--bg-sidebar` | `#101115` | ribbon, sidebar, status bar |
| `--bg-panel` | `#141519` | main content panes |
| `--bg-elevated` | `#1a1b20` | cards, popovers, inputs |
| `--bg-hover` | `#202228` | hover rows |
| `--bg-active` | `#272930` | selected rows, pressed |
| `--border-subtle` | `#1f2127` | dividers |
| `--border` | `#2a2c33` | controls, cards |
| `--border-strong` | `#3a3d45` | focused or hovered controls |
| `--fg` | `#ece9e4` | primary text (warm white) |
| `--fg-muted` | `#a3a7b0` | secondary text |
| `--fg-faint` | `#6b7080` | hints, placeholders, disabled |
| `--accent` | `#ffb703` | primary fills (buttons, progress) |
| `--accent-hover` | `#ffc233` | hover on fills |
| `--accent-strong` | `#ff9e00` | pressed, active indicators |
| `--accent-fg` | `#1a1206` | text on accent fills |
| `--accent-text` | `#ffc233` | amber text and links |
| `--accent-soft` | `rgb(255 183 3 / 0.12)` | selected background, badges |
| `--accent-ring` | `rgb(255 183 3 / 0.45)` | focus ring |
| `--glow` | `#ffd166` | logo core, strongest memory |
| `--danger` | `#f2555a` | destructive actions, errors |
| `--success` | `#4cc38a` | confirmations |

### Light

| Token | Value |
|---|---|
| `--bg-app` | `#f7f5f1` |
| `--bg-sidebar` | `#f0ede7` |
| `--bg-panel` | `#ffffff` |
| `--bg-elevated` | `#ffffff` |
| `--bg-hover` | `#ebe7e0` |
| `--bg-active` | `#e3ded5` |
| `--border-subtle` | `#ebe7e0` |
| `--border` | `#ddd8cf` |
| `--border-strong` | `#c9c3b8` |
| `--fg` | `#1b1c20` |
| `--fg-muted` | `#5b5f6a` |
| `--fg-faint` | `#8a8e98` |
| `--accent` | `#ffb703` (the fill stays bright; text on it uses `--accent-fg`) |
| `--accent-hover` | `#ffc233` |
| `--accent-strong` | `#f29100` |
| `--accent-fg` | `#1a1206` |
| `--accent-text` | `#9a5800` (meets WCAG AA on white) |
| `--accent-soft` | `rgb(255 158 0 / 0.14)` |
| `--accent-ring` | `rgb(214 130 0 / 0.5)` |
| `--glow` | `#ffb703` |
| `--danger` | `#d92d33` |
| `--success` | `#1f9d63` |

Theme switching: set `data-theme="dark" | "light"` on `<html>`. "System" follows `prefers-color-scheme`.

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

| Role | Font | Size and line height | Notes |
|---|---|---|---|
| UI | Inter Variable | 13px / 1.5 base; scale 11 · 12 · 13 · 14 · 16 · 20 · 24 · 32 | dense desktop UI |
| Reading (lessons, notes, sources) | Literata | 16px / 1.65, max 68ch | long-form text and lesson titles |
| Mono | JetBrains Mono | 12px | code and keyboard shortcuts only. It lacks 12 Kazakh letters, so never use it for translated text |
| Meta labels | Inter Variable | 11px uppercase, tracking +0.06em, `--fg-faint` | section headers in the sidebar and settings |
| Wordmark "Amber" | Inter 600 | tracking -0.02em | next to the logo mark |

All fonts are bundled through `@fontsource` (the app works offline). Every font used for translated text must cover the Kazakh letters Ә Ғ Қ Ң Ө Ұ Ү Һ І, and you must load both the `cyrillic` and `cyrillic-ext` subsets. Coverage was checked against the cmap tables on 2026-11-25: Inter, Literata and Onest pass; JetBrains Mono and Manrope fail. Set `lang` on `<html>` from the active locale (`en`, `ru`, `kk`).

## Shape, space, depth, motion

- **Spacing:** 4px grid. Controls 28px tall (compact) or 32px (default). Sidebar rows 28px.
- **Radius:** 6px controls, 10px cards, 14px dialogs. The logo tile is a squircle.
- **Depth:** borders, not shadows. Cards get a 1px top inner highlight `rgb(255 255 255 / 0.04)`, echoing the logo rim. Popovers and dialogs get one soft shadow.
- **Motion:** 120–180ms ease-out for UI. The logo "breathes" only on Home and the splash screen. `prefers-reduced-motion: reduce` turns off every animation.
- **Background:** Home only gets a faint radial amber halo (opacity ≤ 0.08) and thin astrolabe rings borrowed from the logo. All other screens stay flat.

## Layout (desktop shell)

```
┌──┬──────────────┬─────────────────────────────────┬────────────┐
│R │ Sidebar 260  │ Header: breadcrumb · actions     │ Right 300  │
│i │ (per section)│─────────────────────────────────│ (context,  │
│b │              │ Main content                     │  sources)  │
│48│              │                                  │ collapsible│
├──┴──────────────┴─────────────────────────────────┴────────────┤
│ Status bar 24: provider·model · local/offline · data-out · cost │
└────────────────────────────────────────────────────────────────┘
```

- **Ribbon (48px):** logo mark at the top; then Home, Library, Review (with a due-count badge), Graph; Settings at the bottom. Icons from lucide-react, 16px, stroke 1.75.
- **Sidebar:** collapse with `Ctrl/Cmd+\`.
- **Right panel:** collapsed by default.
- **Command palette:** `Ctrl/Cmd+K`.
- **Status bar:** always shows what leaves the device ("Local only" or "Sends excerpts to <provider>") and the running token cost.

## Logo usage

- **Full animated logo** (`assets/brand/amber-logo-animated.svg`): Home hero and splash only, at 64–160px.
- **Small mark** (≤ 32px: ribbon, favicon, tray): use the simplified static variant `LogoMark`. Keep the gem silhouette, facets and amber core. Drop the astrolabe rings, bubbles and neural lines, because sub-pixel details turn into noise at that size. Use thicker strokes.
- Inline SVG needs unique gradient and filter ids per instance (use React `useId`), otherwise two logos on one screen break each other.
- Do not recolour the logo, add effects or place it on busy backgrounds.

## Writing and localisation

- Every user-visible string goes through i18next (`en`, `ru`, `kk`). Do not concatenate strings; use interpolation and plural keys.
- Kazakh is written in Cyrillic by default. A native speaker reviews Kazakh copy, so mark unsure strings in `docs/i18n-review.md`.
- Tone: calm, direct, encouraging, never gamified or shouty.
