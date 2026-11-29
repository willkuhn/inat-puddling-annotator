"""Minimal Supabase REST (PostgREST) client for the intake upload and the export.

Needs SUPABASE_URL and SUPABASE_SECRET_KEY, from the environment or a .env file at the repo root
(never committed). The secret key bypasses the database's access rules, so keep it off the web page.
"""

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_env(path=ROOT / ".env"):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


class SupabaseError(RuntimeError):
    pass


class Supabase:
    def __init__(self, url=None, key=None):
        load_env()
        self.url = (url or os.environ.get("SUPABASE_URL", "")).rstrip("/")
        self.key = key or os.environ.get("SUPABASE_SECRET_KEY", "")
        if not self.url or not self.key:
            raise SupabaseError("Set SUPABASE_URL and SUPABASE_SECRET_KEY (in the environment or .env).")

    def request(self, method, table, params=None, body=None, prefer=None):
        url = f"{self.url}/rest/v1/{table}"
        if params:
            url = f"{url}?{urllib.parse.urlencode(params, safe='(),.*:')}"
        headers = {"apikey": self.key, "Content-Type": "application/json", "Accept": "application/json"}
        if self.key.startswith("eyJ"):  # older JWT-style service_role key
            headers["Authorization"] = f"Bearer {self.key}"
        if prefer:
            headers["Prefer"] = prefer
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read()
        except urllib.error.HTTPError as err:
            raise SupabaseError(f"{method} {table}: HTTP {err.code} {err.read().decode(errors='replace')}") from None
        return json.loads(raw) if raw else None

    def auth_admin(self, method, path, params=None, body=None):
        """Call Supabase Auth's admin API (users), e.g. auth_admin("GET", "users")."""
        url = f"{self.url}/auth/v1/admin/{path}"
        if params:
            url = f"{url}?{urllib.parse.urlencode(params)}"
        headers = {"apikey": self.key, "Authorization": f"Bearer {self.key}", "Content-Type": "application/json"}
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read()
        except urllib.error.HTTPError as err:
            raise SupabaseError(f"{method} auth/{path}: HTTP {err.code} {err.read().decode(errors='replace')}") from None
        return json.loads(raw) if raw else None

    def select_all(self, table, select="*", order="id", page_size=1000, **filters):
        rows = []
        offset = 0
        while True:
            params = {"select": select, "order": order, "limit": page_size, "offset": offset, **filters}
            page = self.request("GET", table, params)
            rows.extend(page)
            if len(page) < page_size:
                return rows
            offset += page_size

    def upsert(self, table, rows, on_conflict, batch=200):
        for i in range(0, len(rows), batch):
            self.request(
                "POST",
                table,
                {"on_conflict": on_conflict},
                rows[i : i + batch],
                prefer="resolution=merge-duplicates,return=minimal",
            )

    def update(self, table, values, **filters):
        self.request("PATCH", table, filters, values, prefer="return=minimal")
