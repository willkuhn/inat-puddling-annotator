"""Read-only iNaturalist API client: unauthenticated GETs, about one request per second."""

import json
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.inaturalist.org/v1"
API_V2 = "https://api.inaturalist.org/v2"
WEB = "https://www.inaturalist.org"
PER_PAGE = 200
RETRY_CODES = {429, 500, 502, 503, 504}


class INat:
    def __init__(self, user_agent, min_interval=1.0, log=print):
        self.user_agent = user_agent
        self.min_interval = min_interval
        self.log = log
        self.requests = 0
        self._last = 0.0
        self.last_total = None
        self.last_pages = 0

    def get(self, url, params=None):
        if params:
            url = f"{url}?{urllib.parse.urlencode(params)}"
        for attempt in range(5):
            wait = self._last + self.min_interval - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            self.requests += 1
            req = urllib.request.Request(
                url, headers={"User-Agent": self.user_agent, "Accept": "application/json"}
            )
            try:
                with urllib.request.urlopen(req, timeout=90) as resp:
                    return json.load(resp)
            except urllib.error.HTTPError as err:
                if err.code not in RETRY_CODES or attempt == 4:
                    raise
                problem = f"HTTP {err.code}"
            except (urllib.error.URLError, TimeoutError) as err:
                if attempt == 4:
                    raise
                problem = str(err)
            delay = 5 * 2**attempt
            self.log(f"  {problem}; retrying in {delay}s")
            time.sleep(delay)

    def observations(self, params, progress_every=0, base=API):
        """Yield every observation matching params.

        Pages by id rather than page number, so it isn't stopped by iNat's 10,000-result cap.
        Sets self.last_total to the query's total_results and self.last_pages to the pages read.
        """
        id_above = 0
        self.last_total = None
        self.last_pages = 0
        while True:
            page = self.get(
                f"{base}/observations",
                {**params, "per_page": PER_PAGE, "order_by": "id", "order": "asc", "id_above": id_above},
            )
            if self.last_total is None:
                self.last_total = page.get("total_results")
            results = page.get("results", [])
            self.last_pages += 1
            if progress_every and self.last_pages % progress_every == 0:
                done = results[-1]["id"] if results else id_above
                self.log(f"  page {self.last_pages} of about {-(-self.last_total // PER_PAGE)}, through id {done}")
            yield from results
            if len(results) < PER_PAGE:
                return
            id_above = results[-1]["id"]

    def observations_by_id(self, ids):
        found = []
        ids = sorted(set(ids))
        for i in range(0, len(ids), PER_PAGE):
            chunk = ids[i : i + PER_PAGE]
            page = self.get(f"{API}/observations", {"id": ",".join(map(str, chunk)), "per_page": PER_PAGE})
            found.extend(page.get("results", []))
        return found

    def user_id(self, login):
        page = self.get(f"{API}/users/autocomplete", {"q": login, "per_page": 30})
        for user in page.get("results", []):
            if user.get("login", "").lower() == login.lower():
                return user["id"]
        raise LookupError(f"No iNaturalist user with login {login!r}")

    def observation_field(self, field_id):
        return self.get(f"{WEB}/observation_fields/{field_id}.json")


def query_url(params, base=API):
    """The query as a URL anyone can paste into a browser (without the paging parameters)."""
    return f"{base}/observations?{urllib.parse.urlencode(params)}"
