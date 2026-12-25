#!/bin/sh
# Copy Quad OS to the Pi, keep its local web server running, start it at login, and restart
# the browser on the panel if it is up.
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
  # If the panel is showing Quad OS, start its browser again so it runs the new code.
  if pgrep -x chromium >/dev/null; then
    export XDG_RUNTIME_DIR=/run/user/$(id -u) WAYLAND_DISPLAY=wayland-0
    # Ask the browser itself (the oldest chromium process) to quit and give it a moment, so it
    # writes out what the apps have stored; only then stop whatever is left.
    pkill -o -x chromium
    i=0
    while [ $i -lt 10 ] && pgrep -x chromium >/dev/null; do i=$((i + 1)); sleep 0.5; done
    pkill -x chromium || true
    sleep 1
    setsid nohup sh ~/quad-os/deploy/kiosk.sh >/tmp/kiosk.log 2>&1 </dev/null &
  fi
'
echo "Deployed to $HOST — served on the Pi at http://127.0.0.1:8720"
