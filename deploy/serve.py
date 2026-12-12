#!/usr/bin/env python3
"""Quad OS's local web server on the Pi.

Plain static files, but every reply says "check with me before reusing this", so the
browser never mixes a stale cached module with freshly deployed ones.
"""
import functools
import http.server
import os
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..")
http.server.ThreadingHTTPServer(
    ("127.0.0.1", 8720), functools.partial(Handler, directory=os.path.abspath(root))
).serve_forever()
