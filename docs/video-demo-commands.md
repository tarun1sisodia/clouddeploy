# CloudDeploy — Video Demo Commands

Close `.env` in VS Code before recording.

## 1. Docker Compose status, logs & tests

```bash
cd /root/clouddeploy
docker compose ps
docker compose logs app --tail 10
npm test
```

## 2. Health & CRUD smoke test

```bash
curl -s http://localhost:3000/health && echo ""
./scripts/smoke-test.sh
```

## 3. Backup, delete & restore proof

```bash
TASK=$(curl -sf -X POST http://localhost:3000/api/tasks -H "Content-Type: application/json" -d '{"title":"Video backup demo","status":"doing"}')
echo "$TASK"
ID=$(echo "$TASK" | sed -n 's/.*"_id":"\([^"]*\)".*/\1/p')

./scripts/backup.sh
ls -lh backups/
curl -sf -X DELETE "http://localhost:3000/api/tasks/$ID" && echo ""
curl -sf http://localhost:3000/api/tasks && echo ""
./scripts/restore.sh "$(ls -t backups/*.archive | head -n1)"
curl -sf http://localhost:3000/api/tasks && echo ""
```

## 4. Deploy & rollback script demo

```bash
./scripts/deploy.sh
cat .deployed-tag
curl -sf http://127.0.0.1:3000/health && echo ""
```

## 5. Failure & recovery drill (503 -> 200)

```bash
docker compose stop mongo && sleep 2 && curl -s -w "\nHTTP %{http_code}\n" http://localhost:3000/health
docker compose start mongo && until curl -sf http://localhost:3000/health >/dev/null; do sleep 1; done && curl -s -w "\nHTTP %{http_code}\n" http://localhost:3000/health
```

## 6. Live AWS EC2 & Security Group proof

```bash
# Port 80 via Nginx works
curl -i -s http://3.238.35.65/health
echo ""
curl -s http://3.238.35.65/api/tasks && echo ""

# Port 3000 direct access is blocked by clouddeploy-sg (expected timeout)
curl --max-time 3 http://3.238.35.65:3000/health || echo "Blocked by Security Group as expected"
```

## 7. AWS CLI — S3 backup, IAM role, CloudWatch & SG (on EC2 or configured AWS CLI)

```bash
# Verify IAM identity (on EC2 this uses clouddeploy-ec2-role without keys)
aws sts get-caller-identity

# Upload latest backup archive to S3 & list bucket
ARCHIVE=$(ls -t backups/*.archive | head -n1)
aws s3 cp "$ARCHIVE" s3://clouddeploy-backups-tarun1sisodia/
aws s3 ls s3://clouddeploy-backups-tarun1sisodia/

# Inspect CloudWatch log group, alarm & Security Group
aws logs describe-log-groups --log-group-name-prefix /clouddeploy --region us-east-1
aws cloudwatch describe-alarms --alarm-names clouddeploy-status-check --region us-east-1
aws ec2 describe-security-groups --group-names clouddeploy-sg --region us-east-1
```

## 8. Postman order (`docs/postman_collection.json`)

Folder `1. Localhost (Docker)`:
1. `0. API index` -> 200
2. `1. Health check` -> 200
3. `2. Create task` -> 201 (auto-saves `taskId`)
4. `3. List tasks` -> 200
5. `4. Get task by id` -> 200
6. `5. Update task to done` -> 200
7. `6. Validation error (400 demo)` -> 400
8. `7. Delete task` -> 200
9. `8. Verify deleted (404 demo)` -> 404

Folder `2. Live AWS EC2`:
- `1. Health check` -> 200
- `3. List tasks` -> 200
