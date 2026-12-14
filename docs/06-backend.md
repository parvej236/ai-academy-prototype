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
| `SMTP_*` | Fallback email settings for verification and reset codes. Admins normally set these in **Admin → Email and sign-in → Email (SMTP)**; settings saved there win. With neither, codes are written to the server log. |
| `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID`, `APPLE_REDIRECT_URI` | Google and Apple sign-in (ID-token verification). Google is normally set in **Admin → Email and sign-in → Google sign-in**, which wins over `GOOGLE_CLIENT_ID`. The buttons only appear once configured. |
| `SEED_DEMO_PASSWORD` | Only for `python -m app.seed --demo-users` (local testing) |
| `MEDIA_DIR`, `MAX_VIDEO_MB`, `MAX_FILE_MB` | Where uploads are kept (`media`), and the size limits for videos (2048) and lesson files (50) |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS` | Optional fallback for AI course writing (Google Gemini). Admins normally set the key in **Admin → AI agents → Connection** instead; a key saved there wins. Without any key, **Write with AI** answers 503 and everything else works. |
| `DRIVE_QUOTA_GB` | Total Drive storage, the trash included (50). Uploads and copies past it answer 413 `drive_full`. |

### Accounts and roles

There are no demo or shared logins. Accounts are created these ways:

| Who | How |
|---|---|
| **Initial admin, mentor and student** | Created automatically when the API starts, from `INIT_*` settings in `backend/.env` (`app/services/bootstrap.py`) |
| **Students** | Sign up at `/signup` with full name, email, mobile number, password and an optional occupation, then a 6-digit email code. Or with Google or Apple once configured. |
| **Staff** | An admin creates them in **Admin → Users → Add user** and ticks their roles. A temporary password is shown once, and they change it in Settings. |
| **By hand on the server** | `python -m app.cli create-admin --email … --name …` makes a super admin. It asks for the password twice without showing it. |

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

More commands: `python -m app.cli grant-role --email … --role mentor`, `revoke-role --email … --role <key>`, `set-password --email …`, `list-staff`.

### Roles, permissions and panels

Everyone logs in the same way (email or mobile number, and password) and lands on the student dashboard at `/app`. What else they see depends on their roles:

- **Roles** live in the `access_roles` table and are managed in **Admin → Roles and permissions** (`/admin/access`). A person can hold any number of roles (`user_access_roles`). No role means a student.
- **Permissions** are fixed in code (`app/core/permissions.py`): `mentor.panel` opens the mentor panel, and each admin feature (`courses`, `books`, `users`, `roles`, `integrations`, …) is one key. Any admin key opens the admin panel, showing only those features.
- **Built-in roles:** *Super admin* (`*`, everything, now and later; can't be edited) and *Mentor* (`mentor.panel`). Custom roles can't hold `*`.
- **Panel switcher.** People with more than the student dashboard switch panels from the top bar (and the profile menu). `/mentor` and `/admin` show a "no access" page without the matching access, and so does any admin page whose permission is missing.
- **Checked on every request.** Permissions are read from the database each time, not from the token, so a role change applies at once. The API checks the same permissions as the menu.

Guards against escalation:
- Only a super admin can grant or remove Super admin, or change a super admin's account.
- Nobody can give a role, or add a permission to a role, that they don't have themselves.
- Nobody can change their own roles, suspend themselves, or remove the last active super admin.

| Endpoint | What it does |
|---|---|
| `GET /admin/permissions` | The permission list, grouped as in the admin menu |
| `GET /admin/roles` | Roles with their permissions and how many people hold each |
| `POST /admin/roles`, `PATCH /admin/roles/{id}`, `DELETE /admin/roles/{id}` | Add, change and delete roles (built-in roles can't be deleted) |

### Email and Google sign-in settings

**Admin → Email and sign-in** (permission `integrations`):

- **Email (SMTP).** Has Gmail, Outlook and custom presets, plus a step-by-step Gmail App Password guide. **Send test** tries the form's settings without saving them. The password is stored encrypted and never returned. Endpoints: `GET/PUT/DELETE /admin/settings/mail` and `POST /admin/settings/mail/test`.
- **Google sign-in.** Has a guide (Google Cloud Console → OAuth consent screen → OAuth client ID of type Web application → Authorized JavaScript origins), the Client ID and an on/off switch. No client secret is needed. Endpoints: `GET/PUT /admin/settings/google`.

## User management (admins)

In the frontend, `/admin/users` lists accounts. **Add user** opens its own page (`/admin/users/new`): details, occupation, roles (any number) and a generated or chosen password. Clicking a user opens their page (`/admin/users/{id}`), where you can edit name, email, mobile, company, occupation, roles and access, run security actions, see their recent activity, and close the account (type their email to confirm). These endpoints serve those pages:

| Endpoint | What it does |
|---|---|
| `GET /admin/users` | Search by name, email, mobile or company; filter by role (a role, any staff, or students only), status and plan; sort; paginate |
| `GET /admin/users/stats` | Totals per role, staff and students, by status, people with a plan, new this week |
| `GET /admin/users/{id}` | Profile, plan end date, devices signed in, enrolments and book orders |
| `POST /admin/users` | Create a learner, mentor or admin. Leave the password empty to generate a temporary one, shown once. |
| `PATCH /admin/users/{id}` | Change name, email, mobile, company, occupation, roles (`role_ids`) or status (active or suspended). Email and suspension changes sign the person out at once; role changes apply on their next request. |
| `POST /admin/users/{id}/unlock` | Clear a lockout |
| `POST /admin/users/{id}/revoke-sessions` | Sign out of every device |
| `POST /admin/users/{id}/send-reset` | Email a reset code |
| `DELETE /admin/users/{id}` | Close the account. Personal details are cleared, but the row stays for orders, payments and the audit trail, and the email can be used again. |
| `GET /admin/audit-log` | Recent activity, filterable by action prefix or user |

Guards stop an admin from changing their own roles, suspending or closing their own account, or removing the last super admin.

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

### Planning chat (New course)

**Admin → Courses → New course** has one form and a chat on the right. The chat can be resized by dragging its left edge (double-click resets), and the width is remembered. The AI asks short questions and fills in the form as the admin answers. When the basics are covered, it offers **Write with AI** or **Create blank draft**.

- `POST /admin/courses/assistant` with `{messages: [{role, text}], form, lang}` returns `{reply, updates, suggestions, ready, action, reply_lang, model}`.
- `POST /admin/courses/{slug}/assistant` is the chat docked beside the course editor (admins, and instructors of the course). It gets `{messages, form, lang}`, where `form` holds the open step (`details`, `content` or `enrolments`), the details, the outline (each lesson with a `ref`) and the open lesson. It returns `{reply, updates, suggestions, go_to, open_lesson, reply_lang, model}`. `updates` holds only checked changes for the open step: details fields on Details; `outline`, `lesson_title`, `lesson_minutes`, `lesson_preview`, `lesson_body` and `lesson_quiz` (with `lesson_ref`) on Lessons. It can add, rename and reorder lessons but never drops one. Nothing is saved; the browser applies the changes and the admin presses Save. It runs as the `course_writer` agent.
- **Any language:** the admin can write in English, Bangla or Banglish (Bangla in Latin letters). The AI replies in the same style (`reply_lang`: `en`, `bn` or `banglish`), and its suggestion chips match. The title and summary follow the course language.
- **Acting from the chat:** messages like "write it", "লিখে দাও" or "likhe dao" set `action: write`, and "khali draft banao" sets `action: blank`. The page then starts Write with AI or creates the blank draft. The action only counts once the form is ready.
- **In the panel:** a progress bar shows how many of the 7 basics are filled, and tapping a missing item asks about it. Each AI message lists the fields it changed, with an Undo button. A failed turn can be resent with Try again. A mic button takes voice input in Bangla or English, in browsers that support speech recognition.
- **Checked on the server:** Gemini returns the whole form every turn. The server keeps only valid values that changed: real departments, categories from that department (matched case-insensitively), allowed types, levels and languages, and modules 2–12 and lessons 2–8.
- **Agent settings and logging:** it runs as the **Course writer** agent, so that agent's on/off switch and model apply. Every turn is logged in AI runs as "Planning chat: …".
- **Gemini overloaded:** both the chat and Write with AI go through `post_gemini`. A 500 or 503 from Google is tried three times on the chosen model, with short pauses, then once on a lighter model (`gemini-2.5-flash` falls back to `gemini-flash-lite-latest`). If that fails too, the admin sees "Gemini is busy right now". A failed Write with AI job keeps the brief and offers Try again.

### What a lesson holds

A lesson has no type field. Each one can hold any of these, all optional, and learners see them in this order:

| Part | What it is |
|---|---|
| Video | An upload, or a YouTube, Vimeo or direct link (below) |
| Notes | Markdown: the reading, or key points under the video |
| Resources | Files learners download (PowerPoint, PDF, Word, Excel, text, images) and links (`{"kind": "link", "url": "https://…", "name": …}`), at most 20 |
| Quiz | Single choice, multiple choice or written questions. Each has points, an explanation, and for written ones a model answer and word limit. The quiz has a pass mark (default 60%) and can shuffle. A quiz with no questions is dropped. |

`lessons.kind` is still stored, but only for the outline icon. The API works it out on save and ignores any value sent: `video` when there is a video, `quiz` when the lesson is mostly its quiz (no resources and under 500 characters of notes), otherwise `reading`. There is no lab type any more; migration `b8e2f4a6c1d3` turned old lab lessons into readings.

**Files.** `POST /admin/uploads/file` takes PDF, Word, PowerPoint, Excel, text, CSV, PNG and JPG up to `MAX_FILE_MB` (default 50), checked by first bytes. Files are stored under `MEDIA_DIR/files` with random names, at most 20 per lesson. `GET /media/files/{name}?download=<name>` serves them; unused files are deleted like videos.

**AI help.** `POST /admin/ai/assist` (admins, or the course's instructors) works on one lesson at a time:
- `write`: draft the lesson notes
- `improve`, `simplify`, `expand`, `bangla`: rework the current text
- `quiz`: write a set number of single, multiple and written questions at a chosen difficulty, from the module's lesson notes when there are any

The editor shows the result first; nothing changes until the author accepts it. Only course and lesson content is sent to Gemini. Each call is in the audit log.

### Public course pages

- `GET /courses` lists published courses (and "coming soon" ones in review); `GET /courses/{slug}` shows one. Staff can open drafts too, and the site marks them with a banner.
- `GET /courses/{slug}/lessons/{id}` returns a lesson without quiz answers. Anyone can open a **free preview** lesson of a published course; other lessons need staff or an enrolment (403 `locked`).
- `POST /courses/{slug}/lessons/{id}/check` marks a quiz. Choice questions are scored; written answers come back with the model answer and aren't in the score.
- `POST /courses/{slug}/lessons/{id}/ask` sends `{question, history}` to the lesson tutor and returns `{answer, model}`. `history` holds up to 20 earlier turns (`role` is `user` or `tutor`). Access is the same as opening the lesson. A blank question answers 422; a Gemini failure answers 502 `ai_failed`.
- `GET /courses/{slug}/resources` lists each lesson's files and links, for enrolled learners and staff (403 `locked` otherwise). The learning page's Resources tab uses it.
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

### AI agents, usage and limits

**Admin → AI agents** has three tabs: Connection (above), Agents and Usage and limits.

- **Agents:** `course_writer` (the New course planning chat, the course editor chat and Write with AI), `question_writer` (Generate with AI in the question bank), `lesson_assistant` and `lesson_tutor` (the learning page's Ask AI tab; answers from the lesson's notes, capped at 12,000 characters, in English, Bangla or Banglish). Each can be switched off, or given its own model and temperature. A switched-off agent answers 503 `agent_off`; nothing is sent to Gemini.
- **Daily limit:** AI requests per person per day for the lesson assistant and the lesson tutor (`0` = no limit; super admins aren't limited). Only those two agents' calls count toward it, over a rolling 24 hours; course-writer and scheduler chats don't use it up. Over the limit the API answers 429 `ai_limit`.
- **Logging:** every call is stored in `ai_runs` (agent, person, model, result, time taken, a short task label). Prompts and answers aren't stored.
- **Removed:** the "Ask AI Academy" website assistant and its `POST /assistant/ask` endpoint were removed on 2026-12-09. Old runs show as "Website assistant (removed)". The frontend `GEMINI_API_KEY` in `.env.local` isn't used.

| Endpoint | What it does |
|---|---|
| `GET /admin/ai/agents` | Agents with their settings and 30-day figures, the daily limit, and the models on offer |
| `PUT /admin/ai/agents/{id}` | `enabled`, `model` (`""` = the default), `temperature` |
| `PUT /admin/ai/limits` | `daily_limit` |
| `GET /admin/ai/runs` | Calls, filtered by `agent` and `status` (`ok` or `failed`), paged |
| `GET /admin/ai/usage` | This month's calls, failures, median time and people, plus calls per day for 14 days |

## Question bank (admin)

`/admin/questions` endpoints. Everything needs the `questions` permission. Questions live in `bank_questions`.

- **What a question holds:** a department and, optionally, one of its categories (an empty category means the whole department).
  - **Kind:** `mcq` has 2 to 6 options and one or more right answers (`answers` holds their indexes). `written` has a model answer and/or marking points, plus an optional word limit.
  - **Other fields:** difficulty (`easy`, `medium` or `hard`), marks, an explanation shown after answering, status `live` or `draft`, and source `manual` or `ai`.
- **List and stats:** `GET /admin/questions` filters by `q`, `department`, `category` (`-` means no category), `kind`, `difficulty`, `status` and `source`. It is paged with `page` and `size`. `GET /stats` returns totals.
- **One question:** `POST` adds one, and `GET`, `PUT` and `DELETE /{id}` read, replace and delete it. The category must be one of the department's own.
- **Bulk:** `POST /bulk` with `{action: approve|draft|delete|move, ids, department_id?, category?}`.
- **Bulk add:** `POST /import` with `{rows: [question, …] (up to 1,000), dry_run}`. Every row is checked like a single question, and `{valid, errors: [{row, message}], created}` comes back. Rows that pass are saved (nothing is saved on a dry run), and failing rows are skipped. The admin page turns a CSV file (`lib/question-import.ts`, with a downloadable template) or pasted numbered text into rows, checks them with a dry run, shows the result, then imports.
- **Generate with AI:** `POST /generate` with `{department_id, category, kind: mcq|written|mixed, difficulty, count (1 to 20), focus, lang}`. It runs as the `question_writer` agent and reads the department's published lessons (up to 16,000 characters). Questions that fail the checks are dropped, and the rest are saved as AI drafts.
- **Categories:** renaming or moving a category moves its questions too. A department or category that questions still use can't be deleted.

## Drive (admin)

`/admin/drive` endpoints. Everything needs the `documents` permission.

- **Views:** `GET /admin/drive?folder=&view=drive|recent|starred|trash&q=` lists folders and files. Opening a folder that's in the trash answers 409 `in_trash`. `GET /tree` lists live folders (for Move), and `GET /usage` returns used, quota, trash size and a breakdown by file type.
- **Files:** `POST /files` uploads (same types and `MAX_FILE_MB` as lesson files). `GET /files/{id}` returns details and the folder path, and `GET /files/{id}/content` serves the file. `POST /files/{id}/copy` makes "Copy of …", and `PATCH` renames, stars or moves.
- **Folders:** `POST /folders` creates one, and `POST /folders/path` creates a nested path such as `Reports/2026/Q1` (used by folder uploads). Names are unique among live items in a folder.
- **Trash:** `DELETE` on a folder or file moves it to the trash; a folder takes its whole subtree in one batch. A second `DELETE` on an item already in the trash deletes it forever. Restoring goes back to the old folder, or to the top level if that folder is gone. Items are deleted forever 30 days after being trashed. `POST /trash/empty` deletes everything in the trash.
- **Bulk:** `POST /bulk` with `{action: trash|restore|delete|star|unstar|move, folders, files, target}`.
- **Download:** `GET /zip?folder=…&file=…` streams a zip of the chosen folders and files (2 GB limit).

## Platform (admin)

Settings are stored as groups in `app_settings` (`security`, `notification_rules`, `ai_agents`, `mail`, `google_oauth`, `ai`) and cached in memory for 10 seconds.

### Security

**Admin → Security** (permission `security`). The server enforces every policy:

- **Passwords:** minimum length (8–64), and optionally letters plus numbers. Checked at sign-up, reset and password change.
- **Lockouts:** how many wrong passwords trigger a lockout, and for how long.
- **Sessions:** how many days a session lasts, and an optional device limit per account (the oldest device is signed out).
- **Staff login code:** anyone with a role also enters a 6-digit emailed code. Login answers 401 `code_required` until `code` is sent.
- **Admin IP allow-list:** CIDR ranges checked on every admin request (the mentor panel is exempt). A save that would lock out your own address is refused with 400 `would_lock_out`.

| Endpoint | What it does |
|---|---|
| `GET`/`PUT /admin/security/policy` | The policy, plus your IP, signed-in device count and who last changed it |
| `POST /admin/security/sign-out-everyone` | End every session except your own |
| `GET /admin/audit-log` | The audit log: `action` prefix, `user_id`, `q` (person, action, target or IP), paged |
| `GET /admin/security/audit-log.csv` | The same filters, as CSV (up to 10,000 rows) |

### Notifications

In-app notifications appear under the bell. Email goes out through the SMTP settings; without SMTP, emails are only written to the log.

- **Automatic messages:** welcome, plan started or cancelled, payment refunded, book order placed or updated, certificate issued, access changed, and password changed. Each can go in-app and/or by email. Password-change emails can't be switched off.
- **Announcements:** written by an admin for an audience: everyone, people with or without a plan, students only, all staff, or one role. Rows are bulk-inserted, one per recipient.

| Endpoint | What it does |
|---|---|
| `GET /me/notifications` | The latest notifications and the unread count |
| `POST /me/notifications/{id}/read`, `/me/notifications/read-all` | Mark read |
| `GET`/`PUT /admin/notifications/rules` | Rules, with the number sent in the last 30 days |
| `POST /admin/announcements/preview` | How many people an audience reaches, and how many have a verified email |
| `GET`/`POST /admin/announcements`, `DELETE /admin/announcements/{id}` | List (with read counts), send, delete (removes it from everyone's bell) |

### Subscriptions and billing

**Admin → Subscriptions and billing** (permission `billing`).

| Endpoint | What it does |
|---|---|
| `GET /admin/billing/stats` | Revenue this month and last, active plans, pending payments, cancellations and churn, revenue by month, plans by type |
| `GET /admin/payments` | Filters: `q`, `status`, `method`, `kind` (`subscription` or `book`), paged. `GET /admin/payments/methods` lists the methods used. |
| `POST /admin/payments/{id}/refund` | Marks it refunded. For a plan payment, the plan ends now. |
| `POST /admin/payments/{id}/mark-paid` | For a pending or failed payment |
| `GET /admin/subscriptions` | Filters: `q`, `status` (`active`, `cancelled` or `expired`), `plan` |
| `POST /admin/subscriptions` | Give a plan: an office payment (cash, bank, bKash, Nagad, card) or complimentary. Replaces any current plan. |
| `POST /admin/subscriptions/{id}` | `extend` (by `days`), `cancel`, `resume` or `end_now` |
| `GET /admin/plans`, `PUT /admin/plans/{id}` | Edit name, price, audience, features, minimum seats and whether it's on sale. At least one plan must stay on sale. |

### API keys and the external API

**Admin → Email and sign-in → API keys** (permission `integrations`). Keys are read-only. The secret (`aia_…`) is shown once; only its SHA-256 hash is stored. An admin can only grant scopes for data they can see themselves.

| Scope | Needs permission | Endpoint |
|---|---|---|
| `users:read` | `users` | `GET /ext/users` |
| `subscriptions:read` | `billing` | `GET /ext/subscriptions` |
| `payments:read` | `billing` | `GET /ext/payments` |
| `courses:read` | `courses` | `GET /ext/courses` |
| `reports:read` | `analytics` | `GET /ext/reports/summary` |

Send the key as `Authorization: Bearer aia_…` or in the `X-API-Key` header. Lists take `page` and `size` (up to 200). Admin endpoints: `GET /admin/api-keys/scopes`, `GET`/`POST /admin/api-keys`, `POST /admin/api-keys/{id}/rotate`, `DELETE /admin/api-keys/{id}` (revoke).

`GET /admin/settings/status` reports each outside service as `connected`, `not_set_up`, `demo` or `not_available`. The services are SMTP, SMS, Google, Apple, Gemini, payments, storage and the API. This feeds the **Services** tab.

## API map

Everything is under `/api/v1`. The interactive docs at `/api/docs` list request and response shapes.

| Area | Endpoints |
|---|---|
| Auth | `GET /auth/providers`; `POST /auth/signup`, `/auth/verify-email`, `/auth/resend-code`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/oauth/{google,apple}`; `GET /auth/sessions`, `DELETE /auth/sessions/{id}` |
| Me | `GET`/`PATCH /users/me`, `POST /users/me/password`, `GET /me/subscription`, `POST /me/subscription`, `POST /me/subscription/cancel`, `GET`/`POST /me/enrolments`, `PUT /me/progress/{lesson}`, `GET /me/orders`, `GET /me/certificates` |
| Catalogue | `GET /departments`, `/departments/{id}`, `/courses`, `/courses/{slug}`; course management under `/admin/courses` (see above); departments and their categories under `/admin/departments` (create, edit, delete when unused; `/admin/departments/{id}/categories` adds, renames or moves to another department, carrying courses and books along, and deletes unused ones; `POST/DELETE /admin/departments/{id}/cover` sets or clears the cover photo, served publicly from `/media/images/{name}`). Per course: `POST/DELETE /admin/courses/{slug}/banner` sets or clears the banner (same image rules, 5 MB, PNG/JPG/WebP); `GET /admin/courses/{slug}/enrol-candidates?q=` lists active people not on the course, `POST /admin/courses/{slug}/enrolments {user_ids}` enrols them without payment, `DELETE /admin/courses/{slug}/enrolments/{user_id}` takes one off and keeps their lesson progress; all three are admin-only and audited |
| Plans | `GET /plans`; admin billing, security, notifications and API keys: see Platform above |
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
- password change, login, the admin CLI, the initial-account initializer, no demo or fake social endpoints, foreign-origin refusal
- admin guards: role changes, suspension, self-lockout, closing accounts
- roles and permissions: custom roles, several roles at once, no escalation, last super admin, email and Google settings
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
- login, sign-up and email verification, panel switching and permission-filtered admin menu
- password reset, Google and Apple sign-in (once configured), logout and session restore
- plan checkout and cancellation
- profile, password and signed-in devices in settings
- the admin Users page
- course management (list, create, AI drafts, lesson editor, publishing) and the Gemini connection
- the admin Overview, AI agents, Subscriptions and billing, Security, Notifications, Email and sign-in (SMTP, Google, API keys, Services), and the notification bell
- the public course list, department pages and course pages, with free previews

The other screens still read the browser's demo data. Their endpoints exist and are tested, so moving each screen over is a frontend change. Suggested order: book stall, enrolments and the learner player, live classes, community, certificates.

## Not built yet

- The lab simulator and exam grading. These need the AI agents: Claude through the Anthropic API, per [04-tech-stack.md](04-tech-stack.md).
- Mentor reports and sessions, and the remaining admin modules (schedule, documents, question bank, analytics, tenants).
- Before production:
  - real payment gateways and their webhooks
  - SMTP and an SMS gateway
  - per-IP rate limiting (Redis)
  - Google and Apple client IDs, and `APP_ENV=prod` so codes are never shown on screen
  - `COOKIE_SECURE=true`, behind HTTPS
