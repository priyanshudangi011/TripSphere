"""Upstream HTTP helper: explicit timeout + bounded retry.

Retries only idempotent GETs, only on timeout/connection errors or 5xx,
at most ``max_retries`` extra attempts with exponential backoff. 4xx is
returned/raised immediately. Used when this service must call siblings
(e.g. pricing) — the embedded-dataset paths need no upstream.
"""
from __future__ import annotations

import asyncio
import logging

import httpx

logger = logging.getLogger("search.upstream")

DEFAULT_TIMEOUT = httpx.Timeout(connect=2.0, read=5.0, write=5.0, pool=2.0)


class UpstreamError(RuntimeError):
    pass


async def get_json(url: str, *, headers: dict | None = None,
                   timeout: httpx.Timeout = DEFAULT_TIMEOUT,
                   max_retries: int = 2, backoff_seconds: float = 0.2,
                   transport: httpx.AsyncBaseTransport | None = None) -> dict:
    if max_retries < 0 or max_retries > 5:
        raise ValueError("max_retries must be between 0 and 5 (bounded)")
    last_exc: Exception | None = None
    async with httpx.AsyncClient(timeout=timeout, transport=transport) as client:
        for attempt in range(max_retries + 1):
            try:
                resp = await client.get(url, headers=headers)
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc
                logger.warning("upstream attempt %d failed: %s", attempt + 1, exc)
            else:
                if resp.status_code < 500:
                    if resp.status_code >= 400:
                        raise UpstreamError(
                            f"upstream {url} returned {resp.status_code}")
                    return resp.json()
                last_exc = UpstreamError(
                    f"upstream {url} returned {resp.status_code}")
                logger.warning("upstream attempt %d: %s", attempt + 1, last_exc)
            if attempt < max_retries:
                await asyncio.sleep(backoff_seconds * (2 ** attempt))
    raise UpstreamError(f"upstream {url} failed after {max_retries + 1} "
                        f"attempts: {last_exc}")
