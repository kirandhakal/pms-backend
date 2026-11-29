# Deploy the Kanban backend on Oracle Cloud

This project is a Node.js/TypeScript API that uses PostgreSQL. The instructions below deploy it on an Oracle Cloud Infrastructure (OCI) Ubuntu VM with Docker Compose, Nginx, and HTTPS.

> “Oracle server” here means an Oracle Cloud VM. The application does **not** use Oracle Database; it requires PostgreSQL.

## 1. Create the OCI VM

In the OCI Console:

1. Create a Compute instance using Ubuntu 22.04 or 24.04.
2. Choose an AMD shape for the simplest compatibility, such as VM.Standard.E4.Flex (at least 1 OCPU and 2 GB RAM).
3. Add an SSH public key during instance creation.
4. Reserve a public IPv4 address so DNS does not change after a restart.
5. In the VCN security list or network security group, allow only:
   - TCP 22 from your administrator IP
   - TCP 80 from `0.0.0.0/0`
   - TCP 443 from `0.0.0.0/0`

Do not expose port 3001 publicly. The API is published only on `127.0.0.1` and is reached through Nginx.

If Ubuntu's firewall is enabled, allow the same ports on the VM:

```bash
sudo ufw allow from YOUR_ADMIN_IP to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

## 2. Install Docker and Nginx

Connect to the VM:

```bash
ssh ubuntu@YOUR_PUBLIC_IP
```

Install Docker Engine, the Compose plugin, and Nginx:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl nginx
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo \"$VERSION_CODENAME\") stable" | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Log out and back in so the Docker group change takes effect, then verify:

```bash
docker --version
docker compose version
```

## 3. Prepare the application directory and environment

Create a dedicated deployment directory:

```bash
sudo mkdir -p /var/www/kanban-backend
sudo chown -R "$USER":"$USER" /var/www/kanban-backend
cd /var/www/kanban-backend
```

Copy `docker-compose.prod.yml` and `.env.docker.example` from this repository. For a manual copy from your workstation:

```bash
scp docker-compose.prod.yml .env.docker.example ubuntu@YOUR_PUBLIC_IP:/var/www/kanban-backend/
```

On the VM:

```bash
cd /var/www/kanban-backend
cp .env.docker.example .env.docker
nano .env.docker
chmod 600 .env.docker
```

Set at least these values:

```dotenv
DATABASE_HOST=YOUR_POSTGRES_HOST
DATABASE_PORT=5432
DATABASE_USERNAME=kanban
DATABASE_PASSWORD=YOUR_STRONG_DATABASE_PASSWORD
DATABASE_NAME=kanban
JWT_SECRET=GENERATE_A_LONG_RANDOM_SECRET
FRONTEND_URL=https://kanban.example.com
CHAT_ALLOWED_ORIGINS=https://kanban.example.com
HOST_PORT=3001
```

When PostgreSQL and Redis run directly on the OCI VM, use the following values. The production Compose file maps `host.docker.internal` to the Linux Docker host gateway.

```dotenv
DATABASE_HOST=host.docker.internal
DATABASE_PORT=5432
DATABASE_USERNAME=postgres
DATABASE_PASSWORD=YOUR_DATABASE_PASSWORD
DATABASE_NAME=pms
REDIS_HOST=host.docker.internal
REDIS_PORT=6379
```

`DATABASE_URL` takes precedence over the individual database variables. Either remove it, or make sure its password is URL-encoded. For example, a password containing `@` must use `%40` in the URL:

```dotenv
DATABASE_URL=postgresql://postgres:URL_ENCODED_PASSWORD@host.docker.internal:5432/pms
```

Do not leave a placeholder such as `ENCODED_PASSWORD` in `DATABASE_URL`; it will be treated as the literal password. Verify connectivity from the VM before deploying:

```bash
getent hosts host.docker.internal
nc -vz 127.0.0.1 5432
nc -vz 127.0.0.1 6379
```

PostgreSQL must listen on an address reachable from Docker and its `pg_hba.conf` must allow the Docker bridge subnet. If the database is a separate private server, use that server's private IP or DNS name instead of `host.docker.internal`.

Generate a secret with:

```bash
openssl rand -base64 48
```

Use an OCI-managed PostgreSQL-compatible service or a separate private PostgreSQL VM. Allow PostgreSQL traffic only from the application VM's private IP. Do not commit `.env.docker` or place database credentials in the repository.

The production image expects `IMAGE_TAG` to be a published commit SHA:

```bash
export IMAGE=kirandhakal/pms-backend
export IMAGE_TAG=YOUR_COMMIT_SHA
```

For a private Docker Hub repository, authenticate once:

```bash
sudo docker login
```

## 4. Deploy the backend

Pull the image, run migrations, and start the service:

```bash
cd /var/www/kanban-backend
sudo env IMAGE="$IMAGE" IMAGE_TAG="$IMAGE_TAG" docker compose -f docker-compose.prod.yml --env-file .env.docker pull
sudo env IMAGE="$IMAGE" IMAGE_TAG="$IMAGE_TAG" docker compose -f docker-compose.prod.yml --env-file .env.docker run --rm --no-deps backend node node_modules/typeorm/cli.js migration:run -d dist/config/data-source.js
sudo env IMAGE="$IMAGE" IMAGE_TAG="$IMAGE_TAG" docker compose -f docker-compose.prod.yml --env-file .env.docker up -d --wait --wait-timeout 120
sudo docker compose -f docker-compose.prod.yml --env-file .env.docker ps
curl --fail http://127.0.0.1:3001/health/ready
```

The Dockerfile's real startup path is `dumb-init -- node dist/index.js`; there is no `entrypoint.sh` in this repository. Running `./entrypoint.sh` therefore returns exit code 127 unless a separate script is added.

To inspect logs:

```bash
sudo docker compose -f docker-compose.prod.yml --env-file .env.docker logs -f --tail=100 backend
```

## 5. Configure DNS and HTTPS with Nginx

Create an `A` record for `api.kanban.example.com` pointing to the VM's reserved public IP. Create an Nginx site:

```bash
sudo nano /etc/nginx/sites-available/kanban-backend
```

Use this configuration, replacing the hostname:

```nginx
server {
    listen 80;
    server_name api.kanban.example.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 75s;
    }
}
```

Enable and test it:

```bash
sudo ln -s /etc/nginx/sites-available/kanban-backend /etc/nginx/sites-enabled/kanban-backend
sudo nginx -t
sudo systemctl reload nginx
```

Install a Let's Encrypt certificate:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.kanban.example.com
sudo systemctl status certbot.timer
```

