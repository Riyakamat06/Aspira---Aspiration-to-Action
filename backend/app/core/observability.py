"""Run-smoothly toolkit: request ids, access logs, a catch-all error reply and a readiness check.

* Every request gets an id (or keeps the caller's ``X-Request-ID``). It is returned in the response
  header, written to the log line for that request, and included in any 500 reply, so one id is enough
  to find what went wrong.
* Any error we did not plan for becomes a clean JSON 500 (no stack trace for the client; the full trace
  goes to the log).
* ``GET /health``         stays exactly {"status": "ok"} (tests depend on it) - "is the process up?".
* ``GET /health/ready``   checks the database and reports which optional parts are configured.
"""
from __future__ import annotations

import logging
import time
import uuid
from typing import Callable

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

access_log = logging.getLogger("aspira.access")
error_log = logging.getLogger("aspira.error")


def setup_logging(level: int = logging.INFO) -> None:
    root = logging.getLogger()
    if not root.handlers:  # do not fight a logging setup that already exists (uvicorn, pytest)
        logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s %(message)s")


def install(app: FastAPI, *, db_check: Callable[[], None], extras: Callable[[], dict] | None = None) -> None:
    @app.middleware("http")
    async def request_context(request: Request, call_next):
        rid = (request.headers.get("x-request-id") or uuid.uuid4().hex[:12])[:64]
        request.state.request_id = rid
        start = time.perf_counter()
        response = await call_next(request)
        ms = (time.perf_counter() - start) * 1000
        response.headers["X-Request-ID"] = rid
        response.headers["X-Process-Time"] = f"{ms:.1f}ms"
        if request.url.path not in ("/health", "/health/ready"):
            access_log.info("%s %s -> %s %.0fms rid=%s", request.method, request.url.path,
                            response.status_code, ms, rid)
        return response

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception):
        rid = getattr(request.state, "request_id", "-")
        error_log.error("unhandled error rid=%s %s %s", rid, request.method, request.url.path, exc_info=exc)
        return JSONResponse(status_code=500, headers={"X-Request-ID": rid},
                            content={"detail": "Something went wrong on our side. Please try again.",
                                     "request_id": rid})

    @app.get("/health/ready", tags=["Health"])
    def ready():
        try:
            db_check()
        except Exception as exc:
            error_log.error("readiness: database check failed: %s", exc)
            return JSONResponse(status_code=503, content={"status": "unavailable", "database": "down"})
        body = {"status": "ok", "database": "ok"}
        if extras:
            body.update(extras())
        return body