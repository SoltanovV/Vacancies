#!/bin/bash
set -euo pipefail
umask 077
domain=${1:?TLS domain}
port=${2:?HTTPS port}
pubkey=${3:?Deploy public key file}
[[ "$domain" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ && "$port" =~ ^[0-9]{2,5}$ ]]
cd "$(dirname "$0")"
command -v podman >/dev/null
test -r "/etc/letsencrypt/live/$domain/fullchain.pem"
test -r "/etc/letsencrypt/live/$domain/privkey.pem"
key=$(cat "$pubkey")
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+$ ]]
id otklik-app >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin otklik-app
id otklik-deploy >/dev/null 2>&1 || useradd --system --create-home --shell /bin/sh otklik-deploy
install -d -m 700 /etc/otklik
install -d -m 700 -o otklik-app -g otklik-app /var/lib/otklik
if [[ ! -e /etc/otklik/settings ]]; then
  printf 'PUBLIC_ORIGIN=https://%s:%s\nPORT=3086\nDATA_DIR=/data\n' "$domain" "$port" > /etc/otklik/settings
fi
install -m 755 release.sh /usr/local/sbin/otklik-release
install -m 644 otklik.service /etc/systemd/system/otklik.service
printf 'otklik-deploy ALL=(root) NOPASSWD: /usr/local/sbin/otklik-release ""\n' > /etc/sudoers.d/otklik-release
chmod 440 /etc/sudoers.d/otklik-release
visudo -c -f /etc/sudoers.d/otklik-release >/dev/null
home=$(getent passwd otklik-deploy | cut -d: -f6)
install -d -m 700 -o otklik-deploy -g otklik-deploy "$home/.ssh"
printf 'restrict,command="sudo -n /usr/local/sbin/otklik-release" %s\n' "$key" > "$home/.ssh/authorized_keys"
chown otklik-deploy:otklik-deploy "$home/.ssh/authorized_keys"
chmod 600 "$home/.ssh/authorized_keys"
conf=/etc/nginx/conf.d/otklik-vps.conf
if [[ ! -e "$conf" ]]; then
  cat > "$conf" <<EOF
server {
    listen $port ssl;
    server_name $domain;
    ssl_certificate /etc/letsencrypt/live/$domain/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$domain/privkey.pem;
    client_max_body_size 8m;
    location / {
        proxy_pass http://127.0.0.1:3086;
        proxy_set_header Host \$http_host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_read_timeout 600s;
    }
}
EOF
  if ! nginx -t; then rm -f -- "$conf"; exit 1; fi
fi
nginx -t
systemctl reload nginx
systemctl daemon-reload
systemctl enable otklik.service