The proxy must preserve `/api`, `/socket.io/`, and `/health/ready`; Socket.IO requires the upgrade headers shown above.

## 6. Deploy automatically from GitHub Actions

The repository already contains `.github/workflows/backend-ci.yml`. It builds and publishes the Docker image when `develop` is pushed, then deploys it over SSH. Add these GitHub repository/environment secrets:

- `DOCKER_HUB_USERNAME`
- `DOCKER_HUB_ACCESS_TOKEN`
- `HOST` — the OCI reserved public IP or hostname
- `SSH_USER` — usually `ubuntu`
- `SSH_PRIVATE_KEY`

Before the first automated deployment, place `docker-compose.prod.yml` and `.env.docker` in `/var/www/kanban-backend` on the VM. The workflow uploads the Compose file, pulls the new image, runs migrations, and waits for the health check.

## 7. Updates, rollback, and backups

Deploy a new version by setting `IMAGE_TAG` to its commit SHA and repeating the deployment commands. For a rollback, use a previously known-compatible image tag and skip migrations unless the database schema is compatible with that image.

Back up PostgreSQL before migrations. Store backups outside the application VM and test restoration periodically. Docker container logs are limited by Compose to three 10 MB files; ship them to a central log service if longer retention is required.

Useful checks:

```bash
sudo docker compose -f /var/www/kanban-backend/docker-compose.prod.yml --env-file /var/www/kanban-backend/.env.docker ps
curl --fail https://api.kanban.example.com/health/ready
sudo systemctl status nginx
```
