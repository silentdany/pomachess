#!/usr/bin/env bash
# Lance le faux Lichess (port 4100) et une copie de l'appli branchée dessus (port 3001).
# Base : une branche Neon de test, jamais la base principale.
# Le fichier d'environnement (hors du dépôt) donne DATABASE_URL de cette branche :
#   E2E_ENV=~/.pomachess-e2e.env bash e2e/start.sh
set -euo pipefail
cd "$(dirname "$0")/.."
source ~/.nvm/nvm.sh >/dev/null && nvm use 24 >/dev/null

ENV_FILE="${E2E_ENV:-$HOME/.pomachess-e2e.env}"
set -a; source "$ENV_FILE"; set +a
export LICHESS_URL="${LICHESS_URL:-http://localhost:4100}"
# Garde-fou : la base doit être la branche de test (E2E_DB_HOST), jamais celle de .env.local.
MAIN_HOST="$(grep -oE '@ep-[a-z0-9-]+' .env.local 2>/dev/null | head -1 | sed 's/-pooler$//')"
if [[ -z "${E2E_DB_HOST:-}" || "${DATABASE_URL:-}" != *"@${E2E_DB_HOST}"* || ( -n "$MAIN_HOST" && "@${E2E_DB_HOST}" == "$MAIN_HOST"* ) ]]; then
  echo "DATABASE_URL ne vise pas la branche de test (E2E_DB_HOST). Arrêt." >&2
  exit 1
fi
# Clé de session propre aux tests, différente à chaque lancement.
export SESSION_SECRET="$(openssl rand -base64 32)"

if [[ "${SKIP_BUILD:-}" != "1" ]]; then
  npx next build >/tmp/pomachess-e2e-build.log 2>&1 || { tail -30 /tmp/pomachess-e2e-build.log; exit 1; }
fi

node e2e/mock-lichess.mjs 4100 >/tmp/pomachess-e2e-mock.log 2>&1 &
MOCK=$!
trap 'kill $MOCK 2>/dev/null' EXIT
npx next start -p 3001 2>&1 | tee /tmp/pomachess-e2e-app.log
