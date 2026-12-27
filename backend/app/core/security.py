import re
import logging
from typing import Tuple, List

logger = logging.getLogger(__name__)

# Common prompt injection patterns targeting LLM instruction override
INJECTION_PATTERNS = [
    r"(?i)ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|directives)",
    r"(?i)disregard\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts)",
    r"(?i)system\s*:\s*you\s+are",
    r"(?i)new\s+instruction\s*:",
    r"(?i)override\s+(system|developer)\s+prompt",
    r"(?i)bypass\s+all\s+(filters|rules|guardrails)",
    r"(?i)you\s+are\s+now\s+in\s+(developer|unrestricted|god)\s+mode"
]


def sanitize_idea_input(idea_text: str) -> Tuple[str, bool, List[str]]:
    """Sanitize and neutralize prompt injection attempts in user-supplied startup ideas.
    
    Returns:
        (sanitized_text, injection_detected, detected_patterns)
    """
    if not idea_text:
        return "", False, []

    detected: List[str] = []
    sanitized = idea_text.strip()

    for pattern in INJECTION_PATTERNS:
        match = re.search(pattern, sanitized)
        if match:
            matched_phrase = match.group(0)
            detected.append(matched_phrase)
            # Neutralize the command by quoting and contextualizing
            sanitized = re.sub(pattern, f"[USER_TEXT_LITERAL: {matched_phrase}]", sanitized)

    is_injection = len(detected) > 0
    if is_injection:
        logger.warning(f"Prompt injection pattern detected in startup idea: {detected}")

    # Enforce strict quotation boundaries
    safe_inner = sanitized.replace("<", "&lt;").replace(">", "&gt;")
    clean_text = f"<startup_idea>{safe_inner}</startup_idea>"
    return clean_text, is_injection, detected


def strip_prompt_delimiters(text: str) -> str:
    """Strip <startup_idea> XML wrapper and literal escaping for search/display queries."""
    import re
    if not text:
        return ""
    cleaned = re.sub(r"</?startup_idea>", "", text, flags=re.IGNORECASE)
    cleaned = cleaned.replace("&lt;", "<").replace("&gt;", ">")
    cleaned = re.sub(r"\[USER_TEXT_LITERAL:\s*(.*?)\]", r"\1", cleaned)
    return cleaned.strip()


def decode_hs256_jwt(token: str, secret: str) -> dict:
    """Decode and verify an HS256 JWT using Python stdlib without external jose dependency."""
    import base64
    import hashlib
    import hmac
    import json
    import time

    if not secret or not str(secret).strip():
        raise ValueError("JWT secret must not be empty")
    if not token or token.count(".") != 2:
        raise ValueError("Malformed JWT token")

    header_b64, payload_b64, sig_b64 = token.split(".")

    def _b64url_decode(segment: str) -> bytes:
        padded = segment + "=" * (-len(segment) % 4)
        return base64.urlsafe_b64decode(padded.encode("ascii"))

    try:
        header = json.loads(_b64url_decode(header_b64))
        payload = json.loads(_b64url_decode(payload_b64))
        provided_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise ValueError("Invalid JWT encoding") from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256":
        raise ValueError("Unsupported JWT algorithm")
    if not isinstance(payload, dict):
        raise ValueError("Invalid JWT claims")

    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        raise ValueError("Invalid JWT signature")

    now = time.time()
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool) or exp <= now:
        raise ValueError("JWT token is expired or missing exp")

    nbf = payload.get("nbf")
    if nbf is not None and (not isinstance(nbf, (int, float)) or isinstance(nbf, bool) or nbf > now + 30):
        raise ValueError("JWT token is not yet valid")

    sub = payload.get("sub")
    if not isinstance(sub, str) or not sub.strip():
        raise ValueError("JWT token missing subject")

    return payload


def is_safe_http_url(url: str) -> bool:
    """Validate that url is public http/https and does not target loopback/private/link-local hosts."""
    import ipaddress
    import socket
    from urllib.parse import urlparse

    if not url or not isinstance(url, str):
        return False
    try:
        parsed = urlparse(url.strip())
    except Exception:
        return False

    if parsed.scheme.lower() not in ("http", "https"):
        return False
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname or hostname in ("localhost", "0.0.0.0", "metadata.google.internal") or hostname.endswith(".local") or hostname.endswith(".internal"):
        return False

    def _is_disallowed_ip(addr_str: str) -> bool:
        try:
            ip = ipaddress.ip_address(addr_str)
            return (
                ip.is_private
                or ip.is_loopback
                or ip.is_link_local
                or ip.is_multicast
                or ip.is_reserved
                or ip.is_unspecified
            )
        except ValueError:
            return False

    # Direct IP literal check first
    try:
        ipaddress.ip_address(hostname)
        return not _is_disallowed_ip(hostname)
    except ValueError:
        pass

    # Resolve DNS if available and ensure no private/loopback address is returned
    try:
        infos = socket.getaddrinfo(hostname, None, proto=socket.IPPROTO_TCP)
        if not infos:
            return False
        for info in infos:
            sockaddr = info[4]
            if sockaddr and _is_disallowed_ip(sockaddr[0]):
                return False
    except OSError:
        return False

    return True


def encode_hs256_jwt(payload: dict, secret: str, ttl_seconds: int = 86400) -> str:
    """Create a signed HS256 JWT token using Python stdlib."""
    import base64
    import hashlib
    import hmac
    import json
    import time

    if not secret or not str(secret).strip():
        raise ValueError("JWT secret must not be empty")

    now = int(time.time())
    claims = {**payload, "iat": now, "exp": now + int(ttl_seconds)}

    def _b64url(obj: dict) -> str:
        raw = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")

    header_b64 = _b64url({"alg": "HS256", "typ": "JWT"})
    payload_b64 = _b64url(claims)
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).rstrip(b"=").decode("ascii")
    return f"{header_b64}.{payload_b64}.{sig_b64}"


def hash_password(password: str) -> str:
    """Hash a password with random 16-byte salt using PBKDF2-SHA256."""
    import hashlib
    import os
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 210_000)
    return f"pbkdf2_sha256$210000${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored PBKDF2-SHA256 hash in constant time."""
    import hashlib
    import hmac
    try:
        scheme, iters_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt_hex),
            int(iters_str),
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False
