#!/usr/bin/env python3
"""Generate pixel-art SVGs for the Moons layout. Replace the output with real art later;
keep the file names and the layout keeps working."""
import math, random, sys, os
OUT = sys.argv[1]
def svg(w, h, px):
    r = "".join(f'<rect x="{x}" y="{y}" width="1" height="1" fill="{c}"/>' for (x, y), c in sorted(px.items(), key=lambda k:(k[0][1],k[0][0])))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" shape-rendering="crispEdges">{r}</svg>'
def save(name, s):
    open(os.path.join(OUT, name), "w").write(s)

def sphere(n, ramp, seed, bands=False, craters=0, ring=None):
    rnd = random.Random(seed); px = {}
    c = (n - 1) / 2; R = n / 2 - 0.4
    lx, ly = -0.5, -0.6
    for y in range(n):
        for x in range(n):
            dx, dy = x - c, y - c
            d = math.hypot(dx, dy)
            if d > R: continue
            nz = math.sqrt(max(0, 1 - (d / R) ** 2))
            nx, ny = dx / R, dy / R
            lit = nx * lx + ny * ly + nz * 0.7
            i = 0 if lit > 0.75 else 1 if lit > 0.35 else 2 if lit > -0.05 else 3
            if bands and (y + int(rnd.random() * 0.01)) % 6 in (2, 3) and i in (1, 2): i = min(3, i + 1)
            px[(x, y)] = ramp[i]
    for _ in range(craters):
        for _try in range(30):
            cx, cy = rnd.randint(2, n - 4), rnd.randint(2, n - 4)
            if (cx, cy) in px and (cx + 1, cy + 1) in px and (cx + 1, cy) in px:
                px[(cx, cy)] = ramp[3]; px[(cx + 1, cy)] = ramp[3]; px[(cx, cy + 1)] = ramp[2]; break
    # outline darkening on the shadow rim
    return px

PAL = {
  "ember":  ["#ffb38a", "#e0563a", "#a63a2e", "#5c2024"],
  "gold":   ["#fff0a8", "#e8c25a", "#a8863a", "#5c4a22"],
  "blue":   ["#c4e0ff", "#8fb4d6", "#5a7fa6", "#2c4262"],
  "pewter": ["#d8dce0", "#a3a8ae", "#6c727c", "#363a44"],
}
# moons (status)
for st, ramp in PAL.items():
    save(f"moon-{st}.svg", svg(14, 14, sphere(14, ramp, st, craters=3)))

# random-colour moons (one is picked per agent by hash of its address)
MOONS = [
  ["#ffd0b0", "#f08a5a", "#b04a32", "#5a2420"],  # orange
  ["#fff0a8", "#e8c25a", "#a8863a", "#5c4a22"],  # yellow
  ["#d0f5b0", "#7fd05a", "#3f8a3a", "#1c4a22"],  # green
  ["#b8f0e8", "#5fc2c0", "#2f7f88", "#15404a"],  # cyan
  ["#c4e0ff", "#6f9fe0", "#3a5aa8", "#1c2a62"],  # blue
  ["#e0c8ff", "#a77fe0", "#6a4aa8", "#2e2164"],  # purple
  ["#ffc2e0", "#e06fa8", "#a03a72", "#4a1a3a"],  # pink
  ["#ffb8b0", "#e0564a", "#a02e32", "#521a22"],  # red
  ["#f0f0f0", "#b8bcc8", "#787c90", "#383a4c"],  # silver
]
for i, ramp in enumerate(MOONS):
    save(f"moon-c{i}.svg", svg(14, 14, sphere(14, ramp, 200 + i, craters=3)))
# gold moon gets a tiny check-free ring? keep simple.
# blocked halo: pixel ring of dim ember
def halo(n, color, step=2):
    px = {}; c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            d = math.hypot(x - c, y - c)
            if n / 2 - 2.2 < d < n / 2 - 0.4 and (x + y) % step == 0: px[(x, y)] = color
    return px
save("halo-blocked.svg", svg(30, 30, halo(30, "#ff6a4a", 1)))
save("halo-working.svg", svg(30, 30, halo(30, "#8fb4d6", 1)))

save("halo-done.svg", svg(30, 30, halo(30, "#ffd84a", 1)))
# check badge: gold disc with a dark tick
bp = {}
for y in range(11):
    for x in range(11):
        if math.hypot(x - 5, y - 5) <= 5.2: bp[(x, y)] = "#e8c25a" if math.hypot(x - 5, y - 5) > 4.2 else "#ffd84a"
for p in [(2,5),(3,6),(4,7),(5,6),(6,5),(7,4),(8,3)]: bp[p] = "#3a2a08"
save("badge-done.svg", svg(11, 11, bp))
save("halo-focus.svg", svg(24, 24, {k: "#b49cff" for k in halo(24, "x", 3)}))
# planets (spaces) - several palettes picked by hash of the space id
PLANETS = [
  ["#d9c6ff", "#9b7fe0", "#5e4aa8", "#2a2160"],  # violet
  ["#ffd6a8", "#e09a5a", "#a05a32", "#4a2a20"],  # rust
  ["#b8f0d8", "#5fc2a0", "#2f7f70", "#15403f"],  # teal
  ["#ffc2d9", "#e0709a", "#a03a6a", "#4a1a38"],  # rose
  ["#c8d8ff", "#6f8fe0", "#3a52a8", "#1a2460"],  # indigo
  ["#e6e6c8", "#b0b080", "#6c6c4a", "#34341e"],  # dust
]
for i, ramp in enumerate(PLANETS):
    save(f"planet-{i}.svg", svg(32, 32, sphere(32, ramp, 100 + i, bands=(i % 2 == 0), craters=4)))
# dark sky: starfield
rnd = random.Random(7); px = {}
for _ in range(110):
    x, y = rnd.randrange(160), rnd.randrange(160)
    px[(x, y)] = rnd.choice(["#2a2e48", "#3a3f5c", "#4a5078", "#6a70a0", "#9aa0d0"])
for _ in range(5):
    x, y = rnd.randrange(2, 158), rnd.randrange(2, 158)
    for dx, dy in [(0,0),(1,0),(-1,0),(0,1),(0,-1)]: px[(x+dx, y+dy)] = "#4a5078" if (dx,dy)!=(0,0) else "#9aa0d0"
save("stars.svg", svg(160, 160, px))
# tiny icons
def icon(rows, color="#fff"):
    px = {(x, y): color for y, r in enumerate(rows) for x, ch in enumerate(r) if ch == "#"}
    return svg(len(rows[0]), len(rows), px)
save("gear.svg", icon(["..#..#..", ".######.", "###..###", "#......#", "#......#", "###..###", ".######.", "..#..#.."]))
save("plus.svg", icon(["..##..", "..##..", "######", "######", "..##..", "..##.."]))
