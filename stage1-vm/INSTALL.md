# Stage 1 — VM installation steps (repeatable)

Owner: Eman Nashaat (virtual machine).
Checkpoint 1 (Week 10): the stock page opens in the host browser through
Nginx, and tests T1–T4 pass there. Replace `change-me` with the team's real
password on the VM only — never commit a real password to the repo.

## 1. Prepare the VMware VM

- [ ] Open the team Ubuntu VM in VMware. Take a snapshot first and name it
      `cet322-stage1-clean`.
- [ ] Network: **Bridged**, so the host browser can reach the VM by its IP
      address. Do not use NAT.
- [ ] Log in, check Ubuntu and free space with `lsb_release -a`, `free -h`,
      and `df -h /`, then record the VM's IP address here: `___`
      (run `hostname -I` inside the VM).

## 2. Install Node.js, PostgreSQL and Nginx

```bash
sudo apt update
sudo apt install -y nodejs npm postgresql nginx curl
node --version   # record the version used: ___
```

## 3. Create the database and load the seed data

```bash
sudo -u postgres psql -c "CREATE USER pharmacy_app WITH PASSWORD 'change-me';"
sudo -u postgres psql -c "CREATE DATABASE pharmacy OWNER pharmacy_app;"
# Clone the repo in the VM first, then load the schema + synthetic seed data:
PGPASSWORD=change-me psql -h localhost -U pharmacy_app -d pharmacy -f db/init.sql
```

## 4. Install and start the app

```bash
cd app
npm ci --omit=dev
export PORT=3000 DB_HOST=localhost DB_PORT=5432 DB_NAME=pharmacy \
       DB_USER=pharmacy_app DB_PASSWORD=change-me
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
WorkingDirectory=/home/YOUR_USER/app
ExecStart=/usr/bin/node server.js
Environment=PORT=3000 DB_HOST=localhost DB_PORT=5432 DB_NAME=pharmacy DB_USER=pharmacy_app DB_PASSWORD=change-me
Restart=on-failure
User=YOUR_USER

[Install]
WantedBy=multi-user.target
EOF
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

- [ ] Open `http://<VM-IP>/` in the **host** browser (not inside the VM).
- [ ] Run tests T1–T4 (see the repo README) on that page.
- [ ] Screenshot the stock page in the host browser →
      `report/screenshots/stage1-vm.png`
- [ ] Note any command above that had to change on the real VM, so these
      steps stay repeatable by another person.
