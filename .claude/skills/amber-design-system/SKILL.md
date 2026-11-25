---
name: amber-design-system
description: How to build UI in Amber. Use when creating or changing any component, screen, layout, colour, icon or animation.
---
# Building UI in Amber

Source of truth: `docs/design-system.md`. Read it before UI work.

- **Tokens only.** Use the Tailwind theme / CSS variables (`--bg`, `--fg`, `--accent`, `--border`, ...). No hex/rgb literals in components. Dark is default; support light via `data-theme` on `<html>`.
- **Shell layout:** ribbon 48 · sidebar 260 (collapse `Ctrl/Cmd+\`) · main · right panel 300 (collapsed by default) · status bar 24 (shows what leaves the device + cost). Command palette `Ctrl/Cmd+K`.
- **Type:** Inter UI (13px base), Literata for reading (16px/1.65, ≤68ch), JetBrains Mono for code/shortcuts only (no Kazakh glyphs).
- **Shape:** 4px grid; controls 28/32px; radius 6/10/14; borders not shadows.
- **Memory scale:** `--mem-strong|good|fading|weak|new` map to FSRS retrievability R (≥0.9, 0.7–0.9, 0.5–0.7, <0.5, unstudied). Same in both themes; add `--border` stroke to dim nodes in light mode.
- **Logo:** only the OS app icon and Settings › About (`Logo`). Never in the sidebar, toolbar, empty states or other chrome, and no "Amber" wordmark in the UI (owner's rule). Unique SVG ids via `useId`. Never recolour.
- **Motion:** 120–180ms ease-out; honour `prefers-reduced-motion: reduce` (disable all animation).
- **Icons:** lucide-react, 16px, stroke 1.75.
- **Tone:** calm, direct, encouraging; no gamification.

## A11y checklist
- [ ] Visible focus ring (`--accent-ring`) on every interactive element
- [ ] Text contrast AA (4.5:1; 3:1 for large text/UI)
- [ ] Full keyboard navigation, logical tab order, Esc closes overlays
- [ ] Colour never the only signal (add icon, size, label, percentage)
- [ ] Accessible names/labels (translated); correct roles; `lang` set
- [ ] Works at 100% and 200% zoom; reduced motion respected
