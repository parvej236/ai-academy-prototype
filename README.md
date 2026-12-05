<p align="center">
  <img src="frontend/public/mark.png" alt="AI Academy logo" width="96" />
</p>

<h1 align="center">AI Academy</h1>

<p align="center">
  Customs and trade training platform by <strong>Tradevics AI</strong><br />
  Courses, AI case simulations, exams, mentoring and expert-led live classes for importers, C&amp;F agents and tax practitioners in Bangladesh.
</p>

---

## About

AI Academy is the training arm of Tradevics AI and is delivered as **Module 13** of the Tradevics platform. It's a paid platform: every feature, including expert-led live classes, requires a subscription. The academy's subject experts author the curriculum. The AI generates questions, simulations and grading from that material, not the syllabus itself.

> **Status:** the front end is complete. The FastAPI + PostgreSQL backend (`backend/`) runs accounts, sessions, user management and plans, and already has tested endpoints for the catalogue, book stall, enrolments, live classes, community and certificates. Screens not yet switched to the API still use browser demo data. See [docs/06-backend.md](docs/06-backend.md).

## Features

| Area | What's included |
|---|---|
| **Learner workspace** | Dashboard with a skill radar, skill-gap analysis and personalised learning path. Course player with AI lecture notes and transcript. Certificates and plan settings |
| **Practical lab & simulator** | Real consignment cases. The Simulator Agent plays the assessing officer and the Evaluation Engine scores each answer against a rubric, with an audit trail |
| **Assessment & examination** | Quizzes, mock papers, final exams, case studies and a viva board. Timer, flags and auto-submit. Results with per-topic feedback |
| **Expert-led live classes** | Schedule with reminders, live room with captions and Q&A. Recordings with AI transcript, notes and slides |
| **Community** | Discussion groups for importers, C&F agents, tax practitioners, freight forwarders and exporters |
| **Mentor & tutor portal** | Assigned students, at-risk flags, text-based training reports, session scheduling |
| **Admin portal** | Course CMS with publishing workflow, master schedule, documents, enrolments, live/video control, lab case builder, question bank, exam builder, grading queue, analytics, mentor assignment, moderation, certificates, roles and tenants, billing, security, notifications, API keys, AI agent settings |
| **Departments** | Four departments (Customs, VAT, Tax, Judgement), each with its own head, illustrated page and 6–8 categories; 37 courses across six formats (video course, live cohort, case clinic, short course, exam prep, certificate programme) in Bangla, English or both |
| **Public site** | Landing page with a playable lab case and a narrated product tour video (English and Bangla voice-over), departments, course search, pricing and checkout, certificate verification |

