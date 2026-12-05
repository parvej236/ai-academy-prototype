# Backend

The API lives in `backend/`. It's a FastAPI app on PostgreSQL. It handles accounts and sessions, user management, the catalogue, the book stall, plans and payments, enrolments and progress, live classes, the community forum and certificates.

| Concern | Choice |
|---|---|
| Framework | FastAPI 0.115, Python 3.12 |
| Database | PostgreSQL (tested on 19) through SQLAlchemy 2 async and asyncpg |
| Migrations | Alembic (`backend/migrations/`) |
| Passwords | Argon2id (`argon2-cffi`), rehashed automatically when parameters change |
| Sessions | Short-lived JWT access token and a rotating opaque refresh token, both in httpOnly cookies |
| Tests | pytest and httpx against a separate test database |

## Run it

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env                 # then fill in DATABASE_URL, TEST_DATABASE_URL and JWT_SECRET
createdb ai_academy && createdb ai_academy_test
.venv/bin/alembic upgrade head       # create the tables
.venv/bin/python -m app.seed         # courses, books, live classes, community (safe to re-run)
.venv/bin/uvicorn app.main:app --reload --port 8000
```

- Interactive API docs: http://localhost:8000/api/docs
- Health check: http://localhost:8000/api/v1/health

The frontend reaches the API through its own origin. `next.config.ts` proxies `/api/v1/*` to `BACKEND_URL` (default `http://127.0.0.1:8000`). Session cookies are therefore first-party and no CORS setup is needed. Run both servers: `npm run dev` in `frontend/` and uvicorn in `backend/`.

### Configuration (`backend/.env`)

`.env` is git-ignored. `.env.example` is the template and holds no real values.

| Variable | Purpose |
|---|---|
| `APP_ENV` | `dev`, `test` or `prod`. In `dev`, email codes come back in API responses (`dev_code`) and appear on screen, so you can work without SMTP. Use `prod` for real users. |
| `DATABASE_URL`, `TEST_DATABASE_URL` | `postgresql+asyncpg://user:password@host:5432/db` |
| `JWT_SECRET` | 32+ random characters; signs access tokens and one-time-code hashes |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS` | 15 and 30 by default |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins allowed to make state-changing requests |
| `COOKIE_SECURE` | `true` in production (HTTPS) |
| `SMTP_*` | Email for verification and reset codes. Without `SMTP_HOST`, codes are written to the server log. |
| `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID`, `APPLE_REDIRECT_URI` | Turn on Google and Apple sign-in for learners (ID-token verification). The buttons only appear when these are set. |
| `SEED_DEMO_PASSWORD` | Only for `python -m app.seed --demo-users` (local testing) |
| `MEDIA_DIR`, `MAX_VIDEO_MB`, `MAX_FILE_MB` | Where uploads are kept (`media`), and the size limits for videos (2048) and lesson files (50) |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS` | Optional fallback for AI course writing (Google Gemini). Admins normally set the key in **Admin → AI agents → Connection** instead; a key saved there wins. Without any key, **Write with AI** answers 503 and everything else works. |

### Accounts and roles

There are no demo or shared logins. Accounts are created these ways:

| Who | How |
|---|---|
| **Initial admin, mentor and student** | Created automatically when the API starts, from `INIT_*` settings in `backend/.env` (`app/services/bootstrap.py`) |
| **Students** | Sign up at `/signup` (email code), or with Google or Apple once configured |
| **More mentors and admins** | An admin creates them in **Admin → Users → Add user**. A temporary password is shown once, and they change it in Settings. |
| **By hand on the server** | `python -m app.cli create-admin --email … --name …`. It asks for the password twice without showing it. |

**The initializer.** On every start the API checks the three `INIT_*` accounts:
- **Creating them.** Each is created only if no account uses that email. The student also gets `INIT_STUDENT_PLAN` (Professional by default).
- **Existing accounts.** These are never modified, so a password changed in Settings or by reset stays changed, and restarts are safe. Editing `.env` later doesn't change an account that already exists.
- **Skipped entries.** An empty email skips that account. A password shorter than 8 characters skips it with a warning in the log.
- **Before a real deployment,** change the emails and passwords in `.env` before the first start.

| Setting | Meaning |
|---|---|
| `INIT_ADMIN_EMAIL`, `INIT_ADMIN_NAME`, `INIT_ADMIN_PASSWORD` | The initial admin |
| `INIT_MENTOR_EMAIL`, `INIT_MENTOR_NAME`, `INIT_MENTOR_PASSWORD` | The initial mentor |
| `INIT_STUDENT_EMAIL`, `INIT_STUDENT_NAME`, `INIT_STUDENT_PASSWORD`, `INIT_STUDENT_PLAN` | The initial student and their plan (`none`, `monthly`, `professional`, `firm`) |

More commands: `python -m app.cli set-role --email … --role mentor`, `set-password --email …`, `list-staff`.

The login page has **Student, Mentor and Admin** tabs. The server checks the chosen role against the account:
- After a correct password, a wrong tab answers `role_mismatch` and the page switches to the right tab.
- A wrong password reveals nothing.
- After login, each role lands in its own portal: `/app`, `/mentor` or `/admin`.
- The portals admit only their role. The exceptions are that admins may open the mentor portal, and staff may use the community.
- The API enforces the same rules on every endpoint.

`python -m app.seed --demo-users` still adds sample learners for local testing. It refuses to run with `APP_ENV=prod`. Don't use it on a real database.

## Accounts and security

- **Sign-up.** Name, email, optional mobile and password. The account starts as `pending`, and a 6-digit code is emailed. Verifying the code activates the account and signs the person in. Repeating sign-up for an unverified email updates it, rather than failing.
- **Login** by email or mobile number. Unknown accounts get the same error and the same response time as wrong passwords, so login can't be used to find out who has an account.
- **Lockout.** Five wrong passwords lock the account for 15 minutes. Admins can unlock it early.
- **One-time codes** last 10 minutes and allow 5 attempts. A new code can be requested after 60 seconds. Codes are stored as HMACs, so a database leak doesn't reveal them.
- **Sessions.** Every sign-in is a row in `auth_sessions` (one per device).
  - The access token (15 min) names its session. Logging out, or an admin revoking the session, ends access immediately instead of when the token expires.
  - Refresh tokens rotate on every use. If an old token comes back after the grace window, that suggests it was stolen, so the whole session family is ended.
  - Two tabs refreshing at once is detected and simply retried.
- **Cookies.**
  - `aia_access` (path `/`) and `aia_refresh` (path `/api/v1/auth`) are httpOnly and SameSite=Lax, and Secure in production.
  - `aia_hint` is a readable flag with no secret in it. It tells the frontend a session may exist, so anonymous visitors make no session calls.
- **CSRF.** On top of SameSite cookies, any POST, PUT, PATCH or DELETE from an origin not in `ALLOWED_ORIGINS` is refused.
- **Password reset.**
  - It works by email code and signs the person out on every device.
  - "Forgot password" gives the same answer for unknown emails.
  - A completed reset also counts as verifying the email.
- **Changing a password** signs out the person's other devices.
- **Google and Apple.**
  - With client IDs set, `POST /auth/oauth/{provider}` verifies the provider's ID token against its published keys. It then signs in the linked account, links an existing account with the same verified email, or creates a new one.
  - `GET /auth/providers` tells the login page which providers are configured. Without client IDs the buttons don't appear at all, and nothing is faked.
  - Google uses the official Google Identity Services button. Apple uses Sign in with Apple JS in popup mode, which needs `APPLE_REDIRECT_URI`.
- **Plans gate features.** Courses, enrolments, progress, live registration and the community answer `402 plan_required` for students without a plan. Mentors and admins have full access. The book stall never needs a plan.
- **Audit log.** Sign-ups, logins, lockouts, resets, admin changes, subscriptions and orders are written to `audit_log` with the actor and IP address.
- **Errors** always look like `{"detail": {"code", "message", ...}}`. Validation errors add `fields` (one message per field), which the frontend shows beside each input.

## User management (admins)

In the frontend, `/admin/users` lists accounts. **Add user** opens its own page (`/admin/users/new`): details, role and a generated or chosen password. Clicking a user opens their page (`/admin/users/{id}`), where you can edit name, email, mobile, company, role and access, run security actions, see their recent activity, and close the account (type their email to confirm). These endpoints serve those pages:

| Endpoint | What it does |
|---|---|
| `GET /admin/users` | Search by name, email, mobile or company; filter by role, status and plan; sort; paginate |
| `GET /admin/users/stats` | Totals by role and status, people with a plan, new this week |
| `GET /admin/users/{id}` | Profile, plan end date, devices signed in, enrolments and book orders |
| `POST /admin/users` | Create a learner, mentor or admin. Leave the password empty to generate a temporary one, shown once. |
| `PATCH /admin/users/{id}` | Change name, email, mobile, company, role or status (active or suspended). Role, email and suspension changes sign the person out at once. |
| `POST /admin/users/{id}/unlock` | Clear a lockout |
| `POST /admin/users/{id}/revoke-sessions` | Sign out of every device |
| `POST /admin/users/{id}/send-reset` | Email a reset code |
| `DELETE /admin/users/{id}` | Close the account. Personal details are cleared, but the row stays for orders, payments and the audit trail, and the email can be used again. |
| `GET /admin/audit-log` | Recent activity, filterable by action prefix or user |

Guards stop an admin from removing their own admin role, suspending or closing their own account, or removing the last admin.

## Course management

Admins manage every course. Mentors manage only the courses they teach.

**Instructors.** A course can have one or more instructors, up to 10. They are stored in `course_instructors`. The first one in `instructor_ids` is the **lead**, and the rest are **co**-instructors. The lead's name is copied to `courses.instructor` so the public pages keep showing one name. Only active mentor or admin accounts can teach a course.

**Who can do what:**

| | Admin | Instructor (mentor on the course) |
|---|---|---|
| See courses | All of them | Only the courses they teach |
| Details, instructors, delete | Yes | No |
| Curriculum (modules, lessons, lesson notes) | Yes | Yes, while the course isn't published |
| Status | Any status | Draft ↔ review only |

**Rules:**
- A course needs at least one lesson before it can go to review, be scheduled or be published.
- Publishing also needs an instructor.
- A course with enrolled learners can't be deleted. Archive it instead.
- When the curriculum is saved, lessons that come back with their `id` are updated in place, so learners keep their progress.

**AI drafts.** An admin sends a short brief: topic, department, category, type, level, language, 2–12 modules × 2–8 lessons, audience, notes, and optionally instructors. The API answers `202` with a job, and Gemini writes the course in the background. The frontend polls the job. The result is saved as a **draft** marked `ai_generated`. Every lesson has a body:
- lesson notes
- a video script outline
- a 4-question quiz
- or a lab scenario

Figures that need checking against current law are marked `[Verify: …]` for the subject expert. Only the brief goes to Gemini, never learner or staff data. Each admin can have at most two jobs running at once.

| Endpoint | Who | What it does |
|---|---|---|
| `GET /admin/courses` | staff | Search and filter by status, department, instructor and `ai`; sort; paginate |
| `GET /admin/courses/stats` | admin | Totals by status, AI drafts, courses without an instructor |
| `GET /admin/instructors` | admin | Mentors and admins who can teach, with how many courses each has |
| `POST /admin/courses` | admin | Create a draft with its instructors and an empty first module |
| `GET /admin/courses/{slug}` | staff | Details, instructors, modules and lessons with bodies; `can_manage` says whether details can be edited |
| `PUT /admin/courses/{slug}` | admin | Details and instructors |
| `PUT /admin/courses/{slug}/curriculum` | staff | Replace modules and lessons, keeping lesson ids that are sent back |
| `PATCH /admin/courses/{slug}/status` | staff | Change status, with the rules above |
| `DELETE /admin/courses/{slug}` | admin | Delete, unless learners are enrolled |
| `POST /admin/courses/generate` | admin | Start an AI draft (`202`) |
| `GET /admin/courses/generate/{job}`, `GET /admin/course-generations` | admin | Job status (`queued`, `running`, `done` with `course_slug`, or `failed` with `error`) and recent jobs |

### Lesson types

Each lesson has a type, and the editor shows only the fields that type uses. The API also clears fields that don't belong, so a quiz never keeps a stray video.

| Type | What it holds |
|---|---|
| Video | A video (below) plus Markdown notes |
| Reading | Markdown text plus files to read or download |
| Quiz | Instructions plus questions: single choice, multiple choice or written. Each has points, an explanation, and for written ones a model answer and word limit. The quiz has a pass mark (default 60%) and can shuffle. |
| Lab | A Markdown case (scenario, documents, tasks, what a good answer covers) plus case documents |

**Files.** `POST /admin/uploads/file` takes PDF, Word, PowerPoint, Excel, text, CSV, PNG and JPG up to `MAX_FILE_MB` (default 50), checked by first bytes. Files are stored under `MEDIA_DIR/files` with random names, at most 20 per lesson. `GET /media/files/{name}?download=<name>` serves them; unused files are deleted like videos.

**AI help.** `POST /admin/ai/assist` (admins, or the course's instructors) works on one lesson at a time:
- `write` and `lab`: draft a reading or a lab case
- `improve`, `simplify`, `expand`, `bangla`: rework the current text
- `quiz`: write a set number of single, multiple and written questions at a chosen difficulty, from the module's lesson notes when there are any

The editor shows the result first; nothing changes until the author accepts it. Only course and lesson content is sent to Gemini. Each call is in the audit log.

### Public course pages

- `GET /courses` lists published courses (and "coming soon" ones in review); `GET /courses/{slug}` shows one. Staff can open drafts too, and the site marks them with a banner.
- `GET /courses/{slug}/lessons/{id}` returns a lesson without quiz answers. Anyone can open a **free preview** lesson of a published course; other lessons need staff or an enrolment (403 `locked`).
- `POST /courses/{slug}/lessons/{id}/check` marks a quiz. Choice questions are scored; written answers come back with the model answer and aren't in the score.
- Videos and files of free-preview lessons in published courses are public; the rest need sign-in.
- Authors' `[Verify: …]` notes are hidden from learners.

### Lesson videos

A video lesson's video comes in one of two ways:
- **An uploaded file.** `POST /admin/uploads/video` takes MP4, WebM or MOV up to `MAX_VIDEO_MB` (default 2 GB). The file is checked by its first bytes, not just its name. It is stored under `MEDIA_DIR/videos` with a random name; `backend/media/` is git-ignored.
- **A link.** YouTube, Vimeo or a direct `https://` video link. The source is detected from the link, and anything that isn't `https` is refused.

The lesson stores `video_source` (`upload`, `youtube`, `vimeo` or `link`), `video_url` and, for uploads, the original file name.

`GET /media/videos/{name}` streams uploaded files to signed-in users (and to anyone for a free preview). It supports range requests, so the player can seek.

An uploaded file is deleted when the last lesson using it drops it, or when its course is deleted.

### Gemini connection (admin panel)

Admins set the Gemini API key and model in **Admin → AI agents → Connection**, and can test a key before saving it.

- **Storage:** the key is encrypted with Fernet in `app_settings`. The encryption key is derived from `JWT_SECRET`.
- **Never returned:** responses show only the key's last four characters.
- **Changing `JWT_SECRET`:** the saved key can no longer be read, and the panel asks for it again.
- **Fallback:** without a saved key, `GEMINI_API_KEY` from `.env` is used.
- **The test:** it sends a one-line prompt ("Reply with OK"). Google's errors are translated into plain messages: rejected key, API not enabled, unknown model, or quota.
- **Audit log:** saving, removing and testing are recorded, with the key's last four characters only.

| Endpoint | What it does |
|---|---|
| `GET /admin/ai/connection` | Whether a key is set, where it comes from (`admin`, `env` or `none`), its last four characters, the model, and who last changed it |
| `PUT /admin/ai/connection` | Save a key and/or model. Send an empty key to keep the current one. |
| `POST /admin/ai/connection/test` | Test a pasted key, or the saved one |
| `DELETE /admin/ai/connection/key` | Remove the saved key |

## API map

Everything is under `/api/v1`. The interactive docs at `/api/docs` list request and response shapes.

| Area | Endpoints |
|---|---|
| Auth | `GET /auth/providers`; `POST /auth/signup`, `/auth/verify-email`, `/auth/resend-code`, `/auth/login` (optional `role`), `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/oauth/{google,apple}`; `GET /auth/sessions`, `DELETE /auth/sessions/{id}` |
| Me | `GET`/`PATCH /users/me`, `POST /users/me/password`, `GET /me/subscription`, `POST /me/subscription`, `POST /me/subscription/cancel`, `GET`/`POST /me/enrolments`, `PUT /me/progress/{lesson}`, `GET /me/orders`, `GET /me/certificates` |
| Catalogue | `GET /departments`, `/departments/{id}`, `/courses`, `/courses/{slug}`; course management under `/admin/courses` (see above) |
| Plans | `GET /plans`; admin `GET /admin/payments` |
| Book stall | `GET /books`, `/books/{id}`, `/books/lookup/{sku-or-isbn}`; `POST /orders` (guests welcome; stock is locked per row), `GET /orders/{code}`; admin `GET`/`POST /admin/books`, `PATCH`/`DELETE /admin/books/{id}`, `GET /admin/orders`, `PATCH /admin/orders/{id}` (cancelling restocks) |
| Live | `GET /live`, `POST /live/{id}/register` (toggle) |
| Community | `GET /community/groups`, `POST /community/groups/{id}/join`, `GET`/`POST /community/threads`, `GET /community/threads/{id}`, `POST /community/threads/{id}/replies`, `POST /community/threads/{id}/vote` (once per person) |
| Certificates | `GET /certificates/verify/{serial}` (public); admin `POST /admin/certificates`, `POST /admin/certificates/{serial}/revoke` |

Checkout is a demo. Payments are recorded as paid straight away, with a `DEMO-` reference. The real flow redirects to bKash, Nagad or SSLCommerz and activates the subscription from the gateway's webhook.

## Database

28 tables. The SQLAlchemy models in `backend/app/models/` are the source of truth, and Alembic migrations are generated from them:

```bash
.venv/bin/alembic revision --autogenerate -m "describe the change"
.venv/bin/alembic upgrade head
```

The seed content in `backend/app/seed/data.json` is exported from the frontend's dummy data. Re-export it after changing that data:

```bash
node --no-warnings tools/seed-export/export.mjs
```

## Tests

```bash
cd backend && .venv/bin/pytest -q
```

The 46 tests run against `TEST_DATABASE_URL`, rebuilding the schema each run. They cover:
- sign-up and verification, duplicate emails and mobiles, validation messages
- unverified login, code attempt limits, login by mobile, lockout, account enumeration
- refresh rotation and stolen-token detection, logout and reset ending access at once
- password change, login by role, the admin CLI, the initial-account initializer, no demo or fake social endpoints, foreign-origin refusal
- admin guards: role changes, suspension, self-lockout, closing accounts
- the plan gate and subscriptions
- guest book orders, stock and restocking, and delivery and payment rules
- course management:
  - several instructors on one course, with lead and co-instructors
  - curriculum saves that keep lesson ids
  - instructor permissions and publishing rules
  - deleting courses that have learners
  - AI drafts with Gemini mocked: success, failure and a missing key
- the Gemini key: admins only, stored encrypted, never returned, used by AI writing, removable
- lesson videos:
  - only real video files are accepted
  - links are checked
  - seeking works
  - files are cleaned up
  - only staff can upload
- lesson content:
  - quiz rules (choices, right answers, single versus multiple)
  - fields cleared by lesson type
  - file uploads and cleanup
  - free-preview access, locked lessons and quiz marking
  - AI help with Gemini mocked

## What the frontend uses today

Wired to the API:
- login by role, sign-up and email verification
- password reset, Google and Apple sign-in (once configured), logout and session restore
- plan checkout and cancellation
- profile, password and signed-in devices in settings
- the admin Users page
- course management (list, create, AI drafts, lesson editor, publishing) and the Gemini connection
- the public course list, department pages and course pages, with free previews

The other screens still read the browser's demo data. Their endpoints exist and are tested, so moving each screen over is a frontend change. Suggested order: book stall, enrolments and the learner player, live classes, community, certificates.

## Not built yet

- The lab simulator and exam grading. These need the AI agents: Claude through the Anthropic API, per [04-tech-stack.md](04-tech-stack.md).
- Mentor reports and sessions, notifications, and the remaining admin modules (schedule, documents, question bank, analytics, tenants, API keys).
- Before production:
  - real payment gateways and their webhooks
  - SMTP and an SMS gateway
  - per-IP rate limiting (Redis)
  - Google and Apple client IDs, and `APP_ENV=prod` so codes are never shown on screen
  - `COOKIE_SECURE=true`, behind HTTPS
