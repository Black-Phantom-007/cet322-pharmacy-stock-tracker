#!/usr/bin/env bash
# Runs steps 2-5 of INSTALL.md. Usage, from the project folder:
#   sudo DB_PASSWORD='choose-a-password' bash stage1-vm/setup.sh
set -e
[ -n "$DB_PASSWORD" ] || { echo "Set DB_PASSWORD first"; exit 1; }
cd "$(dirname "$0")/.."

echo "== 2. install software"
apt-get update -y
apt-get install -y nodejs npm postgresql nginx

echo "== 3. database and user"
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='pharmacy'" | grep -q 1 \
  || sudo -u postgres psql -c "CREATE ROLE pharmacy LOGIN PASSWORD '$DB_PASSWORD';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='pharmacy'" | grep -q 1 \
  || sudo -u postgres psql -c "CREATE DATABASE pharmacy OWNER pharmacy;"

echo "== 4. app as a service"
mkdir -p /opt/pharmacy
cp -r app/server.js app/dataset.js app/package.json app/package-lock.json app/public app/data /opt/pharmacy/
(cd /opt/pharmacy && npm ci --omit=dev)
printf 'DB_HOST=127.0.0.1\nDB_NAME=pharmacy\nDB_USER=pharmacy\nDB_PASSWORD=%s\n' "$DB_PASSWORD" > /etc/pharmacy.env
chmod 600 /etc/pharmacy.env
cp stage1-vm/pharmacy.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now pharmacy
systemctl restart pharmacy

echo "== 5. nginx"
cp stage1-vm/nginx-pharmacy.conf /etc/nginx/sites-available/pharmacy
ln -sf /etc/nginx/sites-available/pharmacy /etc/nginx/sites-enabled/pharmacy
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

sleep 3
curl -s http://localhost/health && echo
echo "Open http://$(hostname -I | awk '{print $1}')/ in the host browser"
