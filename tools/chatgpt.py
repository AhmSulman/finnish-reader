"""Sign in with ChatGPT for the copy of Lukija that runs on this computer.

OAuth authorization code flow with PKCE and OpenID Connect, as described in
https://developers.openai.com/siwc/token-sharing-open-source/sign-in
There is no API key or client secret. Tokens stay in a file in the user's own
profile and are never sent to the page.
"""
import base64
import hashlib
import json
import os
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

import jwt

ISSUER = "https://auth.openai.com"
API = "https://api.openai.com/v1"
APP_NAME = "Lukija"
PLAN_SCOPE = "chatgpt.tokens.use.direct"
SCOPES = "openid profile email offline_access resource.invoke " + PLAN_SCOPE
TOKEN_FIELDS = ("access_token", "refresh_token", "id_token", "expires_at", "scopes")
DEAD_REFRESH = {"invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
                "refresh_token_invalidated", "refresh_token_reused"}
TUTOR = """You are a friendly Finnish tutor inside Lukija, a reading app for beginners (CEFR A1-A2).
Explain in simple English and give Finnish examples with English translations. Keep answers short.
When the learner writes Finnish, first give a corrected version, then explain each correction briefly.
Use standard Finnish, and say so when spoken Finnish differs. If you are unsure, say so.
Write plain text without Markdown."""
MESSAGES = {
    "signed_out": "Please sign in with ChatGPT again.",
    "no_plan": "ChatGPT plan use isn't turned on. Choose Continue with ChatGPT and allow it.",
    "subscription_sharing_user_not_eligible": "OpenAI says this ChatGPT account can't be used here. Its plan or workspace may not allow it.",
    "subscription_sharing_usage_limit_exceeded": "Usage limit reached. Check your plan or this app's limit in ChatGPT settings.",
    "offline": "OpenAI can't be reached. Check your connection and try again.",
    "interrupted": "The answer was cut off. Please try again.",
}


class ChatGPTError(Exception):
    def __init__(self, code, status=502, message=None):
        self.code, self.status = code, status
        self.message = message or MESSAGES.get(code) or f"ChatGPT couldn't answer ({code})."
        super().__init__(self.message)


def default_store():
    root = os.environ.get("LOCALAPPDATA") or Path.home() / ".config"
    return Path(root) / "Lukija" / "chatgpt.json"


def error_code(body, status):
    """OpenAI errors come as {"error": {"code"}}, {"error": "code"} or {"detail": "text"}."""
    try:
        error = json.loads(body).get("error")
        return (error.get("code") or error.get("type") if isinstance(error, dict) else error) or f"http_{status}"
    except (ValueError, AttributeError):
        return f"http_{status}"


