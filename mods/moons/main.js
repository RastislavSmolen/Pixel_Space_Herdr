// Moons: spaces are planets, agents are moons orbiting their space's planet.
// Orbit distance is status: blocked closest (needs you), then done, working, idle.
// Moons keep a fixed angle, so only a status change moves one (a native glide).
// Roles from the layout props: sky (the left half), rail (over the terminals),
// plaque (a pane's header).

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, agents, spaces, panes, focused, props, run, settings, setAgentOrder, window, readTextFile, home, appHome, exec, panes as _panes } from "herdr";

const ART = "mods/moons/art";
const PIX = "Silkscreen";
const TITLE = "Press Start 2P";

const C = {
  void: "#05040c",
  panel: "#0d0b1a",
  line: "#2c2650",
  lineHi: "#4a4286",
  violet: "#b49cff",
  text: "#e4e0fa",
  muted: "#a8a4cc",
  dim: "#6a6890",
  ember: "#e0563a",
  gold: "#e8c25a",
  blue: "#8fb4d6",
  pewter: "#a3a8ae",
};
const RANK = { blocked: 0, done: 1, working: 2, idle: 3, unknown: 3 };
const WORD = { blocked: "needs you", done: "finished", working: "working", idle: "idle", unknown: "idle" };
const INK = { blocked: C.ember, done: C.gold, working: C.blue, idle: C.pewter, unknown: C.pewter };

const ORBIT_STEP_RAD = 0.19; // ~11 degrees per tick, one lap in about 57s
const ORBIT_STEP = { blocked: 0, done: 1, working: 2, idle: 3, unknown: 3 };

