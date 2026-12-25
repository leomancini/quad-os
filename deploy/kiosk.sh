#!/bin/sh
# Show Quad OS full-screen on the panel. Started at login by ~/.config/autostart/quad-os.desktop.
URL="http://127.0.0.1:8720/?kiosk=1"

# Wait (up to ~30 s) for the local web server before opening the browser.
i=0
while [ $i -lt 60 ] && ! curl -s -o /dev/null "$URL"; do
  i=$((i + 1))
  sleep 0.5
done

# Turn the picture the way it was last set in Settings (the compositor forgets at a restart).
curl -s -o /dev/null -X POST "http://127.0.0.1:8720/rotation/apply"

# Hide the mouse cursor (touch-only device). This presses the key bound to
# WarpCursor + HideCursor in ~/.config/labwc/rc.xml; the cursor comes back if a
# mouse is moved. Repeated once the browser window is up.
(for wait in 2 10; do sleep $wait; wtype -M logo -M alt -k h -m alt -m logo; done) >/dev/null 2>&1 &

exec /usr/bin/chromium --kiosk --ozone-platform=wayland \
  --disable-pinch --overscroll-history-navigation=0 \
  --autoplay-policy=no-user-gesture-required \
  --noerrdialogs --disable-infobars --no-first-run \
  --hide-crash-restore-bubble --password-store=basic \
  $QUAD_CHROMIUM_FLAGS "$URL"
