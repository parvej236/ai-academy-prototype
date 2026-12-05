# Design system

Light theme only. The goal is a calm, premium product for professionals in an **orange and black** theme: warm paper ground, frosted white panels, hairline borders, orange for the one action that matters, black for type and secondary emphasis. No decorative gradients.

## Colour

Tokens live in `frontend/src/app/globals.css` (`:root`) and are exposed to Tailwind through `@theme` (`bg-accent`, `text-accent-ink`, `bg-ink`, …).

| Token | Value | Use |
|---|---|---|
| `--paper` | `#f7f5f2` | Page background (warm) |
| `--text` / `--ink` | `#141210` | Body text, headings, dark panels, footer, black buttons |
| `--muted` | `#57534e` | Secondary text |
| `--faint` | `#6b665f` | Captions, meta (5.3:1 on white) |
| `--line` | `rgba(28,25,23,.10)` | Borders and dividers |
| `--accent` | `#f26b1d` | Orange fills: primary button, active states, progress, highlights |
| `--accent-ink` | `#c2410c` | Orange text and links on light surfaces (5.2:1) |
| `--cyan` | `#0a7c90` | Second data colour |
| `--orchid` | `#9a3412` | Burnt orange, secondary badge tone |
| `--mint` / `--amber` / `--rose` | `#0b7a52` / `#955800` / `#c4284a` | Status only: good / warning / bad |

**How orange is used.** Text on an orange fill is always near-black (6.2:1); white on orange fails contrast. Each screen has one orange call to action (`.btn-primary`). Secondary emphasis is black (`.btn-dark`: the header button, the language toggle). Links, icons in chips and the active nav item use `--accent-ink`, and the active sidebar item gets an orange bar.

`.on-dark` re-scopes the text tokens for dark surfaces: the footer, the video stage, course covers, certificates.

**Charts.** S1 orange `#e8590c` is the series that matters (you, the current period). S2 `#57534e` is the comparison (cohort, earlier periods) and is dashed in line charts. Bar charts draw earlier periods in warm black and the latest in orange. Stat cards carry an icon chip, a change pill and an optional sparkline.

## Type

| Script | Face | Notes |
|---|---|---|
| Latin headings | Inter | `.font-display`, semibold to bold, −0.015em |
| Latin body | Inter | Reading text, tables, controls |
| Bangla | SutonnyOMJ, then Noto Serif Bengali | Applies to Bengali characters only; English words inside Bangla pages stay in Inter. Headings get 1.35 line-height in Bangla mode |

**About Sutonny.** SutonnyMJ is Bijoy-encoded and can't render Unicode Bangla, so the site uses SutonnyOMJ, its Unicode build. It's picked up from the visitor's computer through `local()`. To serve it to everyone, add a licensed `frontend/public/fonts/SutonnyOMJ.woff2` and a `url()` to the `@font-face` in `globals.css`. Until then, Noto Serif Bengali (free, Unicode, real bold weights) is the fallback.

The Google fonts are loaded with `next/font/google` and self-hosted at build time. Numbers use tabular figures (`.tnum`). In Bangla mode, `n()` from `useT()` renders Bangla numerals.

## Surfaces

| Class | Use |
|---|---|
| `.glass` | Default panel: 82% white, 22px blur, hairline border, soft shadow |
| `.glass-strong` | Modals, menus, the hero console |
| `.glass-inset` | Wells inside a panel (document fields, notes) |
| `.edge-lit` | Indigo ring for the one panel that matters most on a screen |

Panels use a 22px radius, controls 12px, and buttons and tabs are pills.

## Components

All shared components are in `frontend/src/components/ui/index.tsx`:

- `Panel`, `PanelHead`, `PageHeader`, `Stat`
- `Badge`, `StateBadge`, `Bar`
- `Tabs`, `Modal`, `Switch`, `Toaster`, `Empty`
- `Avatar`, `Cover`, `Logo`

Charts (`LineChart`, `BarChart`, `Radar`, `Ring`, `BarList`) are hand-built SVG with hover tooltips, in `components/charts`.

String props on `PageHeader`, `PanelHead`, `Tabs`, `Stat` and `Empty` are translated automatically.

## Illustrations and media

**Illustrations** live in `frontend/src/components/illustrations`. They are hand-drawn SVG React components, flat with no gradients, using only brand colours and the 45° diamond motif from the logo:

| Component | Where it's used |
|---|---|
| `LearnArt`, `LabArt`, `ExamArt`, `CertifyArt` | Home page, "From first lesson to a certificate" steps |
| `LiveArt` | Home page, live classes panel |
| `PortScene` | Login and sign-up side panel (on navy) |
| `LostArt` | 404 page |
| `EmptyArt` | Every empty state, through `<Empty>` |
| `CustomsArt`, `VatArt`, `TaxArt`, `JudgementArt` (`DeptArt`) | Departments page, department headers, home page, "other departments" lists |
| `CategoryGlyph` | Course covers: one white line icon per category (department categories map onto it) |

All illustrations are decorative (`aria-hidden`), and the text next to them says the same thing.

**Product tour video** lives in `frontend/public/media`, with a voice-over in each language:

| File | Purpose |
|---|---|
| `ai-academy-tour-en.mp4` | Tour narrated in English (voice: Andrew), 1080p H.264 with AAC audio |
| `ai-academy-tour-bn.mp4` | Tour narrated in Bangla (voice: Pradeep) |
| `captions-en.vtt`, `captions-bn.vtt` | Captions matching each narration, off by default |
| `ai-academy-tour-poster.jpg` | Poster shown before play |

The player loads the version that matches the site language and switches when the language changes.

**Painted home backdrop.** The sky, hills, tea garden, trees, meadow, soil, beach and sea behind the home page are painted stroke by stroke by `tools/backdrop-painter/` and served from `frontend/public/paint/` as edge images plus seamless tiles. To change the painting, edit `paint.js` and run `render.mjs` (instructions at the top of the file).

The video is only downloaded when someone presses play. To re-record it after screens change, see `tools/tour-video/` and [03-frontend-architecture.md](03-frontend-architecture.md#product-tour-video).

## Rules we hold to

- Orange marks the one main action per screen; black carries the rest. Status colours never carry decoration.
- No gradients, glows or floating badges.
- Motion only on the hero entrance and in response to user actions. `prefers-reduced-motion` turns all of it off.
- Sentence case everywhere, plain verbs on buttons ("Save score", not "Submit"), and errors that say how to fix the problem.
- Numbered markers only where the content really is a sequence (learning path, how-it-works, publishing workflow).
- Responsive down to 375px with no horizontal scroll. Grid children get `min-width: 0` globally for this.
