"""Serve site/ on this computer only: python tools/serve.py [port]

Python's own `http.server` command refuses connections when a page asks for many files
at once (its queue holds 5), which can leave scripts or audio clips missing.
Also answers the assistant: /api/local/* (localai.py), /api/chatgpt/* and /auth/callback (chatgpt.py).
"""
import functools
import json
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from chatgpt import ChatGPT, ChatGPTError
from localai import LocalAI

SITE = Path(__file__).resolve().parent.parent / "site"


class Server(ThreadingHTTPServer):
    request_queue_size = 128

    def __init__(self, address, handler, chatgpt=None, local=None):
        super().__init__(address, handler)
        self.chatgpt = chatgpt or ChatGPT()
        self.local = local or LocalAI()


def clean_messages(value):
    if not isinstance(value, list) or not 1 <= len(value) <= 60:
        raise ValueError
    for m in value:
        if m["role"] not in ("user", "assistant") or not isinstance(m["content"], str) or not 0 < len(m["content"]) <= 20000:
            raise ValueError
    return [{"role": m["role"], "content": m["content"]} for m in value]


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # always check for a newer file
        super().end_headers()

    def log_message(self, format, *args):
        if "/auth/callback" not in str(args):  # that address holds a one-time sign-in code
            super().log_message(format, *args)

    def reply(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def from_our_page(self, writing):
        """Other websites must not be able to use the signed-in account through this server."""
        port = self.server.server_address[1]
        hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}
        origin = self.headers.get("Origin")
        if self.headers.get("Host") not in hosts or self.headers.get("Sec-Fetch-Site") == "cross-site":
            return False
        if origin is None:
            return not writing
        return origin in {"http://" + h for h in hosts}

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/auth/callback":
            back, result = self.server.chatgpt.finish_login(dict(parse_qsl(url.query)))
            self.send_response(303)
            self.send_header("Location", (back or "") + "/?chatgpt=" + result)
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Length", "0")
            self.end_headers()
        elif url.path.startswith("/api/"):
            self.api(url.path, None)
        else:
            super().do_GET()

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 <= size <= 1_000_000 or self.headers.get("Content-Type") != "application/json":
                raise ValueError
            body = json.loads(self.rfile.read(size) or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.reply({"error": "bad_request"}, 400)
        self.api(urlsplit(self.path).path, body)

    def api(self, path, body):
        gpt, local, action = self.server.chatgpt, self.server.local, (self.command, path.removeprefix("/api/chatgpt/"))
        if not self.from_our_page(body is not None):
            return self.reply({"error": "forbidden"}, 403)
        try:
            if action == ("GET", "/api/local/status"):
                self.reply(local.status())
            elif action == ("POST", "/api/local/start"):
                local.start()
                self.reply(local.status())
            elif action == ("POST", "/api/local/chat"):
                self.stream(local.chat(clean_messages(body.get("messages"))))
            elif action == ("GET", "status"):
                self.reply(gpt.status())
            elif action == ("GET", "models"):
                self.reply({"models": gpt.models()})
            elif action == ("POST", "login"):
                callback = f"http://127.0.0.1:{self.server.server_address[1]}/auth/callback"
                self.reply({"url": gpt.login_url(callback, self.headers["Origin"], body.get("newAccount") is True)})
            elif action == ("POST", "logout"):
                self.reply({"revoked": gpt.sign_out()})
            elif action == ("POST", "chat"):
                if not isinstance(body.get("model"), str):
                    raise ValueError
                self.stream(gpt.chat(body["model"], clean_messages(body.get("messages"))))
            else:
                self.reply({"error": "not_found"}, 404)
        except ChatGPTError as e:
            self.reply({"error": e.code, "message": e.message}, e.status)
        except (ValueError, KeyError, TypeError):
            self.reply({"error": "bad_request", "message": "That request wasn't understood."}, 400)

    def stream(self, pieces):
        """One JSON object per line: {"text"}..., then {"done"} or {"error", "message"}."""
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson")
        self.end_headers()
        def send(data):
            self.wfile.write(json.dumps(data).encode() + b"\n")
            self.wfile.flush()
        try:
            try:
                for text in pieces:
                    send({"text": text})
                send({"done": True})
            except ChatGPTError as e:
                send({"error": e.code, "message": e.message})
        except OSError:
            pass  # the page pressed Stop or was closed
        finally:
            pieces.close()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with Server(("127.0.0.1", port), functools.partial(Handler, directory=str(SITE))) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
