#!/usr/bin/env bash
# Поднимает весь проект: Django :8080 (HTTP + WebSocket) и Angular :4200 (прокси /api и /ws → :8080).
# Ctrl+C останавливает оба процесса.
set -euo pipefail
cd "$(dirname "$0")"

BACK_PORT=8080   # должен совпадать с frontend/proxy.conf.json
FRONT_PORT=4200

port_busy() { ss -tln "sport = :$1" 2>/dev/null | grep -q LISTEN; }
for port in "$BACK_PORT" "$FRONT_PORT"; do
  if port_busy "$port"; then
    echo "✘ Порт $port занят:"; ss -tlnp "sport = :$port" | tail -n +2
    echo "  Остановите этот процесс и запустите снова."; exit 1
  fi
done

echo "→ Зависимости бэкенда";   uv sync --all-groups --quiet
echo "→ Миграции";              uv run manage.py migrate --verbosity 0
echo "→ Демо-данные (если база пустая)"; uv run manage.py seed_demo
if [ ! -d frontend/node_modules ]; then echo "→ npm install"; (cd frontend && npm install); fi

trap 'echo; echo "→ Останавливаю…"; kill 0' INT TERM EXIT
uv run manage.py runserver "$BACK_PORT" &
(cd frontend && npx ng serve --configuration backend --port "$FRONT_PORT") &

echo "✔ Бэкенд:  http://localhost:$BACK_PORT/api/v1/docs/"
echo "✔ Фронт:   http://localhost:$FRONT_PORT  (вход — демо-кнопки на странице «Войти»)"
wait -n
