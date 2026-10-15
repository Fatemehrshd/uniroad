"""The pipeline's single network layer.

Everything the pipeline fetches goes through [`request`](polite.py), so the politeness promises
are kept in one place instead of being re-implemented per module:

- a descriptive `User-Agent` with a contact method on **every** request;
- **one request per host per second** (the throttle is per host, so Wikidata, Commons and a
  university site do not slow each other down);
- bounded retries — three attempts, then give up, because for a page we cannot read a reject
  with a reason beats hammering somebody's server;
- `Retry-After` honoured on `429`/`503`.

Caching is deliberately *not* here: what is worth caching differs per caller (a SPARQL response
keyed by query, a page keyed by URL, a Commons response keyed by parameters). This module only
decides how a request is made.
"""

from __future__ import annotations

import http.client
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Mapping

from . import config

#: A connection that broke, or a body that stopped early. `IncompleteRead` is the one that matters
#: in practice: a large image download on a flaky link truncates and raises it from inside
#: `read()`, which is *not* a `URLError`, so without this tuple the retry loop would never see it.
TRANSIENT = (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException)


@dataclass
class Response:
    """What came back. `body` is raw bytes; the caller decodes it (JSON, HTML or an image)."""

    url: str
    status: int
    headers: Mapping[str, str]
    body: bytes

    def text(self, encoding: str = "utf-8") -> str:
        return self.body.decode(encoding, errors="replace")


class RequestFailed(RuntimeError):
    """A request that will not be retried.

    `status` is the HTTP status when there was one, and `None` when the host could not be
    reached at all — which is what lets a caller tell "the page is gone" (`404`) apart from
    "the site is down" and record the right reject reason for each.
    """

    def __init__(self, url: str, status: int | None, detail: str) -> None:
        super().__init__(f"{url}: {detail}")
        self.url = url
        self.status = status
        self.detail = detail


#: When each host was last asked, so consecutive requests to the same host stay a second apart.
_last_request_by_host: dict[str, float] = {}


def _host(url: str) -> str:
    return urllib.parse.urlsplit(url).netloc.lower()


def _throttle(url: str) -> None:
    last = _last_request_by_host.get(_host(url))
    if last is None:
        return
    remaining = config.HOST_MIN_INTERVAL - (time.monotonic() - last)
    if remaining > 0:
        time.sleep(remaining)


def request(
    url: str,
    *,
    method: str = "GET",
    data: bytes | None = None,
    extra_headers: Mapping[str, str] | None = None,
    attempts: int | None = None,
    timeout: float | None = None,
) -> Response:
    """Make one polite request and return the response, or raise [`RequestFailed`](polite.py).

    Redirects are followed (urllib's default), so `status` is the final status and `Response.url`
    is where we ended up — which matters when a site redirects `http` to `https` or a path to a
    slightly different one.

    `attempts` overrides the default retry budget. A multi-megabyte image download on a flaky link
    is the case it exists for: it is worth one more try than a page, because a truncated transfer
    has nothing to do with the server being unwilling.

    `timeout` raises the per-read socket timeout. The Wikidata Query Service budget is 60 seconds of
    processing per request, so a query that is legitimately slow needs more than the default.
    """
    headers = {"User-Agent": config.user_agent(), **(extra_headers or {})}
    total_attempts = attempts or config.MAX_ATTEMPTS
    socket_timeout = timeout or config.REQUEST_TIMEOUT
    last_error: RequestFailed | None = None

    for attempt in range(1, total_attempts + 1):
        _throttle(url)
        outgoing = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(outgoing, timeout=socket_timeout) as response:
                _last_request_by_host[_host(url)] = time.monotonic()
                return Response(
                    url=response.url,
                    status=response.status,
                    headers=dict(response.headers),
                    body=response.read(),
                )
        except urllib.error.HTTPError as error:
            _last_request_by_host[_host(url)] = time.monotonic()
            retry_after = _retry_after(error)
            # 429 and 503 are the polite-status answers; 500/502/504 are the gateway saying "not
            # now", which a Wikidata or university site answers intermittently and which a retry
            # clears. Anything else (403, 404, 410) is an answer, not a flake.
            if error.code in (429, 500, 502, 503, 504) and attempt < total_attempts:
                print(f"    {_host(url)} answered {error.code}; waiting {retry_after:g}s")
                time.sleep(retry_after)
                last_error = RequestFailed(url, error.code, str(error.reason))
                continue
            raise RequestFailed(url, error.code, f"HTTP {error.code}") from error
        except TRANSIENT as error:
            _last_request_by_host[_host(url)] = time.monotonic()
            if attempt < total_attempts:
                print(f"    {_host(url)}: {type(error).__name__}, retrying")
                time.sleep(2 ** attempt)
                last_error = RequestFailed(url, None, str(error))
                continue
            raise RequestFailed(url, None, f"{type(error).__name__}: {error}") from error

    raise last_error or RequestFailed(url, None, "no attempt was made")


def _retry_after(error: urllib.error.HTTPError) -> float:
    """The server's `Retry-After` in seconds, or a small default. Never less than a second."""
    raw = error.headers.get("Retry-After") if error.headers else None
    try:
        seconds = float(raw) if raw is not None else 5.0
    except (TypeError, ValueError):
        seconds = 5.0
    return max(seconds, 1.0)
