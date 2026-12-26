"""Serve site/ on this computer only: python tools/serve.py [port]

Python's own `http.server` command refuses connections when a page asks for many files
at once (its queue holds 5), which can leave scripts or audio clips missing.
"""
import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"


class Server(ThreadingHTTPServer):
    request_queue_size = 128


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # always check for a newer file
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with Server(("127.0.0.1", port), functools.partial(Handler, directory=str(SITE))) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
