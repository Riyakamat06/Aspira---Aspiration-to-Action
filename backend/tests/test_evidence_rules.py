"""Tests for the evidence rules that need no AI, network or database."""
import base64
import os
import sys
import time
from datetime import datetime, timedelta, timezone

os.environ.setdefault("SECRET_KEY", "x" * 40)
os.environ.setdefault("GEMINI_API_KEY", "k" * 20)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest

from app.services import evidence_rules as r
from app.services.evidence_rules import EvidenceError, RepoInfo

SECRET = "unit-test-secret"


# ── GitHub ────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("url,expected", [
    ("https://github.com/riya/aspira", ("riya", "aspira")),
    ("https://github.com/riya/aspira.git", ("riya", "aspira")),
    ("https://www.github.com/riya/aspira/tree/main/backend", ("riya", "aspira")),
])
def test_github_links_are_parsed(url, expected):
    assert r.parse_github_url(url) == expected


@pytest.mark.parametrize("url", ["http://github.com/a/b", "https://gitlab.com/a/b", "https://github.com/a",
                                 "https://github.com/", "https://evilgithub.com/a/b", "not a link",
                                 "https://github.com/a/b c"])
def test_bad_github_links_are_refused(url):
    with pytest.raises(EvidenceError):
        r.parse_github_url(url)


def test_repo_judging():
    old, new = datetime(2026, 1, 1, tzinfo=timezone.utc), datetime(2026, 6, 1, tzinfo=timezone.utc)
    assert r.judge_repo(RepoInfo(True, commits=5, has_readme=True, created_at=old, pushed_at=new)).accepted
    assert not r.judge_repo(RepoInfo(False)).accepted
    few = r.judge_repo(RepoInfo(True, commits=1, has_readme=True))
    assert not few.accepted and "3 commits" in few.feedback
    assert "README" in r.judge_repo(RepoInfo(True, commits=5, has_readme=False)).feedback
    fork = r.judge_repo(RepoInfo(True, commits=5, has_readme=True, is_fork=True,
                                 created_at=old, pushed_at=old + timedelta(hours=1)))
    assert not fork.accepted and "fork" in fork.feedback
    own_fork = r.judge_repo(RepoInfo(True, commits=5, has_readme=True, is_fork=True, created_at=old, pushed_at=new))
    assert own_fork.accepted


# ── certificates ──────────────────────────────────────────────────────────
def test_certificate_links():
    assert r.judge_certificate_url("https://www.coursera.org/account/accomplishments/verify/ABC123XYZ").accepted
    assert r.judge_certificate_url("https://www.credly.com/badges/1234-abcd").accepted
    assert not r.judge_certificate_url("https://example.com/my-certificate").accepted        # unknown site
    assert not r.judge_certificate_url("https://www.coursera.org/").accepted                  # home page
    assert not r.judge_certificate_url("http://www.coursera.org/verify/ABC123XYZ").accepted   # not https
    assert not r.judge_certificate_url("https://notcoursera.org/verify/ABC123XYZ").accepted   # look-alike host


# ── images ────────────────────────────────────────────────────────────────
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100


def test_images_are_checked_by_content_not_name():
    assert r.decode_image(base64.b64encode(PNG).decode(), "image/png") == PNG
    assert r.decode_image("data:image/png;base64," + base64.b64encode(PNG).decode(), "image/png") == PNG
    with pytest.raises(EvidenceError):  # text pretending to be a png
        r.decode_image(base64.b64encode(b"hello world" * 20).decode(), "image/png")
    with pytest.raises(EvidenceError):  # png declared as jpeg
        r.decode_image(base64.b64encode(PNG).decode(), "image/jpeg")
    with pytest.raises(EvidenceError):
        r.decode_image("%%%not-base64%%%", "image/png")
    with pytest.raises(EvidenceError) as big:
        r.decode_image(base64.b64encode(PNG + b"0" * r.MAX_IMAGE_BYTES).decode(), "image/png")
    assert big.value.status == 413


# ── quiz tokens ───────────────────────────────────────────────────────────
def test_quiz_grading():
    token = r.make_quiz_token(SECRET, 7, 3, [0, 1, 2, 3, 0])
    g = r.grade_quiz(SECRET, token, 7, 3, [0, 1, 2, 3, 0])
    assert g.score == 1.0 and g.correct_index == [0, 1, 2, 3, 0]
    g = r.grade_quiz(SECRET, token, 7, 3, [0, 1, 0, 0, 0])
    assert g.correct == [True, True, False, False, True] and g.score == pytest.approx(0.6)
    assert r.grade_quiz(SECRET, token, 7, 3, [9, -1, 2, 3, 0]).correct[:2] == [False, False]  # out-of-range answers


def test_token_does_not_reveal_the_answers():
    token = r.make_quiz_token(SECRET, 7, 3, [2, 2, 2, 2, 2])
    body = token.split(".")[0]
    decoded = r._unb64(body).decode()
    assert '"k"' in decoded and "correct" not in decoded and "[2,2,2,2,2]" not in decoded


def test_every_token_is_unique_even_for_the_same_answers():
    a, b = r.make_quiz_token(SECRET, 1, 1, [0, 1, 2, 3, 0]), r.make_quiz_token(SECRET, 1, 1, [0, 1, 2, 3, 0])
    assert r.token_fingerprint(a) != r.token_fingerprint(b)


def test_bad_tokens_are_refused():
    token = r.make_quiz_token(SECRET, 7, 3, [0] * 5)
    body, sig = token.split(".")
    for bad, why in [(f"{body}.AAAA", "forged signature"), ("garbage", "not a token"), ("", "empty")]:
        with pytest.raises(EvidenceError):
            r.grade_quiz(SECRET, bad, 7, 3, [0] * 5)
    with pytest.raises(EvidenceError):                       # another secret
        r.grade_quiz("other-secret", token, 7, 3, [0] * 5)
    with pytest.raises(EvidenceError):                       # another task
        r.grade_quiz(SECRET, token, 8, 3, [0] * 5)
    with pytest.raises(EvidenceError):                       # another user
        r.grade_quiz(SECRET, token, 7, 4, [0] * 5)
    with pytest.raises(EvidenceError):                       # wrong number of answers
        r.grade_quiz(SECRET, token, 7, 3, [0] * 4)
    with pytest.raises(EvidenceError):                       # expired
        r.grade_quiz(SECRET, token, 7, 3, [0] * 5, now=time.time() + r.QUIZ_TOKEN_TTL_SECONDS + 5)