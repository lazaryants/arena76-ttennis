#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
base=/opt/ttennis
cd "$base/dev"
test "$(id -u)" = 0
exec 9>/run/lock/ttennis-stable.lock
flock -n 9
ref=$(git rev-parse --verify 'refs/remotes/origin/main^{commit}')
test "$ref" = "${1:?Pass origin/main SHA}"
site=/etc/nginx/sites-available/ttennis
inc=/etc/nginx/snippets/ttennis-stable.conf
unit=/etc/systemd/system/ttennis-stable.service
nginx -t
test "$(grep -Ec '^\s*root /opt/ttennis/frontend;' "$site")" = 1
test -f "$base/frontend/index.html"
if [[ -e "$base/stable" && ! -L "$base/stable" ]]; then echo 'Existing stable directory, stopping'; exit 1; fi
if ! systemctl is-active --quiet ttennis-stable && [[ -n $(ss -H -ltn 'sport = :8011') ]]; then
  echo 'Port 8011 is busy'; exit 1
fi
install -d -m 755 "$base/releases"
release=$(mktemp -d "$base/releases/${ref:0:10}.XXXXXXXX")
chmod 755 "$release"
git archive "$ref" | tar -x -C "$release"
cd "$release"
install -m 755 "$base/runtime/node" node
npm ci --ignore-scripts --no-audit --no-fund
./node --test tests/*.test.mjs
backup=$(mktemp -d "$base/backups/stable.XXXXXXXX")
echo "Backup: $backup"
cp -a "$site" "$backup/site"
for f in "$inc" "$unit" "$base/stable"; do
  if [[ -e "$f" || -L "$f" ]]; then cp -a "$f" "$backup/"; fi
done
cp -a "$base/frontend" "$backup/frontend"
if systemctl is-active --quiet ttennis-stable; then touch "$backup/running"; fi
if systemctl is-enabled --quiet ttennis-stable 2>/dev/null; then touch "$backup/enabled"; fi
install -m 700 deploy/rollback-stable.sh "$backup/rollback.sh"
echo "Rollback: bash $backup/rollback.sh"
on_error() {
  local rc=$? line=$1
  trap - ERR
  echo "Install failed at line $line, status $rc" >&2
  systemctl status ttennis-stable --no-pager -l || true
  journalctl -u ttennis-stable -n 25 --no-pager || true
  bash "$backup/rollback.sh"
  exit "$rc"
}
trap 'on_error "$LINENO"' ERR
ln -s "$release" "$release/next"
mv -Tf "$release/next" "$base/stable"
install -m 644 deploy/ttennis-stable.service "$unit"
systemctl daemon-reload
systemctl enable ttennis-stable
systemctl restart ttennis-stable
for i in {1..30}; do
  if curl -fsS --max-time 2 http://127.0.0.1:8011/health 2>/dev/null | grep -q '"mode":"stable"'; then break; fi
  sleep .25
done
curl -fsS --max-time 3 http://127.0.0.1:8011/health | grep '"mode":"stable"'
install -m 644 deploy/stable.nginx "$inc"
if ! grep -Fq "include $inc;" "$site"; then
  sed -i "\|root /opt/ttennis/frontend;|a\    include $inc;" "$site"
fi
nginx -t
systemctl reload nginx
check() { curl -fsS --max-time 6 --resolve ttennis.arena76.top:443:127.0.0.1 "https://ttennis.arena76.top$1"; }
for i in {1..20}; do
  if check /health 2>/dev/null | grep -q '"mode":"stable"'; then break; fi
  sleep .25
done
check /health | grep '"mode":"stable"'
check /dev/health | grep '"mode":"dev"'
./node deploy/check-stable.mjs
ln -s "$release/frontend" "$release/next"
if [[ ! -L "$base/frontend" ]]; then mv -T "$base/frontend" "$backup/previous"; fi
mv -Tf "$release/next" "$base/frontend"
check / | cmp - frontend/index.html
for f in game.js style.css lobby.js shared/serve.mjs shared/court.mjs shared/touchpad.mjs shared/swing.mjs; do check "/$f" | cmp - "frontend/$f"; done
curl -fsSI --max-time 6 --resolve ttennis.arena76.top:443:127.0.0.1 https://ttennis.arena76.top/shared/touchpad.mjs | grep -i '^content-type: .*javascript'
trap - ERR
echo "OK: stable $ref and /dev/ are live. Rollback: bash $backup/rollback.sh"
