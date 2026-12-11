# Front-end architecture

## Stack
Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, lucide-react icons. There are no other runtime dependencies.

`next.config.ts` sets `agentRules: false`, so Next.js doesn't write an `AGENTS.md` into the folder.

## Layout

```
frontend/src/
  app/
    (site)/            public site: landing, departments, courses, book stall, live, pricing, verify
      books/           stall catalogue, [slug] book page, cart, order/[id] receipt, scan
    (auth)/            login and sign-up: Google / Apple one-tap, or email + 6-digit code
    api/assistant/     server route: asks Gemini, validates links (see 04-tech-stack.md)
    app/               learner workspace       → <PortalShell role="student">
    mentor/            mentor & tutor portal   → <PortalShell role="mentor">
    admin/             admin portal            → <PortalShell role="admin">
    globals.css        tokens, glass surfaces, controls
    layout.tsx         fonts, StoreProvider, Toaster
  components/
    ui/                shared primitives
    charts/            SVG charts
    shell/             site header/footer, portal shell + Paywall
    landing/           clearance journey, page backdrop
    books.tsx          book cover, book card, QR renderer and download, stall illustration
    plan-picker.tsx    plan cards + checkout, and the PlanGate shown to accounts without a plan
    social-auth.tsx    Google and Apple sign-in buttons
    ai-mark.tsx        the AI mascot (used by the course planning chat)
    course-chat.tsx    New course planning chat: docked, resizable right sidebar
    illustrations/     SVG illustrations and course category glyphs
  lib/
    data.ts            all dummy data and types (the future API contract)
    books.ts           book stall data: books, orders, stall details
    store.tsx          client state + actions (stand-in for API calls)
    i18n.tsx           Bangla/English dictionary, useT(), LangToggle
    time.ts, next.ts   small helpers
```

## State
`lib/store.tsx` is a React context. The signed-in user comes from the backend on load (`GET /api/v1/users/me`, via `lib/api.ts`). It's never stored in the browser; login, sign-up, verification, logout and plan checkout all call the API. The rest of the store is still persisted to `localStorage` until those screens move to the API. It holds:

- the session user and plan
- language
- enrolments and lesson completion
- forum threads
- exam and lab results
- live-class reminders and notifications
- the book stall: catalogue (editable from `/admin/books`), cart and orders
- accounts created on this device, so a returning Google/Apple or email sign-in keeps its plan

Admin screens keep their edits in local component state, seeded from `lib/data.ts`.

`PortalShell` redirects to `/login` when there's no user, and enforces portal access: admin-only for `/admin`, mentor or admin for `/mentor`. A student account without a plan sees `PlanGate` (account → verify → choose a plan) on every workspace page except settings; `Paywall` also guards individual paid features.

## Assistant
`components/assistant.tsx` opens as a right-hand panel from the launcher on every public and portal page. Drag its left edge to resize; the width is remembered, and double-clicking the edge resets it. When at least 1180px stay free, the page makes room for it (`html.assistant-docked`); otherwise it floats over the page. Other code can open it with `window.dispatchEvent(new Event("open-assistant"))`.

## Course editor AI chat
`/admin/courses/new` and `/admin/courses/[slug]` both have an AI chat docked on the right (`components/ai-chat-panel.tsx`). It opens on wide screens and starts under the top bar, so the bar keeps its full width. The page content narrows beside it (`html.coursechat-docked #main`), and the editor's columns follow the space left (CSS container queries on `.editor-room`). In the editor (`components/course-editor-chat.tsx`) the chat stays open across Details, Lessons and Enrolments. Each step registers how to read and change its form, and the chat changes only the step that's open. Every change is listed under the AI's message with Undo, and nothing is saved until Save is pressed.

## Drive
`app/admin/drive/page.tsx`, with its parts in `components/drive/` (`lib.ts` types and helpers, `menu.tsx`, `preview.tsx`, `dialogs.tsx`, `uploads.tsx`, `details.tsx`), works like a cloud drive:
- **Places:** My Drive, Recent, Starred and Trash. There's search, a list or grid view, a sort menu, and a storage meter.
- **Selection:** click selects; Ctrl and Shift select more; double-click opens. A selection bar handles bulk star, move, download (zip) and trash.
- **Menus and moves:** right-click opens a menu (a bottom sheet on phones). Drag items onto folders or breadcrumbs to move them.
- **Uploads:** upload files or whole folders, or drop them in. Uploads run three at a time, with a progress panel.
- **Preview and details:** preview shows images, PDFs, text and CSV files, with ← and → to move between files. A details panel sits beside the list on wide screens and opens as a drawer otherwise. `?file=<id>` links open a file.
- **Shortcuts:** `/` search, Ctrl+A, Esc, Delete, F2 rename, Enter open. Trashing shows an Undo toast.
- **Phones:** places become tabs, a floating New button appears, and list columns fold with container queries (`.drive-list`).

