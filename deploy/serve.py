#!/usr/bin/env python3
"""Quad OS's local web server on the Pi.

Plain static files, but every reply says "check with me before reusing this", so the
browser never mixes a stale cached module with freshly deployed ones.

It also switches the panel's backlight: POST /screen/off and POST /screen/on.

GET /rotation gives the quarter turn the panel's picture is set to (0, 90, 180 or 270), and
POST /rotation/<that> sets it: the compositor turns the picture, and the touches with it, so
nothing in the page has to know. It is kept in ~/.config/quad-os/rotation and put back at
each start by deploy/kiosk.sh (POST /rotation/apply).

POST /kiosk/quit closes the browser on the panel, leaving the Pi's desktop; the Quad OS icon
that deploy.sh puts on that desktop starts it again.

GET /boot-id gives the kernel's id for this boot, so the page can tell a reboot from a reload.

And it fetches for apps: GET /proxy/<name>/<path> is passed on to the service that
deploy/proxy.json lists under <name>, and to no other. A page served from here may not read
most other servers itself (they do not allow this origin), so apps that live on a network
service ask through this.
"""
import functools
import http.server
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PASS_UP = ("Accept", "X-Frame-Key")                 # request headers handed on to the service


def services():
    # Read each time, so a deploy that adds a service needs no restart to be seen.
    try:
        with open(os.path.join(HERE, "proxy.json")) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def backlight(on):
    # The Waveshare panel's backlight is GPIO 18, and low is on.
    try:
        subprocess.run(["pinctrl", "set", "18", "op", "dl" if on else "dh"], timeout=5)
    except (OSError, subprocess.SubprocessError):
        pass


ROTATION = os.path.expanduser("~/.config/quad-os/rotation")
TURNS = {"0": "normal", "90": "90", "180": "180", "270": "270"}


def rotation():
    try:
        with open(ROTATION) as f:
            turn = f.read().strip()
    except OSError:
        turn = "0"
    return turn if turn in TURNS else "0"


def turn_to(turn):
    # Ask the compositor (labwc, through wlr-randr) to turn the first output it lists.
    # True if it did.
    env = dict(os.environ)
    env.setdefault("XDG_RUNTIME_DIR", "/run/user/%d" % os.getuid())
    env.setdefault("WAYLAND_DISPLAY", "wayland-0")
    try:
        listed = subprocess.run(["wlr-randr"], env=env, capture_output=True, text=True, timeout=5).stdout
        names = [line.split()[0] for line in listed.splitlines() if line and not line[0].isspace()]
        if not names:
            return False
        done = subprocess.run(["wlr-randr", "--output", names[0], "--transform", TURNS[turn]], env=env, timeout=5)
        return done.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        if self.path == "/boot-id":
            return self.boot_id()
        if self.path == "/rotation":
            return self.say(rotation())
        if not self.path.startswith("/proxy/"):
            return super().do_GET()
        name, _, rest = self.path[len("/proxy/"):].partition("/")
        base = services().get(name)
        if not base:
            self.send_response(404)
            return self.end_headers()
        ask = urllib.request.Request(base.rstrip("/") + "/" + rest, headers={"User-Agent": "quad-os"})
        for key in PASS_UP:
            if self.headers.get(key):
                ask.add_header(key, self.headers[key])
        try:
            reply = urllib.request.urlopen(ask, timeout=40)   # some services hold a request open (a long poll)
        except urllib.error.HTTPError as err:
            reply = err                                       # the service's own refusal: hand it back as it is
        except (OSError, ValueError):
            self.send_response(502)
            return self.end_headers()
        try:
            with reply:
                body = reply.read()
                self.send_response(reply.status if hasattr(reply, "status") else reply.code)
                if reply.headers.get("Content-Type"):
                    self.send_header("Content-Type", reply.headers["Content-Type"])
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
        except OSError:
            pass   # the app went away (closed) while the service was still answering

    def say(self, text, status=200):
        body = text.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def boot_id(self):
        # The kernel's id for this boot: new at every start of the Pi, the same until the next.
        # The page compares it with the one it last saw, to start the apps afresh after a reboot.
        try:
            with open("/proc/sys/kernel/random/boot_id") as f:
                body = f.read().strip().encode()
        except OSError:
            self.send_response(404)   # not a Linux machine: nothing to tell boots apart by
            return self.end_headers()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path.startswith("/rotation/"):
            turn = self.path[len("/rotation/"):]
            if turn == "apply":
                turn = rotation()
            if turn not in TURNS:
                return self.say("", 404)
            if not turn_to(turn):
                return self.say(rotation(), 502)   # the picture was not turned: say what it still is
            try:
                os.makedirs(os.path.dirname(ROTATION), exist_ok=True)
                with open(ROTATION, "w") as f:
                    f.write(turn)
            except OSError:
                pass
            return self.say(turn)
        if self.path == "/kiosk/quit":
            self.say("")
            # the browser itself (the oldest chromium process), asked to quit: after the reply has gone
            subprocess.Popen(["sh", "-c", "sleep 0.3; pkill -o -x chromium"])
            return
        if self.path in ("/screen/on", "/screen/off"):
            backlight(self.path == "/screen/on")
            self.send_response(204)
        else:
            self.send_response(404)
        self.end_headers()

    def log_message(self, *args):
        pass


backlight(True)
root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..")
http.server.ThreadingHTTPServer(
    ("127.0.0.1", 8720), functools.partial(Handler, directory=os.path.abspath(root))
).serve_forever()
