"""Runs the free assistant against a pretend LM Studio."""
import contextlib, functools, hashlib, http.client, io, json, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
from chatgpt import ChatGPT
from localai import MODEL, LocalAI, LocalError
from get_assistant import model
from serve import Handler, Server, SITE


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, body):
        self.send_response(200); self.end_headers(); self.wfile.write(body)
    def do_GET(self): self.out(json.dumps({"data": [{"id": i} for i in self.server.loaded]}).encode())
    def do_POST(self):
        self.server.sent = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.out(self.server.answer)


class Quiet(Handler):
    def log_message(self, *a): pass


def run(s):
    threading.Thread(target=s.serve_forever, kwargs={"poll_interval": .02}, daemon=True).start(); return s
def chunk(t): return b"data: " + json.dumps({"choices": [{"delta": {"content": t}}]}).encode() + b"\n\n"


class Local(unittest.TestCase):
    def setUp(self):
        self.fake = run(ThreadingHTTPServer(("127.0.0.1", 0), Fake)); self.fake.loaded = [MODEL]
        self.fake.answer = chunk("Hyvää ") + chunk("päivää") + b"data: [DONE]\n\n"
        self.dir = tempfile.TemporaryDirectory(); d = Path(self.dir.name)
        self.ai = LocalAI(f"http://127.0.0.1:{self.fake.server_address[1]}/v1", d / "lms.exe", d / "models")
        self.app = run(Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(SITE)), ChatGPT(d / "c.json"), self.ai))
        self.port = self.app.server_address[1]
    def tearDown(self):
        for s in (self.app, self.fake): s.shutdown(); s.server_close()
        self.dir.cleanup()
    def call(self, method, path, body=None, origin=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10); here = f"http://localhost:{self.port}"
        c.request(method, "/api/local/" + path, None if body is None else json.dumps(body),
                  {"Host": here[7:], **({"Origin": origin or here, "Content-Type": "application/json"} if method == "POST" else {})})
        r = c.getresponse(); t = r.read().decode(); c.close(); return r.status, [json.loads(x) for x in t.splitlines()]
    def ask(self, *texts): return self.call("POST", "chat", {"messages": [{"role": "user", "content": t} for t in texts]})

    def test_chat(self):
        self.assertEqual(self.call("GET", "status"), (200, [{"installed": True, "ready": True}]))
        self.assertEqual(self.ask("Hei"), (200, [{"text": "Hyvää "}, {"text": "päivää"}, {"done": True}]))
        self.assertEqual([m["role"] for m in self.fake.sent["messages"]], ["system", "user"])
    def test_cut_off(self):
        self.fake.answer = chunk("Hy"); self.assertEqual(self.ask("Hei")[1][-1]["error"], "interrupted")
    def test_other_sites_are_kept_out(self):
        self.assertEqual(self.call("POST", "chat", {"messages": [{"role": "user", "content": "x"}]}, "https://evil.example")[0], 403)
    def test_long_chats_keep_the_newest(self):
        kept = LocalAI.fit([{"role": "user" if i % 2 == 0 else "assistant", "content": str(i) + "x" * 1500} for i in range(21)])
        self.assertTrue(kept[-1]["content"].startswith("20")); self.assertEqual(kept[0]["role"], "user"); self.assertLess(len(kept), 7)
    def test_start(self):
        self.fake.loaded = []
        self.assertEqual(self.call("GET", "status")[1], [{"installed": False, "ready": False}])
        self.assertEqual(self.call("POST", "start", {})[1][0]["error"], "not_installed")
        self.ai.lms.write_text(""); (self.ai.models / "a").mkdir(parents=True); (self.ai.models / "a" / "Llama-Poro-2-8B-Instruct.Q4_K_M.gguf").write_text("")
        calls = []
        def lms(*a, **k):
            calls.append(a)
            if a[0] == "load" and self.works: self.fake.loaded = [MODEL]
            return SimpleNamespace(stdout=json.dumps([{"modelKey": "other", "path": "o"}, {"modelKey": "llama-poro-2-8b-instruct", "path": "p"}]))
        self.ai.lms_run = lms
        self.works = False; self.assertEqual(self.call("POST", "start", {})[1][0]["error"], "start_failed")
        self.works = True; self.assertEqual(self.call("POST", "start", {}), (200, [{"installed": True, "ready": True}]))
        self.assertEqual([c[0] for c in calls[-3:]], ["server", "ls", "load"]); self.assertEqual(calls[-1][1], "llama-poro-2-8b-instruct")

    def test_download_carries_on_and_checks_the_file(self):
        data = bytes(range(256)) * 9000
        class Files(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def do_GET(self):
                start = int(self.headers["Range"][6:-1]); starts.append(start)
                self.send_response(206); self.end_headers(); self.wfile.write(data[start:start + 1500000])  # stops early
        starts, files = [], run(ThreadingHTTPServer(("127.0.0.1", 0), Files))
        url, target = f"http://127.0.0.1:{files.server_address[1]}/m", Path(self.dir.name) / "m" / "p.gguf"
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(SystemExit): model(url, target, len(data), "wrong")
            self.assertFalse(target.exists()); starts.clear()
            model(url, target, len(data), hashlib.sha256(data).hexdigest())
        self.assertEqual((target.read_bytes() == data, len(starts)), (True, 2))
        files.shutdown(); files.server_close()


if __name__ == "__main__":
    unittest.main()
