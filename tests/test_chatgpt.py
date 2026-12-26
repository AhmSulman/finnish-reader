"""Runs the sign-in and chat against a pretend OpenAI on this computer."""
import functools, http.client, json, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, parse_qsl, urlsplit
import base64, hashlib
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
from chatgpt import ChatGPT
from serve import Handler, Server, SITE

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PLAN = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, data, status=200, kind="application/json"):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status); self.send_header("Content-Type", kind); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        s = self.server
        if self.path.endswith("jwks.json"):
            return self.out({"keys": [{**json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())), "kid": "k", "use": "sig", "alg": "RS256"}]})
        s.seen.append(("models", self.headers["Authorization"]))
        self.out({"models": [{"slug": "a", "display_name": "Model A", "visibility": "list"}, {"slug": "b", "visibility": "hide"}]})
    def do_POST(self):
        s, raw = self.server, self.rfile.read(int(self.headers["Content-Length"]))
        if self.path == "/v1/responses":
            s.seen.append(("chat", self.headers["Authorization"], json.loads(raw)))
            if s.chat_error: return self.out({"error": {"code": s.chat_error}}, 403)
            return self.out(b"".join(b"data: " + json.dumps(e).encode() + b"\n\n" for e in s.events), kind="text/event-stream")
        form = dict(parse_qsl(raw.decode())); s.seen.append((self.path, form))
        if self.path.endswith("revoke"): return self.out(b"", s.revoke_status)
        if form["grant_type"] == "refresh_token":
            if s.refresh_error: return self.out({"error": s.refresh_error}, 400)
            return self.out({"access_token": "at2", "refresh_token": "rt2", "expires_in": 3600})
        claims = {"iss": s.issuer, "aud": "oaiapp_1", "sub": "u1", "email": "a@example.com", "name": "Aino", "nonce": s.nonce, "iat": time.time(), "exp": time.time() + 600, **s.claims}
        self.out({"access_token": "at1", "refresh_token": "rt1", "expires_in": 3600, "scope": s.scope,
                  "id_token": jwt.encode(claims, s.key, "RS256", headers={"kid": "k"})})


def run(server):
    threading.Thread(target=server.serve_forever, kwargs={"poll_interval": .02}, daemon=True).start()
    return server


