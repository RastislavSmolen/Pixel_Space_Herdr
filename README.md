# Pixel Space (Moons)

A dark, pixel-art Herdr layout. Every **space is a planet**, every **agent is a
moon** orbiting it. You can tell at a glance what each agent is doing, and which
ones need you.

Built step by step from the [Orrery](https://github.com/isaacin42/herdr-layouts/tree/main/orrery) layout. The art is generated
SVG placeholder pixel art: replace the files in `mods/moons/art/` with your own
(keep the file names) and the layout keeps working.

## What you see

Two halves, no system title bar, near-black violet background.

**Left: the sky.** A starfield with one planet per space, laid out on a grid.
- The **space name** sits in a pill under its planet (`~` shows as `~ home`).
- Each agent is a moon on one of four dashed orbit rings. A moon's colour is
  random but stable (hashed from its address).
- Status is shown by orbit, motion, glow and a label:

| Status | Orbit | Looks like |
| --- | --- | --- |
| blocked (needs you) | innermost | pulsing red halo, pulsing moon, "needs you" |
| done | second | gold halo and a gold check badge, "finished"; the planet's name pill also gets a check |
| working | third | slowly orbits the planet (one lap in about a minute), "working" in blue |
| idle | outermost | still and dim |

- The focused agent has a violet focus ring.
- **Dotted cyan line:** when a working or blocked Claude Code agent has recently
  read or edited files in another project that is also open as a space, a dotted
  line with an arrowhead runs from its moon to that planet, and the moon's label
  shows `> project`.
- Top bar: `MOONS` plus counts per status. Bottom: new space, settings.
- Click a moon to focus that agent (its space and tab open on the right).

**Right: the panel.** A tab rail (space name, tab chips, `+ tab`), the active
tab's terminals, and a pixel-style header on each pane (status dot, program,
title, status, split / zoom / close).

**Top of the right column: Claude usage.** A small widget with the 5-hour and
7-day limits as segmented bars (green, then gold from 60% used, then ember from
85%), "N% left" and time until reset, plus model, context % and session cost.

Fonts: Silkscreen and Press Start 2P (both SIL OFL, bundled).

## Install

Copy the three folders into your Herdr config, then switch to the layout:

```sh
cp -R layouts/moons.json ~/.config/herdr-app/layouts/
cp -R themes/moons.json  ~/.config/herdr-app/themes/
cp -R mods/moons         ~/.config/herdr-app/mods/
herdr-app check mods/moons
herdr-app do layout.switch moons    # or ctrl-shift-l to cycle
```

Art files can take several seconds to appear after a hot reload.

### Optional: the usage widget

The widget reads `~/.claude/herdr/usage.json`, which a Claude Code
**status line** command writes (needs `jq`):

```sh
mkdir -p ~/.claude/herdr
cp tools/usage-statusline.sh ~/.claude/herdr/
chmod +x ~/.claude/herdr/usage-statusline.sh
```

Then add this to `~/.claude/settings.json` (this replaces any status line you
already have; merge by hand if so):

```json
"statusLine": { "type": "command", "command": "~/.claude/herdr/usage-statusline.sh" }
```

Claude Code only reports limits while a session is running, so the widget shows
"no data" until one has run, and a stale note after 15 minutes without updates.

## How it works

- `layouts/moons.json`: root row, `titlebar: "none"`, the `sky` block (mod,
  `window_drag`) and a right column with the `usage` block, the `rail` block
  and the `main` block (`tab: "active"`, pane header = mod role `plaque`).
- `mods/moons/main.js`: one mod, roles `sky`, `rail`, `plaque`, `usage`.
  `mod.json` has `"place": "none"` so it isn't auto-docked.
- `mods/moons/peek.py`: helper run every 6 s. It looks at each working or
  blocked agent's Claude Code session log
  (`~/.claude/projects/<cwd>/*.jsonl`) for file paths touched in the last 3
  minutes, and matches them to other spaces by the live folder of each space's
  first terminal. The home folder and an agent's own space are ignored.
  Local spaces only. Nothing leaves your machine and no tokens are used.
- `mods/moons/task.py`: helper run every 5 s. It gives each moon a short label
  of what its agent is doing: the **last message you sent it**, trimmed by
  plain local rules (politeness dropped, first clause, 44 characters). Each
  agent's own session is found through its terminal's `claude` pid
  (`hc get <t> --json` -> `~/.claude/sessions/<pid>.json` -> session log), so
  agents sharing a folder get their own text. Local only, no model, no cost.
  The label shows under the moon's name and status; the terminal title is the
  fallback.
- `tools/gen_art.py`: regenerates the placeholder art:
  `python3 -I tools/gen_art.py mods/moons/art`.

## Cost and limits

- Only moons that are *working* animate, in ~11° steps every 1.8 s with a short
  snap. It pauses when the window is hidden. Measured: about 3 CPU points more
  than idle with one moon orbiting. A smooth continuous glide cost about 3x that,
  so it was dropped. Pulsing halos use `.loop`, which is cheap only while few
  agents are blocked or done.
- The cross-project line only works for Claude Code agents and a 3-minute window.
- Six planet palettes, so two planets can share a colour. With many moons on one
  planet, labels can overlap.
