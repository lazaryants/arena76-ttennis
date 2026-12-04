#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
test -f site && test -f frontend/index.html || exit 1
base=/opt/ttennis
unit=/etc/systemd/system/ttennis-stable.service
inc=/etc/nginx/snippets/ttennis-stable.conf
if [[ -L "$base/frontend" ]]; then unlink "$base/frontend"; fi
if [[ ! -e "$base/frontend" ]]; then cp -a frontend "$base/frontend"; fi
cp -a site /etc/nginx/sites-available/ttennis
systemctl disable --now ttennis-stable 2>/dev/null || true
for f in "$inc" "$unit" "$base/stable"; do
  if [[ -L "$f" || -f "$f" ]]; then unlink "$f"; fi
  name=$(basename "$f")
  if [[ -e "$name" || -L "$name" ]]; then cp -a "$name" "$f"; fi
done
systemctl daemon-reload
if [[ -f enabled ]]; then systemctl enable ttennis-stable; fi
if [[ -f running ]]; then systemctl start ttennis-stable; fi
nginx -t
systemctl reload nginx
echo 'Previous stable site restored'
