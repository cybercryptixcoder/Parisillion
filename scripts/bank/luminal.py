# Luminal client from the project luminal guide (section 7). Key from LUMINAL_API_KEY only.
import json, os, random, socket, ssl, time, urllib.error, urllib.request, threading

BASE = os.environ.get("LUMINAL_BASE_URL", "https://flash.luminal.cloud/v1").rstrip("/")
MODEL = os.environ.get("HELIX_FLASH_MODEL", "deepseek-ai/DeepSeek-V4.1-Flash")
KEY = os.environ["LUMINAL_API_KEY"]
EFFORTS = ["none", "low", "medium", "high", "xhigh", "ultra", "max"]
SLOTS = threading.BoundedSemaphore(8)           # at most 8 calls at once (well under the surge limit of ~13)

try:
    import truststore
    CTX = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
except ImportError:
    CTX = ssl.create_default_context()

class LuminalError(Exception):
    def __init__(self, status, message, retryable=False):
        super().__init__(message); self.status, self.retryable = status, retryable

def prepare(payload, effort="none", max_tokens=8000):
    p = dict(payload, model=MODEL, stream=True, stream_options={"include_usage": True})
    p["reasoning_effort"] = effort if effort in EFFORTS else "none"
    p["max_tokens"] = int(p.get("max_tokens") or max_tokens)
    if p["reasoning_effort"] != "none":
        if isinstance(p.get("tool_choice"), dict) or p.get("tool_choice") == "required":
            p["tool_choice"] = "auto"            # forced calls are refused while thinking
        p["max_tokens"] += 24000                 # room for the thinking
    p["max_tokens"] = max(1, min(393216, p["max_tokens"]))
    return p

def _open(path, body=None, timeout=240):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"})
    try:
        return urllib.request.urlopen(req, timeout=timeout, context=CTX)
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="replace")
        raise LuminalError(e.code, f"{e.code}: {raw[:300] or e.headers.get('x-reject-reason')}",
                           retryable=e.code in (429, 500, 502, 503, 504))
    except (urllib.error.URLError, socket.timeout, ConnectionError, OSError) as e:
        raise LuminalError(502, f"connection: {e}", retryable=True)

def assemble(lines):
    """A streamed answer, put back together in the usual non-streamed shape."""
    content, reasoning, calls, usage, finish, seen = [], [], {}, None, None, False
    for line in lines:
        line = (line.decode(errors="replace") if isinstance(line, bytes) else line).strip()
        if not line.startswith("data:"):
            continue                              # blank lines and ": ping"
        data = line[5:].strip()
        if data == "[DONE]":
            break
        chunk = json.loads(data)
        if chunk.get("error"):
            raise LuminalError(502, f"mid-stream error: {chunk['error']}", retryable=True)
        seen = True
        usage = chunk.get("usage") or usage
        for ch in chunk.get("choices") or []:
            finish = ch.get("finish_reason") or finish
            d = ch.get("delta") or {}
            content.append(d.get("content") or ""); reasoning.append(d.get("reasoning_content") or "")
            for tc in d.get("tool_calls") or []:
                c = calls.setdefault(tc.get("index", 0), {"id": "", "type": "function", "function": {"name": "", "arguments": ""}})
                c["id"] = tc.get("id") or c["id"]
                c["function"]["name"] += (tc.get("function") or {}).get("name") or ""
                c["function"]["arguments"] += (tc.get("function") or {}).get("arguments") or ""
    if not seen:
        raise LuminalError(502, "empty answer", retryable=True)
    msg = {"role": "assistant", "content": "".join(content), "reasoning_content": "".join(reasoning)}
    if calls:
        msg["tool_calls"] = [calls[i] for i in sorted(calls)]
    return {"choices": [{"index": 0, "message": msg, "finish_reason": finish}], "usage": usage or {}}

def complete(payload, effort="none", tries=4):
    """One whole answer: streamed underneath, retried when Luminal says it's temporary."""
    p = prepare(payload, effort)
    for i in range(tries):
        try:
            with SLOTS:
                with _open("/chat/completions", p) as r:
                    return assemble(r)
        except LuminalError as e:
            if not e.retryable or i == tries - 1:
                raise
        except (socket.timeout, ConnectionError, OSError):
            if i == tries - 1:
                raise
        time.sleep(min(20, 2 * 2 ** i) + random.random())

def balance():
    with _open("/balance", timeout=20) as r:
        d = json.loads(r.read())
    return d.get("available_units", 0) / d.get("units_per_usd", 1e10)