The interface is available in **English and Bangla**, with a light, glass-style design. [docs/01-requirements-map.md](docs/01-requirements-map.md) maps every client requirement to its screens.

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router, Turbopack) with React 19 and TypeScript
- [Tailwind CSS 4](https://tailwindcss.com) with custom design tokens
- [lucide-react](https://lucide.dev) icons
- Inter and Noto Serif Bengali via `next/font` (SutonnyOMJ when installed)
- Charts are hand-built SVG, with no chart library
- Backend: [FastAPI](https://fastapi.tiangolo.com), SQLAlchemy 2 (async), Alembic, PostgreSQL, Argon2, JWT cookies

## Getting started

Requires **Node.js 20 or newer**, **Python 3.12** and **PostgreSQL**.

### The quick way

```bash
cd ai-academy
./run.sh                # sets up whatever is missing, then runs the API and the website
```

The first start creates an admin, a mentor and a student from the `INIT_*` settings in `backend/.env`. Their emails and passwords are there.

| Command | What it does |
|---|---|
| `./run.sh` | Set up anything missing, then run both servers with labelled logs. Ctrl+C stops both. |
| `./run.sh setup` | Only set up: virtualenv, Python and npm packages, database migrations, seed content |
| `./run.sh api` / `./run.sh web` | Run just one of the two |
| `./run.sh test` | Backend tests, frontend type check and lint |
| `./run.sh create-admin` | Create an extra admin by hand (asks for email, name and password) |
| `./run.sh stop` | Stop servers left running on ports 8000 and 3000 |

On the first run it creates `backend/.env` from the example and asks you to add your PostgreSQL details. Ports can be changed: `API_PORT=8001 WEB_PORT=3001 ./run.sh`.

### Step by step

```bash
git clone <repository-url> ai-academy
cd ai-academy

# backend (terminal 1): see docs/06-backend.md for details
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env            # fill in DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET
createdb ai_academy && createdb ai_academy_test
.venv/bin/alembic upgrade head && .venv/bin/python -m app.seed   # also creates the INIT_* accounts
.venv/bin/uvicorn app.main:app --reload --port 8000

# frontend (terminal 2)
cd frontend
npm install
npm run dev
```

Open <http://localhost:3000>. The frontend proxies `/api/v1` to the backend on port 8000. API docs are at <http://localhost:8000/api/docs>.

### Scripts

Run these from `frontend/`:

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build (also runs type checking) |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |

Optional frontend variables live in `frontend/.env.local` (template: `frontend/.env.example`): `GEMINI_API_KEY` for the assistant and `BACKEND_URL` if the API isn't on `127.0.0.1:8000`. Backend settings live in `backend/.env` (template: `backend/.env.example`). Run the backend tests with `cd backend && .venv/bin/pytest -q`.

## Accounts and roles

There are no demo logins.
- **Students** create their own account at `/signup`, verifying it with an email code.
- **An initial admin, mentor and student** are created automatically on the first start, from the `INIT_*` settings in `backend/.env`.
- **Mentors and other admins** are added by an admin in **Admin → Users**.

At `/login`, choose **Student**, **Mentor** or **Admin**. The server checks the account's role and sends each person to their portal (`/app`, `/mentor`, `/admin`). "Forgot password?" resets the password by email code.

Without SMTP in development, codes appear on screen and in the API log. Set up SMTP and `APP_ENV=prod` for real users. Google and Apple buttons appear once their client IDs are set in `backend/.env`.

## Project structure

```
ai-academy/
├── docs/                    Project documentation
├── frontend/                Next.js application
│   ├── public/              Logo and static assets
│   └── src/
│       ├── app/
│       │   ├── (site)/      Public pages
│       │   ├── (auth)/      Login and sign-up
│       │   ├── app/         Learner workspace (/app)
│       │   ├── mentor/      Mentor and tutor portal (/mentor)
│       │   └── admin/       Admin portal (/admin)
│       ├── components/      UI primitives, charts, layout shells
│       └── lib/             Dummy data, client state, i18n
├── tools/tour-video/        Scripts that record the home-page product tour
└── logo.png                 Original brand logo
```

## Documentation

| Document | Contents |
|---|---|
| [Requirements map](docs/01-requirements-map.md) | Each client requirement and the screens that implement it |
| [Design system](docs/02-design-system.md) | Colours, typography, components and design rules |
| [Front-end architecture](docs/03-frontend-architecture.md) | Code layout, state, translations and backend integration points |
| [Tech stack](docs/04-tech-stack.md) | Current front-end stack and the recommended backend, database, AI services and hosting |
| [Work plan](docs/05-work-plan.md) | Six-month, week-by-week plan for a team of two |
| [Backend](docs/06-backend.md) | Running the API, configuration, security design, endpoints and tests |

## Roadmap

- [x] Front end with dummy data for all modules
- [x] English and Bangla interface
- [x] Backend API and database (FastAPI, PostgreSQL)
- [x] Authentication with email OTP, sessions and admin user management
- [ ] Remaining screens switched from demo data to the API
- [ ] Payments: bKash, Nagad, SSLCommerz
- [ ] AI agent services: Examiner Agent, Simulator Agent, Evaluation Engine
- [ ] Live class provider and transcription pipeline
- [ ] Bilingual course content from the CMS

## Contributing

1. Create a branch from `main`.
2. Keep to the conventions in [docs/03-frontend-architecture.md](docs/03-frontend-architecture.md) and the design rules in [docs/02-design-system.md](docs/02-design-system.md).
3. Run `npm run lint` and `npm run build` in `frontend/` before opening a pull request.

## Licence

Private project of Tradevics AI. Licence terms to be confirmed.
