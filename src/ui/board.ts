// The start screen: a departure board with the countries as trains.

import { ACHIEVEMENTS } from "../achievements";
import { sound } from "../audio/sound";
import { readNetwork, type NetworkData } from "../sim/network";
import { COUNTRIES, DAILY_DAYS, DIFF, GUIDE, GUIDE_TARGET, REGION_NAME, TWISTS, type Country } from "../sim/rules";
import type { Difficulty, Mode } from "../sim/types";
import { MAX_STARS, getProfile, isOpen, loadRun, saveProfile, saveRun, today, totalScore, totalStars } from "../store";
import { creations, onShare, shareError, shareState, type Creation } from "../toki";
import { ICON, el, esc, num } from "./dom";
import { helpHtml } from "./help";

/** A network someone published on Toki, opened to look at and build on. */
export interface NetOpen { id: string; name: string; by: string; mine: boolean; data: NetworkData }
export interface Start { country: string; mode: Mode; difficulty: Difficulty; seed: number; twist?: string; resume?: boolean; net?: NetOpen }

/** Opens a published network by its id: the round to start, or a short text saying why not. */
export async function fetchNetwork(id: string): Promise<Start | string> {
  try {
    const c = await creations.get(id);
    const data = c.data ? readNetwork(c.data) : null;
    if (!data) return "This network can't be opened in this version of the game.";
    return { country: data.c, mode: "free", difficulty: "normal", seed: (Math.random() * 2 ** 31) | 0, net: { id: c.id, name: c.name, by: c.by, mine: c.mine, data } };
  } catch (e) { return shareError(e); }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Today's challenge: the same country, rule and map for everyone. */
export function daily(day = today()): { country: Country; twist: (typeof TWISTS)[number]; seed: number } {
  const h = hash("tackt-" + day);
  // The countries of 2.0 join the daily challenge from 21 December 2026, so the challenge of the
  // day 2.0 went live stays the one everyone had already played.
  const pool = day < DAILY_NEW_FROM ? COUNTRIES.filter((c) => !NEW_IN_2.includes(c.id)) : COUNTRIES;
  return { country: pool[h % pool.length], twist: TWISTS[(h >>> 8) % TWISTS.length], seed: h };
}
const DAILY_NEW_FROM = "2026-12-21";
const NEW_IN_2 = ["no", "jv", "ar"];

export class Board {
  root = el("div", "board");
  private tab: Mode = "campaign";
  private timer = 0;
  private modal: HTMLElement | null = null;

  private shareOn = shareState();

  constructor(private onStart: (s: Start) => void) {
    this.root.addEventListener("click", (e) => this.click(e));
    onShare((st) => { if (st !== this.shareOn) { this.shareOn = st; if (!this.modal) this.draw(); } });
    this.draw();
    this.timer = window.setInterval(() => { const c = this.root.querySelector(".bclock"); if (c) c.textContent = this.clock(); }, 10000);
  }

  destroy() { clearInterval(this.timer); this.root.remove(); }

  /** Starts a round from outside the board (a network opened from Toki's page), asking first if one is in progress. */
  offer(s: Start) { this.begin(s); }

  /** A short message in front of the board. */
  notice(text: string) { this.sheet(`<h2>Networks</h2><p class="sub">${esc(text)}</p><div class="menu"><button class="btn primary" data-m="close">All right</button></div>`); }

  private clock() { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }

  private draw() {
    const p = getProfile(), run = loadRun();
    const diff = p.settings.difficulty;
    const stars = totalStars(p);
    const flap = (s: string, i: number) => `<span class="flap" style="animation-delay:${i * 45}ms">${s}</span>`;
    const starsHtml = (n: number) => `${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i>`;
    let rows = "";
    const d0 = new Date();
    const dep = (i: number) => { const d = new Date(d0.getTime() + (3 + i * 7) * 60000); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    const guided = !!p.seen.guide;
    if (this.tab === "campaign") {
      // The guided first line, always at the top of the campaign: the start for new players, practice for everyone else.
      rows += `<button class="brow go first" data-act="guide"><span class="t">${flap(dep(0), 0)}</span><span class="d">${flap(esc(GUIDE.name), 0)}<small>${guided ? "Your first line · done" : "Start here · about two minutes"}</small></span><span class="r"><b>${esc(GUIDE.rule)}</b><br>Draw a line, add a train, carry ${GUIDE_TARGET} travellers.</span><span class="s">${guided ? "✓" : ""}</span><span class="p">${GUIDE_TARGET}</span></button>`;
    }
    if (this.tab === "daily") {
      const d = daily();
      const best = p.daily[today()] ?? 0;
      rows += `<button class="brow go" data-act="daily"><span class="t">${flap(dep(0), 0)}</span><span class="d">${flap(esc(d.country.name), 0)}<small>Today: ${esc(d.twist.name)}. ${esc(d.twist.text)}</small></span><span class="r">${DAILY_DAYS} days · same for everyone<br>Play as often as you like</span><span class="s"></span><span class="p">${best ? num(best) : "–"}</span></button>`;
      rows += `<div class="brow locked" style="pointer-events:none"><span class="t"></span><span class="d" style="white-space:normal"><small>A new challenge every day at midnight UTC. You have played on ${p.dailyDays.length} ${p.dailyDays.length === 1 ? "day" : "days"}.</small></span><span class="r"></span><span class="s"></span><span class="p"></span></div>`;
    } else {
      COUNTRIES.forEach((c, j) => {
        const i = j + (this.tab === "campaign" ? 1 : 0);
        const open = this.tab === "free" || isOpen(c.id, p);
        const st = p.stars[c.id] ?? 0;
        const best = p.best[c.id] ?? 0;
        const remark = !open ? `Opens at ${c.needs} ★<br>You have ${stars}` : `<b>${esc(c.rule)}</b><br>${esc(c.ruleText)}`;
        const last = this.tab === "campaign" ? `<span class="s">${open ? starsHtml(st) : ""}</span><span class="p">${open ? num(c.target[Math.min(2, st)]) : ""}</span>`
          : this.tab === "endless" ? `<span class="s">${open ? starsHtml(st) : ""}</span><span class="p">${best ? num(best) : "–"}</span>` : `<span class="s"></span><span class="p">∞</span>`;
        rows += `<button class="brow${open ? "" : " locked"}" data-act="${open ? "go" : "locked"}" data-id="${c.id}"><span class="t">${flap(open ? dep(i) : "--:--", i)}</span><span class="d">${flap(esc(c.name), i)}<small>${open ? esc(REGION_NAME[c.region]) + " · " + esc(c.rule) : `Opens at ${c.needs} ★`}</small></span><span class="r">${remark}</span>${last}</button>`;
      });
    }
    const head = this.tab === "campaign" ? ["Dep.", "Destination", "Remarks", "Stars", "Next goal"] : this.tab === "endless" ? ["Dep.", "Destination", "Remarks", "Stars", "Best"] : this.tab === "daily" ? ["Dep.", "Destination", "Remarks", "", "Best today"] : ["Dep.", "Destination", "Remarks", "", "Budget"];
    const modeName: Record<Mode, string> = { campaign: "Campaign", endless: "Endless", daily: "Daily challenge", free: "Free build", guide: "First line" };
    this.root.innerHTML = `
      <header><div class="logo">TACKT<i></i></div><div class="right"><span class="bclock">${this.clock()}</span>
        ${this.shareOn !== "off" ? `<button class="netbtn" data-act="nets" aria-label="Networks by players">${ICON.globe}<span>Networks</span></button>` : ""}
        <button class="icon" data-act="ach" aria-label="Achievements">${ICON.medal}</button><button class="icon" data-act="help" aria-label="How to play">${ICON.help}</button></div></header>
      ${!guided && stars === 0 && !run ? `<button class="hero" data-act="guide"><span><b>New here? Lay your first line.</b><small>A guided start in Luxembourg: draw a line, add a train, carry ${GUIDE_TARGET} travellers. About two minutes.</small></span><span class="go">${ICON.play}Start</span></button>` : ""}
      <div class="tabs">${(["campaign", "endless", "daily", "free"] as Mode[]).map((m) => `<button class="${m === this.tab ? "on" : ""}" data-act="tab" data-id="${m}">${m === "daily" ? "Daily" : m === "free" ? "Free build" : modeName[m]}</button>`).join("")}</div>
      ${run ? `<div class="cont"><span>Round in progress<small>${esc(COUNTRIES.find((c) => c.id === run.state.country)?.name ?? "")} · ${modeName[run.state.mode]} · day ${run.state.day + 1}</small></span><button class="btn" data-act="continue">Continue</button><button class="x" data-act="drop" aria-label="Discard the round">×</button></div>` : ""}
      <div class="strip">${this.tab === "campaign" || this.tab === "endless" ? `<div class="seg">${(["easy", "normal", "hard"] as Difficulty[]).map((d) => `<button class="${d === diff ? "on" : ""}" data-act="diff" data-id="${d}">${DIFF[d].name}</button>`).join("")}</div>` : ""}
        <span>${this.tab === "campaign" ? "Carry travellers, earn stars, open new countries." : this.tab === "endless" ? (DIFF[diff].ranked ? "How far can one network go? Scores count for the lists." : "Easy rounds don't count for the lists.") : this.tab === "daily" ? "One country, one twist, the same for everyone." : "No money, no losing. Every country is open."}</span>
        <span class="tot">${this.tab === "endless" ? "TOTAL " + num(totalScore(p)) : "★ " + stars + "/" + MAX_STARS}</span></div>
      <div class="rows"><div class="rowhead"><span>${head[0]}</span><span>${head[1]}</span><span class="hr">${head[2]}</span><span>${head[3]}</span><span style="text-align:right">${head[4]}</span></div>${rows}</div>
      <div class="bfoot"><span>A railway game for <b>Toki</b></span><button class="right" data-act="credits">Credits</button></div>`;
  }

  private sheet(html: string, onClick?: (act: string) => void) {
    this.modal?.remove();
    const m = el("div", "modal");
    m.innerHTML = `<div class="sheet">${html}</div>`;
    // Some sheets appear by themselves (a network loaded, a network opened from Toki's page): a tap that began before
    // the sheet was there is not meant for it. Keyboard clicks have no press and always count.
    let pressed = false;
    m.addEventListener("pointerdown", () => { pressed = true; });
    m.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!pressed && e.detail) return;
      const b = (e.target as HTMLElement).closest("[data-m]") as HTMLElement | null;
      if (e.target === m || b?.dataset.m === "close") { m.remove(); this.modal = null; return; }
      if (b && onClick) onClick(b.dataset.m!);
    });
    this.root.append(m);
    this.modal = m;
  }

  private begin(s: Start) {
    if (loadRun() && !s.resume && s.mode !== "guide") {
      this.sheet(`<h2>Start a new round?</h2><p class="sub">You have a round in progress. Starting a new one discards it.</p><div class="menu"><button class="btn red" data-m="new">Discard it and start</button><button class="btn" data-m="close">Keep my round</button></div>`, (act) => {
        if (act === "new") { saveRun(null); this.onStart(s); }
      });
      return;
    }
    this.onStart(s);
  }

  // ───────── networks players published on Toki ─────────

  private netList: Creation[] = [];
  private netNext: string | null = null;

  private networks(list: "new" | "friends" | "mine", more = false) {
    const ready = this.shareOn === "ready";
    const tabs = (["new", "friends", "mine"] as const).map((l) => `<button class="${l === list ? "on" : ""}" data-m="list-${l}"${!ready && l !== "new" ? " disabled" : ""}>${l === "new" ? "New" : l === "friends" ? "Friends" : "Mine"}</button>`).join("");
    const body = (inner: string) => `<h2>Networks</h2><p class="sub">Railways other players built and published. Open one to look at it and build on your own copy in free build.${ready ? "" : " Log in on Toki to see your friends' networks and your own."}</p>
      <div class="seg nettabs">${tabs}</div><div class="nets">${inner}</div>
      <div class="menu" style="margin-top:12px"><button class="btn primary" data-m="close">Close</button></div>`;
    const card = (c: Creation) => {
      return `<div class="netcard"><button class="pic" data-m="open-${esc(c.id)}" aria-label="Open ${esc(c.name)}">${c.picture ? `<img src="${esc(c.picture)}" alt="" loading="lazy">` : ""}</button>
        <div class="nm"><b>${esc(c.name)}</b><small>by ${esc(c.by)}</small></div>
        <div class="acts"><button class="btn small primary" data-m="open-${esc(c.id)}">Open</button>${c.mine ? `<button class="btn small ghost" data-m="down-${esc(c.id)}">Take down</button>` : `<button class="btn small ghost" data-m="report-${esc(c.id)}">Report</button>`}</div></div>`;
    };
    const show = () => this.sheet(body(this.netList.length ? this.netList.map(card).join("") + (this.netNext ? `<button class="btn more" data-m="more-${list}">Show more</button>` : "")
      : `<p class="empty">${list === "mine" ? "You haven't published a network yet. Finish a round or open free build, then choose Publish on Toki." : list === "friends" ? "Your friends haven't published any networks yet." : "No networks yet. Be the first: publish yours at the end of a round."}</p>`), (act) => this.netAct(act, list));
    if (!more) { this.netList = []; this.netNext = null; }
    this.sheet(body(`<p class="empty">Loading…</p>`), (act) => this.netAct(act, list));
    creations.list(list, more ? this.netNext : null).then((r) => {
      if (this.modal === null) return;
      this.netList = more ? [...this.netList, ...r.items] : r.items; this.netNext = r.next;
      show();
    }).catch((e) => { if (this.modal) this.sheet(body(`<p class="empty">${esc(shareError(e))}</p>`), (act) => this.netAct(act, list)); });
  }

  private netAct(act: string, list: "new" | "friends" | "mine") {
    const [what, ...rest] = act.split("-"), id = rest.join("-");
    if (what === "list") { this.networks(id as typeof list); return; }
    if (what === "more") { this.networks(list, true); return; }
    const c = this.netList.find((x) => x.id === id);
    if (!c) return;
    if (what === "open") {
      this.sheet(`<h2>${esc(c.name)}</h2><p class="sub">Opening the network…</p>`);
      void fetchNetwork(id).then((s) => {
        if (typeof s === "string") { this.sheet(`<h2>${esc(c.name)}</h2><p class="sub">${esc(s)}</p><div class="menu"><button class="btn primary" data-m="close">All right</button></div>`); return; }
        this.modal?.remove(); this.modal = null;
        this.begin(s);
      });
    } else if (what === "report") {
      creations.report(id).catch(() => { /* Toki shows its own window */ });
    } else if (what === "down") {
      this.sheet(`<h2>Take it down?</h2><p class="sub">“${esc(c.name)}” will no longer be shown to anyone.</p><div class="menu"><button class="btn red" data-m="yes">Take it down</button><button class="btn" data-m="no">Keep it</button></div>`, (a) => {
        if (a !== "yes") { this.networks(list); return; }
        creations.takeDown(id).then(() => { this.netList = this.netList.filter((x) => x.id !== id); this.networks(list); })
          .catch((e) => this.sheet(`<h2>Take it down</h2><p class="sub">${esc(shareError(e))}</p><div class="menu"><button class="btn primary" data-m="close">All right</button></div>`));
      });
    }
  }

  private click(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
    if (!b) return;
    sound.wake(); sound.ui("tap");
    const p = getProfile(), id = b.dataset.id ?? "";
    switch (b.dataset.act) {
      case "tab": this.tab = id as Mode; this.draw(); break;
      case "diff": p.settings.difficulty = id as Difficulty; saveProfile(); this.draw(); break;
      case "go": this.begin({ country: id, mode: this.tab, difficulty: this.tab === "free" ? "normal" : p.settings.difficulty, seed: (Math.random() * 2 ** 31) | 0 }); break;
      case "locked": {
        const c = COUNTRIES.find((x) => x.id === id)!;
        this.sheet(`<h2>${esc(c.name)}</h2><p class="sub">This train is not boarding yet. Earn ${c.needs} stars in the campaign to open it. You have ${totalStars(p)}.</p><div class="rule"><b>${esc(c.rule)}</b>${esc(c.ruleText)}</div><div class="menu"><button class="btn primary" data-m="close">All right</button></div>`);
        break;
      }
      case "guide": this.begin({ country: GUIDE.id, mode: "guide", difficulty: "normal", seed: 1 }); break;
      case "nets": this.networks("new"); break;
      case "daily": { const d = daily(); this.begin({ country: d.country.id, mode: "daily", difficulty: "normal", seed: d.seed, twist: d.twist.id }); break; }
      case "continue": { const run = loadRun(); if (run) this.onStart({ country: run.state.country, mode: run.state.mode, difficulty: run.state.difficulty, seed: run.state.seed, twist: run.state.twist, resume: true }); break; }
      case "drop": this.sheet(`<h2>Discard the round?</h2><p class="sub">The round in progress will be gone for good.</p><div class="menu"><button class="btn red" data-m="yes">Discard it</button><button class="btn" data-m="close">Keep it</button></div>`, (act) => { if (act === "yes") { saveRun(null); this.modal?.remove(); this.modal = null; this.draw(); } }); break;
      case "help": this.sheet(helpHtml() + `<div class="menu" style="margin-top:12px"><button class="btn primary" data-m="close">Close</button></div>`); break;
      case "ach": {
        const n = ACHIEVEMENTS.filter((a) => p.ach[a.id]).length;
        this.sheet(`<h2>Achievements</h2><p class="sub">${n} of ${ACHIEVEMENTS.length} earned.</p><div class="achs">${ACHIEVEMENTS.map((a) => { const on = !!p.ach[a.id]; const secret = a.hidden && !on; return `<div class="ach${on ? "" : " off"}"><span class="em">${secret ? "❔" : a.icon}</span><span><b>${secret ? "Hidden" : esc(a.name)}</b>${secret ? "Keep playing to find it." : esc(a.description)}</span></div>`; }).join("")}</div><div class="menu" style="margin-top:12px"><button class="btn primary" data-m="close">Close</button></div>`);
        break;
      }
      case "credits": this.sheet(`<h2>Credits</h2><div class="help"><p>Tackt is a railway game made for Toki.</p><p>Country outlines, lakes and mountain ranges: Natural Earth (public domain). City positions: GeoNames (CC BY 4.0). Some places are moved a little so they can be told apart.</p><p>Railway and place names are used for flavour only. The game is not connected to any railway company.</p></div><div class="menu" style="margin-top:12px"><button class="btn primary" data-m="close">Close</button></div>`); break;
    }
  }
}
