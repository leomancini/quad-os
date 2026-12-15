#!/usr/bin/env python3
"""Turn the sketches in apps/render/sketches into looping videos in apps/render/videos.

The Render app does not draw sketches itself: it plays these videos. Run this on a
computer (not the Pi) after adding or changing a sketch, then deploy.

    apps/render/tools/make-videos.py                 every sketch
    apps/render/tools/make-videos.py cells bubbles   only these
    apps/render/tools/make-videos.py --fps 60        smoother, twice the size

It needs ffmpeg and Chrome (or Chromium; set $CHROME to its path if it is not found).
Chrome is run without a window to draw each frame with the engine in ../engine.js
(tools/capture.html); the frames come back here and are piped into ffmpeg.
"""
import argparse
import functools
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
ROOT = os.path.dirname(os.path.dirname(APP))
SKETCHES = os.path.join(APP, "sketches")
VIDEOS = os.path.join(APP, "videos")
SUFFIX = ".nodemachine.json"


def find_chrome():
    places = [
        os.environ.get("CHROME"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
    ]
    return next((p for p in places if p and os.path.exists(p)), None)


class Job:
    """The video being encoded, if any, and whether the page has finished."""

    def __init__(self):
        self.ffmpeg = None
        self.path = None
        self.part = None
        self.made = []
        self.done = threading.Event()

    def begin(self, name, fps, w, h):
        self.abort()
        self.path = os.path.join(VIDEOS, name)
        self.part = self.path + ".part"
        self.ffmpeg = subprocess.Popen(
            ["ffmpeg", "-loglevel", "error", "-y",
             "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
             "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "21",
             # Busy pictures are held to a rate the Pi can decode without dropping frames.
             "-maxrate", "8M", "-bufsize", "16M",
             # Plain H.264 that any browser's decoder takes, tagged so colours are not guessed at.
             "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-pix_fmt", "yuv420p",
             "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
             "-movflags", "+faststart", "-f", "mp4", self.part],
            stdin=subprocess.PIPE)

    def frame(self, data):
        self.ffmpeg.stdin.write(data)

    def end(self):
        self.ffmpeg.stdin.close()
        ok = self.ffmpeg.wait() == 0
        self.ffmpeg = None
        if ok:
            os.replace(self.part, self.path)
            self.made.append(os.path.basename(self.path))
            print(f"  wrote {os.path.relpath(self.path, ROOT)} ({os.path.getsize(self.path) / 1e6:.1f} MB)", flush=True)
        else:
            self.abort()
        return ok

    def abort(self):
        if self.ffmpeg:
            self.ffmpeg.kill()
            self.ffmpeg.wait()
            self.ffmpeg = None
        if self.part and os.path.exists(self.part):
            os.remove(self.part)


class Handler(http.server.SimpleHTTPRequestHandler):
    job = None

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        status = 204
        try:
            if url.path == "/begin":
                q = urllib.parse.parse_qs(url.query)
                name = os.path.basename(q["file"][0])
                self.job.begin(name, int(q["fps"][0]), int(q["w"][0]), int(q["h"][0]))
            elif url.path == "/frame":
                self.job.frame(body)
            elif url.path == "/end":
                status = 204 if self.job.end() else 500
            elif url.path == "/abort":
                self.job.abort()
            elif url.path == "/log":
                print(body.decode("utf-8", "replace"), flush=True)
            elif url.path == "/done":
                self.job.done.set()
            else:
                status = 404
        except Exception as err:   # the page is told, and carries on with the next sketch
            print(f"  error: {err}", file=sys.stderr, flush=True)
            status = 500
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def write_index():
    """List the videos there are, in the order of the sketches, with their names and notes."""
    with open(os.path.join(SKETCHES, "index.json")) as f:
        files = json.load(f)
    entries = []
    for file in files:
        stem = file[:-len(SUFFIX)] if file.endswith(SUFFIX) else os.path.splitext(file)[0]
        if not os.path.exists(os.path.join(VIDEOS, stem + ".mp4")):
            continue
        with open(os.path.join(SKETCHES, file)) as f:
            settings = json.load(f).get("settings") or {}
        entries.append({"file": stem + ".mp4", "name": settings.get("name") or stem, "note": settings.get("note") or ""})
    with open(os.path.join(VIDEOS, "index.json"), "w") as f:
        json.dump(entries, f, indent=2)
        f.write("\n")
    return entries


def main():
    ap = argparse.ArgumentParser(description="Turn Render's sketches into looping videos.")
    ap.add_argument("sketches", nargs="*", help="names of sketches to make (default: all)")
    ap.add_argument("--fps", type=int, default=30, choices=[15, 20, 30, 60])
    ap.add_argument("--size", type=int, default=720, help="pixels square (default 720, the panel)")
    ap.add_argument("--fade", type=float, default=1.5, help="seconds of cross-fade where a simulation loops")
    args = ap.parse_args()

    chrome = find_chrome()
    if not chrome:
        sys.exit("Chrome was not found: set $CHROME to its path.")
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg was not found.")
    os.makedirs(VIDEOS, exist_ok=True)

    job = Handler.job = Job()
    server = http.server.HTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    query = {"fps": args.fps, "size": args.size, "fade": args.fade}
    if args.sketches:
        query["only"] = ",".join(args.sketches)
    url = f"http://127.0.0.1:{server.server_port}/apps/render/tools/capture.html?{urllib.parse.urlencode(query)}"

    profile = tempfile.mkdtemp(prefix="render-videos-")
    flags = [chrome, "--headless=new", "--no-first-run", "--no-default-browser-check", "--mute-audio",
             f"--user-data-dir={profile}", "--ignore-gpu-blocklist", "--enable-gpu"]
    if sys.platform == "darwin":
        flags.append("--use-angle=metal")
    browser = subprocess.Popen(flags + [url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        while not job.done.wait(1):
            if browser.poll() is not None:
                print("Chrome stopped before the videos were finished.", file=sys.stderr)
                break
    except KeyboardInterrupt:
        print("stopped")
    finally:
        job.abort()
        browser.terminate()
        try:
            browser.wait(10)
        except subprocess.TimeoutExpired:
            browser.kill()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)

    entries = write_index()
    print(f"{len(job.made)} made this time; {len(entries)} videos listed in apps/render/videos/index.json")
    return 0 if job.done.is_set() else 1


if __name__ == "__main__":
    sys.exit(main())
