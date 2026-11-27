# Amber design system

Source of truth for UI decisions. Tokens live in `src/styles/tokens.css` as CSS variables and reach Tailwind v4 through `@theme` in `src/styles.css`. Never hard-code colours, radii or fonts in components.

## Idea

**Knowledge preserved in amber.** A concept you remember well glows bright amber, one you are forgetting dims toward fossil brown, one you never studied stays obsidian grey. The logo shows exactly this.

## Principles

- **Calm and native.** A macOS 26 app in the family of Notes, Reminders and System Settings, not a dashboard. Content first; every element earns its place; no stat cards, no zeros, no status pills.
- **Glass is for the navigation layer only:** top-bar items, popovers, sheets, palette, graph overlays. The content pane is solid.
- **Amber is a sparing accent:** the primary button, the selected settings category's icon, focus rings, progress, the memory scale. Never a large fill.
- **One grid, one left edge.** Title, groups, lists and tables of a page all start on the page gutter.
- **Light is first-class.** Dark follows macOS dark. New installs default to Light; Auto is available.

## Grid and layout

4pt base, 8pt rhythm.

| Token | Value | Use |
|---|---|---|
| `--gutter` | 32 | left and right edge of every page; also the left edge of page titles |
| `--row-h` | 48 | form and list rows (palette rows 36) |
| section spacing | 32 | between groups and sections (`gap-8`, header `mb-8`) |
| group padding | 16 | inside a group row; onboarding and empty cards 24 |
| `--content-w` / `--wide-w` / `--form-w` | 760 / 960 / 640 | session content / Library / Settings detail |
| `--settings-list-w`, `--toolbar-h` | 232, 52 | settings list, top bar |

There is no global sidebar. Every screen sits under a 52px top bar; the notebook brings its own header and floating panels.

```
Home                                       Notebook
┌───────────────────────────────────────┐  ┌───────────────────────────────────────┐
│ ◆ Amber   [ search notebooks ]  [+ New notebook] ▢ ⌘ ⚙ [Commands]│  │ ‹ ◆ Title   goal · exam            ⌘ ⚙ [Commands] │
│ ┌───────────────────────────────────┐ │  │ ┌────────┐ ┌──────────────┐ ┌────────┐ │
│ │ Notebooks                         │ │  │ │Sources │ │ Chat         │ │ Studio │ │
│ │ [card] [card] [card] [card]       │ │  │ │ 300    │ │ composer ▁▁▁ │ │ 320    │ │
│ │ Recent chats                      │ │  │ └────────┘ └──────────────┘ └────────┘ │
│ └───────────────────────────────────┘ │  └───────────────────────────────────────┘
└───────────────────────────────────────┘
```

- **Top bar (home):** logo mark and "Amber", a capsule search field that filters notebooks, a prominent New notebook button, then Library, Graph and Settings as icon buttons (tooltip and accessible name) and the Commands capsule (`Ctrl/Cmd+K`). The content below is one solid pane (`rounded-card`) on the wallpaper.
- **Top bar (Library, Graph, Settings):** a "‹ Back" button that returns to the screen the user came from (Notebooks home when unknown), the screen's name (except Library, which has its large title), the screen's own actions (`ToolbarActions` portal) and Commands. There is no Today or Review destination.
- **Skip link** is the first Tab stop and moves focus to `main`.
- **Notebook header:** a thin row with a back button ("All notebooks"), the logo mark, the title (`text-title2`), Graph, Settings and Commands; the goal bar sits under it. Below it, three floating panels (`rounded-panel`, `--bg-panel`, 0.5px hairline, `shadow-pane`, 8px gaps) on the wallpaper. No top bar or outer pane while a notebook is open.

