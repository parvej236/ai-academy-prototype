#!/usr/bin/env bash
# AI Academy: one command to set up and run the whole project.
#
#   ./run.sh                 set up anything missing, then run the API and the website
#   ./run.sh setup           only set up (virtualenv, packages, database, seed content)
#   ./run.sh api             run only the API          (http://localhost:8000/api/docs)
#   ./run.sh web             run only the website      (http://localhost:3000)
#   ./run.sh test            run the backend tests and frontend checks
#   ./run.sh create-admin    create an extra admin by hand (the initial admin, mentor and
#                            student are created automatically from INIT_* in backend/.env)
#   ./run.sh stop            stop servers left running on ports 8000 and 3000
#
# Settings: backend/.env (copied from backend/.env.example on first run).
# Ports can be changed: API_PORT=8001 WEB_PORT=3001 ./run.sh

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
VENV="$BACKEND/.venv"
PY="$VENV/bin/python"
API_PORT="${API_PORT:-8000}"
WEB_PORT="${WEB_PORT:-3000}"

# ---------- output ----------
if [[ -t 1 ]]; then
  B=$'\e[1m'; DIM=$'\e[2m'; OR=$'\e[38;5;208m'; GR=$'\e[32m'; RD=$'\e[31m'; YL=$'\e[33m'; CY=$'\e[36m'; R=$'\e[0m'
else
  B=""; DIM=""; OR=""; GR=""; RD=""; YL=""; CY=""; R=""
fi
step() { printf '%s▸%s %s\n' "$OR" "$R" "$*"; }
ok()   { printf '  %s✓%s %s\n' "$GR" "$R" "$*"; }
warn() { printf '  %s!%s %s\n' "$YL" "$R" "$*"; }
die()  { printf '%s✗ %s%s\n' "$RD" "$*" "$R" >&2; exit 1; }

port_busy() { ss -ltn "sport = :$1" 2>/dev/null | grep -q LISTEN; }

# ---------- checks ----------
check_tools() {
  step "Checking tools"
  command -v python3 >/dev/null || die "Python 3.12+ is required (python3 not found)."
  python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' || die "Python 3.12 or newer is required (found $(python3 -V))."
  command -v node >/dev/null || die "Node.js 20+ is required (node not found)."
  [[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]] || die "Node.js 20 or newer is required (found $(node -v))."
  command -v npm >/dev/null || die "npm is required."
  ok "Python $(python3 -V | cut -d' ' -f2), Node $(node -v)"
}

check_env() {
  if [[ ! -f "$BACKEND/.env" ]]; then
    cp "$BACKEND/.env.example" "$BACKEND/.env"
    chmod 600 "$BACKEND/.env"
    # a fresh random secret, so the copy is usable straight away
    secret="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$secret|" "$BACKEND/.env"
    die "Created backend/.env. Fill in DATABASE_URL and TEST_DATABASE_URL (your PostgreSQL user and password), then run ./run.sh again."
  fi
  grep -q '^DATABASE_URL=postgresql' "$BACKEND/.env" && ! grep -q 'USER:PASSWORD' "$BACKEND/.env" \
    || die "Set DATABASE_URL in backend/.env (postgresql+asyncpg://user:password@localhost:5432/ai_academy)."
}

# ---------- setup ----------
setup_backend() {
  step "Backend"
  if [[ ! -x "$PY" ]]; then
    python3 -m venv "$VENV"
    ok "Created virtualenv"
  fi
  # reinstall only when requirements.txt changed
  stamp="$VENV/.requirements.sha"
  sum="$(sha256sum "$BACKEND/requirements.txt" | cut -d' ' -f1)"
  if [[ ! -f "$stamp" || "$(cat "$stamp")" != "$sum" ]]; then
    "$PY" -m pip install -q --upgrade pip
    "$PY" -m pip install -q -r "$BACKEND/requirements.txt"
    echo "$sum" > "$stamp"
    ok "Installed Python packages"
  else
    ok "Python packages up to date"
  fi

  # database reachable? (reads the URL the app itself uses)
  (cd "$BACKEND" && "$PY" - <<'PY') || die "Can't connect to PostgreSQL with DATABASE_URL in backend/.env. Is PostgreSQL running, and are the user, password and database name right?"
import asyncio, sys
from sqlalchemy import text
from app.db import engine
async def main():
    try:
        async with engine.connect() as c:
            await c.execute(text("select 1"))
    except Exception as e:
        msg = str(e).splitlines()[0]
        if "does not exist" in msg:
            print(f"  database missing: {msg}\n  create it with: createdb ai_academy", file=sys.stderr)
        else:
            print(f"  {msg}", file=sys.stderr)
        sys.exit(1)
    finally:
        await engine.dispose()
asyncio.run(main())
PY
  ok "PostgreSQL reachable"

  (cd "$BACKEND" && "$VENV/bin/alembic" upgrade head >/dev/null 2>&1) || die "Database migration failed. Run: cd backend && .venv/bin/alembic upgrade head"
  ok "Database schema up to date"

  (cd "$BACKEND" && "$PY" -m app.seed 2>&1 | tail -1 | sed 's/^/  /') || die "Seeding content failed. Run: cd backend && .venv/bin/python -m app.seed"

  # the seed step also runs the initializer (INIT_* in backend/.env): admin, mentor, student
  staff="$(cd "$BACKEND" && "$PY" -m app.cli list-staff 2>/dev/null | grep -c '^admin' || true)"
  if [[ "$staff" == "0" ]]; then
    warn "No admin account. Set INIT_ADMIN_EMAIL and INIT_ADMIN_PASSWORD in backend/.env; it's created on the next start."
  else
    ok "Initial accounts ready (see INIT_* in backend/.env)"
  fi
}

