#!/bin/sh
set -eu
BASE="${1:-http://localhost:3000}"
echo "== Health =="
curl -s "$BASE/health"
echo
echo "== Create =="
TASK=$(curl -s -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' \
  -d '{"title":"Smoke test task","description":"created by smoke-test.sh","status":"todo"}')
echo "$TASK"
ID=$(echo "$TASK" | sed -n 's/.*"_id":"\([^"]*\)".*/\1/p')
echo "== List =="
curl -s "$BASE/api/tasks"
echo
echo "== Update to done =="
curl -s -X PUT "$BASE/api/tasks/$ID" -H 'Content-Type: application/json' -d '{"status":"done"}'
echo
echo "== Delete =="
curl -s -X DELETE "$BASE/api/tasks/$ID"
echo
echo "Smoke test passed"
