# Design system

Light theme by default, with a dark toggle. The goal is a calm, premium product for professionals in a **sky blue and purple** theme taken from the Tradevics mark: cool slate paper, white panels, hairline borders, sky blue for the one action that matters, purple as the second brand colour, near-black for type and secondary emphasis. No decorative gradients. The public site and the workspaces (admin, student, mentor) share the same tokens.

## Colour

Tokens live in `frontend/src/app/globals.css` (`:root`, and `html.dark` for the dark theme) and are exposed to Tailwind through `@theme` (`bg-accent`, `text-accent-ink`, `bg-ink`, …). Components use the tokens (`var(--accent)`, `--accent-rgb`, `text-on-accent`), never hard-coded colours.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#f5f7fb` | `#0b1120` | Page background |
| `--text` | `#0b1220` | `#e5e9f0` | Body text and headings |
| `--ink` | `#0b1220` | `#0b1220` | Dark panels, footer, black buttons |
| `--muted` | `#475569` | `#a3b0c2` | Secondary text |
| `--faint` | `#64748b` | `#7c8aa0` | Captions, meta |
| `--line` | `rgba(15,23,42,.10)` | `rgba(226,232,240,.10)` | Borders and dividers |
| `--accent` | `#0077cc` | `#38bdf8` | Sky blue fills: primary button, active states, progress, highlights |
| `--on-accent` | `#ffffff` | `#0b1220` | Text on an accent fill (4.7:1 light, 8.7:1 dark) |
| `--accent-ink` | `#0369a1` | `#7dd3fc` | Blue text and links |
| `--orchid` | `#7c3aed` | `#c4b5fd` | Purple: secondary badges, AI touches, second highlight |
| `--cyan` | `#0a7c90` | `#3cc4d8` | Second data colour |
| `--mint` / `--amber` / `--rose` | `#0b7a52` / `#955800` / `#c4284a` | lighter | Status only: good / warning / bad |

**How the accent is used.** Each screen has one sky blue call to action (`.btn-primary`). Secondary emphasis is near-black (`.btn-dark`). Links, icons in chips and the active nav item use `--accent-ink`. Purple marks secondary highlights, never the main action.

`.on-dark` re-scopes the text tokens for dark surfaces: the footer, the video stage, course covers, certificates.

**Charts.** S1 (`--accent`) is the series that matters (you, the current period). S2 (`--muted`) is the comparison (cohort, earlier periods) and is dashed in line charts. Stat cards carry an icon chip, a change pill and an optional sparkline.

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

**Painted home backdrop.** The sky, hills, tea garden, trees, meadow, soil, beach and sea behind the home page are painted stroke by stroke by `tools/backdrop-painter/` and served from `frontend/public/paint/` as edge images plus seamless tiles. To change the painting, edit `paint.js` and run `render.mjs` (instructions at the top of the file).

The home page no longer shows a product tour video. The recording tools are still in `tools/tour-video/` if one is wanted again (see [03-frontend-architecture.md](03-frontend-architecture.md#product-tour-video)).

## Rules we hold to

- Sky blue marks the one main action per screen; purple is the secondary brand colour; near-black carries the rest. Status colours never carry decoration.
- No gradients, glows or floating badges.
- Motion only on the hero entrance and in response to user actions. `prefers-reduced-motion` turns all of it off.
- Sentence case everywhere, plain verbs on buttons ("Save score", not "Submit"), and errors that say how to fix the problem.
- Numbered markers only where the content really is a sequence (learning path, how-it-works, publishing workflow).
- Responsive down to 375px with no horizontal scroll. Grid children get `min-width: 0` globally for this.