- **Settings** (`Ctrl/Cmd+,`) is a full page with one section list on the left (no second sidebar) and the detail on the right; "‹ Back" in the top bar leaves it. Category list (General, Appearance, AI models, Privacy, About) with small solid icon tiles, and a detail pane of grouped forms. Appearance uses three window thumbnails.
- **Graph** is full-bleed: no page padding, a floating glass zoom capsule (bottom-right) and, while "Colour by memory" is on, the legend (bottom-left); the background drags to pan, wheel or pinch zooms, Fit measures the nodes again. Nodes are the user's concepts on a live force-directed layout (d3-force, ISC): linked concepts attract, all repel, labels keep neighbours apart. The start is seeded from the prerequisite layers, then it settles before the first paint. Drag a node to move it (neighbours spring on release; under reduced motion the layout settles at once and a dropped node carries no inertia); a drag is never a click. Nodes are one neutral colour (`--fg-faint`) and one size; "Colour by memory" (off by default) colours and sizes them by the memory scale. Hovering or focusing a node lights it, its links (`--accent`) and neighbours and dims everything else to 20% (150ms, none under reduced motion); Esc clears it. Labels are truncated to ~22 characters (full title in the tooltip and accessible name) and keep one size on screen; above 40 nodes only weak, due, hovered, focused or selected nodes and their neighbours are labelled. Edges are hairlines in `--border-strong`. The toolbar holds a `Graph | List` segmented control and a glass Graph settings button. Settings are a glass panel in the concept panel's slot (320px, radius 16; one of the two is open at a time, Esc or the close button returns focus to the button): Notebook (All or one; a concept shows when an anchor lies in one of the notebook's active sources), Show labels, Colour by memory, and sliders for Repulsion, Link strength and Link distance that reheat the layout live; saved per device in `localStorage`. Keyboard: one Tab stop; arrows go to the nearest node within 60 degrees of that direction (linked nodes first), Home and End jump to the ends, Enter or Space opens the concept panel. The list groups the same concepts by depth for keyboard and screen-reader use. Selecting a node (click, Enter) opens the concept panel: glass, 320px wide, radius 16, inset 16 on the right (the zoom control moves left of it), Esc or the close button closes it and returns focus to the node. Above 300 concepts the canvas says so and points to the list. `?demo=1` keeps the sample graph with a "Demo data" badge.
- **Empty states** are one focused card or one centred message, never a row of cards. Populated states exist as components behind `?demo=1` until data does. The Graph empty state is one card ("Your graph grows from your sources") with a prominent Open Library button.

## Colour

White and yellow: a quiet white canvas with one confident amber-yellow accent. Theme switching: `data-theme="light" | "dark"` on `<html>`; new installs default to light, Auto follows `prefers-color-scheme`. Any element may set `data-theme` to preview the other theme. No brown or warm tints in neutrals, shadows or glass.

**Contrast rule: yellow is for fills, borders and icons. Text in accent colour (links, selected labels) uses the darker amber `--accent-text`.** `pnpm check:contrast` asserts the key pairs (text, including `--danger` and `--success` text, 4.5:1; placeholders, decorative icons and the focus ring 3:1) from `tokens.css`.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg-app` | `#f7f7f5` | `#131416` | window canvas |
| `--bg-panel` | `#ffffff` | `#1c1e22` | content pane, settings list |
| `--bg-grouped` | `#f7f7f5` | `#131416` | pane behind cards |
| `--bg-elevated` | `#ffffff` | `#23262b` | cards, tooltips |
| `--btn-bg` / `-hover` / `-active` | `#fff` / `#f7f7f5` / `#efefea` | `#2c2f36` / `#343841` / `#3c404a` | bordered buttons and fields |
| `--bg-hover` / `--bg-active` / `--bg-control` | ink .05 / .08 / .06 | white .06 / .10 / .08 | hover, selected, segmented track |
| `--border-subtle` / `--border` / `--border-strong` | `#efefea` / `#e9e9e4` / `#d2d2cb` | `#22252a` / `#2a2d34` / `#3d414a` | hairlines / controls / dashed zones |
| `--fg` | `#18181b` | `#f4f4f5` | primary text |
| `--fg-muted` | `#6b6b73` | `#a1a1aa` | supporting lines (4.5:1) |
| `--fg-faint` | `#8e8e96` | `#71717a` | placeholders and decorative icons only (3:1), never meaningful text |
| `--accent` / `-hover` / `-strong` | `#eab308` / `#f59e0b` / `#ca8a04` | same | fills, progress |
| `--accent-fg` | `#18181b` | same | text on accent fills |
| `--accent-text` | `#b45309` | `#eab308` | accent-coloured text |
| `--accent-icon` | `#ca8a04` | `#eab308` | selected icon |
| `--accent-soft` | `#fef9e7` | yellow .14 | badges, selection |
| `--accent-ring` | `#a16207` | `#eab308` | focus ring (3:1) |
| `--tile-neutral`, `--tile-ink`, `--tile-fg` | `#8a8a92`, `#3f3f46`, white | `#52525b`, `#3f3f46`, white | settings tiles |
| `--danger`, `--success` | `#c8252b`, `#15803d` | `#f55f64`, `#4cc38a` | text and icons, 4.5:1 on every surface |

In dark, yellow is used sparingly (primary fill, progress, focus) and native checkboxes and radios are neutral.

### Glass

`.glass` (top-bar items, sheets, palette, graph legend): `--glass-bg`, `blur(28px) saturate(180%)`, 0.5px `--glass-border`, `--glass-shadow`. `.glass-chip` is the light variant for small toolbar and canvas items (1px shadow). `--scrim` dims the window behind sheets. `--wallpaper` is the flat canvas painted on `<body>` behind the glass.

### Memory scale

FSRS retrievability R on graph nodes, dots and progress. Same in both themes; never rely on colour alone (size, glow, percentage).

| Token | R | Value |
|---|---|---|
| `--mem-strong` | ≥ 0.9 | `#facc15` + glow |
| `--mem-good` | 0.7–0.9 | `#eab308` |
| `--mem-fading` | 0.5–0.7 | `#ca8a04` |
| `--mem-weak` | < 0.5 | `#8a8a92` |
| `--mem-new` | not studied | `#3f3f46` |

## Typography

System stack first (`-apple-system`, SF Pro, Segoe UI Variable), then bundled Inter Variable, which also covers Kazakh. Use the Tailwind classes; they set size, line height, weight and tracking.

| Class | Size / line | Weight | Use |
|---|---|---|---|
| `text-largetitle` | 28 / 34, -0.02em | 700 | the page title; one per page |
| `text-title2` | 20 / 26 | 600 | empty-state heading, card question, counts |
| `text-title3` | 17 / 22 | 600 | card headings, palette input |
| `text-headline` | 14 / 20 | 600 | group headers, toolbar title |
| `text-body` | 14 / 20 | 400 | default text, rows, buttons |
| `text-callout` | 13 / 18 | 400 | supporting lines, small buttons, table cells |
| `text-chat` | 15 / 1.65 | 400 | chat messages and composer |
| `text-reading` | 16 / 1.65 | 400 | note reader body (`font-serif`, Literata) |
| `text-footnote` | 12 / 16 | 400–500 | footers, badges |
| `text-caption` | 11 / 14 | 500 | key caps |

UI chrome stays at 14px (`text-body`); only conversation text uses `text-chat`. Primary text is `--fg`; `--fg-muted` is only for supporting lines. Reading content uses Literata 16/1.65, max 68ch. JetBrains Mono is for code only (it lacks Kazakh letters). Every font for translated text must cover Ә Ғ Қ Ң Ө Ұ Ү Һ І in `cyrillic` and `cyrillic-ext`. Set `lang` on `<html>` from the locale.

## Shape, depth, motion

- **Radii:** 6 thumbs and key caps (`rounded-thumb`), 10 controls (`rounded-control`: buttons, fields, rows), 12 groups, cards and the content pane (`rounded-card`), 16 floating panels (`rounded-panel`: notebook panels, composer), 20 sheets and the palette. **Capsules only for top-bar glass items and badges.**
- **Hairlines:** 0.5px `--border-subtle`; list separators inset 16px from the leading edge.
- **Depth:** tone and hairline first; shadows are soft (`shadow-card`, `shadow-button`, `shadow-pane`).
- **Motion:** panels use `cubic-bezier(0.32, 0.72, 0, 1)` for 280ms (`ease-spring`); hovers 120ms. `prefers-reduced-motion: reduce` disables all animation and transition.
- **Icons:** lucide, stroke 1.6, 16px (graph and drop zone larger by role).

## Components

- **Button** (macOS push button, radius 8): heights 24 / 30 / 36. `prominent` accent fill with dark text; `bordered` surface + hairline + 1px shadow (default); `plain` accent text; `danger` bordered, red text. Hover and pressed states; 3px focus ring (`focus-ring`). Never wraps (`whitespace-nowrap`): test the longest Russian and Kazakh labels.
- **ToolbarButton, IconButton `glass`:** the only capsule buttons.
- **SegmentedControl:** grey track, raised thumb. **Select:** native `<select>` styled as a pop-up button.
- **Group / GroupRow / RowText:** grouped list, rows ≥ 48px, inset hairlines. **Card:** group surface.
- **DropZone:** dashed target with Import…; it lights up (accent border, soft fill) while a supported file is dragged over the window (`useFileDrop`, native Tauri drop). Click opens the file picker; status (`ImportStatus`) sits inside. In a plain browser it says "Import works in the desktop app".
- **Library:** Finder-style rows on the page gutter (icon, title, vault-relative path, kind badge), hover fill reaching past the gutter. Top bar actions: capsule search field (`Ctrl/Cmd+F`) and Import…. Search results replace the list; matches are `<mark>` (`accent-soft`). Skipped notes: one disclosure card above the list.
- **Note reader:** a sub-view of Library. Large title, then plain text in Literata `text-reading` (16/1.65), `white-space: pre-wrap`, max 68ch; frontmatter hidden; the cited range is a `<mark>` scrolled into view. Back to Library is a top-bar button.
- **Concept marks:** in the reader, a suggested quote is a `<mark>` on `--accent-soft`; the one whose row is selected also gets a 2px `--accent` underline. Confirmed concept passages are not highlighted but underlined dotted in `--accent-text` (offset 3px) with the concept title as tooltip; clicking a chip under the title scrolls to the passage and fades `--accent-soft` in for 1.4s (static under reduced motion). Overlapping ranges are clipped, a search citation wins.
- **Concept review:** the reader splits in two columns; the panel is 360px, solid `--bg-panel`, 0.5px left hairline, own scroll with sticky header (title, count, progress text, 4px accent progress bar, Stop) and footer (counts, notes, Discard, Add n). Rows are ≥44px with inset hairlines: checkbox, title and definition editable in place (Enter or blur commits, Esc cancels), `Needs:` line, `In your graph` badge. Rows enter with `animate-pop-in`. Up/Down move the selection in the list, Space toggles. The consent sheet is a `size="sm"` dialog.
- **Concept panel (Graph):** title (`text-title3`), memory line with a `MemoryDot` ("Not studied yet" or "Retention 82% · next review Nov 27"), definition, "Builds on" and "Leads to" as small bordered buttons that select that node and pan it into view, and "Sources": one row per anchor with the source title, the quote (two lines) and an `Open passage` button that opens the reader at the passage.
- **Session (Review):** opened from the notebook Studio's "Review (N)" tile (N = due concepts of the notebook's active sources); it shows in the Chat panel's place with a "‹ Back to notebook" row, no cards around the flow. Top row: thin accent progress bar, "Concept 3 of 12" and a plain End session button; under it a quiet four-step list (Recall, Explain, Connect, Retain) where the current step has a dot icon, semibold text and `aria-current="step"`, finished steps a check, the rest an empty circle. Each step starts with an `h2` (`text-title2`) that takes focus (on Retain, focus goes to the suggested button, with a reason line above the row); verdicts are also announced through one persistent `role="status"` region. Recall is a 6-row textarea in the body font with a prominent Check (⌘/Ctrl+Enter) and a plain "I don't know"; hints sit above the field with a lightbulb. Feedback shows the verdict with icon and word (`--success`, `--accent-text`, `--danger`), the sentences, Covered and Missing as neutral chips under quiet labels. The reveal puts the user's answer card beside source cards (name, `Open in Library`, quote in Literata `text-reading`, max 68ch). Connect options are full-width bordered rows; the answer is marked with icon and text, never colour alone. Retain is four equal buttons (name, key cap, relative time); the suggested one is prominent, with "Suggested: Good" above; without a suggestion Good is prominent. The summary lists only non-zero lines, a "Weakest this session" group, "Unlocked: …" and a prominent Start another session beside a plain Done (back to the notebook), or "All caught up. Next review {date}" with Done. The start card is one card: counts "{n} to review · {m} new", where answers are checked, and the prominent Start session.
- **Notebooks:** the main place to learn. Home is a full-width grid of cards (`auto-fill` columns of at least 260px, gap 20): accent-soft icon tile, title (`text-title3`), goal line, source count, "Updated Nov 12" and the exam countdown, plus a dashed "New notebook" card; with none, one explaining card with a prominent New notebook button. The new-notebook sheet (`size="sm"`) asks for title, optional goal and exam date. Under the cards, "Recent chats" (up to 6, two columns at most, date beside the title) opens a notebook with that chat showing. The notebook view has the header described above, a goal bar (goal and exam date edited in place, Enter or blur commits, Esc cancels; "What the tutor knows about you" disclosure listing preferences with Forget buttons), then three floating panels. **Sources** (300px, folds into a 48px rail): rows of icon, title and kind badge that open the note, a remove button on hover or focus, Add sources and Paste text buttons (sheet with a checkbox per library document and Import files…; new imports arrive checked) and a quiet search-model status (off with a Download model button, a 4px accent progress bar while downloading and indexing, on with a check). **Chat** (flexible): chat switcher (select, New chat, delete), then the log: the user's message right-aligned in a `--bg-control` bubble, the tutor's answer without a bubble in `text-chat` at most 68ch, rendered by a safe Markdown subset (bold, italics, lists, headings, code; never HTML). `[n]` becomes a small superscript button on `--accent-soft` with a tooltip showing the quote; it opens the passage in the Library. The log is `role="log"` and announces finished answers only, the streaming answer sits outside it. The composer floats at the bottom of the panel (mode switch and Send inside it). Chat and theory text use `text-chat`. Composer: Enter sends, Shift+Enter newline, Send turns into Stop while the tutor answers, and a footnote says where passages go ("…go to {provider} · {model}", "Runs on this device", or a button to Settings › AI models). An empty chat offers three suggestion rows. **Studio** (320px, folds into a rail) is a two-column grid of compact tiles (icon, name; the description is the tooltip): Quiz, Flashcards, Mind map, Plan, Theory notes, Notes and Review (N), then the "Made in this notebook" list. Below 1040px of notebook width Studio moves behind a Chat | Studio switch so the chat keeps its room. Choosing Go to Notebooks in the palette inside a notebook returns to the grid.
- **Studio:** each tile (icon in `--accent-icon`, name, one-line description) opens a `size="sm"` sheet: Topic (optional, required for Theory notes), a count pop-up for Quiz and Flashcards (5, 10, 15, 20), the `ModelNote` line saying where the passages go, Cancel and a prominent Generate. Generations run in the background and survive leaving the notebook, and several may run at once: each shows at the top of "Made in this notebook" as a row with a spinner, "Creating quiz…" (`role="status"`) and Stop; a failed one shows its error with Retry and Dismiss. "Made in this notebook" lists items (kind icon, title, short date, delete on hover or focus), newest first. Opening an item replaces the chat pane (the chat stays mounted behind it, so the draft message survives): a 48px header with a small "Back to chat" button, the title (focused on open) and a kind badge.
  - **Quiz:** `68ch` column. "4 of 10" with a 4px accent bar; the prompt in `text-title2`; multiple choice as full-width radio rows (`radius 12`, native radios, `--accent-soft` when chosen) with a Check button, short answers in a textarea (⌘/Ctrl+Enter) checked by the model. The verdict is icon plus word (`--success` / `--danger`, plus "Correct answer" / "Your answer" on the rows, never colour alone), then the explanation in Literata and "Sources" chips. The end shows "7 of 10 correct" with Retry wrong ones (right answers keep counting) and Start over; the score is saved.
  - **Flashcards:** a 256px-minimum card on `--bg-elevated` that flips in 280ms (`rotateY`, reduced motion swaps instantly; the hidden face is `aria-hidden`). Space or click flips, ←/→ move, Know and Again mark (and move on; session only). "Keep in reviews" picks the card, "Add n cards to reviews" calls `keep_flashcards`; kept cards show a check, cards without a source cannot be kept.
  - **Mind map:** SVG tree, root left, one column per depth; nodes are 32px rounded labels (`--bg-elevated` with `--border-strong`, root `--accent-soft` with `--accent`), edges are `--border-strong` curves, a −/+ circle folds a branch. Pan by dragging or scrolling, zoom with the glass capsule, Ctrl/Cmd+scroll or Ctrl/Cmd +, −, 0. A tree (`role="tree"`): arrows move, → opens or enters, ← folds or leaves, Enter/Space toggles, Home/End. The `Map | Outline` control switches to a nested list (the accessible twin).
  - **Study plan:** one card per day (date, focus in `text-headline`, `n of m`), task checkboxes saved on each tick; today has an `--accent` border and `--accent-soft` fill, a "Today" badge and `aria-current="date"`; past days with open tasks get an "Overdue" badge. Today's card has "Ask the tutor about today", which sends a prefilled message and returns to the chat.
  - **Theory notes:** a reading view (title, then `Markdown reading`: Literata 16/1.65, 68ch) with citation chips.
- **PageHeader + Page:** large title, optional secondary line, 32px gutter, column widths above.
- **MemoryDot, Badge, Kbd, Tooltip, Dialog** (sheet and palette).
- **Settings tiles:** 24px rounded squares, solid token fills with a glyph (neutral, ink, accent, success).

## Logo usage

- The full icon appears as the OS app icon and in Settings › About (`variant="icon"`, 96px). The minimal mark (`variant="mark"`) sits in the home top bar and the notebook header, next to the title.
- Not in empty states or other chrome.

## Writing and localisation

- Every string goes through i18next (`en`, `ru`, `kk`) in the same change; interpolation and plural keys, no concatenation.
- Kazakh is Cyrillic; mark unsure strings in the PR.
- Tone: calm, direct, encouraging, never gamified.
- Dates use `Intl.DateTimeFormat` with the UI locale (`src/lib/date.ts`).
