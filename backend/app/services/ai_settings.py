"""The Gemini connection: which API key and model the AI features use.

An admin can set the key from the admin panel. It is stored encrypted in
`app_settings` (Fernet, with a key derived from JWT_SECRET) and is never sent
back to the browser: the API only shows its last four characters. Without a
saved key, GEMINI_API_KEY from backend/.env is used.

Rotating JWT_SECRET makes a saved key unreadable; the panel then asks for it
again."""

import base64
import hashlib
import time
from dataclasses import dataclass
from typing import Literal

import httpx
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import AppSetting, User

KEY = "ai"
GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
MODELS = ("gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite")


def _fernet() -> Fernet:
    raw = hashlib.sha256(b"aia-app-settings:" + settings.JWT_SECRET.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(raw))


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(token: str) -> str | None:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None


def hint(key: str) -> str:
    return f"…{key[-4:]}" if len(key) >= 8 else "…"


@dataclass
class AiConfig:
    api_key: str
    model: str
    source: Literal["admin", "env", "none"]
    unreadable: bool = False  # a saved key that can't be decrypted any more

    @property
    def ready(self) -> bool:
        return bool(self.api_key)


async def get_row(db: AsyncSession) -> AppSetting | None:
    return await db.get(AppSetting, KEY)


async def get_ai_config(db: AsyncSession) -> AiConfig:
    row = await get_row(db)
    model = (row.value.get("model") if row else None) or settings.GEMINI_MODEL
    if row and row.secret:
        key = decrypt(row.secret)
        if key:
            return AiConfig(key, model, "admin")
        if settings.GEMINI_API_KEY:
            return AiConfig(settings.GEMINI_API_KEY, model, "env", unreadable=True)
        return AiConfig("", model, "none", unreadable=True)
    if settings.GEMINI_API_KEY:
        return AiConfig(settings.GEMINI_API_KEY, model, "env")
    return AiConfig("", model, "none")


async def save_ai(db: AsyncSession, admin: User, api_key: str | None, model: str) -> AppSetting:
    row = await get_row(db)
    if not row:
        row = AppSetting(key=KEY, value={})
        db.add(row)
    row.value = {**(row.value or {}), "model": model}
    if api_key:
        row.secret = encrypt(api_key)
    row.updated_by = admin.id
    await db.flush()
    return row


async def remove_key(db: AsyncSession, admin: User) -> None:
    row = await get_row(db)
    if row:
        row.secret = None
        row.updated_by = admin.id
        await db.flush()


@dataclass
class CheckResult:
    ok: bool
    message: str
    ms: int


async def test_gemini(api_key: str, model: str) -> CheckResult:
    """Send a one-line prompt and report whether Gemini answered. Nothing
    about the academy or its users is sent."""
    payload = {"contents": [{"role": "user", "parts": [{"text": "Reply with the single word OK."}]}], "generationConfig": {"maxOutputTokens": 256, "temperature": 0}}
    start = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.post(f"{GEMINI_BASE}/{model}:generateContent", headers={"x-goog-api-key": api_key}, json=payload)
    except httpx.TimeoutException:
        return CheckResult(False, "Gemini didn't answer within 30 seconds. Try again.", int((time.monotonic() - start) * 1000))
    except httpx.HTTPError:
        return CheckResult(False, "Couldn't reach Google. Check the server's internet connection.", int((time.monotonic() - start) * 1000))
    ms = int((time.monotonic() - start) * 1000)
    if r.status_code == 200:
        return CheckResult(True, f"Connected. {model} answered in {ms / 1000:.1f} s.", ms)
    try:
        err = r.json().get("error", {})
    except ValueError:
        err = {}
    reason = " ".join(str(d.get("reason", "")) for d in err.get("details", []) if isinstance(d, dict))
    if r.status_code == 400 and ("API_KEY_INVALID" in reason or "API key not valid" in str(err.get("message", ""))):
        msg = "Google rejected this API key. Copy it again from Google AI Studio."
    elif r.status_code == 403:
        msg = "This key isn't allowed to use the Gemini API. Enable the Generative Language API for its project, or check the key's restrictions."
    elif r.status_code == 404:
        msg = f"The model {model} wasn't found for this key. Pick another model."
    elif r.status_code == 429:
        msg = "Google is limiting this key: its quota is used up or it's sending too many requests. Check billing and limits in Google AI Studio."
    else:
        msg = f"Gemini answered HTTP {r.status_code}. Try again in a moment."
    return CheckResult(False, msg, ms)


class AiError(RuntimeError):
    """A Gemini call that failed, with a message safe to show an admin."""


async def gemini_json(cfg: AiConfig, system: str, prompt: str, schema: dict, *, max_tokens: int = 16000, temperature: float = 0.5, timeout: int = 90) -> dict:
    """One Gemini call that must answer JSON in `schema`."""
    import json

    payload = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": schema, "temperature": temperature, "maxOutputTokens": max_tokens},
    }
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            r = await client.post(f"{GEMINI_BASE}/{cfg.model}:generateContent", headers={"x-goog-api-key": cfg.api_key}, json=payload)
    except httpx.TimeoutException as e:
        raise AiError("Gemini took too long to answer. Try again, or ask for less.") from e
    except httpx.HTTPError as e:
        raise AiError("Couldn't reach Google. Check the server's internet connection.") from e
    if r.status_code == 429:
        raise AiError("Gemini is limiting requests right now. Wait a minute and try again.")
    if r.status_code != 200:
        raise AiError(f"Gemini answered HTTP {r.status_code}. Check the key in AI agents → Connection.")
    data = r.json()
    cand = (data.get("candidates") or [{}])[0]
    text = "".join(p.get("text", "") for p in cand.get("content", {}).get("parts", []))
    if not text:
        raise AiError("Gemini returned nothing for this request. Rephrase it and try again.")
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        cut = " The answer was cut off; ask for less." if cand.get("finishReason") == "MAX_TOKENS" else ""
        raise AiError(f"Gemini's answer couldn't be read.{cut}") from e