class SignIn(unittest.TestCase):
    def setUp(self):
        f = self.fake = run(ThreadingHTTPServer(("127.0.0.1", 0), Fake))
        f.issuer = f"http://127.0.0.1:{f.server_address[1]}"
        f.seen, f.claims, f.scope, f.key, f.nonce = [], {}, PLAN, KEY, ""
        f.chat_error = f.refresh_error = None; f.revoke_status = 200
        f.events = [{"type": "response.output_text.delta", "delta": "Hyvää "}, {"type": "response.output_text.delta", "delta": "päivää"}, {"type": "response.completed"}]
        self.dir = tempfile.TemporaryDirectory(); self.store = Path(self.dir.name) / "x" / "c.json"
        self.gpt = ChatGPT(self.store, f.issuer, f.issuer + "/v1")
        self.app = run(Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(SITE)), self.gpt))
        self.port = self.app.server_address[1]; self.origin = f"http://localhost:{self.port}"

    def tearDown(self):
        for s in (self.app, self.fake): s.shutdown(); s.server_close()
        self.dir.cleanup()

    def call(self, method, path, body=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        h = {"Host": f"localhost:{self.port}", **({"Origin": self.origin, "Content-Type": "application/json"} if method == "POST" else {}), **headers}
        c.request(method, path, None if body is None else json.dumps(body), h)
        r = c.getresponse(); text = r.read().decode(); c.close()
        return r.status, text, r.getheader("Location")

    def start(self, **body):
        url = json.loads(self.call("POST", "/api/chatgpt/login", body)[1])["url"]
        q = {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}
        self.fake.nonce = q["nonce"]
        return q

    def login(self, extra="&client_id=oaiapp_1", **body):
        q = self.start(**body)
        return q, self.call("GET", f"/auth/callback?code=c&state={q['state']}{extra}")[2]

    def chat(self, **over):
        s, text, _ = self.call("POST", "/api/chatgpt/chat", {"model": "a", "messages": [{"role": "user", "content": "Hei"}], **over})
        return s, [json.loads(x) for x in text.splitlines()]

    def test_sign_in_then_chat(self):
        q, back = self.login()
        self.assertEqual(back, self.origin + "/?chatgpt=ok")
        self.assertEqual((q["client_id"], q["agent_name_hint"], q["scope"], q["code_challenge_method"]), ("dynamic_agent_client", "Lukija", PLAN, "S256"))
        self.assertEqual(q["redirect_uri"], f"http://127.0.0.1:{self.port}/auth/callback")
        form = next(x[1] for x in self.fake.seen if x[0].endswith("token"))
        self.assertEqual(base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).rstrip(b"=").decode(), q["code_challenge"])
        self.assertEqual((form["client_id"], form["redirect_uri"]), ("oaiapp_1", q["redirect_uri"]))
        status = self.call("GET", "/api/chatgpt/status")[1]
        self.assertEqual(json.loads(status), {"signedIn": True, "plan": True, "email": "a@example.com", "name": "Aino"})
        self.assertEqual(json.loads(self.call("GET", "/api/chatgpt/models")[1]), {"models": [{"id": "a", "name": "Model A"}]})
        self.assertEqual(self.chat(), (200, [{"text": "Hyvää "}, {"text": "päivää"}, {"done": True}]))
        _, bearer, sent = self.fake.seen[-1]
        self.assertEqual((bearer, sent["store"], sent["stream"]), ("Bearer at1", False, True))
        self.assertEqual(set(sent), {"model", "instructions", "input", "store", "stream"})
        saved = json.loads(self.store.read_text())
        self.assertEqual((saved["email"], saved["name"], saved["access_token"], saved["refresh_token"]), ("a@example.com", "Aino", "at1", "rt1"))
        self.assertFalse(self.store.resolve().is_relative_to(SITE.parent))
        self.assertEqual(ChatGPT(self.store, self.fake.issuer).status()["signedIn"], True)  # survives a restart

    def test_rejects_forged_sign_ins(self):
        for claims, key in (({"nonce": "x"}, KEY), ({"aud": "other"}, KEY), ({"iss": "https://evil"}, KEY), ({"exp": 1}, KEY), ({}, OTHER)):
            self.fake.claims, self.fake.key = claims, key
            self.assertTrue(self.login()[1].endswith("=failed"), claims)
            self.assertFalse(self.gpt.status()["signedIn"])
        self.assertTrue(self.call("GET", "/auth/callback?code=c&state=guess&client_id=oaiapp_1")[2].endswith("=failed"))

    def test_code_works_once_and_decline_is_kept_apart(self):
        q, _ = self.login()
        self.assertTrue(self.call("GET", f"/auth/callback?code=c&state={q['state']}")[2].endswith("=failed"))
        q = self.start()
        self.assertTrue(self.call("GET", f"/auth/callback?error=access_denied&state={q['state']}")[2].endswith("=denied"))
        self.assertTrue(self.gpt.status()["signedIn"])

    def test_plan_use_can_be_declined(self):
        self.fake.scope = "openid profile email"
        self.login()
        self.assertEqual(self.gpt.status()["plan"], False)
        self.assertEqual((self.chat()[0], self.chat()[1][0]["error"]), (403, "no_plan"))
        self.assertEqual(self.start()["prompt"], "consent")

    def test_returning_user_and_other_account(self):
        self.login(); q, back = self.login("")
        self.assertEqual((q["client_id"], q["login_hint"], "agent_name_hint" in q, back[-2:]), ("oaiapp_1", "a@example.com", False, "ok"))
        self.fake.claims = {"sub": "u2"}
        self.assertTrue(self.login("")[1].endswith("=failed"))
        self.assertEqual(self.gpt.data["sub"], "u1")
        q, back = self.login(newAccount=True)
        self.assertEqual((q["client_id"], self.gpt.data["sub"]), ("dynamic_agent_client", "u2"))

    def test_refresh(self):
        self.login(); self.gpt.data["expires_at"] = 0
        self.chat()
        self.assertEqual((self.fake.seen[-1][1], self.gpt.data["refresh_token"], self.gpt.status()["plan"]), ("Bearer at2", "rt2", True))
        self.gpt.data["expires_at"] = 0; self.fake.refresh_error = "server_error"
        self.chat(); self.assertTrue(self.gpt.status()["signedIn"])  # a passing fault keeps the sign-in
        self.fake.refresh_error = "invalid_grant"
        self.assertEqual(self.chat()[1][0]["error"], "signed_out")
        self.assertFalse(self.gpt.status()["signedIn"])

    def test_sign_out(self):
        self.login()
        self.assertEqual(json.loads(self.call("POST", "/api/chatgpt/logout", {})[1]), {"revoked": True})
        self.assertEqual(self.fake.seen[-1][1]["token"], "rt1")
        saved = self.store.read_text()
        self.assertNotIn("at1", saved); self.assertNotIn("rt1", saved); self.assertIn("oaiapp_1", saved)

    def test_chat_errors(self):
        self.login(); self.fake.events = self.fake.events[:1]
        self.assertEqual(self.chat()[1][-1]["error"], "interrupted")
        self.fake.events.append({"type": "response.failed", "response": {"error": {"code": "subscription_sharing_usage_limit_exceeded"}}})
        self.assertIn("limit", self.chat()[1][-1]["message"])
        self.fake.chat_error = "subscription_sharing_user_not_eligible"
        self.assertEqual(self.chat()[0], 403)
        self.assertEqual(self.chat(messages=[{"role": "system", "content": "x"}])[0], 400)

    def test_other_sites_are_kept_out(self):
        self.login()
        for h in ({"Origin": "https://evil.example"}, {"Host": "evil.example"}, {"Origin": "null"}, {"Sec-Fetch-Site": "cross-site"}):
            self.assertEqual(self.call("POST", "/api/chatgpt/logout", {}, **h)[0], 403, h)
        self.assertEqual(self.call("POST", "/api/chatgpt/logout", {}, **{"Content-Type": "text/plain"})[0], 400)
        self.assertEqual(self.call("GET", "/api/chatgpt/status", Host="evil.example")[0], 403)
        self.assertEqual(self.call("GET", "/index.html")[0], 200)


class Quiet(Handler):
    def log_message(self, *a): pass


if __name__ == "__main__":
    unittest.main()
