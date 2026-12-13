# Stage 1 – Virtual machine

The web app and PostgreSQL run on one Ubuntu Server VM. Nginx serves the app on port 80, so it
opens in the **host** browser at `http://<VM-IP>/`.

```
Host browser ──► Nginx :80 ──► Node.js app 127.0.0.1:3000 ──► PostgreSQL 127.0.0.1:5432
                └──────────────────── Ubuntu Server VM ────────────────────┘
```

## 0. The VM

| Setting | Value |
|---|---|
| Hypervisor | VirtualBox (course default). VMware only if the TA agrees it. |
| OS | Ubuntu Server 24.04 LTS, with **OpenSSH server** ticked during install |
| CPU / RAM / Disk | **2 vCPU** (minikube needs 2) / **4 GB** / 25 GB |
| Network | VMware: NAT. VirtualBox: Bridged, or NAT with port forwarding 8080→80 |

Find the VM's IP with `ip a` (example in this guide: `192.168.157.10`).

## 1. Get the project onto the VM

```bash
sudo apt update && sudo apt -y install git unzip
git clone <your-team-repo-url> pharmacy-stock     # or copy the zip with scp and unzip it
cd pharmacy-stock
```

## 2. Install the software

```bash
sudo apt -y install nodejs npm postgresql nginx
node -v      # v18 or newer
```

## 3. Create the database and its user

Choose a password. Do **not** put it in the repository.

```bash
export DB_PASSWORD='choose-a-password'
sudo -u postgres psql -c "CREATE ROLE pharmacy LOGIN PASSWORD '$DB_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE pharmacy OWNER pharmacy;"
```

The first time it starts, the app creates its tables and imports the 4,929 unique products from `app/data/drugs.csv` (takes a few seconds).

## 4. Install the app as a service

```bash
sudo mkdir -p /opt/pharmacy
sudo cp -r app/server.js app/dataset.js app/package.json app/package-lock.json app/public app/data /opt/pharmacy/
cd /opt/pharmacy && sudo npm ci --omit=dev && cd -

# settings for the service (the password stays on the VM only)
echo "DB_HOST=127.0.0.1
DB_NAME=pharmacy
DB_USER=pharmacy
DB_PASSWORD=$DB_PASSWORD" | sudo tee /etc/pharmacy.env > /dev/null
sudo chmod 600 /etc/pharmacy.env

sudo cp stage1-vm/pharmacy.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now pharmacy
systemctl status pharmacy --no-pager          # active (running)
curl http://127.0.0.1:3000/health             # {"status":"ok","db":"ok",...}
```

## 5. Put Nginx in front

```bash
sudo cp stage1-vm/nginx-pharmacy.conf /etc/nginx/sites-available/pharmacy
sudo ln -sf /etc/nginx/sites-available/pharmacy /etc/nginx/sites-enabled/pharmacy
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl http://localhost/health
```

## 6. Open it from the host

Browser on Windows: `http://192.168.157.10/` → the stock table, with low-stock rows in orange.
Take the screenshot for the report.

## Useful commands

| Task | Command |
|---|---|
| Logs of the app | `sudo journalctl -u pharmacy -f` |
| Restart the app | `sudo systemctl restart pharmacy` |
| Look at the data | `sudo -u postgres psql pharmacy -c "select * from medicines;"` |
| Nginx errors | `sudo tail -f /var/log/nginx/error.log` |

Shortcut: `sudo DB_PASSWORD='...' bash stage1-vm/setup.sh` runs steps 2 to 5 for you.