setup_frontend() {
  step "Frontend"
  stamp="$FRONTEND/node_modules/.lock.sha"
  sum="$(sha256sum "$FRONTEND/package-lock.json" | cut -d' ' -f1)"
  if [[ ! -d "$FRONTEND/node_modules" || ! -f "$stamp" || "$(cat "$stamp")" != "$sum" ]]; then
    (cd "$FRONTEND" && npm install --no-audit --no-fund --loglevel=error)
    echo "$sum" > "$stamp"
    ok "Installed npm packages"
  else
    ok "npm packages up to date"
  fi
}

setup() {
  check_tools
  check_env
  setup_backend
  setup_frontend
}

# ---------- run ----------
# Each server runs in its own process group, so stopping the group also stops
# everything it started (uvicorn's reloader, npm → next → next-server).
groups=()
cleanup() {
  trap - INT TERM EXIT
  if ((${#groups[@]})); then
    printf '\n'
    step "Stopping"
    for g in "${groups[@]}"; do kill -TERM -- "-$g" 2>/dev/null || true; done
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      alive=0
      for g in "${groups[@]}"; do kill -0 -- "-$g" 2>/dev/null && alive=1; done
      ((alive)) || break
      sleep 0.5
    done
    for g in "${groups[@]}"; do kill -KILL -- "-$g" 2>/dev/null || true; done
    ok "Stopped"
  fi
}

# start a command in a new process group, with a coloured prefix on every log line
run_prefixed() {
  local name="$1" colour="$2" cmd="$3"
  setsid bash -c "$cmd 2>&1 | while IFS= read -r line; do printf '%s%-4s%s %s\\n' '$colour' '$name' '$R' \"\$line\"; done" &
  groups+=($!)
}

start_api() {
  port_busy "$API_PORT" && die "Port $API_PORT is already in use. Stop that process (./run.sh stop) or use API_PORT=8001 ./run.sh"
  run_prefixed api "$CY" "cd '$BACKEND' && '$VENV/bin/uvicorn' app.main:app --reload --host 127.0.0.1 --port $API_PORT"
}

start_web() {
  port_busy "$WEB_PORT" && die "Port $WEB_PORT is already in use. Stop that process (./run.sh stop) or use WEB_PORT=3001 ./run.sh"
  run_prefixed web "$OR" "cd '$FRONTEND' && BACKEND_URL='http://127.0.0.1:$API_PORT' npx next dev --port $WEB_PORT"
}

wait_for() {
  local url="$1" name="$2"
  for _ in $(seq 1 60); do
    curl -fs -o /dev/null "$url" 2>/dev/null && { ok "$name ready"; return 0; }
    sleep 1
  done
  warn "$name is taking longer than usual; check its log lines above"
}

banner() {
  printf '\n%s  AI Academy is running%s\n' "$B" "$R"
  [[ "${1:-}" != "api" ]] && printf '  Website   %shttp://localhost:%s%s\n' "$CY" "$WEB_PORT" "$R"
  [[ "${1:-}" != "web" ]] && printf '  API docs  %shttp://localhost:%s/api/docs%s\n' "$CY" "$API_PORT" "$R"
  printf '  %sPress Ctrl+C to stop.%s\n\n' "$DIM" "$R"
}

run_all() {
  setup
  trap cleanup INT TERM EXIT
  step "Starting"
  start_api
  start_web
  wait_for "http://127.0.0.1:$API_PORT/api/v1/health" "API"
  wait_for "http://127.0.0.1:$WEB_PORT/" "Website"
  banner
  wait
}

# ---------- commands ----------
cmd="${1:-run}"
case "$cmd" in
  run | start | dev)
    run_all
    ;;
  setup)
    setup
    printf '\n%sSetup complete.%s Start everything with %s./run.sh%s\n' "$GR" "$R" "$B" "$R"
    ;;
  api)
    check_tools; check_env; setup_backend
    trap cleanup INT TERM EXIT
    start_api
    wait_for "http://127.0.0.1:$API_PORT/api/v1/health" "API"
    banner api
    wait
    ;;
  web)
    check_tools; setup_frontend
    port_busy "$API_PORT" || warn "The API isn't running on port $API_PORT; logins and accounts won't work. Start it with ./run.sh api"
    trap cleanup INT TERM EXIT
    start_web
    wait_for "http://127.0.0.1:$WEB_PORT/" "Website"
    banner web
    wait
    ;;
  test)
    check_tools; check_env; setup_backend; setup_frontend
    step "Backend tests"
    (cd "$BACKEND" && "$VENV/bin/pytest" -q)
    step "Frontend type check and lint"
    (cd "$FRONTEND" && npx tsc --noEmit && npx eslint src)
    ok "All checks passed"
    ;;
  create-admin)
    check_env
    [[ -x "$PY" ]] || setup_backend
    read -rp "Admin email: " email
    read -rp "Full name: " name
    (cd "$BACKEND" && "$PY" -m app.cli create-admin --email "$email" --name "$name")
    ;;
  stop)
    for port in "$API_PORT" "$WEB_PORT"; do
      p="$(ss -ltnpH "sport = :$port" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u | tr '\n' ' ')"
      if [[ -n "${p// /}" ]]; then
        # stop the whole process group the server belongs to (its parent npm/reloader too)
        for pid in $p; do
          pg="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')"
          if [[ -n "$pg" && "$pg" != "$(ps -o pgid= -p $$ | tr -d ' ')" ]]; then kill -TERM -- "-$pg" 2>/dev/null || kill "$pid"; else kill "$pid"; fi
        done
        ok "Stopped the server on port $port"
      else
        ok "Nothing running on port $port"
      fi
    done
    ;;
  -h | --help | help)
    sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
    ;;
  *)
    die "Unknown command: $cmd (try ./run.sh help)"
    ;;
esac