// what the agent says it is doing: its terminal title, minus spinner/glyph prefixes and its own name
function taskOf(a) {
  const t = (a.title || "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  if (!t || t.toLowerCase() === (a.program?.name || "").toLowerCase() || /^(claude( code)?|~|zsh|bash)$/i.test(t)) return "";
  return t.toLowerCase();
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 10007;
}

function iconButton(id, icon, label, fn) {
  return h_flex()
    .id(id)
    .flex_none()
    .gap(6)
    .px(8)
    .h(22)
    .items_center()
    .bg("#120f24")
    .border(1)
    .border_color(C.lineHi)
    .text_color(C.violet)
    .font_family(PIX)
    .text_size(11)
    .cursor_pointer()
    .hover((s) => s.bg("#241e4a"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      fn();
    })
    .child(svg(`${ART}/${icon}.svg`).size(10).text_color(C.violet))
    .child(div().child(label));
}

class Sky {
  init(_p, cx) {
    this.size = { width: 900, height: 800 };
    this.tasks = {}; // agent address -> last message sent to it
    this.peeks = {}; // agent address -> [space ids it is looking into]
    this.pos = {};
    this.moonPos = {};
    this.spin = {}; // agent address -> radians travelled while working (kept when it stops)
    // Stepped orbit: working moons advance one small arc per tick and glide there (a native
    // transition), so this costs about one redraw every 1.8s, and nothing when no agent works.
    if (!checking()) {
      cx.timer.every(1800, (cx) => {
        if (window()?.visible === false) return;
        let moved = false;
        for (const a of agents()) {
          if (a.status === "working") {
            this.spin[a.address] = ((this.spin[a.address] ?? 0) + ORBIT_STEP_RAD) % (Math.PI * 2);
            moved = true;
          }
        }
        if (moved) cx.notify();
      });
    }
    const pollTasks = (cx) => {
      const cwd = new Map(_panes().map((p) => [p.terminal, p.cwd]));
      const payload = { agents: agents().map((a) => ({ address: a.address, cwd: cwd.get(a.address) ?? "" })) };
      cx.spawn(async (cx) => {
        try {
          const r = await exec("python3", ["-I", `${appHome()}/mods/moons/task.py`, JSON.stringify(payload)], { timeout: 8000 });
          const next = JSON.parse(r.stdout || "{}");
          if (JSON.stringify(next) !== JSON.stringify(this.tasks)) { this.tasks = next; cx.notify(); }
        } catch (e) { /* keep the last answer */ }
      });
    };
    if (!checking()) { pollTasks(cx); cx.timer.every(5000, (cx) => pollTasks(cx)); }
    const poll = (cx) => {
      const live = agents().filter((a) => a.status === "working" || a.status === "blocked");
      if (!live.length) {
        if (Object.keys(this.peeks).length) { this.peeks = {}; cx.notify(); }
        return;
      }
      const cwd = new Map(_panes().map((p) => [p.terminal, p.cwd]));
      const payload = {
        home: home(),
        window: 180,
        agents: live.map((a) => ({ address: a.address, space: a.space, cwd: cwd.get(a.address) ?? "" })),
        spaces: spaces().filter((x) => !x.machine).map((x) => {
          // a space's project = where its first terminal is now (how Herdr names it), not where it was created
          const tabIds = x.tabs.map((t) => t.id);
          const first = _panes().find((p) => p.terminal && tabIds.includes(p.tab) && p.cwd);
          return { id: x.id, folder: first?.cwd ?? x.folder };
        }),
      };
      cx.spawn(async (cx) => {
        try {
          const r = await exec("python3", ["-I", `${appHome()}/mods/moons/peek.py`, JSON.stringify(payload)], { timeout: 8000 });
          const next = JSON.parse(r.stdout || "{}");
          if (JSON.stringify(next) !== JSON.stringify(this.peeks)) { this.peeks = next; cx.notify(); }
        } catch (e) { /* keep the last answer */ }
      });
    };
    if (!checking()) { poll(cx); cx.timer.every(6000, (cx) => poll(cx)); }
  }

  peekLines(list) {
    const out = [];
    for (const [addr, targets] of Object.entries(this.peeks)) {
      const m = list.find((x) => x.a.address === addr);
      const from = this.moonPos[addr];
      if (!m || !from) continue;
      for (const sid of targets) {
        const to = this.pos[sid];
        if (!to) continue;
        const dx = to.cx - from.x, dy = to.cy - from.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist, uy = dy / dist;
        const start = 20, end = dist - (to.P / 2 + 8);
        const dots = [];
        for (let d = start, i = 0; d < end; d += 11, i++) {
          dots.push(div().absolute().left(from.x + ux * d - 2).top(from.y + uy * d - 2).w(4).h(4).bg("#7fd4d0"));
        }
        // arrow head: a short chevron of bigger dots at the target planet
        const tx = to.cx - ux * (to.P / 2 + 8), ty = to.cy - uy * (to.P / 2 + 8);
        for (const [k, w] of [[0, 8], [-9, 6], [-17, 4]]) {
          dots.push(div().absolute().left(tx + ux * k - w / 2).top(ty + uy * k - w / 2).w(w).h(w).bg("#a8ece8"));
        }
        out.push(div().absolute().left(0).top(0).size_full().loop("opacity", { from: 0.6, to: 1, period: 1400 }).children(dots));
      }
    }
    return out;
  }

  planetCell(sp, list, cell, active) {
    const { x, y, w, h } = cell;
    const label = 22;
    const cx = x + w / 2;
    const cy = y + (h - label) / 2;
    const room = Math.min(w, h - label) / 2 - 6;
    const P = room > 150 ? 96 : 64;
    this.pos[sp.id] = { cx, cy, P };
    const mine = list.filter((m) => m.a.space === sp.id).sort((a, b) => (a.a.address < b.a.address ? -1 : 1));
    const MD = 28;
    const base = P / 2 + MD / 2 + 10;
    let gap = 26;
    // squeeze the orbits to fit the cell, never below 12px apart
    const outer = base + gap * 3 + MD / 2;
    if (outer > room) gap = Math.max(12, (room - MD / 2 - base) / 3);

    const out = [];
    for (let k = 0; k <= 3; k++) {
      const r = base + gap * k;
      out.push(
        div().absolute().left(cx - r).top(cy - r).w(r * 2).h(r * 2).rounded(r).border(1).border_dashed()
          .border_color(k === 0 && mine.some((m) => m.st === "blocked") ? "#e0563a88" : "#2c265099"),
      );
    }
    const pid = hash(sp.id) % 6;
    out.push(
      div()
        .id(`moons-planet-${sp.id}`)
        .absolute()
        .left(cx - P / 2)
        .top(cy - P / 2)
        .w(P)
        .h(P)
        .cursor_pointer()
        .on_click(() => run("space.select", { id: sp.id }))
        .tooltip(`${sp.name}${sp.machine ? ` on ${sp.machine}` : ""}`)
        .when(active, (el) => el.child(image(`${ART}/halo-focus.svg`).absolute().left(-P * 0.2).top(-P * 0.2).w(P * 1.4).h(P * 1.4)))
        .child(image(`${ART}/planet-${pid}.svg`).absolute().left(0).top(0).size_full()),
    );
    const nm = sp.name === "~" ? "~ home" : sp.name;
    out.push(
      div()
        .id(`moons-name-${sp.id}`)
        .absolute()
        .left(cx - 100)
        .top(cy + P / 2 + 14)
        .w(200)
        .flex()
        .justify_center()
        .child(
          div()
            .px(8)
            .py(3)
            .bg("#0a0814E6")
            .border(1)
            .border_color(active ? C.violet : C.line)
            .font_family(PIX)
            .text_size(14)
            .text_color(active ? C.violet : C.text)
            .truncate()
            .cursor_pointer()
            .on_click(() => run("space.select", { id: sp.id }))
            .flex()
            .gap(6)
            .items_center()
            .when(mine.some((m) => m.st === "done"), (el) => el.child(image(`${ART}/badge-done.svg`).w(14).h(14)))
            .child(`${nm}${sp.machine ? ` @${sp.machine}` : ""}`),
        ),
    );

    const fa = focused()?.terminal;
    mine.forEach((m, i) => {
      const r = base + gap * ORBIT_STEP[m.st];
      const ang = -Math.PI / 2 + i * 2.399 + (hash(sp.id) / 10007) * 6.28 + (this.spin[m.a.address] ?? 0);
      const mx = cx + r * Math.cos(ang);
      const my = cy + r * Math.sin(ang);
      this.moonPos[m.a.address] = { x: mx, y: my };
      const right = Math.cos(ang) >= -0.1;
      const LW = 190;
      const isF = m.a.address === fa;
      const name = (m.a.tab_name || m.a.program?.name || "agent").toLowerCase();
      out.push(
        div()
          .id(`moons-moon-${m.a.address}`)
          .absolute()
          .left(mx - MD / 2)
          .top(my - MD / 2)
          .w(MD)
          .h(MD)
          .transition("left", { duration: 350, easing: "ease-out" })
          .transition("top", { duration: 350, easing: "ease-out" })
          .cursor_pointer()
          .on_click(() => run("agent.focus", { terminal: m.a.address }))
          .tooltip(`${m.a.program?.name ?? "agent"} · ${sp.name} / ${m.a.tab_name}: ${WORD[m.st]}`)
          .when(m.st === "blocked", (el) => el.child(image(`${ART}/halo-blocked.svg`).absolute().left(-MD * 0.5).top(-MD * 0.5).w(MD * 2).h(MD * 2).loop("opacity", { from: 0.1, to: 1, period: 900 })))
          .when(m.st === "done", (el) =>
            el
              .child(image(`${ART}/halo-done.svg`).absolute().left(-MD * 0.4).top(-MD * 0.4).w(MD * 1.8).h(MD * 1.8).loop("opacity", { from: 0.55, to: 1, period: 2200 }))
              .child(image(`${ART}/badge-done.svg`).absolute().left(MD - 8).top(-8).w(22).h(22)),
          )
          .when(isF, (el) => el.child(image(`${ART}/halo-focus.svg`).absolute().left(-MD * 0.25).top(-MD * 0.25).w(MD * 1.5).h(MD * 1.5)))
          .child(image(`${ART}/moon-c${hash(m.a.address) % 9}.svg`).absolute().left(0).top(0).size_full().when(m.st === "blocked", (im) => im.loop("opacity", { from: 0.6, to: 1, period: 900 })))
          .child(
            v_flex()
              .absolute()
              .top(MD / 2 - 6)
              .w(LW)
              .when(right, (el) => el.left(MD + 4))
              .when(!right, (el) => el.left(-LW - 4).items_end())
              .child(div().font_family(PIX).text_size(10).text_color(isF ? C.text : INK[m.st]).truncate().child(name))
              .when(m.st === "done", (el) => el.child(div().font_family(PIX).text_size(10).text_color(C.gold).child("finished")))
              .when((this.peeks[m.a.address] ?? []).length > 0, (el) =>
                el.child(div().font_family(PIX).text_size(9).text_color("#7fd4d0").truncate().child(`> ${(this.peeks[m.a.address] ?? []).map((id) => spaces().find((x) => x.id === id)?.name ?? "?").join(", ")}`)),
              )
              .when(m.st === "working", (el) =>
                el.child(div().font_family(PIX).text_size(9).text_color(C.blue).child("working")),
              )
              .when(!!(this.tasks[m.a.address] || taskOf(m.a)), (el) =>
                el.child(div().font_family(PIX).text_size(9).text_color(C.muted).child((this.tasks[m.a.address] || taskOf(m.a)))),
              ),
          ),
      );
    });
    return out;
  }

  render() {
    const { width: W, height: H } = this.size;
    const all = spaces();
    const list = agents().map((a) => {
      const st = RANK[a.status] !== undefined ? a.status : "unknown";
      return { a, st };
    });
    setAgentOrder([...list].sort((x, y) => RANK[x.st] - RANK[y.st]).map((m) => m.a.address));

    const top = 64, bottom = 44;
    const n = Math.max(1, all.length);
    const aw = W - 24, ah = H - top - bottom;
    const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * aw) / Math.max(1, ah)))));
    const rows = Math.ceil(n / cols);
    const cw = aw / cols, ch = ah / rows;
    this.pos = {};
    this.moonPos = {};
    const cells = all.flatMap((sp, i) =>
      this.planetCell(sp, list, { x: 12 + (i % cols) * cw, y: top + Math.floor(i / cols) * ch, w: cw, h: ch }, sp.active),
    );
    const lines = this.peekLines(list);
    const count = (s) => list.filter((m) => m.st === s).length;
    const chip = (color, text) =>
      h_flex().gap(6).items_center()
        .child(div().w(8).h(8).bg(color))
        .child(div().font_family(PIX).text_size(11).text_color(C.muted).child(text));

    return div()
      .id("moons-sky")
      .relative()
      .size_full()
      .overflow_hidden()
      .on_size_change((s, cx) => {
        // reported px already include the app zoom; sizes set below get it applied again
        const z = Number(settings()?.zoom) || 1;
        const sz = { width: s.width / z, height: s.height / z };
        if (Math.abs(sz.width - this.size.width) > 1 || Math.abs(sz.height - this.size.height) > 1) {
          this.size = sz;
          cx.notify();
        }
      })
      .child(image(`${ART}/stars.svg`).absolute().left(0).top(0).size_full())
      .children(lines)
      .children(cells)
      .child(
        h_flex().absolute().left(20).top(22).gap(16).items_center()
          .child(div().font_family(TITLE).text_size(14).text_color(C.violet).child("MOONS"))
          .child(chip(C.ember, `${count("blocked")} need you`))
          .child(chip(C.gold, `${count("done")} done`))
          .child(chip(C.blue, `${count("working")} working`))
          .child(chip(C.pewter, `${count("idle") + count("unknown")} idle`)),
      )
      .child(
        h_flex().absolute().left(20).bottom(12).gap(10)
          .child(iconButton("moons-new", "plus", "new space", () => run("space.new", {})))
          .child(iconButton("moons-settings", "gear", "settings", () => run("app.settings", {}))),
      );
  }
}

