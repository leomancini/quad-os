#!/bin/sh
# Copy Quad OS to the Pi, keep its local web server running, and start it at login.
# Usage: deploy/deploy.sh [user@host]
# The host can also come from $QUAD_HOST or an untracked deploy/.host file.
set -e
cd "$(dirname "$0")/.."
HOST="${1:-${QUAD_HOST:-$(cat deploy/.host 2>/dev/null || true)}}"
if [ -z "$HOST" ]; then
  echo "usage: deploy/deploy.sh user@host   (or set QUAD_HOST, or put it in deploy/.host)" >&2
  exit 1
fi

rsync -az --delete --exclude .git --exclude .DS_Store --exclude deploy/.host ./ "$HOST:quad-os/"
ssh "$HOST" '
  mkdir -p ~/.config/systemd/user
  cp ~/quad-os/deploy/quados.service ~/.config/systemd/user/quados.service
  systemctl --user daemon-reload
  systemctl --user enable --now quados.service
  systemctl --user restart quados.service
  mkdir -p ~/.config/autostart
  cp ~/quad-os/deploy/quad-os.desktop ~/.config/autostart/quad-os.desktop
'
echo "Deployed to $HOST — served on the Pi at http://127.0.0.1:8720"
