#!/bin/sh
set -eu
BASE="${1:-http://localhost:3000}"
echo "== Health =="
curl -sf "$BASE/health"
echo
echo "== Create =="
TASK=$(curl -sf -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' \
  -d '{"title":"Smoke test task","description":"created by smoke-test.sh","status":"todo"}')
echo "$TASK"
ID=$(echo "$TASK" | sed -n 's/.*"_id":"\([^"]*\)".*/\1/p')
if [ -z "$ID" ]; then
  echo "Failed to extract task _id" >&2
  exit 1
fi
echo "== List =="
curl -sf "$BASE/api/tasks"
echo
echo "== Update to done =="
curl -sf -X PUT "$BASE/api/tasks/$ID" -H 'Content-Type: application/json' -d '{"status":"done"}'
echo
echo "== Delete =="
curl -sf -X DELETE "$BASE/api/tasks/$ID"
echo
echo "Smoke test passed"
