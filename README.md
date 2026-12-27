# CloudDeploy

Backend Deployment & Infrastructure Management — NEXU Technologies Backend & DevOps Intern assessment.

Node.js + Express + MongoDB CRUD API, containerised with Docker, tested in GitHub Actions CI, fronted by Nginx, with documented AWS EC2 / S3 / IAM / CloudWatch deployment, MongoDB backup/restore, rollback, and failure recovery.

No paid cloud was used, as instructed. The app is demonstrated locally with Docker, and the full AWS deployment is documented step by step in [docs/aws-deployment.md](docs/aws-deployment.md).

## Architecture

```mermaid
flowchart LR
  Client -->|HTTPS 443| Nginx[Nginx reverse proxy]
  Nginx -->|127.0.0.1:3000| App[Express app container]
  App -->|mongo:27017, app user only| Mongo[(MongoDB container)]
  Mongo --> Volume[(mongo-data volume)]
  GitHub[GitHub push] --> CI[GitHub Actions: test + build image:SHA]
  CI --> Deploy[deploy.sh on EC2]
  Deploy -->|health check fails| Rollback[rollback to previous tag]
  Mongo -->|mongodump archive| S3[(Private S3 bucket)]
  App --> Logs[JSON logs to CloudWatch]
```

Key choices, in one line each:
- App port is bound to `127.0.0.1` only. Public traffic must come through Nginx.
- MongoDB port is never published. Only the app container can reach it, on the Docker network.
- MongoDB has two users: a root user for backup/admin, and `clouddeploy_app` with `readWrite` only on the `clouddeploy` database. The app uses the limited user.
- Every request gets an `X-Request-Id` and one JSON log line: method, path, status, time. That is what you grep when something breaks.
- `/health` returns 200 only when MongoDB is connected, otherwise 503. Deploy and rollback scripts trust this endpoint, not just "container started".

## Run locally with Docker

```bash
cp .env.example .env
# edit .env: set strong MONGO_ROOT_PASSWORD and MONGO_APP_PASSWORD
docker compose up --build
curl http://localhost:3000/health
./scripts/smoke-test.sh
```

Stop with `docker compose down`. Data stays in the `mongo-data` volume. `docker compose down -v` also deletes the data.

## Run without Docker

```bash
npm install
cp .env.example .env   # set MONGO_URI to your MongoDB
npm start
npm test               # real CRUD tests against an in-memory MongoDB
```

## API

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/health` | - | 200 `{status, db, uptimeSeconds}` or 503 when DB is down |
| POST | `/api/tasks` | `{title, description, status}` | 201 task, 400 on validation error |
| GET | `/api/tasks?status=todo&limit=50` | - | `{count, tasks}` |
| GET | `/api/tasks/:id` | - | task, 404 if missing, 400 if id is invalid |
| PUT | `/api/tasks/:id` | any of `{title, description, status}` | updated task |
| DELETE | `/api/tasks/:id` | - | `{message, id}` |

`status` must be `todo`, `doing` or `done`. Only `title`, `description`, `status` are accepted from the client — extra fields are ignored, so a client cannot inject fields into the document.

Postman collection: [docs/postman_collection.json](docs/postman_collection.json). Import it, set `baseUrl`, run Health → Create → copy `_id` into `taskId` → List/Get/Update/Delete.

## Environment variables

See [.env.example](.env.example): `PORT`, `NODE_ENV`, `MONGO_URI`, `MONGO_ROOT_USER/PASSWORD`, `MONGO_APP_USER/PASSWORD`, `IMAGE_TAG`. Real values live only in `.env`, which is git-ignored. Nothing secret is committed.

## Docker

- `Dockerfile`: `node:20-alpine`, `npm ci --omit=dev` from the lockfile, runs as the non-root `node` user, built-in `HEALTHCHECK` on `/health`.
- `docker-compose.yml`: app + MongoDB, `restart: unless-stopped` on both, MongoDB healthcheck, app waits for `service_healthy`, log rotation (`10m x 3`), named volume for data, `mongo-init.js` creates the limited app user on first start.
- Inside the Docker network the app reaches MongoDB as host `mongo`, not `localhost` — each container has its own localhost.

## CI/CD and rollback

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs on every push to `main` and on pull requests:

1. `npm ci`
2. syntax check
3. `npm test` — health, full CRUD, validation, 404/400 tests against a real MongoDB
4. `docker compose config` validation
5. Docker image build, tagged with the commit SHA: `clouddeploy:<sha>`

Deploy on the server:

```bash
cd /opt/clouddeploy
git pull
./scripts/deploy.sh            # builds, starts, waits for /health
```

`deploy.sh` records the currently deployed tag, deploys the new one, and polls `/health`. If health never passes, it automatically redeploys the previous tag and exits with an error. Manual rollback any time:

```bash
./scripts/rollback.sh          # back to the previous recorded tag
curl http://127.0.0.1:3000/health
```

Images are tagged by commit SHA, never only `latest`, so "previous version" is always an exact, known image.

## Nginx

Config: [nginx/clouddeploy.conf](nginx/clouddeploy.conf) — reverse proxy to `127.0.0.1:3000`, forwarded headers, security headers, 1 MB body limit, rate limit 10 req/s per IP with burst 20, separate access/error logs.

```bash
sudo cp nginx/clouddeploy.conf /etc/nginx/sites-available/clouddeploy
sudo ln -s /etc/nginx/sites-available/clouddeploy /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d your-domain.com   # HTTPS, auto-renewing
```

## AWS

Full step-by-step: [docs/aws-deployment.md](docs/aws-deployment.md). Summary: EC2 Ubuntu instance, security group with 22 only from my IP and 80/443 public (3000 and 27017 closed), Docker enabled at boot + `restart: unless-stopped` for reboot recovery, IAM role attached to the instance (no access keys in code) with least-privilege S3 + CloudWatch Logs permissions, private versioned S3 bucket for backups, CloudWatch log group and alarms.

## Backup and restore

```bash
./scripts/backup.sh
./scripts/restore.sh backups/clouddeploy-YYYYMMDD-HHMMSS.archive
```

Backup uses `mongodump --archive` with the root user; restore uses `mongorestore --drop --archive`. On AWS the archive is uploaded to the private S3 bucket (see AWS doc). A backup is only trusted after a restore has been tested — the drill in [docs/failure-drill.md](docs/failure-drill.md) does exactly that.

## Failure drill

[docs/failure-drill.md](docs/failure-drill.md): app down, wrong Mongo URI, MongoDB down, bad deploy rollback — simulate, observe in logs/health, recover, verify.

## Troubleshooting

| Symptom | First check |
|---|---|
| `/health` 503 | `docker compose logs app` — MongoDB connection error, check `MONGO_URI` and credentials |
| App exits at startup | Same logs; startup fails fast on bad DB instead of serving broken requests |
| Nginx 502 | App container down: `docker compose ps`, then `docker compose logs app` |
| CRUD 400 | Validation: `title` required, `status` must be todo/doing/done |
| Port in use | Another process on 3000; stop it or change the host port in compose |
| Login failed for app user | `.env` passwords changed after first start; the init script only runs on an empty volume |

## Screenshots

In `screenshots/`: compose up, health + CRUD, CI green, backup/restore, failure and recovery.
