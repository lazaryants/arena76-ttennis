#!/usr/bin/env bash
set -euo pipefail
cd /opt/ttennis/dev
umask 022
test "$(id -u)" = 0
test "$(git branch --show-current)" = feature/multiplayer
node_src=$(node -p 'process.execPath')
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)'
runtime=/opt/ttennis/runtime
conf=/etc/nginx/sites-available/ttennis
inc=/etc/nginx/snippets/ttennis-dev.conf
unit=/etc/systemd/system/ttennis-backend.service
backup=$(mktemp -d /opt/ttennis/backups/dev.XXXXXXXX)
echo "Backup: $backup"
nginx -t
cp -a "$conf" "$backup/site"
if test -e "$inc"; then cp -a "$inc" "$backup/snippet"; fi
if test -e "$unit"; then cp -a "$unit" "$backup/service"; fi
if ! systemctl is-active --quiet ttennis-backend && [[ -n $(ss -H -ltn 'sport = :8010') ]]; then
  echo 'Port 8010 is busy'; exit 1
fi
npm ci --ignore-scripts --no-audit --no-fund
install -d -m 755 "$runtime"
tmp_node=$(mktemp "$runtime/node.XXXXXXXX")
trap 'rm -f "$tmp_node"' EXIT
install -m 755 "$node_src" "$tmp_node"
"$tmp_node" --test tests/*.test.mjs
mv -fT "$tmp_node" "$runtime/node"
trap - EXIT
install -m 644 deploy/ttennis-backend.service "$unit"
systemctl daemon-reload
systemctl enable ttennis-backend
systemctl restart ttennis-backend
curl --retry 5 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:8010/dev/health
echo
rollback() {
  cp -a "$backup/site" "$conf"
  if test -e "$backup/snippet"; then cp -a "$backup/snippet" "$inc"; else rm -f "$inc"; fi
  nginx -t && systemctl reload nginx
}
trap rollback ERR
install -m 644 deploy/dev.nginx "$inc"
if ! grep -Fq "include $inc;" "$conf"; then
  test "$(grep -Ec '^\s*root /opt/ttennis/frontend;' "$conf")" = 1
  sed -i "\|root /opt/ttennis/frontend;|a\    include $inc;" "$conf"
fi
nginx -t
systemctl reload nginx
url=https://ttennis.arena76.top
check() { curl -fsS --resolve ttennis.arena76.top:443:127.0.0.1 "$url$1"; }
for i in {1..10}; do
  if check /dev/health 2>/dev/null | grep -q '"ok":true'; then break; fi
  sleep .5
done
check /dev/health | grep '"ok":true'
check /dev/ | cmp - frontend/index.html
check /dev/game.js | cmp - frontend/game.js
check / | cmp - /opt/ttennis/frontend/index.html
trap - ERR
echo 'OK: stable / and development /dev/'
