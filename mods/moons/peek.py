#!/usr/bin/env python3
"""Which OTHER spaces (projects) is each Claude Code agent touching right now?

usage: peek.py '<json>'   json = {"home": "/Users/x", "window": 180,
                                   "agents": [{"address": "t1", "space": "sp1", "cwd": "/a/b"}],
                                   "spaces": [{"id": "sp1", "folder": "/a/b"}]}
prints {"t1": ["sp2"], ...}. Reads ONLY the file paths in recent tool calls of the newest
session log for each agent's folder; prompt and reply text are never read or printed."""
import json, os, re, sys, time
from datetime import datetime

cfg = json.loads(sys.argv[1])
home = cfg["home"].rstrip("/")
window = cfg.get("window", 180)
spaces = [(s["id"], s["folder"].rstrip("/")) for s in cfg["spaces"] if s["folder"].rstrip("/") not in ("", home)]
spaces.sort(key=lambda s: -len(s[1]))  # longest folder wins

def space_of(path):
    for sid, folder in spaces:
        if path == folder or path.startswith(folder + "/"):
            return sid
    return None

def expand(p):
    return home + p[1:] if p.startswith("~/") else p

def paths_in(inp):
    out = []
    for k in ("file_path", "path", "notebook_path", "cwd"):
        v = inp.get(k)
        if isinstance(v, str):
            out.append(expand(v))
    cmd = inp.get("command")
    if isinstance(cmd, str):
        out += [expand(t) for t in re.findall(r"(?:(?<=\s)|^|['\"=])(~?/[\w./@+-]+)", cmd)]
    return out

def newest_log(cwd):
    d = os.path.expanduser("~/.claude/projects/" + re.sub(r"[^A-Za-z0-9]", "-", cwd))
    try:
        files = [os.path.join(d, f) for f in os.listdir(d) if f.endswith(".jsonl")]
        f = max(files, key=os.path.getmtime)
        return f if time.time() - os.path.getmtime(f) < 900 else None
    except (OSError, ValueError):
        return None

def ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0

result = {}
for a in cfg["agents"]:
    hits = set()
    cwd = a.get("cwd") or ""
    own = a.get("space")
    here = space_of(cwd) if cwd else None
    if here and here != own:
        hits.add(here)  # the shell itself sits in another project
    log = newest_log(cwd) if cwd else None
    if log:
        with open(log, "rb") as fh:
            fh.seek(0, 2)
            size = fh.tell()
            fh.seek(max(0, size - 400_000))
            lines = fh.read().decode("utf-8", "ignore").splitlines()[1:]
        now = time.time()
        for line in lines:
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("type") != "assistant" or now - ts(e.get("timestamp", "")) > window:
                continue
            content = (e.get("message") or {}).get("content")
            if not isinstance(content, list):
                continue
            for b in content:
                if isinstance(b, dict) and b.get("type") == "tool_use" and isinstance(b.get("input"), dict):
                    for p in paths_in(b["input"]):
                        sid = space_of(p)
                        if sid and sid != own:
                            hits.add(sid)
    if hits:
        result[a["address"]] = sorted(hits)
print(json.dumps(result))