class ChatGPT:
    def __init__(self, store=None, issuer=ISSUER, api=API, auth=None):
        self.path = Path(store or default_store())
        self.issuer, self.api = issuer, api
        self.auth = auth or issuer + "/api/accounts"
        self.jwks = jwt.PyJWKClient(issuer + "/.well-known/jwks.json", timeout=20)
        self.lock = threading.RLock()
        self.pending = {}
        try:
            self.data = json.loads(self.path.read_text("utf-8"))
        except (OSError, ValueError):
            self.data = {}

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix(".tmp")
        with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
            json.dump(self.data, f)
        os.replace(temp, self.path)

    def status(self):
        signed_in = bool(self.data.get("access_token"))
        return {"signedIn": signed_in, "plan": signed_in and PLAN_SCOPE in self.data.get("scopes", []),
                "email": self.data.get("email") if signed_in else None,
                "name": self.data.get("name") if signed_in else None}

    # ---------------------------------------------------------------- signing in
    def login_url(self, redirect_uri, return_to, new_account=False):
        with self.lock:
            if "host_id" not in self.data:
                self.data["host_id"] = "urn:uuid:" + str(uuid.uuid4())
                self.save()
            now = time.time()
            self.pending = {k: v for k, v in self.pending.items() if v["at"] > now - 600}
            client = None if new_account else self.data.get("client_id")
            state, nonce, verifier = (secrets.token_urlsafe(48) for _ in range(3))
            self.pending[state] = {"nonce": nonce, "verifier": verifier, "redirect_uri": redirect_uri,
                                   "return_to": return_to, "client_id": client, "at": now}
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
            query = {"client_id": client or "dynamic_agent_client", "ext_agent_host_id": self.data["host_id"],
                     "response_type": "code", "redirect_uri": redirect_uri, "scope": SCOPES, "resource": API,
                     "state": state, "nonce": nonce, "code_challenge": challenge, "code_challenge_method": "S256"}
            if not client:
                query["agent_name_hint"] = APP_NAME
            else:
                if self.data.get("id_token"):
                    query["id_token_hint"] = self.data["id_token"]
                if self.data.get("email"):
                    query["login_hint"] = self.data["email"]
                if self.data.get("access_token") and not self.status()["plan"]:
                    query["prompt"] = "consent"  # signed in before, but declined plan use
            return self.auth + "/authorize?" + urllib.parse.urlencode(query)

    def finish_login(self, query):
        """Handles the callback. Returns (address to go back to, "ok" | "denied" | "failed")."""
        with self.lock:
            attempt = self.pending.pop(query.get("state", ""), None)
        if not attempt or attempt["at"] < time.time() - 600:
            return None, "failed"
        back = attempt["return_to"]
        if query.get("error"):
            return back, "denied" if query["error"] == "access_denied" else "failed"
        client = attempt["client_id"] or query.get("client_id")
        if (not query.get("code") or not client or client == "dynamic_agent_client"
                or query.get("client_id", client) != client or query.get("iss", self.issuer) != self.issuer):
            return back, "failed"
        with self.lock:
            if not self.data.get("client_id"):  # a retry must not register the app twice
                self.data["client_id"] = client
                self.save()
        try:
            tokens = self.token_request({"grant_type": "authorization_code", "client_id": client, "code": query["code"],
                                         "code_verifier": attempt["verifier"], "redirect_uri": attempt["redirect_uri"],
                                         "resource": API})
            key = self.jwks.get_signing_key_from_jwt(tokens["id_token"]).key
            who = jwt.decode(tokens["id_token"], key, algorithms=["RS256"], audience=client, issuer=self.issuer,
                             leeway=60, options={"require": ["exp", "iat", "sub", "aud", "iss"]})
            if not secrets.compare_digest(str(who.get("nonce", "")), attempt["nonce"]):
                return back, "failed"
            with self.lock:
                if attempt["client_id"] and self.data.get("sub") not in (None, who["sub"]):
                    return back, "failed"  # a different person than the saved account
                self.data = {"host_id": self.data["host_id"], "client_id": client, "sub": who["sub"],
                             "email": who.get("email"), "name": who.get("name")}
                self.keep(tokens)
        except (ChatGPTError, jwt.PyJWTError, KeyError):
            return back, "failed"
        return back, "ok"

    def keep(self, tokens):
        self.data["access_token"] = tokens["access_token"]
        self.data["expires_at"] = time.time() + int(tokens.get("expires_in", 3600))
        for field in ("refresh_token", "id_token"):
            if tokens.get(field):
                self.data[field] = tokens[field]
        if "scope" in tokens:
            self.data["scopes"] = tokens["scope"].split()
        self.save()

    def forget_tokens(self):
        for field in TOKEN_FIELDS:
            self.data.pop(field, None)
        self.save()

    def sign_out(self):
        """Returns True when OpenAI confirmed that the session has ended."""
        with self.lock:
            token, revoked = self.data.get("refresh_token"), True
            if token:
                try:
                    self.post_form("/oauth/revoke", {"token": token, "token_type_hint": "refresh_token",
                                                     "client_id": self.data["client_id"]}).close()
                except ChatGPTError:
                    revoked = False
            self.forget_tokens()
            return revoked

    # ---------------------------------------------------------------- requests
    def open(self, request, timeout):
        try:
            return urllib.request.urlopen(request, timeout=timeout)
        except urllib.error.HTTPError as e:
            raise ChatGPTError(error_code(e.read(20000), e.code), e.code) from None
        except OSError:
            raise ChatGPTError("offline", 503) from None

    def post_form(self, path, fields):
        return self.open(urllib.request.Request(self.auth + path, urllib.parse.urlencode(fields).encode(),
                                                {"Content-Type": "application/x-www-form-urlencoded"}), 30)

    def token_request(self, fields):
        with self.post_form("/oauth/token", fields) as r:
            try:
                return json.load(r)
            except (ValueError, OSError):
                raise ChatGPTError("bad_token_response") from None

    def access_token(self):
        with self.lock:  # one refresh at a time: each refresh token works once
            if not self.data.get("access_token"):
                raise ChatGPTError("signed_out", 401)
            if not self.status()["plan"]:
                raise ChatGPTError("no_plan", 403)
            if self.data["expires_at"] < time.time() + 120:
                try:
                    self.keep(self.token_request({"grant_type": "refresh_token", "client_id": self.data["client_id"],
                                                  "refresh_token": self.data.get("refresh_token", ""), "resource": API}))
                except ChatGPTError as e:
                    if e.code not in DEAD_REFRESH:
                        raise
                    self.forget_tokens()
                    raise ChatGPTError("signed_out", 401) from None
            return self.data["access_token"]

    def models(self):
        request = urllib.request.Request(self.api + "/models", headers={"Authorization": "Bearer " + self.access_token()})
        with self.open(request, 30) as r:
            listed = json.load(r).get("models", [])
        return [{"id": m["slug"], "name": m.get("display_name") or m["slug"]} for m in listed if m.get("visibility") == "list"]

    def chat(self, model, messages):
        """Opens the request, then returns a generator of text pieces."""
        body = {"model": model, "instructions": TUTOR, "input": messages, "store": False, "stream": True}
        stream = self.open(urllib.request.Request(self.api + "/responses", json.dumps(body).encode(), {
            "Authorization": "Bearer " + self.access_token(), "Content-Type": "application/json",
            "Accept": "text/event-stream"}), 120)
        return self.pieces(stream)

    @staticmethod
    def pieces(stream):
        with stream:
            try:
                for line in stream:
                    if not line.startswith(b"data:") or line[5:].strip() == b"[DONE]":
                        continue
                    event = json.loads(line[5:])
                    kind = event.get("type")
                    if kind in ("response.output_text.delta", "response.refusal.delta"):
                        yield event["delta"]
                    elif kind == "response.completed":
                        return
                    elif kind in ("response.failed", "error"):
                        error = (event.get("response") or {}).get("error") or event.get("error") or event
                        raise ChatGPTError(error.get("code") or "unknown_error")
                    elif kind == "response.incomplete":
                        break
            except (OSError, ValueError):
                pass
            raise ChatGPTError("interrupted")
