#!/usr/bin/env python3
"""Quad OS's local web server on the Pi.

Plain static files, but every reply says "check with me before reusing this", so the
browser never mixes a stale cached module with freshly deployed ones.

It also switches the panel's backlight: POST /screen/off and POST /screen/on.
"""
import functools
import http.server
import os
import subprocess
import sys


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
