# Stage 1 — VM installation steps (repeatable)

Owner: Eman Nashaat (virtual machine).
Checkpoint 1 (Week 10): the stock page opens in the host browser through
Nginx, and tests T1–T4 pass there. Replace `change-me` with the team's real
password on the VM only — never commit a real password to the repo.

## 1. Prepare the VMware VM

- [x] Open the team Ubuntu VM in VMware. Take a snapshot first and name it
      `cet322-stage1-clean`.
- [x] Network: **Bridged**, so the host browser can reach the VM by its IP
      address. Do not use NAT.
- [x] Log in, check Ubuntu and free space with `lsb_release -a`, `free -h`,
      and `df -h /`, then record the VM's IP address here: `172.20.10.14`
      (run `hostname -I` inside the VM).

## 2. Install Node.js, PostgreSQL and Nginx

```bash
sudo apt update
sudo apt install -y nodejs npm postgresql nginx curl
node --version   # version used: v18.19.1
```

## 3. Create the database and load the seed data

```bash
sudo systemctl start postgresql
sudo -u postgres createuser --pwprompt pharmacy_app
sudo -u postgres psql -c "CREATE DATABASE pharmacy OWNER pharmacy_app;"
# Clone the repo in the VM first, then load the schema + synthetic seed data:
psql -h localhost -U pharmacy_app -d pharmacy -f db/init.sql
```

## 4. Install and start the app

```bash
cd app
npm ci --omit=dev
export PORT=3000 DB_HOST=localhost DB_PORT=5432 DB_NAME=pharmacy \
       DB_USER=pharmacy_app
read -s -p "Database password: " DB_PASSWORD
echo
export DB_PASSWORD
npm start
# In a second terminal, check the app can reach PostgreSQL:
curl http://localhost:3000/health    # expected: OK
```

To keep the app running after the terminal closes (and after a VM reboot),
install it as a service instead of `npm start`:

```bash
sudo tee /etc/systemd/system/pharmacy.service > /dev/null <<'EOF'
[Unit]
Description=Pharmacy Stock Tracker
After=network.target postgresql.service

[Service]
WorkingDirectory=/home/eman/cet322-pharmacy-stock-tracker/app
ExecStart=/usr/bin/node server.js
Environment=PORT=3000 DB_HOST=localhost DB_PORT=5432 DB_NAME=pharmacy DB_USER=pharmacy_app
EnvironmentFile=/etc/pharmacy.env
Restart=on-failure
User=eman

[Install]
WantedBy=multi-user.target
EOF
sudo test -f /etc/pharmacy.env || sudo install -m 600 /dev/null /etc/pharmacy.env
# Create this file only during initial setup.
sudo nano /etc/pharmacy.env
# Add DB_PASSWORD with the real password on the VM only.
sudo systemctl daemon-reload
sudo systemctl enable --now pharmacy
curl http://localhost:3000/health    # expected: OK
```

(Replace `YOUR_USER` with the VM username and the `WorkingDirectory` with the
real path of the `app/` folder.)

## 5. Serve it through Nginx

```bash
sudo tee /etc/nginx/sites-available/pharmacy > /dev/null <<'EOF'
server {
    listen 80 default_server;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
    }
}
EOF
sudo ln -sf /etc/nginx/sites-available/pharmacy /etc/nginx/sites-enabled/
# Ubuntu's default site also claims port 80 as default_server; without
# removing it, http://<VM-IP>/ serves the Nginx welcome page, not the app.
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

## 6. Checkpoint 1 evidence

- [x] Open `http://<VM-IP>/` in the **host** browser (not inside the VM).
- [x] Run tests T1–T4 (see the repo README) on that page.
- [x] Screenshot the stock page in the host browser →
      `report/screenshots/stage1-vm.png`
- [x] Note any command above that had to change on the real VM, so these
      steps stay repeatable by another person.


## 7. Actual VM configuration

| Component | Configuration |
|---|---|
| Operating System | Ubuntu 24.04.5 LTS |
| Hypervisor | VMware Workstation |
| CPU | 2 vCPUs |
| RAM | 4 GB |
| Disk | 40 GB |
| Network | Bridged |
| VM IP at testing | 172.20.10.14 |
| Node.js | v18.19.1 |
| npm | 9.2.0 |
| PostgreSQL | 16.15 |
| Nginx | 1.24.0 |
| Application port | 3000 |
| Nginx port | 80 |
| Database | pharmacy |
| Database user | pharmacy_app |

## 8. Implementation notes

- VMware VMnet0 was bridged directly to the physical Wi-Fi adapter.
- Open VM Tools was installed to support clipboard sharing.
- The repository was cloned into the VM user's home directory.
- The application runs as an enabled systemd service.
- The database password is stored in /etc/pharmacy.env with restricted permissions.
- The password file is outside the Git repository.
- The VM IP may change; use hostname -I to check it.
- Stop the manual npm start process before starting the systemd service.
- Adapt the service username and working directory when using another VM.

## 9. Acceptance test results

| Test | Description | Result |
|---|---|---|
| T1 | Add stock of 10 units | PASS |
| T2 | Dispense one unit and prevent negative stock | PASS |
| T3 | Add and persist a new medicine | PASS |
| T4 | Low-stock threshold highlighting | PASS |

## 10. Performance measurements

- Average stock-page HTTP response startup time: 0.439 seconds.
- Total VM disk space used: 12 GiB.
- Project directory size: 11 MiB.
- Observed VM memory usage: 1.4 GiB.
- Application stopped: Nginx returned 502 Bad Gateway.
- Manual recovery time: 0.430 seconds.
- Four application instances tested on ports 3000-3003.
- All four health checks returned OK.
- Scaling required four command blocks, including template creation.
- Scaling startup and verification time: 0.985 seconds after template setup.
- Extra instances were stopped after testing.
- The original application remains running through Nginx.

Startup was measured using curl against the stock page, rather than
a browser stopwatch. Scaling time excludes initial template creation.
The four instances were tested independently without load balancing.

See measurements/table7.md for the comparison results.
- Reboot test: the pharmacy service started automatically and the Nginx health check returned OK.
