"""Evidence rules: the checks that need no AI (our own code).

* GitHub: parse the link, then judge what the GitHub API told us (does the repo exist, real work, README).
* Certificate: the link must come from a known learning platform and look like a certificate/badge link.
* Images: size and real file type (checked from the file's first bytes, not from its name).
* Quiz: a signed token carries hashed answer keys, so the server needs no quiz table and the learner cannot
  read the answers from it. Grading is a plain comparison.

Everything here is pure (no network, no database), so it is easy to test and to explain.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

MAX_IMAGE_BYTES = 4_000_000
QUIZ_TOKEN_TTL_SECONDS = 3600


class EvidenceError(Exception):
    """A problem the learner can understand and fix. ``status`` is the HTTP code the API will use."""

    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.message, self.status = message, status


@dataclass
class Verdict:
    accepted: bool
    feedback: str
    score: float | None = None


# ── GitHub ────────────────────────────────────────────────────────────────
_GH_PART = re.compile(r"^[A-Za-z0-9_.-]{1,100}$")


def parse_github_url(url: str) -> tuple[str, str]:
    p = urlparse(url.strip())
    if p.scheme != "https" or (p.hostname or "").lower() not in ("github.com", "www.github.com"):
        raise EvidenceError("Please give a link to your repository, like https://github.com/yourname/project")
    parts = [x for x in p.path.split("/") if x]
    if len(parts) < 2:
        raise EvidenceError("The link must point to a repository, like https://github.com/yourname/project")
    owner, repo = parts[0], parts[1].removesuffix(".git")
    if not (_GH_PART.match(owner) and _GH_PART.match(repo)):
        raise EvidenceError("That does not look like a valid GitHub repository link.")
    return owner, repo


@dataclass
class RepoInfo:
    exists: bool
    commits: int = 0               # commits seen (capped at what we asked for)
    has_readme: bool = False
    is_fork: bool = False
    archived: bool = False
    empty: bool = False
    created_at: datetime | None = None
    pushed_at: datetime | None = None


MIN_COMMITS = 3


def judge_repo(info: RepoInfo) -> Verdict:
    if not info.exists:
        return Verdict(False, "We could not find this repository. Make sure it is public and the link is right.", 0.0)
    untouched_fork = bool(info.is_fork and info.created_at and info.pushed_at
                          and info.pushed_at - info.created_at < timedelta(days=1))
    checks = {
        "some real content": not info.empty,
        f"at least {MIN_COMMITS} commits": info.commits >= MIN_COMMITS,
        "a README file": info.has_readme,
        "your own commits (this looks like an untouched fork)": not untouched_fork,
    }
    failed = [name for name, ok in checks.items() if not ok]
    score = round(sum(checks.values()) / len(checks), 2)
    if failed:
        return Verdict(False, "The repository still needs: " + ", ".join(failed) + ".", score)
    return Verdict(True, "Repository found with real commits and a README.", score)


# ── Certificates ──────────────────────────────────────────────────────────
CERT_HOSTS = ("coursera.org", "udemy.com", "credly.com", "edx.org", "linkedin.com", "nptel.ac.in",
              "freecodecamp.org", "kaggle.com", "cloudskillsboost.google", "skills.google", "learn.microsoft.com",
              "aws.amazon.com", "salesforce.com", "hackerrank.com", "simplilearn.com", "great-learning.com",
              "mygreatlearning.com", "infosys.com", "datacamp.com", "pluralsight.com", "futurelearn.com")
_CERT_HINT = re.compile(r"(cert|badge|verify|credential|achievement|accomplishment|public_profiles|transcript|share)",
                        re.IGNORECASE)


def judge_certificate_url(url: str) -> Verdict:
    p = urlparse(url.strip())
    host = (p.hostname or "").lower()
    if p.scheme != "https" or not host:
        return Verdict(False, "Please paste the https link of your certificate.", 0.0)
    if not any(host == h or host.endswith("." + h) for h in CERT_HOSTS):
        return Verdict(False, "We can only verify certificate links from known learning platforms "
                              "(Coursera, Udemy, Credly, edX, NPTEL, freeCodeCamp, Kaggle and similar).", 0.0)
    path = p.path.strip("/")
    if len(path) < 6 or not (_CERT_HINT.search(p.path) or len(path) >= 14):
        return Verdict(False, "This looks like a platform home page. Open your certificate and paste ITS link.", 0.3)
    return Verdict(True, "Certificate link accepted from a known learning platform.", 0.8)


# ── Images ────────────────────────────────────────────────────────────────
_SIGNATURES = {"image/png": (b"\x89PNG\r\n\x1a\n",), "image/jpeg": (b"\xff\xd8\xff",),
               "image/webp": (b"RIFF",)}


def decode_image(image_base64: str, mime_type: str) -> bytes:
    try:
        data = base64.b64decode(image_base64.split(",", 1)[-1], validate=True)
    except (binascii.Error, ValueError):
        raise EvidenceError("The image could not be read. Please upload it again.")
    if not data:
        raise EvidenceError("The image is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise EvidenceError(f"The image is too large (limit {MAX_IMAGE_BYTES // 1_000_000} MB).", 413)
    sigs = _SIGNATURES.get(mime_type)
    if not sigs or not data.startswith(sigs) or (mime_type == "image/webp" and data[8:12] != b"WEBP"):
        raise EvidenceError("Only real PNG, JPEG or WEBP images are accepted.")
    return data


def sha256_hex(data: bytes | str) -> str:
    return hashlib.sha256(data.encode() if isinstance(data, str) else data).hexdigest()


# ── Quiz tokens ───────────────────────────────────────────────────────────
def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _key_hash(secret: str, task_id: int, user_id: int, index: int, answer: int) -> str:
    return hashlib.sha256(f"{secret}|{task_id}|{user_id}|{index}|{answer}".encode()).hexdigest()[:32]


def make_quiz_token(secret: str, task_id: int, user_id: int, correct: list[int], *, now: float | None = None) -> str:
    payload = {"t": task_id, "u": user_id, "exp": int((now or time.time()) + QUIZ_TOKEN_TTL_SECONDS), "n": secrets.token_hex(8),
               "k": [_key_hash(secret, task_id, user_id, i, c) for i, c in enumerate(correct)]}
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    sig = _b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


@dataclass
class QuizGrade:
    correct: list[bool] = field(default_factory=list)
    correct_index: list[int | None] = field(default_factory=list)

    @property
    def score(self) -> float:
        return sum(self.correct) / len(self.correct) if self.correct else 0.0


def grade_quiz(secret: str, token: str, task_id: int, user_id: int, answers: list[int], *,
               options: int = 4, now: float | None = None) -> QuizGrade:
    try:
        body, sig = token.split(".")
        expected = _b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            raise ValueError
        payload = json.loads(_unb64(body))
    except (ValueError, binascii.Error, json.JSONDecodeError, UnicodeDecodeError):
        raise EvidenceError("This quiz is not valid. Please start a new one.")
    if payload.get("t") != task_id or payload.get("u") != user_id:
        raise EvidenceError("This quiz belongs to a different task. Please start a new one.")
    if (now or time.time()) > payload.get("exp", 0):
        raise EvidenceError("This quiz has expired. Please start a new one.")
    keys = payload["k"]
    if len(answers) != len(keys):
        raise EvidenceError(f"Please answer all {len(keys)} questions.")
    grade = QuizGrade()
    for i, (given, key) in enumerate(zip(answers, keys)):
        hit = _key_hash(secret, task_id, user_id, i, given) == key if 0 <= given < options else False
        grade.correct.append(hit)
        grade.correct_index.append(next((o for o in range(options)
                                         if _key_hash(secret, task_id, user_id, i, o) == key), None))
    return grade


def token_fingerprint(token: str) -> str:
    return sha256_hex(token.split(".")[-1])  # the signature is unique per quiz


def utcnow() -> datetime:
    return datetime.now(timezone.utc)