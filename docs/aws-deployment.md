# AWS deployment — CloudDeploy

The assessment says not to incur paid cloud charges. Initially this project was built for local Docker plus detailed AWS instructions. After earning $100 in free AWS Explore credits, the backend + Docker + Nginx stack was deployed live to an AWS EC2 instance (`http://3.238.35.65/`) without out-of-pocket charges.

Status in this submission (provisioned on AWS via free AWS Explore credits):
- **EC2 & Nginx**: Ubuntu 24.04 `t3.small` instance, security group `clouddeploy-sg` (`22` restricted to single `/32` IP, `80` public, `3000` & `27017` closed), Docker Compose (`app` + `mongo`), and Nginx reverse proxy on port 80 (`server_name _`) serving `http://3.238.35.65/`.
- **IAM**: Instance role `clouddeploy-ec2-role` attached to the EC2 instance.
- **S3**: Private bucket `clouddeploy-backups-tarun1sisodia` for MongoDB backup archives.
- **CloudWatch**: Log group `/clouddeploy/app` and alarm `clouddeploy-status-check`.
- **Reboot recovery**: Verified on 27 Dec 2026 — after rebooting the EC2 instance, containers came back automatically (`uptimeSeconds` dropped from `5571` to `45`, `/health` returned `200 ok`).
- **HTTPS**: No custom domain is attached, so Certbot SSL steps below apply when a domain is configured.

## 1. EC2 instance

- AMI: Ubuntu Server 24.04 LTS, instance type `t3.small` (2 vCPU, 2 GiB RAM — chosen over `t3.micro` so Node + MongoDB + Docker build have enough memory headroom).
- Key pair for SSH. Never enable password SSH login.
- Storage: 20 GB gp3 root volume. MongoDB data lives in a Docker volume on this disk; backups go to S3, so the disk is not the only copy.

## 2. Security group (firewall)

| Port | Source | Why |
|---|---|---|
| 22 SSH | My IP only (`x.x.x.x/32`) | Admin access. Never `0.0.0.0/0`. |
| 80 HTTP | `0.0.0.0/0` | Nginx; Certbot needs it, then redirects to HTTPS. |
| 443 HTTPS | `0.0.0.0/0` | Public API traffic through Nginx. |
| 3000 | closed | App binds `127.0.0.1` only; Nginx is the only public door. |
| 27017 | closed | MongoDB is reachable only inside the Docker network. |

Default-deny is the point: only three doors exist, and one of them is locked to a single IP.

## 3. IAM role (`clouddeploy-ec2-role`, no access keys in code)

Create IAM role `clouddeploy-ec2-role` for EC2 and attach it to the instance. The app and scripts get temporary credentials from the instance metadata service — no access keys in `.env`, git, or the image.

Least-privilege policy: only bucket `clouddeploy-backups-tarun1sisodia`, only these actions, only log group `/clouddeploy/app`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:ListBucket"],
      "Resource": [
        "arn:aws:s3:::clouddeploy-backups-tarun1sisodia",
        "arn:aws:s3:::clouddeploy-backups-tarun1sisodia/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["logs:CreateLogStream", "logs:PutLogEvents", "logs:DescribeLogStreams"],
      "Resource": "arn:aws:logs:<region>:<account-id>:log-group:/clouddeploy/app:*"
    }
  ]
}
```

No `AdministratorAccess`, no `s3:*` on `*`. If the server is compromised, the blast radius is one backup bucket and one log group.

## 4. S3 bucket for backups (`clouddeploy-backups-tarun1sisodia`)

- Name: `clouddeploy-backups-tarun1sisodia`, same region as EC2.
- Block all public access: ON. Default encryption: SSE-S3 (or SSE-KMS if the org requires it).
- Versioning: ON — an overwritten or corrupted backup does not destroy the previous one.
- Lifecycle rule: move archives older than 30 days to S3 Glacier Instant Retrieval, delete after 90 days. Backups are insurance, not a data lake.

Upload after each backup:

```bash
./scripts/backup.sh
aws s3 cp backups/ s3://clouddeploy-backups-tarun1sisodia/ --recursive --exclude "*" --include "*.archive"
```

Restore path: download the archive from S3, run `./scripts/restore.sh <archive>`, verify with `/health` and a task list call.

## 5. Install and deploy on EC2

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 nginx certbot python3-certbot-nginx
sudo systemctl enable --now docker nginx
sudo usermod -aG docker $USER   # log out and back in

sudo mkdir -p /opt/clouddeploy && sudo chown $USER /opt/clouddeploy
git clone <repo-url> /opt/clouddeploy
cd /opt/clouddeploy
cp .env.example .env
nano .env                        # strong Mongo passwords, never committed
./scripts/deploy.sh
curl http://127.0.0.1:3000/health
```

Nginx + domain + SSL:

```bash
sudo cp nginx/clouddeploy.conf /etc/nginx/sites-available/clouddeploy
sudo ln -s /etc/nginx/sites-available/clouddeploy /etc/nginx/sites-enabled/
# edit server_name to the real domain; DNS A record points to the EC2 public IP
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d your-domain.com
```

Certbot installs a renewal timer; `sudo certbot renew --dry-run` proves renewal works before it matters.

## 6. Restart after reboot

Three layers, each covering a different failure:
1. `sudo systemctl enable docker` — Docker itself starts at boot.
2. `restart: unless-stopped` in compose — both containers come back after reboot or crash, unless a human stopped them on purpose.
3. App handles `SIGTERM` gracefully — on stop/deploy it finishes in-flight requests and closes the MongoDB connection instead of dying mid-request.

Verified on 27 Dec 2026: rebooted the EC2 instance, waited, checked `http://3.238.35.65/health` — `uptimeSeconds` dropped from `5571` to `45` and `/health` returned `200` (`{"status":"ok","db":"connected"}`).

## 7. CloudWatch logging and alarms

- Logs: the app writes one JSON line per request to stdout. Log group `/clouddeploy/app` is created in CloudWatch; on EC2, Docker's `awslogs` driver or the CloudWatch agent ships container stdout there. JSON logs mean CloudWatch Logs Insights can filter `status >= 500` or one `requestId` across the whole incident.
- Alarms: alarm `clouddeploy-status-check` is configured in CloudWatch; alongside status checks and CPU alarms, a `/health` endpoint check pages on actual API downtime rather than CPU alone.
- Local log rotation is already set in compose (`10m x 3`) so logs can never fill the disk — a full disk is a classic silent killer of MongoDB.

## 8. Server security checklist

- SSH: key only, port 22 locked to my IP, `fail2ban` optional on top.
- OS updates: `unattended-upgrades` for security patches.
- Secrets: only in `/opt/clouddeploy/.env` (chmod 600), never in git or the image.
- MongoDB: auth on, app user limited to one database, port unpublished.
- App container: non-root user, body size limit, security headers, Nginx rate limiting.
- Backups: private versioned S3, restore tested.

## 9. What I would add next in production

- Managed MongoDB (Atlas) or RDS-style managed DB instead of self-hosted, once data matters more than cost.
- Image registry (ECR) + GitHub Actions deploy job over SSH/OIDC, instead of building on the server.
- ALB + Auto Scaling or ECS when one instance is not enough; today one instance + fast rollback is the honest scale.