class Rail {
  render() {
    const s = spaces().find((x) => x.active);
    const tabs = s?.tabs ?? [];
    return h_flex()
      .id("moons-rail")
      .size_full()
      .px(14)
      .gap(12)
      .items_center()
      .border_b(1)
      .border_color(C.line)
      .child(div().flex_none().font_family(TITLE).text_size(11).text_color(C.violet).child(s ? s.name : "no space"))
      .child(
        h_flex().flex_1().min_w(0).gap(6).children(
          tabs.map((t) =>
            div()
              .id(`moons-tab-${t.id}`)
              .flex_none()
              .px(8)
              .py(3)
              .font_family(PIX)
              .text_size(11)
              .text_color(t.active ? C.void : C.muted)
              .bg(t.active ? C.violet : "#120f24")
              .border(1)
              .border_color(t.active ? C.violet : C.line)
              .cursor_pointer()
              .on_click(() => run("tab.select", { id: t.id }))
              .child(String(t.name)),
          ),
        ),
      )
      .child(iconButton("moons-newtab", "plus", "tab", () => run("tab.new", {})));
  }
}

class Plaque {
  render() {
    const id = props()?.pane;
    const p = panes().find((x) => x.pane === id);
    if (!p) return div();
    const st = p.status && WORD[p.status] ? p.status : null;
    const lit = p.focused;
    const name = (p.program?.name || "shell").toLowerCase();
    const title = p.title && p.title !== p.program?.name ? p.title.replace(/^[^\p{L}\p{N}]+/u, "") : "";
    const act = (key, word, fn) =>
      div().id(`moons-${key}-${id}`).flex_none().px(6).font_family(PIX).text_size(11)
        .text_color(lit ? C.violet : C.dim).cursor_pointer()
        .hover((s) => s.text_color(C.text))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); fn(); })
        .child(word);
    return h_flex()
      .id(`moons-plaque-${id}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(lit ? "#1a1636" : "#0d0b1a")
      .border_b(1)
      .border_color(lit ? C.violet : C.line)
      .on_click((e) => run(e.click_count >= 2 ? "pane.zoom" : "pane.focus", { pane: id }))
      .child(div().flex_none().w(8).h(8).bg(st ? INK[st] : C.line))
      .child(div().flex_none().font_family(PIX).text_size(12).text_color(lit ? C.violet : C.muted).child(name))
      .child(div().flex_1().min_w(0).truncate().font_family(PIX).text_size(10).text_color(C.dim).child(title))
      .when(Boolean(st), (el) => el.child(div().flex_none().font_family(PIX).text_size(10).text_color(INK[st]).child(WORD[st])))
      .child(act("split", "split", () => run("pane.split", { direction: "right", pane: id })))
      .child(act("zoom", p.zoomed ? "unzoom" : "zoom", () => run("pane.zoom", { pane: id })))
      .child(act("close", "x", () => run("pane.close", { pane: id })));
  }
}


// ---- Claude usage card (fed by ~/.claude/herdr/usage-statusline.sh)

function fmtLeft(secs) {
  if (secs <= 0) return "now";
  const m = Math.floor(secs / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

class Usage {
  init(_p, cx) {
    this.data = null;
    this.err = null;
    const load = (cx) =>
      cx.spawn(async (cx) => {
        try {
          const txt = await readTextFile(`${home()}/.claude/herdr/usage.json`);
          this.data = JSON.parse(txt);
          this.err = null;
        } catch (e) {
          this.err = "waiting for Claude Code";
        }
        cx.notify();
      });
    load(cx);
    cx.timer.every(20000, (cx) => load(cx));
  }

  bar(label, win) {
    const now = Date.now() / 1000;
    const live = win && win.resets_at > now;
    const used = live ? Math.max(0, Math.min(100, Number(win.used_percentage) || 0)) : 0;
    const left = 100 - used;
    const N = 20;
    const on = Math.round((used / 100) * N);
    const col = used >= 85 ? C.ember : used >= 60 ? C.gold : "#7fd05a";
    const seg = [];
    for (let i = 0; i < N; i++) seg.push(div().flex_1().h(8).bg(i < on ? col : "#1a1636"));
    return v_flex()
      .gap(3)
      .child(
        h_flex().gap(8).items_center()
          .child(div().flex_none().w(24).font_family(PIX).text_size(11).text_color(C.violet).child(label))
          .child(h_flex().flex_1().gap(1).children(seg))
          .child(div().flex_none().w(150).flex().justify_end().font_family(PIX).text_size(11).text_color(C.text)
            .child(live ? `${left}% left · ${fmtLeft(win.resets_at - now)}` : "no data")),
      );
  }

  render() {
    const d = this.data;
    const rl = d?.rate_limits;
    const age = d?.saved_at ? Math.floor(Date.now() / 1000 - d.saved_at) : null;
    return v_flex()
      .id("moons-usage")
      .size_full()
      .px(14)
      .py(8)
      .gap(5)
      .justify_center()
      .child(
        h_flex().gap(10).items_center()
          .child(div().font_family(TITLE).text_size(10).text_color(C.violet).child("CLAUDE"))
          .child(div().flex_1().font_family(PIX).text_size(10).text_color(C.dim).truncate()
            .child(d ? `${d.model?.display_name ?? ""} · ctx ${d.context_window?.used_percentage ?? "?"}% · $${(d.cost?.total_cost_usd ?? 0).toFixed(2)} this session` : this.err ?? "loading")),
      )
      .child(this.bar("5H", rl?.five_hour))
      .child(this.bar("7D", rl?.seven_day))
      .when(age !== null && age > 900, (el) =>
        el.child(div().font_family(PIX).text_size(9).text_color(C.dim).child(`updated ${fmtLeft(age)} ago · refreshes when Claude Code runs`)),
      );
  }
}

const ROLES = { sky: Sky, rail: Rail, plaque: Plaque, usage: Usage };

export default class Moons extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    const R = ROLES[pr.role ?? "sky"];
    this.role = R ? new R() : null;
    this.role?.init?.(pr, cx);
  }
  render(cx) {
    if (!this.role) return div().child(`moons: no role "${props()?.role}"`);
    return this.role.render(cx);
  }
}
