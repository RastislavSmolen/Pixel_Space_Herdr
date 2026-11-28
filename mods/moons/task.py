#!/usr/bin/env python3
"""What is each Claude Code agent working on? = the LAST message the person sent it.

usage: task.py '<json>'  json = {"agents": [{"address": "t1", "cwd": "/a/b"}]}
prints {"t1": "short label", ...}. Each agent's own session is found via its terminal's
foreground claude pid (hc get) -> ~/.claude/sessions/<pid>.json -> sessionId -> log.
The last message is compressed to a short label by plain local rules (no model, no cost)."""
import glob, hashlib, json, os, re, subprocess, sys, time

cfg = json.loads(sys.argv[1])

def newest_log(cwd):
    d = os.path.expanduser("~/.claude/projects/" + re.sub(r"[^A-Za-z0-9]", "-", cwd))
    try:
        files = [os.path.join(d, f) for f in os.listdir(d) if f.endswith(".jsonl")]
        f = max(files, key=os.path.getmtime)
        return f if time.time() - os.path.getmtime(f) < 6 * 3600 else None
    except (OSError, ValueError):
        return None

def text_of(e):
    if e.get("type") != "user" or e.get("isMeta") or e.get("isSidechain"):
        return ""
    c = (e.get("message") or {}).get("content")
    if isinstance(c, list):
        c = " ".join(b.get("text", "") for b in c if isinstance(b, dict) and b.get("type") == "text")
    if not isinstance(c, str):
        return ""
    c = re.sub(r"<(system-reminder|local-command-caveat|pasted_content)[^>]*>.*?</\1>", "", c, flags=re.S).strip()
    if not c or c.startswith("<") or c.startswith("[Request interrupted") or c.startswith("This session is being continued"):
        return ""
    c = re.sub(r"\[(?:image|Image)[^\]]*\]", "", c)
    return " ".join(c.split())[:300]

HC = os.path.expanduser("~/.local/bin/hc")

def own_log(addr):
    try:
        r = subprocess.run([HC, "get", addr, "--json"], capture_output=True, text=True, timeout=4)
        pid = json.loads(r.stdout)["foreground"]["pid"]
        sid = json.load(open(os.path.expanduser(f"~/.claude/sessions/{pid}.json")))["sessionId"]
        m = glob.glob(os.path.expanduser(f"~/.claude/projects/*/{sid}.jsonl"))
        return m[0] if m else None
    except Exception:
        return None

FILLER = re.compile(r"^(?:(?:ok(?:ay)?|hey|hi|so|and|also|now|well|oh sorry|sorry|yes|yeah|please|pls|can you|could you|would you|will you|i would like(?: you)? to|i'd like(?: you)? to|i want(?: you)? to|i need(?: you)? to|i wanna|let'?s|lets|go ahead and|try to|just)\b[\s,.:;-]*)+", re.I)
STOP = {"the", "a", "an", "to", "of", "that", "this", "it", "is", "are", "be", "so", "just", "really", "my", "me", "i", "you"}

def compress(t):
    """Free, local: drop politeness, keep the first clause, cap by words."""
    t = re.sub(r"https?://\S+|`", "", t)
    t = FILLER.sub("", t.strip())
    t = re.split(r"(?<=[.!?])\s|\s[-\u2013\u2014]\s|[;\n]", t)[0]
    words = t.split()
    while words and words[-1].lower().strip(".,") in STOP:
        words.pop()
    out = ""
    for w in words:
        if len(out) + len(w) + 1 > 44:
            break
        out += (" " if out else "") + w
    return (out or t[:44]).strip(" .,:;").lower()

out = {}
for a in cfg["agents"]:
    log = own_log(a["address"]) or newest_log(a.get("cwd") or "")
    if not log:
        continue
    with open(log, "rb") as fh:
        fh.seek(0, 2)
        fh.seek(max(0, fh.tell() - 600_000))
        lines = fh.read().decode("utf-8", "ignore").splitlines()[1:]
    for line in reversed(lines):
        try:
            t = text_of(json.loads(line))
        except ValueError:
            continue
        if t:
            out[a["address"]] = compress(t)
            break
print(json.dumps(out))
