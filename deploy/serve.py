#!/usr/bin/env python3
"""Quad OS's local web server on the Pi.

Plain static files, but every reply says "check with me before reusing this", so the
browser never mixes a stale cached module with freshly deployed ones.

It also switches the panel's backlight: POST /screen/off and POST /screen/on.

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


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        if self.path == "/boot-id":
            return self.boot_id()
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