## Learning page
`app/app/learn/[slug]` is where an enrolled learner studies, one lesson at a time, laid out like a video site: the player (or a card for reading and quiz lessons) with Previous / Mark complete / Next, tabs for Notes, Resources, Quiz and Ask AI below it, and the course playlist with progress on the right (under the player on narrow screens). The open lesson is in `?lesson=<id>`. Marking a lesson complete moves on to the next one. Ask AI calls `POST /courses/{slug}/lessons/{id}/ask` (the lesson tutor agent). The course page's Start / Continue button and the dashboard's course links open this page. People who aren't enrolled (and aren't staff) see a link back to the course page.

## Book stall
Books are sold at their own price, separate from the subscription. Anyone can buy, with or without an account. Each book has a QR code that encodes `https://<site>/books/<id>?src=qr`, so a phone camera opens the book page directly. The same codes are printed from `/admin/books` → QR labels. Each order has its own QR (`/books/order/<id>`); stall staff signed in as admin can scan it at `/books/scan` and mark the order handed over. QR codes are generated with `qrcode`, and in-app scanning uses `jsqr` (works in every browser; camera needs HTTPS or localhost).

## Bangla / English
`useT()` returns `t(english)`, which looks up a Bangla string keyed by the English text and falls back to English, plus `n()` for Bangla numerals.

The toggle sets `<html lang>`, which switches the font. UI chrome is translated, including navigation, shells, landing, auth, page and panel headings, and common actions.

Course content, questions and forum posts stay in their authored language. The CMS has a Bangla title field, and bilingual content fields should come from the API.

## Where the backend plugs in

| Front-end piece | Replace with |
|---|---|
| `lib/data.ts` exports | `GET` endpoints with the same shapes |
| `store.login/signup` | **Done:** `/api/v1/auth/*`, httpOnly cookie sessions (see 06-backend.md) |
| `store.socialLogin` | Google OAuth and Sign in with Apple; find or create the account by verified email |
| `store.books`, `saveBook`, `deleteBook` | Book catalogue API with stock movements |
| `store.placeOrder`, `setOrderStatus` | Orders API, payment (bKash / card) and SMS on status change; eBook download links |
| `store.subscribe` + `/pricing` checkout | **Done** against `/api/v1/me/subscription` (demo payment); next: gateway redirect and webhook |
| Lab answers scored in `app/app/lab/[id]` | Simulator Agent + Evaluation Engine API (stream turns, return rubric scores) |
| Exam question draw in `app/app/exams/[id]` | Examiner Agent endpoint that returns a fresh question set per attempt |
| `/admin/questions` "Generate" | Examiner Agent generation job, results stored as drafts |
| Live room captions and notes | Meeting provider (Zoom or Jitsi) + transcription pipeline events |
| Toast-only admin actions (save, export, rotate key) | Corresponding admin endpoints, with audit log writes |

## Product tour video

The home page no longer shows the video (removed 2026-12-11, with its files in `frontend/public/media`). The tools are kept: the video is recorded from the running app, so it shows real screens, and has a voice-over in English and Bangla. To rebuild it after the UI or the script changes:

```bash
# one-time setup, outside the repo
mkdir -p /tmp/tour && cd /tmp/tour
npm init -y && npm i playwright-core
python3 -m venv venv && ./venv/bin/pip install imageio-ffmpeg pillow edge-tts

# with the app running on http://localhost:3000
node <repo>/tools/tour-video/capture.mjs http://localhost:3000 frames <repo>/frontend/public/mark.png
./venv/bin/python <repo>/tools/tour-video/build.py frames <repo>/frontend/public/media en bn
```

| File | What it does |
|---|---|
| `tools/tour-video/capture.mjs` | Drives Chrome (`/usr/bin/google-chrome`) through 15 scenes and saves screenshots |
| `tools/tour-video/narration.json` | The voice-over script: one line per scene in each language, and the voice for each language |
| `tools/tour-video/build.py` | Synthesises the narration, times each scene to its line, adds the zoom and crossfades, mixes and normalises the audio, and writes both videos, captions and the poster |

To change what the narrator says, edit `narration.json` and rerun `build.py`. Delete the `.tts-<lang>` folder inside the output directory to force fresh audio. The scene list in `capture.mjs` and the lines in `narration.json` must stay the same length.

**Voice licensing.** The voices come from Microsoft's free Read Aloud service through `edge-tts`. That's fine for a prototype and client demos, but its terms don't clearly cover commercial use. Before public launch, either record a human voice artist with the same script, or generate the audio through Azure AI Speech (paid, licensed for commercial use, same voices). Either way, only the audio step changes.

## Conventions
- Pages are client components because they're interactive. Don't export helpers from `page.tsx`; put them in `lib/`.
- Tables use `.tbl`, form controls `.field` and `.label`, and buttons `.btn` with `btn-primary`, `btn-glass`, `btn-ghost`, `btn-danger`, `btn-sm` or `btn-lg`.
- Run `npm run build` before committing. It type-checks and prerenders all 49 routes.
