# Stage 2 – Containers

The app and PostgreSQL run as **two containers on one Docker network**. The data lives in a
**volume**, so it survives when the database container is restarted or even deleted.

```
Host browser ──► :8080 ──► [pharmacy-app container] ──pharmacy-net──► [pharmacy-db container] ──► volume pharmacy-data
```

Run this on the same VM (Stage 1 can stay running: it uses ports 80 and 5432, this stage uses 8080).

## 1. Install Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker            # or log out and in again
docker run --rm hello-world
```

## 2. Build the image (from the project folder)

```bash
docker build -t pharmacy-app:1.0 ./app
docker images pharmacy-app
```

## 3. Network, volume and the two containers

```bash
export DB_PASSWORD='choose-a-password'

docker network create pharmacy-net
docker volume create pharmacy-data

# Container 1: the database, data kept in the volume
docker run -d --name pharmacy-db --network pharmacy-net \
  -e POSTGRES_USER=pharmacy -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB=pharmacy \
  -v pharmacy-data:/var/lib/postgresql/data \
  --restart unless-stopped postgres:16-alpine

# Container 2: the app; it finds the database by its container name "pharmacy-db"
docker run -d --name pharmacy-app --network pharmacy-net \
  -e DB_HOST=pharmacy-db -e DB_PASSWORD="$DB_PASSWORD" \
  -p 8080:3000 --restart unless-stopped pharmacy-app:1.0

docker ps
docker logs pharmacy-app        # "database ready"
```

Host browser: `http://192.168.157.10:8080/`

## 4. Prove the two containers communicate

```bash
docker network inspect pharmacy-net --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}'
curl http://localhost:8080/health      # "db":"ok" means the app reached the database container
```

## 5. Prove the data survives a restart (checkpoint)

1. In the browser, add a medicine, e.g. `Checkpoint Test`.
2. Restart, and even delete and recreate, the database container:

```bash
docker restart pharmacy-db
docker rm -f pharmacy-db
docker run -d --name pharmacy-db --network pharmacy-net \
  -e POSTGRES_USER=pharmacy -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB=pharmacy \
  -v pharmacy-data:/var/lib/postgresql/data \
  --restart unless-stopped postgres:16-alpine
```

3. Refresh the page: `Checkpoint Test` is still there, because the data is in the volume, not in the container.

## Optional: the same with Docker Compose

```bash
cd stage2-containers
echo "DB_PASSWORD=choose-a-password" > .env      # .env is in .gitignore
docker compose up -d --build
docker compose ps
docker compose down          # add -v to delete the volume too
```

Use either the `docker run` commands **or** Compose, not both at once (they use the same port 8080).

## Clean up (before Stage 3, to free memory)

```bash
docker rm -f pharmacy-app pharmacy-db     # the volume and the image stay
```
