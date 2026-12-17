"""
test_auth_required.py - every protected endpoint must refuse a request without a valid login.

PURPOSE
    Reads the list of endpoints from the running app itself (app.openapi()), so a
    new endpoint is checked automatically. Only a short, named allow-list of
    public endpoints may be reached without a token. Everything else must
    answer 401 (SRS: every record belongs to one user, DR-01).

WHAT IS TESTED
    1. Every endpoint outside the allow-list returns 401 with no token.
    2. A fake token is refused with 401 on a sample of protected endpoints.
    3. Every allow-list entry really exists (a stale entry would hide a gap).

NOT TESTED HERE
    That a logged-in user cannot see ANOTHER user's data: test_routers_db.py
    covers that for dreams, journal, tasks and analytics.

HOW TO RUN
    cd backend
    pytest tests/test_auth_required.py -v
"""

import os

# settings the app needs when config is loaded; never put a real key here
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-tests-only-0000")
os.environ.setdefault("GEMINI_API_KEY", "fake-key-not-real")

import pytest
from fastapi.testclient import TestClient

from app.main import app

# The only endpoints that may be used without logging in.
PUBLIC = {
    ("POST", "/api/v1/auth/register"),
    ("POST", "/api/v1/auth/login"),
    ("GET", "/api/v1/auth/capacity"),
    ("GET", "/api/v1/roadmaps/intake/questions"),
    ("GET", "/health"),
    ("GET", "/health/ready"),
}


def all_endpoints():
    """Every (METHOD, path) pair that the app declares."""
    found = []
    for path, operations in app.openapi()["paths"].items():
        for method in operations:
            found.append((method.upper(), path))
    return sorted(found)


PROTECTED = [e for e in all_endpoints() if e not in PUBLIC]
client = TestClient(app)


def call(method, path, headers=None):
    # replace {task_id}, {dream_id} and so on with 1; the login check must come before anything else
    url = path.replace("{", "").replace("}", "")
    for name in ("roadmap_id", "dream_id", "task_id"):
        url = url.replace(name, "1")
    return client.request(method, url, headers=headers, json={} if method in ("POST", "PATCH", "PUT") else None)


@pytest.mark.parametrize("method, path", PROTECTED)
def test_protected_endpoint_refuses_no_token(method, path):
    assert call(method, path).status_code == 401, f"{method} {path} is reachable without a login"


@pytest.mark.parametrize("method, path", PROTECTED[:6])
def test_protected_endpoint_refuses_a_fake_token(method, path):
    response = call(method, path, headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401


def test_every_public_entry_exists():
    # a stale entry in the allow-list would silently hide a missing login check
    assert PUBLIC <= set(all_endpoints())


def test_there_are_protected_endpoints_to_check():
    # if the list were empty, the tests above would pass without checking anything
    assert len(PROTECTED) >= 20