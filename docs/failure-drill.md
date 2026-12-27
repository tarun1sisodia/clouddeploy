# Failure drill — simulate, observe, recover, verify

Rule for every drill: break one thing, read the logs and `/health` before touching anything, recover, then prove recovery with `/health` + a CRUD call. Screenshots go in `screenshots/`.

## 1. App container down

```bash
docker compose stop app
curl http://localhost:3000/health        # connection refused
docker compose ps                        # app stopped, mongo healthy
docker compose logs app --tail 20        # last JSON log lines before stop
docker compose up -d app
curl http://localhost:3000/health        # 200, db connected
./scripts/smoke-test.sh                  # full CRUD proof
```

Interview line: "Nginx would return 502 here, because the upstream is down. The fix is restarting the app container; MongoDB data is untouched in its volume."

## 2. Wrong MongoDB URI / credentials

```bash
# edit .env: wrong MONGO_APP_PASSWORD, then
docker compose up -d --force-recreate app
docker compose logs app --tail 20
```

Observe: app exits at startup with `Startup failed` and the MongoDB auth/connection error in JSON logs. It fails fast instead of accepting requests it cannot serve. Fix the password in `.env`, recreate the app, verify `/health` is 200.

Note the trap: MongoDB passwords are created by `mongo-init.js` only on first start with an empty volume. Changing `.env` later changes what the app sends, not what MongoDB expects — that mismatch is exactly this drill.

## 3. MongoDB down while app is up

```bash
docker compose stop mongo
curl -i http://localhost:3000/health     # 503, db disconnected
curl http://localhost:3000/api/tasks     # 500, logged with requestId
docker compose start mongo
curl http://localhost:3000/health        # back to 200 once reconnected
```

Interview line: "Health is 503, not 200, because health checks the database connection, not just the process. A load balancer or deploy script reading only 'process up' would send traffic to a broken app."

## 4. Bad deploy and rollback

```bash
./scripts/deploy.sh                      # good version, tag recorded
# deploy a broken change (for example a syntax error), then:
./scripts/deploy.sh                      # health never passes
```

Observe: deploy script polls `/health`, fails, automatically redeploys the previous tag, exits non-zero. Verify:

```bash
cat .deployed-tag
curl http://127.0.0.1:3000/health
./scripts/rollback.sh                    # manual rollback path, same proof
```

Interview line: "Rollback is redeploying the previous image tag, which is the previous commit SHA. No rebuilding, no guessing — the exact old image comes back, and health proves it."

## 5. Backup and restore proof

```bash
./scripts/smoke-test.sh                  # create data
./scripts/backup.sh                      # archive in backups/
docker compose exec mongo mongosh -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD"   --authenticationDatabase admin clouddeploy --eval "db.tasks.deleteMany({})"
curl http://localhost:3000/api/tasks     # empty
./scripts/restore.sh backups/clouddeploy-<stamp>.archive
curl http://localhost:3000/api/tasks     # data is back
```

Interview line: "A backup that was never restored is a hope, not a backup. This drill deletes the data and brings it back from the archive."

## Debugging order I follow

1. `/health` — is it the app, the DB, or neither?
2. `docker compose ps` — what is actually running and healthy?
3. `docker compose logs app` / `logs mongo` — JSON logs, find the `requestId` of the failing call.
4. Env and config — `MONGO_URI`, passwords, ports. Most "mystery" outages are config.
5. Nginx logs if the app is healthy locally but not through the domain (`502` = upstream down, `504` = upstream slow).
6. Disk and memory — `df -h`, `docker stats`. Full disk kills MongoDB quietly.
