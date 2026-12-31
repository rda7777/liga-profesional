import { TEAMS, NAMES, logo, teamName, SEASON } from "./teams.js?v=43";
import { compactEvent } from "./compact.js?v=43";
import { confetti, fiestaSound } from "./fiesta.js?v=43";
import { buildFacts } from "./datos.js?v=43";
import { computeTables } from "./tables.js?v=43";

// ---------- Configuración ----------
const REPO_RAW = "https://raw.githubusercontent.com/rda7777/liga-profesional/main/data/";
const ESPN_SB = "https://site.api.espn.com/apis/site/v2/sports/soccer/arg.1/scoreboard";
const ESPN_ST = "https://site.api.espn.com/apis/v2/sports/soccer/arg.1/standings";
const SEASONTYPE = { A: 1, C: 6 };
const PUSH_API = "https://liga-goles.ricardoaufranc.workers.dev";
const NEWS_API = "https://liga-noticias.ricardoaufranc.workers.dev/";
const ESPN_SB2 = "https://site.api.espn.com/apis/site/v2/sports/soccer/arg.2/scoreboard";
const ESPN_ST2 = "https://site.api.espn.com/apis/v2/sports/soccer/arg.2/standings";
const ESPN_SB3 = "https://site.api.espn.com/apis/site/v2/sports/soccer/arg.copa/scoreboard";
const SB_OF = { lp: ESPN_SB, pn: ESPN_SB2, ca: ESPN_SB3 };
const lgOf = (e) => e.t === "N" ? "pn" : e.t === "CA" ? "ca" : "lp";
const TZ = "America/Argentina/Buenos_Aires";
const LIVE_MS = 12000, IDLE_MS = 60000, STANDINGS_MS = 5 * 60000, FIXTURE_MS = 15 * 60000;

// ---------- Estado ----------
const S = {
  events: new Map(),
  standings: { A: null, C: null, N: null },
  news: null,
  videos: {},
  ready: false,
  open: new Set(),
  flash: new Set(),
  sel: { torneo: null, round: null, tTabla: null, tPlay: null, newsClub: "", fact: 0, simT: null, simR: null, simTab: "promedios", nRound: null, nNews: "" },
};

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let favs = new Set(store.get("favs", []));
let alertMode = store.get("alertMode", "off"); // off | all | favs
// Avisos por partido (como en Sofascore): { idPartido: "on" | "off" }
let matchPref = store.get("matchPref", {});
const followsByDefault = (e) => alertMode === "all" || (alertMode === "favs" && (favs.has(e.h[0]) || favs.has(e.a[0])));
const notifies = (e) => matchPref[e.id] === "on" ? true : matchPref[e.id] === "off" ? false : followsByDefault(e);

// ---------- Utilidades ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (opts) => new Intl.DateTimeFormat("es-AR", { timeZone: TZ, ...opts });
const fDay = fmt({ weekday: "long", day: "2-digit", month: "2-digit" });
const fHour = fmt({ hour: "2-digit", minute: "2-digit", hour12: false });
const fShort = fmt({ day: "2-digit", month: "2-digit" });
const dayKey = (iso) => fmt({ year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const espnKey = (iso) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return p.replace(/-/g, "");
};
const img = (id, cls = "") => id ? `<img class="${cls}" src="${logo(id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<img class="${cls}" alt="" style="visibility:hidden">`;
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 60) return `hace ${Math.max(m, 1)} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
};
const TORNEO = { A: "Apertura", C: "Clausura" };
const ROUND_NAME = { r16: "Octavos", qf: "Cuartos", sf: "Semifinales", f: "Final" };
const ROUNDS = ["r16", "qf", "sf", "f"];
const nameOf = (side) => teamName(side[0], side[4]);
// Temporada de cada partido (Apertura y Clausura se juegan dentro del mismo año calendario)
const evYear = (e) => e.y || +String(e.d).slice(0, 4);
const isLP = (e) => e.t === "A" || e.t === "C";
// Temporada vigente: la más nueva que haya publicado ESPN (2027 en adelante)
function lpSeason() { let y = SEASON; for (const e of S.events.values()) if (isLP(e) && evYear(e) > y) y = evYear(e); return y; }
function nSeason() { let y = 0; for (const e of S.events.values()) if (e.t === "N" && evYear(e) > y) y = evYear(e); return y; }
const lpEvents = () => { const y = lpSeason(); return [...S.events.values()].filter((e) => isLP(e) && evYear(e) === y); };
// Mes ESPN (AAAAMM) del mes actual y del siguiente
const monthKeys = (n = 2) => { const d = new Date(); return Array.from({ length: n }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() + i, 1); return `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, "0")}`; }); };

async function getJSON(url, opts) {
  const r = await fetch(url, { cache: "no-store", ...opts });
  if (!r.ok) throw new Error(r.status + " " + url);
  return r.json();
}

// ---------- Carga de datos ----------
async function loadFixture() {
  let data = null;
  for (const base of ["data/", REPO_RAW]) {
    try { data = await getJSON(base + "partidos.json?t=" + Date.now()); break; } catch {}
  }
  if (!data) {
    // Respaldo: directo de ESPN, mes por mes
    const year = new Date().getFullYear();
    data = { events: [] };
    const months = [year, year + 1].flatMap((y) => Array.from({ length: 12 }, (_, i) => `${y}${String(i + 1).padStart(2, "0")}`));
    const res = await Promise.allSettled(months.map((m) => getJSON(`${ESPN_SB}?dates=${m}&limit=500`)));
    res.forEach((r) => r.status === "fulfilled" && r.value.events?.forEach((e) => data.events.push(compactEvent(e))));
  }
  let nac = null;
  for (const base of ["data/", REPO_RAW]) {
    try { nac = await getJSON(base + "nacional.json?t=" + Date.now()); break; } catch {}
  }
  if (!nac) {
    const year = new Date().getFullYear();
    nac = { events: [] };
    const months = [year, year + 1].flatMap((y) => Array.from({ length: 12 }, (_, i) => `${y}${String(i + 1).padStart(2, "0")}`));
    const res = await Promise.allSettled(months.map((m) => getJSON(`${ESPN_SB2}?dates=${m}&limit=500`)));
    res.forEach((r) => r.status === "fulfilled" && r.value.events?.forEach((e) => nac.events.push(compactEvent(e, "pn"))));
  }
  try { S.cuadro = await getJSON("data/cuadro.json?t=" + Date.now()); } catch { try { S.cuadro = await getJSON(REPO_RAW + "cuadro.json?t=" + Date.now()); } catch {} }
  let copa = null;
  for (const base of ["data/", REPO_RAW]) {
    try { copa = await getJSON(base + "copa.json?t=" + Date.now()); break; } catch {}
  }
  if (!copa) {
    const year = new Date().getFullYear();
    copa = { events: [] };
    const months = [year, year + 1].flatMap((y) => Array.from({ length: 12 }, (_, i) => `${y}${String(i + 1).padStart(2, "0")}`));
    const res = await Promise.allSettled(months.map((m) => getJSON(`${ESPN_SB3}?dates=${m}&limit=500`)));
    res.forEach((r) => r.status === "fulfilled" && r.value.events?.forEach((e) => copa.events.push(compactEvent(e, "ca"))));
  }
  for (const ev of [...data.events, ...nac.events, ...copa.events]) {
    const cur = S.events.get(ev.id);
    // No pisar datos en vivo más nuevos con el fixture
    if (!cur || cur.st === "pre" || ev.st === "post") S.events.set(ev.id, ev);
  }
}

// Partidos de los próximos días directo de ESPN (para que aparezcan enseguida los cruces
// de la ronda siguiente de los playoffs, sin esperar la actualización automática)
let lastUpcoming = 0, upcomingBusy = false;
async function refreshUpcoming(force = false) {
  if (upcomingBusy || (!force && Date.now() - lastUpcoming < 10 * 60000)) return;
  upcomingBusy = true; lastUpcoming = Date.now();
  let added = false;
  try {
    for (const [lg, base] of Object.entries(SB_OF)) {
      const d0 = await getJSON(base).catch(() => null);
      if (!d0) continue;
      // Mes actual y el siguiente (así entra también el fixture de la temporada nueva apenas ESPN lo publica)
      const lists = [d0, ...(await Promise.all(monthKeys(2).map((k) => getJSON(`${base}?dates=${k}&limit=500`).catch(() => null))))];
      for (const d of lists) for (const raw of d?.events || []) {
        const e = compactEvent(raw, lg);
        const cur = S.events.get(e.id);
        if (!cur) added = true;
        if (!cur || cur.st === "pre" || e.st !== "pre") S.events.set(e.id, e);
      }
    }
  } finally { upcomingBusy = false; }
  if (added) render();
}

async function loadStandings() {
  await Promise.all([...Object.entries(SEASONTYPE).map(async ([t, st]) => {
    try {
      const d = await getJSON(`${ESPN_ST}?season=${lpSeason()}&seasontype=${st}`);
      const zones = {};
      for (const c of d.children || []) {
        const z = (c.name || "").slice(-1);
        zones[z] = (c.standings?.entries || []).map((e) => {
          const s = Object.fromEntries(e.stats.map((x) => [x.name, x.value]));
          return { id: String(e.team.id), rank: s.rank, pj: s.gamesPlayed, g: s.wins, e: s.ties, p: s.losses, gf: s.pointsFor, gc: s.pointsAgainst, pts: s.points };
        }).sort((a, b) => a.rank - b.rank);
      }
      if (Object.keys(zones).length) S.standings[t] = zones; else if (t === "C") S.standings.C = null;
    } catch (e) { console.warn("standings", t, e); }
  }), loadStandingsN()]);
}
async function loadStandingsN() {
  try {
    const d = await getJSON(`${ESPN_ST2}?season=${nSeason() || SEASON}`);
    const zones = {};
    for (const c of d.children || []) {
      const z = (c.name || "").slice(-1);
      zones[z] = (c.standings?.entries || []).map((e) => {
        NAMES[String(e.team.id)] = (e.team.shortDisplayName || e.team.displayName || "").trim();
        NAMES["full" + e.team.id] = e.team.displayName;
        const s = Object.fromEntries(e.stats.map((x) => [x.name, x.value]));
        return { id: String(e.team.id), rank: s.rank, pj: s.gamesPlayed, g: s.wins, e: s.ties, p: s.losses, gf: s.pointsFor, gc: s.pointsAgainst, pts: s.points };
      }).sort((a, b) => a.rank - b.rank);
    }
    if (Object.keys(zones).length) S.standings.N = zones;
  } catch (e) { console.warn("standings N", e); }
}

async function loadVideos() {
  for (const base of ["data/", REPO_RAW]) {
    try { S.videos = await getJSON(base + "videos.json?t=" + Date.now()); return; } catch {}
  }
}
function videoLink(e, cls = "vid") {
  if (e.st !== "post") return "";
  if (e.t === "N") {
    const q = encodeURIComponent(`${nameOf(e.h)} ${nameOf(e.a)} resumen Primera Nacional`);
    return `<a class="${cls} srch" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Buscar el resumen en YouTube">▶ Buscar</a>`;
  }
  if (!(e.t === "A" || e.t === "C")) return "";
  const id = S.videos[e.id];
  if (id) return `<a class="${cls}" href="https://www.youtube.com/watch?v=${encodeURIComponent(id)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Resumen en el canal oficial de la Liga">▶ Goles</a>`;
  const q = encodeURIComponent(`${nameOf(e.h)} ${nameOf(e.a)} resumen`);
  return `<a class="${cls} srch" href="https://www.youtube.com/@LigaProfesional/search?query=${q}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Buscar el resumen en YouTube">▶ Buscar</a>`;
}

async function loadNews() {
  for (const base of ["data/", REPO_RAW]) {
    try { S.news = await getJSON(base + "noticias.json?t=" + Date.now()); return; } catch {}
  }
}

// ---------- Cálculos ----------
function zoneOf(id) {
  for (const t of ["C", "A"]) for (const [z, rows] of Object.entries(S.standings[t] || {})) if (rows.some((r) => r.id === id)) return z;
  return null;
}

function roundsInfo(t) {
  const reg = (t === "N" ? nEvents() : lpEvents()).filter((e) => e.t === t && e.r === "reg").sort((a, b) => a.d.localeCompare(b.d));
  const idx = {}, count = {};
  for (const e of reg) for (const id of [e.h[0], e.a[0]]) { count[id] = (count[id] || 0) + 1; }
  const seen = {};
  for (const e of reg) {
    const fh = (seen[e.h[0]] = (seen[e.h[0]] || 0) + 1);
    const fa = (seen[e.a[0]] = (seen[e.a[0]] || 0) + 1);
    idx[e.id] = Math.min(fh, fa);
  }
  return idx;
}

function annual() {
  const tot = {};
  for (const t of ["A", "C"]) for (const rows of Object.values(S.standings[t] || {})) for (const r of rows) {
    const x = (tot[r.id] ||= { id: r.id, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 });
    for (const k of ["pj", "g", "e", "p", "gf", "gc", "pts"]) x[k] += r[k] || 0;
  }
  return Object.values(tot).sort((a, b) => b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf);
}

function promedios(an) {
  return an.map((r) => {
    const b = TEAMS[r.id]?.base || [0, 0];
    const pts = b[0] + r.pts, pj = b[1] + r.pj;
    return { id: r.id, base: b[0], y26: r.pts, pts, pj, prom: pj ? pts / pj : 0 };
  }).sort((a, b) => (b.pj > 0) - (a.pj > 0) || b.prom - a.prom || b.pts - a.pts);
}

function relegated() {
  const an = annual(), pr = promedios(an).filter((r) => r.pj > 0);
  if (an.length < 2 || !an.some((r) => r.pj > 0) || !pr.length) return { byProm: null, byAnual: null };
  const byProm = pr.at(-1).id;
  let byAnual = an.at(-1).id;
  if (byAnual === byProm) byAnual = an.at(-2).id;
  return { byProm, byAnual };
}

function liveEvents() { return [...S.events.values()].filter((e) => e.st === "in").sort((a, b) => a.d.localeCompare(b.d)); }
function liveTeam(id) { return liveEvents().find((e) => e.h[0] === id || e.a[0] === id); }

function currentTorneo() {
  const all = lpEvents();
  const live = all.find((e) => e.st === "in");
  if (live) return live.t;
  const next = all.filter((e) => e.st === "pre").sort((a, b) => a.d.localeCompare(b.d))[0];
  if (next) return next.t;
  return all.some((e) => e.t === "C") ? "C" : "A";
}

// ---------- Componentes ----------
function statusLabel(e) {
  if (e.sn === "STATUS_POSTPONED") return "Post.";
  if (e.sn === "STATUS_CANCELED" || e.sn === "STATUS_ABANDONED") return "Susp.";
  if (e.st === "in") return e.sn === "STATUS_HALFTIME" ? "ET" : (e.clk || "Vivo");
  if (e.st === "post") return e.sn === "STATUS_FINAL_PEN" ? "Final (pen.)" : e.sn === "STATUS_FINAL_AET" ? "Final (alarg.)" : "Final";
  return e.tbd ? "A conf." : fHour.format(new Date(e.d));
}

function matchRow(e, opts = {}) {
  const show = e.st !== "pre";
  const nw = e.t === "N" && (e.r === "p1" || e.r === "fa") ? nSingleWinner(e) : null;
  const hw = e.st === "post" && (e.h[3] || nw === e.h[0]), aw = e.st === "post" && (e.a[3] || nw === e.a[0]);
  const pens = e.h[2] != null && e.a[2] != null ? `<small>(${e.h[2]}-${e.a[2]} pen)</small>` : "";
  const goals = (side) => e.g.filter((g) => g[0] === side[0]).map((g) => `⚽ ${esc(g[2])} ${esc(g[1])}${g[3] === "p" ? " (p)" : g[3] === "o" ? " (e/c)" : ""}`)
    .concat(e.rc.filter((r) => r[0] === side[0]).map((r) => `🟥 ${esc(r[2])} ${esc(r[1])}`));
  const gh = goals(e.h), ga = goals(e.a);
  const tag = opts.tag ? `<div class="zone-tag">${esc(opts.tag)}</div>` : "";
  return `<div class="match${S.open.has(e.id) ? " open" : ""}${S.flash.has(e.id) ? " flash" : ""}" data-id="${e.id}">
    <div class="mrow">
      <div class="mstat ${e.st}">${statusLabel(e)}${tag}</div>
      <a class="team h${hw ? " win" : ""}" href="#/club/${e.h[0]}" onclick="event.stopPropagation()"><span>${esc(nameOf(e.h))}</span>${img(e.h[0])}</a>
      <div class="score ${e.st}">${show ? `${e.h[1] ?? 0} - ${e.a[1] ?? 0}` : "vs"}${pens}</div>
      <a class="team${aw ? " win" : ""}" href="#/club/${e.a[0]}" onclick="event.stopPropagation()">${img(e.a[0])}<span>${esc(nameOf(e.a))}</span></a>
      ${e.st === "post" ? `<span class="mbell"></span>` : `<button class="mbell${notifies(e) ? " on" : ""}${matchPref[e.id] ? " fixed" : ""}" data-mbell="${e.id}" title="${notifies(e) ? "Silenciar este partido" : "Avisarme los goles de este partido"}">${notifies(e) ? "🔔" : "🔕"}</button>`}
    </div>
    ${gh.length || ga.length || e.st === "post" ? `<div class="mgoals"><div></div><div class="hcol">${gh.join("<br>")}</div><div class="vcol">${videoLink(e)}</div><div>${ga.join("<br>")}</div></div>` : ""}
    ${e.t === "N" ? advLine(e) : ""}
    <div class="mdet">
      <div class="venue">${e.v ? "🏟 " + esc(e.v) + " · " : ""}${fDay.format(new Date(e.d))}${e.tbd ? "" : " " + fHour.format(new Date(e.d))}</div></div>
  </div>`;
}

function matchesByDay(list, tagFn) {
  let html = "", last = "";
  for (const e of list) {
    const k = dayKey(e.d);
    if (k !== last) { html += `<div class="day">${e.tbd ? "<span class=\"nc\">Fecha y hora a confirmar · </span>" : ""}${fDay.format(new Date(e.d))}</div>`; last = k; }
    html += matchRow(e, { tag: tagFn?.(e) });
  }
  return html || `<p class="empty">Sin partidos.</p>`;
}

// 💀 = zona de descenso · 👻 = cerca del descenso (los 3 puestos de arriba; 2 en la Nacional)
const NEAR_LP = 3, NEAR_PN = 2;
function dangerMarks(list, relIds, near) {
  const marks = {};
  const rel = new Set(relIds.filter(Boolean));
  list.forEach((r) => { if (rel.has(r.id)) marks[r.id] = "💀"; });
  const top = list.findIndex((r) => rel.has(r.id));
  if (top > 0) for (let i = top - 1, k = 0; i >= 0 && k < near; i--) if (!rel.has(list[i].id)) { marks[list[i].id] = "👻"; k++; }
  return marks;
}
const dzIcon = (m) => m ? `<span class="dz" title="${m === "💀" ? "Zona de descenso" : "Cerca del descenso"}">${m}</span>` : "";

function teamCell(id, mark = "") {
  const lv = liveTeam(id);
  return `<td class="tm"><a href="#/club/${id}">${img(id, "tlogo")}<span>${esc(teamName(id))}</span>${dzIcon(mark)}${lv ? `<span class="livebadge">${lv.h[1] ?? 0}-${lv.a[1] ?? 0}</span>` : ""}</a></td>`;
}

function zoneTable(rows, title, sub, q = 8) {
  if (!rows) return "";
  const body = rows.map((r, i) => `<tr class="${i < q ? "q" : ""}${favs.has(r.id) ? " me" : ""}">
    <td class="pos">${i + 1}</td>${teamCell(r.id)}<td class="pts">${r.pts}</td><td>${r.pj}</td>
    <td class="hide-s">${r.g}</td><td class="hide-s">${r.e}</td><td class="hide-s">${r.p}</td>
    <td class="hide-s">${r.gf}</td><td class="hide-s">${r.gc}</td><td>${r.gf - r.gc > 0 ? "+" : ""}${r.gf - r.gc}</td></tr>`).join("");
  return `<div class="card"><h2>${title}<small>${sub || ""}</small></h2><table class="t"><thead><tr><th>#</th><th style="text-align:left">Equipo</th><th>Pts</th><th>PJ</th><th class="hide-s">G</th><th class="hide-s">E</th><th class="hide-s">P</th><th class="hide-s">GF</th><th class="hide-s">GC</th><th>DG</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

// ---------- Vistas ----------
function viewPartidos() {
  const t = S.sel.torneo || currentTorneo();
  const evs = lpEvents().filter((e) => e.t === t);
  const idx = roundsInfo(t);
  const roundOf = (e) => (e.r === "reg" ? "F" + idx[e.id] : e.r);
  const keys = [...new Set(evs.map(roundOf))].filter((k) => k !== "Fundefined")
    .sort((a, b) => (a[0] === "F" ? +a.slice(1) : 100 + ROUNDS.indexOf(a)) - (b[0] === "F" ? +b.slice(1) : 100 + ROUNDS.indexOf(b)));
  let round = S.sel.round && keys.includes(S.sel.round) ? S.sel.round : null;
  if (!round) {
    const sorted = [...evs].sort((a, b) => a.d.localeCompare(b.d));
    const pick = sorted.find((e) => e.st === "in") || sorted.find((e) => e.st === "pre" && e.sn !== "STATUS_POSTPONED") || sorted.at(-1);
    round = pick ? roundOf(pick) : keys[0];
  }
  const liveR = new Set(evs.filter((e) => e.st === "in").map(roundOf));
  const label = (k) => (k[0] === "F" ? "Fecha " + k.slice(1) : ROUND_NAME[k]);
  const list = evs.filter((e) => roundOf(e) === round).sort((a, b) => a.d.localeCompare(b.d) || nameOf(a.h).localeCompare(nameOf(b.h)));
  const zTag = (e) => {
    if (e.r !== "reg" || singleTable()) return "";
    const zh = zoneOf(e.h[0]), za = zoneOf(e.a[0]);
    return zh && zh === za ? "Zona " + zh : "Interzonal";
  };
  return `${liveBlock()}${favsBlock()}${factCard()}
    <div class="seg">${["A", "C"].map((k) => `<button data-torneo="${k}" class="${k === t ? "act" : ""}">${TORNEO[k]}</button>`).join("")}</div>
    <div class="chips">${keys.map((k) => `<button class="chip${k === round ? " act" : ""}${liveR.has(k) ? " live" : ""}" data-round="${k}">${label(k)}</button>`).join("")}</div>
    <div class="card"><h2>${TORNEO[t]} ${lpSeason()} · ${label(round) || ""}</h2>${list.length ? matchesByDay(list, zTag) : `<p class="empty">Todavía no hay partidos programados del ${TORNEO[t]} ${lpSeason()}.</p>`}</div>`;
}

// Desde 2027 no hay zonas: una sola tabla de 30 (ESPN la publica como un único grupo)
function singleTable() { const z = S.standings.C || S.standings.A; return z ? Object.keys(z).length === 1 : lpSeason() >= 2027; }
function viewPosiciones() {
  const t = S.sel.tTabla || (S.standings.C ? "C" : "A");
  const z = S.standings[t], y = lpSeason();
  const one = z && Object.keys(z).length === 1;
  const empty = z && !Object.values(z).flat().some((r) => r.pj > 0);
  return `<div class="seg">${["A", "C"].map((k) => `<button data-ttabla="${k}" class="${k === t ? "act" : ""}">${TORNEO[k]} ${y}</button>`).join("")}</div>
    ${!z ? (t === "C" ? `<p class="empty">El Clausura ${y} todavía no empezó.</p>` : `<p class="loading">Cargando posiciones…</p>`)
      : one ? zoneTable(Object.values(z)[0], `${TORNEO[t]} ${y}`, empty ? "todavía no empezó" : "fase regular · 15 fechas", 16)
      : `<div class="grid2">${zoneTable(z.A, `Zona A · ${TORNEO[t]}`)}${zoneTable(z.B, `Zona B · ${TORNEO[t]}`)}</div>`}
    <div class="legend"><span><i style="background:var(--accent)"></i>${one || !z ? "Clasifican a octavos los 16 mejores (1° vs 16°, 2° vs 15°…, partido único)" : "Clasifica a octavos (8 mejores de cada zona)"}</span></div>`;
}

function viewAnual() {
  const an = annual();
  if (!an.length) return `<p class="loading">Cargando…</p>`;
  const { byAnual, byProm } = relegated();
  const dm = dangerMarks(an, [byAnual, byProm], NEAR_LP);
  const body = an.map((r, i) => `<tr class="${i < 3 ? "lib" : ""}${r.id === byAnual ? " down" : ""}${favs.has(r.id) ? " me" : ""}">
    <td class="pos">${i + 1}</td>${teamCell(r.id, dm[r.id])}<td class="pts">${r.pts}</td><td>${r.pj}</td>
    <td class="hide-s">${r.g}</td><td class="hide-s">${r.e}</td><td class="hide-s">${r.p}</td><td class="hide-s">${r.gf}</td><td class="hide-s">${r.gc}</td><td>${r.gf - r.gc > 0 ? "+" : ""}${r.gf - r.gc}</td></tr>`).join("");
  return `<div class="card"><h2>Tabla anual ${lpSeason()}<small>Apertura + Clausura (fase regular)</small></h2>
    <table class="t"><thead><tr><th>#</th><th style="text-align:left">Equipo</th><th>Pts</th><th>PJ</th><th class="hide-s">G</th><th class="hide-s">E</th><th class="hide-s">P</th><th class="hide-s">GF</th><th class="hide-s">GC</th><th>DG</th></tr></thead><tbody>${body}</tbody></table>
    <div class="legend"><span>🏆 El 1° es el Campeón de Liga.</span><span><i style="background:var(--lib)"></i>Copa Libertadores (3 mejores; si ya clasificaron por título, el cupo pasa al siguiente)</span><span><i style="background:var(--down)"></i>Desciende por tabla anual</span></div></div>`;
}

function viewPromedios() {
  const pr = promedios(annual());
  if (!pr.length) return `<p class="loading">Cargando…</p>`;
  const y = lpSeason();
  const { byProm, byAnual } = relegated();
  const dm = dangerMarks(pr, [byProm, byAnual], NEAR_LP);
  const body = pr.map((r, i) => `<tr class="${r.id === byProm ? "down" : ""}${favs.has(r.id) ? " me" : ""}${r.pj ? "" : " asc"}">
    <td class="pos">${r.pj ? i + 1 : "–"}</td>${teamCell(r.id, dm[r.id])}<td class="pts">${r.pj ? r.prom.toFixed(3).replace(".", ",") : "–"}</td><td>${r.pts}</td><td>${r.pj}</td>
    <td class="hide-s">${r.base || "–"}</td><td class="hide-s">${r.y26}</td></tr>`).join("");
  return `<div class="card"><h2>Promedios ${y}<small>${y - 2} + ${y - 1} + ${y}</small></h2>
    <table class="t"><thead><tr><th>#</th><th style="text-align:left">Equipo</th><th>Prom.</th><th>Pts</th><th>PJ</th><th class="hide-s">${String(y - 2).slice(2)}-${String(y - 1).slice(2)}</th><th class="hide-s">${y}</th></tr></thead><tbody>${body}</tbody></table>
    <div class="legend"><span><i style="background:var(--down)"></i>Desciende por promedios. Si el mismo club es último en ambas tablas, el segundo descenso es para el anteúltimo de la anual.</span><span>Los ascendidos (${ASCENDIDOS.map((id) => esc(teamName(id))).join(" y ")}) arrancan de cero: sólo cuentan sus temporadas en Primera y entran a la tabla cuando juegan.</span></div></div>`;
}

// ---------- Cambios de categoría para la temporada 2027 ----------
const DESCENDIDOS_2026 = ["9739", "19685"]; // Aldosivi y Estudiantes de Río Cuarto
const ASCENDIDOS = ["6756", "18260"]; // Godoy Cruz (campeón de la Nacional) y Deportivo Madryn (Reducido)
// Ascendidos a la Primera Nacional 2027 desde la B Metro / Federal A (se cargan a mano hasta que ESPN publique la temporada)
const NUEVOS_NACIONAL_2027 = [{ name: "Arsenal de Sarandí", from: "Primera B Metropolitana" }];

function bracketMatch(e) {
  if (!e) return `<div class="bm"><div class="bt">A definir</div><div class="bt">A definir</div></div>`;
  const row = (s, o) => `<div class="bt${e.st === "post" && s[3] ? " w" : ""}">${img(s[0])}<span>${esc(nameOf(s))}</span><b>${e.st === "pre" ? "" : (s[1] ?? 0)}${s[2] != null ? ` (${s[2]})` : ""}</b></div>`;
  return `<a class="bm ${e.st}" href="#/" data-goto="${e.id}">${row(e.h)}${row(e.a)}<div class="bi">${statusLabel(e)}${e.st === "pre" && !e.tbd ? " · " + fShort.format(new Date(e.d)) : ""}</div></a>`;
}

function viewPlayoffs() {
  const season = lpEvents();
  const t = S.sel.tPlay || (["C", "A"].find((k) => season.some((e) => e.t === k && e.r !== "reg")) || "A");
  const evs = season.filter((e) => e.t === t && e.r !== "reg").sort((a, b) => a.d.localeCompare(b.d) || a.id.localeCompare(b.id));
  const need = { r16: 8, qf: 4, sf: 2, f: 1 };
  const cols = ROUNDS.map((r) => {
    const list = evs.filter((e) => e.r === r);
    const items = Array.from({ length: need[r] }, (_, i) => bracketMatch(list[i]));
    return `<div class="bcol"><h3>${ROUND_NAME[r]}</h3>${items.join("")}</div>`;
  }).join("");
  const fin = evs.find((e) => e.r === "f" && e.st === "post");
  const champ = fin ? (fin.h[3] ? fin.h : fin.a) : null;
  return `<div class="seg">${["A", "C"].map((k) => `<button data-tplay="${k}" class="${k === t ? "act" : ""}">${TORNEO[k]}</button>`).join("")}</div>
    <div class="card"><h2>Playoffs · ${TORNEO[t]} ${lpSeason()}<small>Partido único</small></h2>
    ${champ ? `<div class="champ">${img(champ[0])}🏆 <b>${esc(nameOf(champ))}</b> campeón del ${TORNEO[t]}</div>` : ""}
    ${evs.length ? `<div class="bracket">${cols}</div>` : `<p class="empty">Los playoffs todavía no empezaron.</p>`}</div>`;
}

function ascendidos() { return ASCENDIDOS; }
const clubCard = (id, badge = "") => `<a href="#/club/${id}">${img(id)}${esc(teamName(id))}${badge}${favs.has(id) ? ' <span class="fav">★</span>' : ""}</a>`;
function viewClubes() {
  const asc = ascendidos();
  const ids = Object.keys(TEAMS).sort((a, b) => teamName(a).localeCompare(teamName(b)));
  return `<div class="card"><h2>Clubes de Primera División ${lpSeason()}<small>⭐ = favoritos</small></h2><div class="clubs">${ids.map((id) =>
    clubCard(id, asc.includes(id) ? '<span class="cbadge up">⬆️ Ascendió</span>' : "")).join("")}</div>
    <div class="legend"><span>Descendieron a la Primera Nacional: ${DESCENDIDOS_2026.map((id) => `<a href="#/club/${id}">${esc(teamName(id))}</a>`).join(" y ")}.</span></div></div>`;
}

function newsList(items, withClub) {
  if (!items?.length) return `<p class="empty">Sin noticias por ahora.</p>`;
  return `<div class="news">${items.map((n) => `<a href="${esc(n.link)}" target="_blank" rel="noopener">
    <div class="nt">${esc(n.title)}</div><div class="nm">${withClub && n.club ? img(n.club) : ""}${esc(n.source || "")} · ${ago(n.date)}</div></a>`).join("")}</div>`;
}

// Etiqueta de torneo de un partido (con el año si no es la temporada vigente)
function evTag(e) {
  if (e.t === "CA") return "Copa Argentina" + (evYear(e) !== cSeason() ? " " + evYear(e) : "") + " · " + cLabel(e.r);
  if (e.t === "N") return (e.r === "reg" ? "Primera Nacional" : NROUND[e.r]) + (evYear(e) !== nSeason() ? " " + evYear(e) : "");
  const yr = evYear(e) !== lpSeason() ? " " + evYear(e) : "";
  return e.r === "reg" ? TORNEO[e.t] + yr : TORNEO[e.t] + yr + " · " + ROUND_NAME[e.r];
}
function viewClub(id) {
  const T = TEAMS[id];
  if (!T) return `<p class="empty">Club no encontrado.</p>`;
  const an = annual(), pr = promedios(an), rel = relegated();
  const z = zoneOf(id);
  const tz = S.standings.C ? "C" : "A";
  const zpos = (S.standings[tz]?.[z] || []).findIndex((r) => r.id === id) + 1;
  const zl = singleTable() ? "" : "Zona " + (z || "") + " · ";
  const apos = an.findIndex((r) => r.id === id) + 1;
  const ppos = pr.findIndex((r) => r.id === id) + 1;
  const prom = pr.find((r) => r.id === id);
  const evs = [...S.events.values()].filter((e) => e.h[0] === id || e.a[0] === id).sort((a, b) => a.d.localeCompare(b.d));
  const played = evs.filter((e) => e.st === "post");
  const form = played.slice(-5).map((e) => {
    const me = e.h[0] === id ? e.h : e.a, op = e.h[0] === id ? e.a : e.h;
    const r = me[1] > op[1] ? "G" : me[1] < op[1] ? "P" : me[2] != null && op[2] != null ? (me[2] > op[2] ? "G" : "P") : "E";
    return `<i class="${r}">${r}</i>`;
  }).join("");
  const upcoming = evs.filter((e) => e.st !== "post");
  const recent = played.slice(-8).reverse();
  return `<div class="card"><div class="chead">${img(id)}<div><h1>${esc(T.name)}</h1><div style="color:var(--muted);font-size:13px">${z && !singleTable() ? "Zona " + z : "Primera División " + lpSeason()}</div></div>
      <button class="star${favs.has(id) ? " on" : ""}" data-fav="${id}">${favs.has(id) ? "★ Favorito" : "☆ Seguir"}</button></div>
    <div class="stats">
      <div class="stat"><b>${zpos || "-"}°</b><span>${zl}${TORNEO[tz]}</span></div>
      <div class="stat${rel.byAnual === id ? " bad" : ""}"><b>${apos || "-"}°</b><span>Tabla anual · ${an[apos - 1]?.pts ?? "-"} pts</span></div>
      <div class="stat${rel.byProm === id ? " bad" : ""}"><b>${prom?.pj ? ppos + "°" : "-"}</b><span>Promedios · ${prom?.pj ? prom.prom.toFixed(3).replace(".", ",") : "-"}</span></div>
      <div class="stat"><div class="form">${form || "-"}</div><span>Últimos 5</span></div>
    </div></div>
    <div class="grid2">
      <div>
        ${upcoming.length ? `<div class="card"><h2>Próximos / en juego</h2>${matchesByDay(upcoming, evTag)}</div>` : ""}
        <div class="card"><h2>Últimos resultados</h2>${matchesByDay(recent, evTag)}</div>
      </div>
      <div class="card"><h2>Noticias de ${esc(T.short)}<small>${liveNews[id]?.items?.length ? "al momento" : S.news ? "act. " + ago(S.news.updated) : ""}</small></h2>${(fetchClubNews(id), clubNews(id).length || S.news) ? newsList(clubNews(id)) : `<p class="loading">Cargando…</p>`}</div>
    </div>`;
}

function viewNoticias() {
  if (!S.news) return `<p class="loading">Cargando noticias…</p>`;
  const club = S.sel.newsClub;
  let items;
  if (club === "favs") items = [...favs].flatMap((id) => (fetchClubNews(id), clubNews(id)).map((n) => ({ ...n, club: id })));
  else if (club) { fetchClubNews(club); items = clubNews(club).map((n) => ({ ...n, club })); }
  else items = S.news.general || [];
  items = [...items].sort((a, b) => b.date.localeCompare(a.date));
  const opts = Object.keys(TEAMS).sort((a, b) => TEAMS[a].short.localeCompare(TEAMS[b].short))
    .map((id) => `<option value="${id}"${id === club ? " selected" : ""}>${esc(TEAMS[id].short)}</option>`).join("");
  return `<select class="sel" id="newsSel"><option value="">Liga Profesional (general)</option>${favs.size ? `<option value="favs"${club === "favs" ? " selected" : ""}>⭐ Mis favoritos</option>` : ""}${opts}</select>
    <div class="card"><h2>Noticias<small>act. ${ago(S.news.updated)}</small></h2>${newsList(items, !!club)}</div>`;
}

// ---------- Render ----------
function route() {
  const h = location.hash.replace(/^#\/?/, "");
  const [r, arg, arg2] = h.split("/");
  if (r === "nacional") return { lg: "pn", r: "n-" + (arg || "partidos"), arg: arg2 };
  if (r === "copa") return { lg: "ca", r: "c-" + (arg || "partidos"), arg: arg2 };
  if (r === "club" && arg && !TEAMS[arg]) return { lg: "pn", r: "club", arg };
  return { lg: "lp", r: r || "partidos", arg };
}
const NAV = {
  lp: [["#/", "partidos", "Partidos"], ["#/posiciones", "posiciones", "Zonas"], ["#/anual", "anual", "Anual"], ["#/promedios", "promedios", "Promedios"], ["#/playoffs", "playoffs", "Playoffs"], ["#/clubes", "clubes", "Clubes"], ["#/noticias", "noticias", "Noticias"], ["#/tv", "tv", "📺 Pantalla grande"]],
  ca: [["#/copa", "c-partidos", "Partidos"], ["#/copa/cuadro", "c-cuadro", "Cuadro"], ["#/copa/noticias", "c-noticias", "Noticias"], ["#/tv", "tv", "📺 Pantalla grande"]],
  pn: [["#/nacional", "n-partidos", "Partidos"], ["#/nacional/zonas", "n-zonas", "Zonas"], ["#/nacional/ascenso", "n-ascenso", "Ascenso"], ["#/nacional/clubes", "n-clubes", "Clubes"], ["#/nacional/noticias", "n-noticias", "Noticias"], ["#/tv", "tv", "📺 Pantalla grande"]],
};
function paintNav(lg, r) {
  const tabs = $("#tabs");
  if (tabs.dataset.lg !== lg) { tabs.dataset.lg = lg; tabs.innerHTML = NAV[lg].map(([h, k, l]) => `<a href="${h}" data-r="${k}">${l}</a>`).join(""); }
  tabs.querySelectorAll("a").forEach((a) => a.classList.toggle("act", a.dataset.r === r || (r === "club" && /clubes$/.test(a.dataset.r))));
  document.querySelectorAll("#leagues a").forEach((a) => a.classList.toggle("act", a.dataset.lg === lg));
}

// ---------- Dato del día ----------
let factsCache = { n: -1, list: [] };
function factEvents() {
  const cur = lpEvents();
  if (cur.some((e) => e.st === "post")) return cur;
  const prev = lpSeason() - 1;
  return [...S.events.values()].filter((e) => isLP(e) && evYear(e) === prev);
}
function facts() {
  if (factsCache.n !== S.events.size || factsCache.stamp !== lastFixture) factsCache = { n: S.events.size, stamp: lastFixture, list: buildFacts(factEvents()) };
  return factsCache.list;
}
// ---------- Noticias en el momento (servicio liga-noticias en Cloudflare) ----------
const liveNews = {}; // id -> { t, items, pending }
const mainName = (id) => TEAMS[id]?.kw?.[0] || (NAMES["full" + id] || NAMES[id] || "").replace(/\s*\(.*?\)\s*/g, " ").trim();
const foreign = (n) => /\/(en|de|fr|it|pt|nl)\//.test(n.link || "");
function newsQuery(id) {
  const T = TEAMS[id];
  const others = [...new Set([...Object.keys(TEAMS), ...nTeams()].filter((o) => o !== id).map(mainName).filter(Boolean))];
  if (T) return { q: T.q, kw: T.kw.join("|"), neg: T.neg.join("|"), others: others.join("|") };
  const full = NAMES["full" + id] || NAMES[id];
  if (!full) return null;
  const m = full.match(/^(.*?)\s*\((.*?)\)\s*$/);
  const main = (m ? m[1] : full).trim();
  return { q: m ? `"${main}" "${m[2].trim()}" fútbol` : `"${main}" fútbol argentino`, kw: main, neg: "", others: others.join("|") };
}
function fetchClubNews(id) {
  const c = liveNews[id];
  if (c && (c.pending || Date.now() - c.t < 10 * 60000)) return;
  const qp = newsQuery(id);
  if (!qp) return;
  liveNews[id] = { ...(c || {}), pending: true };
  fetch(NEWS_API + "?" + new URLSearchParams({ ...qp, max: "8", days: "3" }))
    .then((r) => r.ok ? r.json() : Promise.reject(r.status))
    .then((j) => { liveNews[id] = { t: Date.now(), items: (j.items || []).filter((n) => !foreign(n)) }; render(); })
    .catch(() => { liveNews[id] = { ...(c || {}), t: Date.now(), pending: false }; });
}
function clubNews(id) {
  const live = liveNews[id]?.items;
  return live && live.length ? live : (S.news?.clubs?.[id] || []).filter((n) => !foreign(n));
}

// ---------- Mis equipos (favoritos) ----------
const fullName = (id) => TEAMS[id]?.name || NAMES["full" + id] || teamName(id);
function favToast(id, added) {
  const t = document.createElement("div");
  t.className = "toast fav-toast";
  t.innerHTML = added
    ? `${img(id)}<div><b>★ ${esc(fullName(id))}</b><div>Agregado a <u>Mis equipos</u>. Lo vas a ver en el inicio con sus partidos y noticias, y sus goles se festejan con confeti.</div></div>`
    : `${img(id)}<div><b>${esc(fullName(id))}</b><div>Lo sacaste de Mis equipos.</div></div>`;
  t.addEventListener("click", () => { t.remove(); if (added) location.hash = TEAMS[id] ? "#/" : "#/nacional"; });
  $("#toasts").prepend(t);
  setTimeout(() => t.remove(), 6000);
}
function favCard(id) {
  const evs = [...S.events.values()].filter((e) => e.h[0] === id || e.a[0] === id).sort((a, b) => a.d.localeCompare(b.d));
  const live = evs.find((e) => e.st === "in");
  const next = evs.find((e) => e.st === "pre" && e.sn !== "STATUS_POSTPONED");
  const last = evs.filter((e) => e.st === "post").at(-1);
  const vs = (e) => { const op = e.h[0] === id ? e.a : e.h; return `${e.h[0] === id ? "vs" : "en cancha de"} ${esc(nameOf(op))}`; };
  let match = "";
  if (live) match = `<a class="fm live" href="#/" data-goto="${live.id}"><span class="dot"></span>${esc(nameOf(live.h))} <b>${live.h[1] ?? 0}-${live.a[1] ?? 0}</b> ${esc(nameOf(live.a))} · ${statusLabel(live)}</a>`;
  else if (next) match = `<div class="fm">Próximo: ${vs(next)} · ${next.tbd ? "a confirmar" : fDay.format(new Date(next.d)) + " " + fHour.format(new Date(next.d))}</div>`;
  if (!live && last) {
    const me = last.h[0] === id ? last.h : last.a, op = last.h[0] === id ? last.a : last.h;
    const r = me[1] > op[1] || (me[1] === op[1] && me[2] != null && me[2] > op[2]) ? "G" : me[1] < op[1] || (me[1] === op[1] && me[2] != null && me[2] < op[2]) ? "P" : "E";
    match += `<div class="fm">Último: <i class="res ${r}">${r}</i> ${esc(nameOf(last.h))} ${last.h[1]}-${last.a[1]} ${esc(nameOf(last.a))} ${videoLink(last, "vid mini")}</div>`;
  }
  fetchClubNews(id);
  const news = clubNews(id).slice(0, 3);
  return `<div class="favcard">
    <a class="fh" href="#/club/${id}">${img(id)}<b>${esc(teamName(id))}</b><span>Ver club ›</span></a>
    ${match}
    <div class="fn-list">${news.length ? news.map((n) => `<a href="${esc(n.link)}" target="_blank" rel="noopener">📰 ${esc(n.title)} <small>${esc(n.source || "")} · ${ago(n.date)}</small></a>`).join("") : `<small class="empty-n">${S.news ? "Sin noticias recientes." : "Cargando noticias…"}</small>`}</div>
  </div>`;
}
// Partidos en vivo de las dos categorías, arriba de todo en la portada
function liveBlock() {
  const live = liveEvents();
  if (!live.length) return "";
  const tag = evTag;
  const order = { lp: 0, pn: 1 };
  const ord = { lp: 0, pn: 1, ca: 2 };
  live.sort((a, b) => ord[lgOf(a)] - ord[lgOf(b)] || a.d.localeCompare(b.d));
  return `<div class="card livecard"><h2><span><span class="ldot"></span>En vivo ahora</span><small>${live.length} partido${live.length > 1 ? "s" : ""}</small></h2>${live.map((e) => matchRow(e, { tag: tag(e) })).join("")}</div>`;
}

function favsBlock() {
  if (!favs.size) return `<div class="card favhint">⭐ Tocá <b>☆ Seguir</b> en la página de un club para tenerlo acá con sus partidos y últimas noticias. <a href="${route().lg === "pn" ? "#/nacional/clubes" : "#/clubes"}">Elegir clubes ›</a></div>`;
  const ids = [...favs].sort((a, b) => {
    const la = liveTeam(a) ? 0 : 1, lb = liveTeam(b) ? 0 : 1;
    return la - lb || teamName(a).localeCompare(teamName(b));
  });
  return `<div class="favs"><div class="favs-title">★ Mis equipos</div><div class="favs-row">${ids.map(favCard).join("")}</div></div>`;
}

function factCard() {
  const F = facts();
  if (!F.length) return "";
  const day = Math.floor((Date.now() - 3 * 3600000) / 86400000);
  const f = F[(day + S.sel.fact) % F.length];
  return `<div class="card fact"><div class="fi">${f.i}</div><div class="ft"><small>Dato del día</small>${esc(f.t)}</div>
    ${f.club ? `<a href="#/club/${f.club}" class="fl">${img(f.club)}</a>` : ""}<button class="fn" data-nextfact>Otro dato ›</button></div>`;
}

// ---------- Pantalla grande ----------
function tvCard(e) {
  const last = e.g.at(-1);
  return `<div class="tvm ${e.st}">
    <div class="tvs">${statusLabel(e)}${e.t === "N" ? ` · <span class="tvlg">Primera Nacional</span>` : ""}</div>
    <div class="tvt th">${img(e.h[0])}<span>${esc(nameOf(e.h))}</span></div>
    <div class="tvsc">${e.st === "pre" ? (e.tbd ? "–" : fHour.format(new Date(e.d))) : `${e.h[1] ?? 0}<i>-</i>${e.a[1] ?? 0}`}${e.h[2] != null ? `<small>(${e.h[2]}-${e.a[2]} pen)</small>` : ""}</div>
    <div class="tvt ta">${img(e.a[0])}<span>${esc(nameOf(e.a))}</span></div>
    <div class="tvg">${e.st !== "pre" && last ? `⚽ ${esc(last[2])} ${esc(last[1])}` : e.st === "pre" ? fDay.format(new Date(e.d)) : "&nbsp;"}</div>
  </div>`;
}
function viewTV() {
  const all = [...S.events.values()].sort((a, b) => a.d.localeCompare(b.d));
  const live = all.filter((e) => e.st === "in");
  const next = all.filter((e) => e.st === "pre" && e.sn !== "STATUS_POSTPONED").slice(0, 8);
  const last = all.filter((e) => e.st === "post").slice(-8).reverse();
  const sec = (t, list) => list.length ? `<h2 class="tvh">${t}</h2><div class="tvgrid">${list.map(tvCard).join("")}</div>` : "";
  return `<div class="tvbar"><b>⚽ Fútbol argentino</b><span id="tvclock">${fHour.format(new Date())}</span>
      <span class="tvbtns"><button data-fs>⛶ Pantalla completa</button><a href="#/">✕ Salir</a></span></div>
    ${live.length ? sec("🔴 En vivo", live) : `<p class="tvnone">No hay partidos en juego ahora. Cuando empiecen aparecen acá solos.</p>`}
    ${sec("Próximos", next)}${live.length ? "" : sec("Últimos resultados", last)}`;
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && "wakeLock" in navigator) { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => (wakeLock = null)); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
setInterval(() => { const c = $("#tvclock"); if (c) c.textContent = fHour.format(new Date()); }, 15000);

function tvGoal(e, side, who) {
  const col = TEAMS[side[0]]?.col || ["#c8102e", "#fff"];
  const o = document.createElement("div");
  o.className = "tvgoal";
  o.style.background = `radial-gradient(circle at 50% 40%, ${col[0]}, #000 85%)`;
  o.innerHTML = `${img(side[0])}<div class="gg">¡GOOOL!</div><div class="gt">${esc(nameOf(side))}</div><div class="gs">${esc(nameOf(e.h))} ${e.h[1]} - ${e.a[1]} ${esc(nameOf(e.a))}</div><div class="gw">${esc(who)}</div>`;
  document.body.appendChild(o);
  confetti(col, 5000);
  setTimeout(() => o.remove(), 9000);
  o.addEventListener("click", () => o.remove());
}

// ---------- Simulador ¿Y si…? ----------
let sim = store.get("sim", {});
const simTables = (ov) => computeTables(S.events.values(), ov, (id) => zoneOf(id));
function delta(realList, id, pos) {
  const was = realList.findIndex((r) => r.id === id) + 1;
  const d = was - pos;
  return d > 0 ? `<span class="up">▲${d}</span>` : d < 0 ? `<span class="dn">▼${-d}</span>` : "";
}
function simResults() {
  const real = simTables({}), mine = simTables(sim);
  const tab = S.sel.simTab, t = S.sel.simT || "C";
  let head, rows;
  if (tab === "promedios") {
    head = `<th>#</th><th style="text-align:left">Equipo</th><th>Prom.</th><th>Pts</th><th>PJ</th>`;
    const dm = dangerMarks(mine.promedios, [mine.rel.byProm, mine.rel.byAnual], NEAR_LP);
    rows = mine.promedios.map((r, i) => `<tr class="${r.id === mine.rel.byProm ? "down" : ""}"><td class="pos">${i + 1}</td>${teamCell(r.id, dm[r.id])}<td class="pts">${r.prom.toFixed(3).replace(".", ",")}</td><td>${r.pts}</td><td>${r.pj}</td><td class="dl">${delta(real.promedios, r.id, i + 1)}</td></tr>`);
  } else {
    const list = tab === "anual" ? mine.anual : mine.zones[t][tab];
    const realList = tab === "anual" ? real.anual : real.zones[t][tab];
    head = `<th>#</th><th style="text-align:left">Equipo</th><th>Pts</th><th>PJ</th><th>DG</th>`;
    rows = list.map((r, i) => {
      const cls = tab === "anual" ? (i < 3 ? "lib" : "") + (r.id === mine.rel.byAnual ? " down" : "") : i < 8 ? "q" : "";
      const dm = tab === "anual" ? dangerMarks(list, [mine.rel.byAnual, mine.rel.byProm], NEAR_LP) : {};
      return `<tr class="${cls}"><td class="pos">${i + 1}</td>${teamCell(r.id, dm[r.id])}<td class="pts">${r.pts}</td><td>${r.pj}</td><td>${r.gf - r.gc > 0 ? "+" : ""}${r.gf - r.gc}</td><td class="dl">${delta(realList, r.id, i + 1)}</td></tr>`;
    });
  }
  const changed = Object.keys(sim).length;
  const relTxt = `Descenderían: <b>${esc(teamName(mine.rel.byProm))}</b> (promedios) y <b>${esc(teamName(mine.rel.byAnual))}</b> (anual)` +
    (mine.rel.byProm !== real.rel.byProm || mine.rel.byAnual !== real.rel.byAnual ? " ⚠️ cambia respecto de la realidad" : "");
  return `<div class="seg">${[["promedios", "Promedios"], ["anual", "Anual"], ["A", "Zona A"], ["B", "Zona B"]].map(([k, l]) => `<button data-simtab="${k}" class="${k === tab ? "act" : ""}">${l}</button>`).join("")}</div>
    <div class="card"><h2>Así quedaría${tab === "A" || tab === "B" ? " · " + TORNEO[t] : ""}<small>${changed ? plural(changed) : "sin cambios todavía"}</small></h2>
    <div class="legend">${relTxt}</div>
    <table class="t"><thead><tr>${head}<th></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}
const plural = (n) => `${n} resultado${n === 1 ? "" : "s"} cambiado${n === 1 ? "" : "s"}`;
function viewSimulador() {
  const t = S.sel.simT || "C";
  const evs = [...S.events.values()].filter((e) => e.t === t && e.r === "reg");
  const idx = roundsInfo(t);
  const max = Math.max(0, ...Object.values(idx));
  let r = S.sel.simR;
  if (!r) {
    const pend = evs.filter((e) => e.st !== "post").sort((a, b) => a.d.localeCompare(b.d))[0];
    r = pend ? idx[pend.id] : max;
  }
  const list = evs.filter((e) => idx[e.id] === r).sort((a, b) => a.d.localeCompare(b.d));
  const row = (e) => {
    const ov = sim[e.id];
    const real = e.st === "post" ? [e.h[1], e.a[1]] : null;
    const v = ov || real || ["", ""];
    return `<div class="simrow${ov ? " chg" : ""}">
      <a class="team h" href="#/club/${e.h[0]}"><span>${esc(nameOf(e.h))}</span>${img(e.h[0])}</a>
      <input type="number" min="0" max="20" inputmode="numeric" data-sim="${e.id}" data-side="0" value="${v[0]}">
      <input type="number" min="0" max="20" inputmode="numeric" data-sim="${e.id}" data-side="1" value="${v[1]}">
      <a class="team" href="#/club/${e.a[0]}">${img(e.a[0])}<span>${esc(nameOf(e.a))}</span></a>
      <small class="real">${real ? `Real: ${real[0]}-${real[1]}` : "Sin jugar"}${ov ? ` · <button data-simreset="${e.id}">deshacer</button>` : ""}</small>
    </div>`;
  };
  return `<div class="card simintro"><b>¿Y si…?</b> Cambiá cualquier resultado de la fase regular y mirá cómo quedarían las zonas, la tabla anual y los promedios. Las flechas comparan con la realidad. Lo que cambies queda guardado en este navegador.
      <button class="chip" data-simclear>Volver todo a la realidad</button></div>
    <div class="grid2">
      <div>
        <div class="seg">${["A", "C"].map((k) => `<button data-simt="${k}" class="${k === t ? "act" : ""}">${TORNEO[k]}</button>`).join("")}</div>
        <div class="chips">${Array.from({ length: max }, (_, i) => i + 1).map((n) => `<button class="chip${n === r ? " act" : ""}${evs.some((e) => idx[e.id] === n && sim[e.id]) ? " live" : ""}" data-simr="${n}">Fecha ${n}</button>`).join("")}</div>
        <div class="card"><h2>${TORNEO[t]} · Fecha ${r}<small>Escribí los goles</small></h2>${list.map(row).join("") || `<p class="empty">Sin partidos.</p>`}</div>
      </div>
      <div id="simres">${simResults()}</div>
    </div>`;
}

// ---------- Primera Nacional ----------
const NROUND = { fa: "Final 1er ascenso", p1: "Reducido · 1ª fase", qf: "Reducido · cuartos", sf: "Reducido · semis", f: "Reducido · final" };
const NORDER = ["fa", "p1", "qf", "sf", "f"];
function zoneOfN(id) {
  for (const [z, rows] of Object.entries(S.standings.N || {})) if (rows.some((r) => r.id === id)) return z;
  return null;
}
function nEvents() { const y = nSeason(); return [...S.events.values()].filter((e) => e.t === "N" && evYear(e) === y); }
function nRoundKey(e, idx) { return e.r === "reg" ? "F" + idx[e.id] : e.r; }
function nLabel(k) { return k[0] === "F" ? "Fecha " + k.slice(1) : NROUND[k] || k; }

function viewNPartidos() {
  const evs = nEvents();
  if (!evs.length) return `<p class="loading">Cargando Primera Nacional…</p>`;
  const idx = roundsInfo("N");
  const keys = [...new Set(evs.map((e) => nRoundKey(e, idx)))].filter((k) => k !== "Fundefined")
    .sort((a, b) => (a[0] === "F" ? +a.slice(1) : 100 + NORDER.indexOf(a)) - (b[0] === "F" ? +b.slice(1) : 100 + NORDER.indexOf(b)));
  let round = S.sel.nRound && keys.includes(S.sel.nRound) ? S.sel.nRound : null;
  if (!round) {
    const sorted = [...evs].sort((a, b) => a.d.localeCompare(b.d));
    const pick = sorted.find((e) => e.st === "in") || sorted.find((e) => e.st === "pre" && e.sn !== "STATUS_POSTPONED") || sorted.at(-1);
    round = pick ? nRoundKey(pick, idx) : keys[0];
  }
  const liveR = new Set(evs.filter((e) => e.st === "in").map((e) => nRoundKey(e, idx)));
  const list = evs.filter((e) => nRoundKey(e, idx) === round).sort((a, b) => a.d.localeCompare(b.d) || nameOf(a.h).localeCompare(nameOf(b.h)));
  const zTag = (e) => {
    if (e.r !== "reg") return "";
    const zh = zoneOfN(e.h[0]), za = zoneOfN(e.a[0]);
    return zh && zh === za ? "Zona " + zh : "Interzonal";
  };
  return `${liveBlock()}${favsBlock()}<div class="chips">${keys.map((k) => `<button class="chip${k === round ? " act" : ""}${liveR.has(k) ? " live" : ""}" data-nround="${k}">${nLabel(k)}</button>`).join("")}</div>
    <div class="card"><h2>Primera Nacional · ${nLabel(round)}</h2>${matchesByDay(list, zTag)}</div>`;
}

function nZoneTable(rows, z) {
  if (!rows) return "";
  const n = rows.length;
  const dm = dangerMarks(rows, rows.slice(-2).map((r) => r.id), NEAR_PN);
  const body = rows.map((r, i) => `<tr class="${i === 0 ? "fin" : i <= 7 ? "q" : ""}${i >= n - 2 ? " down" : ""}${favs.has(r.id) ? " me" : ""}">
    <td class="pos">${i + 1}</td>${teamCell(r.id, dm[r.id])}<td class="pts">${r.pts}</td><td>${r.pj}</td>
    <td class="hide-s">${r.g}</td><td class="hide-s">${r.e}</td><td class="hide-s">${r.p}</td>
    <td class="hide-s">${r.gf}</td><td class="hide-s">${r.gc}</td><td>${r.gf - r.gc > 0 ? "+" : ""}${r.gf - r.gc}</td></tr>`).join("");
  return `<div class="card"><h2>Zona ${z}<small>Primera Nacional</small></h2><table class="t"><thead><tr><th>#</th><th style="text-align:left">Equipo</th><th>Pts</th><th>PJ</th><th class="hide-s">G</th><th class="hide-s">E</th><th class="hide-s">P</th><th class="hide-s">GF</th><th class="hide-s">GC</th><th>DG</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function viewNZonas() {
  const z = S.standings.N;
  if (!z) return `<p class="loading">Cargando posiciones…</p>`;
  return `<div class="grid2">${nZoneTable(z.A, "A")}${nZoneTable(z.B, "B")}</div>
    <div class="legend"><span><i style="background:#f5b301"></i>Final por el primer ascenso</span><span><i style="background:var(--accent)"></i>Reducido (2° al 8°)</span><span><i style="background:var(--down)"></i>Descienden (últimos 2 de cada zona)</span></div>`;
}

// ---------- Reducido: quién pasa y cruces ----------
const SUSP = /SUSPENDED|POSTPONED|CANCELED|ABANDONED|DELAYED/;
// Tabla general (las dos zonas juntas) para ventaja deportiva y para armar los cruces
function nGeneral() {
  const rows = Object.values(S.standings.N || {}).flat();
  rows.sort((a, b) => b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf);
  return rows.map((r) => r.id);
}
const nRank = (id) => { const i = nGeneral().indexOf(id); return i < 0 ? 999 : i; };
// Ganador de un partido único (1ª fase y final por el ascenso): con empate pasa el local (ventaja deportiva)
function nSingleWinner(e) {
  if (!e || e.st !== "post" || SUSP.test(e.sn)) return null;
  if (e.h[3]) return e.h[0];
  if (e.a[3]) return e.a[0];
  if (e.h[2] != null && e.a[2] != null) return e.h[2] > e.a[2] ? e.h[0] : e.a[0];
  if (e.r === "p1" && e.h[1] === e.a[1]) return e.h[0];
  return e.h[1] > e.a[1] ? e.h[0] : e.a[1] > e.h[1] ? e.a[0] : null;
}
// Series de ida y vuelta (cuartos, semis, final): agrupa por par de equipos
function nSeries(list, round) {
  const map = new Map();
  for (const e of list) {
    const k = [e.h[0], e.a[0]].sort().join("-");
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(e);
  }
  return [...map.values()].map((legs) => {
    legs.sort((a, b) => a.d.localeCompare(b.d));
    const [x, y] = [legs[0].h[0], legs[0].a[0]];
    const tot = { [x]: 0, [y]: 0 };
    let done = legs.length >= 2 && legs.every((l) => l.st === "post" && !SUSP.test(l.sn));
    for (const l of legs) if (l.st !== "pre") { tot[l.h[0]] += l.h[1] ?? 0; tot[l.a[0]] += l.a[1] ?? 0; }
    let w = null;
    if (done) {
      if (tot[x] !== tot[y]) w = tot[x] > tot[y] ? x : y;
      else if (round === "f") { const last = legs.at(-1); w = last.h[3] ? last.h[0] : last.a[3] ? last.a[0] : null; }
      else w = nRank(x) < nRank(y) ? x : y; // ventaja deportiva del mejor ubicado
    }
    return { legs, teams: [x, y], tot, w };
  });
}
// Ventaja deportiva en el Reducido: el mejor ubicado de la tabla general (la final no tiene)
function nAdvantage(e) {
  if (!e || e.t !== "N" || !["p1", "qf", "sf"].includes(e.r)) return null;
  const adv = nRank(e.h[0]) <= nRank(e.a[0]) ? e.h : e.a;
  const other = adv === e.h ? e.a : e.h;
  let leg = null, tot = null;
  if (e.r !== "p1") {
    const legs = nEvents().filter((x) => x.r === e.r && [x.h[0], x.a[0]].sort().join() === [e.h[0], e.a[0]].sort().join()).sort((a, b) => a.d.localeCompare(b.d));
    leg = legs.findIndex((x) => x.id === e.id) === 0 ? "ida" : "vuelta";
    tot = { [adv[0]]: 0, [other[0]]: 0 };
    for (const l of legs) if (l.st !== "pre") { tot[l.h[0]] += l.h[1] ?? 0; tot[l.a[0]] += l.a[1] ?? 0; }
  }
  return { adv, other, leg, tot };
}
function advLine(e) {
  const v = nAdvantage(e);
  if (!v) return "";
  const A = esc(nameOf(v.adv)), B = esc(nameOf(v.other));
  if (e.r === "p1") {
    if (e.st === "post") return "";
    return `<div class="advline">🛡️ <b>${A}</b> tiene ventaja deportiva: con un empate pasa de ronda</div>`;
  }
  if (v.leg === "ida") return `<div class="advline">🛡️ <b>${A}</b> tiene ventaja deportiva: si la serie termina igualada en el global, pasa ${A}</div>`;
  const ta = v.tot[v.adv[0]], tb = v.tot[v.other[0]];
  const glob = `Global ${A} ${ta}-${tb} ${B}`;
  if (e.st === "post") return `<div class="advline">${glob} · ${ta >= tb ? `pasa <b>${A}</b>${ta === tb ? " por ventaja deportiva" : ""}` : `pasa <b>${B}</b>`}</div>`;
  const now = e.st === "in" ? (ta >= tb ? `hoy pasa <b>${A}</b>${ta === tb ? " (ventaja)" : ""}` : `hoy pasa <b>${B}</b>`) : (ta === tb ? `con igualdad en el global pasa <b>${A}</b>` : ta > tb ? `<b>${B}</b> necesita ganar por ${ta - tb + 1} goles; si no, pasa <b>${A}</b>` : `<b>${A}</b> necesita ganar por ${tb - ta} gol${tb - ta > 1 ? "es" : ""} (con eso pasa por ventaja deportiva)`);
  return `<div class="advline">🛡️ ${glob} · ${now}</div>`;
}
const sideOf = (id, e) => e && (e.h[0] === id ? e.h : e.a[0] === id ? e.a : null);
const teamRow = (id, name, score, win) => `<div class="bt${win ? " w" : ""}">${id ? img(id) : ""}<span>${esc(name)}</span><b>${score ?? ""}</b></div>`;
function singleCard(e) {
  if (!e) return `<div class="bm"><div class="bt">A definir</div><div class="bt">A definir</div></div>`;
  const w = nSingleWinner(e);
  const draw = e.st === "post" && e.r === "p1" && e.h[1] === e.a[1] && e.h[2] == null;
  const info = SUSP.test(e.sn) ? "Suspendido · resultado pendiente" : statusLabel(e) + (draw ? " · pasa el local por ventaja deportiva" : "") + (e.st === "pre" && !e.tbd ? " · " + fShort.format(new Date(e.d)) : "");
  return `<a class="bm ${e.st}" href="#/" data-goto="${e.id}">${teamRow(e.h[0], nameOf(e.h), e.st === "pre" ? "" : e.h[1], w === e.h[0])}${teamRow(e.a[0], nameOf(e.a), e.st === "pre" ? "" : e.a[1], w === e.a[0])}<div class="bi">${info}</div></a>`;
}
function seriesCard(sr) {
  const [x, y] = sr.teams;
  const nm = (id) => nameOf(sideOf(id, sr.legs[0]));
  const started = sr.legs.some((l) => l.st !== "pre");
  const legsTxt = sr.legs.map((l, i) => `${i ? "Vuelta" : "Ida"}: ${l.st === "pre" ? (l.tbd ? "a conf." : fShort.format(new Date(l.d))) : `${nameOf(l.h)} ${l.h[1]}-${l.a[1]} ${nameOf(l.a)}`}`).join(" · ");
  const advId = sr.legs[0].r === "f" ? null : (nRank(x) <= nRank(y) ? x : y);
  const nmA = (id) => nm(id) + (id === advId ? " 🛡️" : "");
  return `<a class="bm" href="#/" data-goto="${sr.legs.at(-1).id}">${teamRow(x, nmA(x), started ? sr.tot[x] : "", sr.w === x)}${teamRow(y, nmA(y), started ? sr.tot[y] : "", sr.w === y)}<div class="bi">${legsTxt}${started ? " · global" : ""}</div></a>`;
}
const projCard = (a, b, note) => `<div class="bm proj">${teamRow(a.id, a.name, "", false)}${teamRow(b.id, b.name, "", false)}<div class="bi">${note}</div></div>`;

function viewNAscenso() {
  const evs = nEvents().filter((e) => e.r !== "reg").sort((a, b) => a.d.localeCompare(b.d) || a.id.localeCompare(b.id));
  const fin = evs.filter((e) => e.r === "fa");
  const finW = nSingleWinner(fin.at(-1));
  const finE = fin.at(-1);
  const finLoser = finW && finE ? (finE.h[0] === finW ? finE.a : finE.h) : null;
  const p1 = evs.filter((e) => e.r === "p1");
  const p1Cards = Array.from({ length: Math.max(7, p1.length) }, (_, i) => singleCard(p1[i]));

  // Cuartos: si ESPN ya los cargó se usan; si no, se proyectan con el reglamento
  const qfEv = evs.filter((e) => e.r === "qf");
  let qfHtml, qfNote = "";
  if (qfEv.length) qfHtml = nSeries(qfEv, "qf").map(seriesCard);
  else {
    const winners = p1.map((e) => ({ e, w: nSingleWinner(e) }));
    const pend = winners.filter((x) => !x.w);
    const clas = winners.filter((x) => x.w).map((x) => ({ id: x.w, name: nameOf(sideOf(x.w, x.e)) }));
    if (finLoser) clas.push({ id: finLoser[0], name: nameOf(finLoser) });
    if (p1.length >= 7 && !pend.length && clas.length === 8) {
      clas.sort((a, b) => nRank(a.id) - nRank(b.id));
      qfHtml = [0, 1, 2, 3].map((i) => projCard(clas[7 - i], clas[i], `Cruce proyectado · ${esc(clas[i].name)} define de local`));
      qfNote = `<p class="projnote">Cruces armados con la tabla general (1° vs 8°, 2° vs 7°…), como dice el reglamento. Se reemplazan por los oficiales apenas ESPN los publique.</p>`;
    } else {
      qfHtml = [`<div class="bm proj"><div class="bi"><b>Ya clasificados:</b> ${clas.map((c) => esc(c.name)).join(", ") || "—"}</div>${pend.map((x) => `<div class="bi">Pendiente: ${esc(nameOf(x.e.h))} vs ${esc(nameOf(x.e.a))}${SUSP.test(x.e.sn) ? " (suspendido)" : x.e.st === "in" ? " (en juego)" : ""}</div>`).join("")}<div class="bi">Los cruces se arman cuando estén los 8.</div></div>`];
    }
  }
  const sfEv = evs.filter((e) => e.r === "sf"), fEv = evs.filter((e) => e.r === "f");
  const sfHtml = sfEv.length ? nSeries(sfEv, "sf").map(seriesCard) : [singleCard(null), singleCard(null)];
  const fSeries = fEv.length ? nSeries(fEv, "f") : [];
  const fHtml = fSeries.length ? fSeries.map(seriesCard) : [singleCard(null)];
  const col = (t, items) => `<div class="bcol"><h3>${t}</h3>${items.join("")}</div>`;
  const redW = fSeries[0]?.w;
  return `<div class="card"><h2>Final por el primer ascenso<small>1° Zona A vs 1° Zona B</small></h2>
      ${finW ? `<div class="champ">${img(finW)}🏆 <b>${esc(nameOf(sideOf(finW, finE)))}</b> campeón y ascendido a Primera</div>` : ""}
      ${fin.length ? matchesByDay(fin) : `<p class="empty">Todavía no está programada.</p>`}</div>
    <div class="card"><h2>Reducido por el segundo ascenso<small>El perdedor de la final entra en cuartos</small></h2>
      ${redW ? `<div class="champ">${img(redW)}⬆️ <b>${esc(teamName(redW))}</b> ganó el Reducido y asciende</div>` : ""}
      ${evs.some((e) => e.r !== "fa") ? `<div class="bracket">${col("1ª fase", p1Cards)}${col("Cuartos", qfHtml)}${col("Semis", sfHtml)}${col("Final", fHtml)}</div>${qfNote}` : `<p class="empty">El Reducido todavía no empezó.</p>`}</div>`;
}

function nTeams() {
  const ids = Object.values(S.standings.N || {}).flat().map((r) => r.id);
  return ids.sort((a, b) => teamName(a).localeCompare(teamName(b)));
}
function viewNClubes() {
  if (nSeason() >= 2027) return `<div class="card"><h2>Clubes de la Primera Nacional ${nSeason()}<small>⭐ = favoritos</small></h2><div class="clubs">${nTeams().map((id) => clubCard(id)).join("")}</div></div>`;
  const asc = ascendidos();
  const bajan = Object.values(S.standings.N || {}).flatMap((rows) => rows.slice(-2).map((r) => r.id)); // últimos 2 de cada zona
  const ids = nTeams().filter((id) => !asc.includes(id) && !bajan.includes(id)).concat(DESCENDIDOS_2026).sort((a, b) => teamName(a).localeCompare(teamName(b)));
  if (!nTeams().length) return `<p class="loading">Cargando…</p>`;
  return `<div class="card"><h2>Clubes de la Primera Nacional 2027<small>⭐ = favoritos</small></h2><div class="clubs">${ids.map((id) =>
    clubCard(id, DESCENDIDOS_2026.includes(id) ? '<span class="cbadge down">⬇️ Descendió</span>' : "")).join("")}${NUEVOS_NACIONAL_2027.map((t) =>
    `<div class="clubnew"><span class="noesc">⚽</span>${esc(t.name)}<span class="cbadge up">⬆️ Ascendió</span></div>`).join("")}</div>
    <div class="legend"><span>Ascendieron a Primera: ${asc.map((id) => `<a href="#/club/${id}">${esc(teamName(id))}</a>`).join(" y ")}. Descendieron de la Nacional: ${bajan.map((id) => esc(teamName(id))).join(", ")}. Ascendieron a la Nacional: ${NUEVOS_NACIONAL_2027.map((t) => `${esc(t.name)} (${esc(t.from)})`).join(", ")}.</span></div></div>`;
}
function viewNNoticias() {
  if (!S.news) return `<p class="loading">Cargando noticias…</p>`;
  const club = S.sel.nNews;
  const items = club ? (fetchClubNews(club), clubNews(club)).map((n) => ({ ...n, club })) : (S.news.nacional || []);
  const opts = nTeams().map((id) => `<option value="${id}"${id === club ? " selected" : ""}>${esc(teamName(id))}</option>`).join("");
  return `<select class="sel" id="nNewsSel"><option value="">Primera Nacional (general)</option>${opts}</select>
    <div class="card"><h2>Noticias<small>act. ${ago(S.news.updated)}</small></h2>${newsList([...items].sort((a, b) => b.date.localeCompare(a.date)), !!club)}</div>`;
}
function viewClubN(id) {
  const z = zoneOfN(id);
  const rows = S.standings.N?.[z] || [];
  const pos = rows.findIndex((r) => r.id === id) + 1, row = rows[pos - 1];
  const evs = nEvents().filter((e) => e.h[0] === id || e.a[0] === id).sort((a, b) => a.d.localeCompare(b.d));
  if (!evs.length && !row) return viewClubCopa(id);
  const played = evs.filter((e) => e.st === "post");
  const form = played.slice(-5).map((e) => {
    const me = e.h[0] === id ? e.h : e.a, op = e.h[0] === id ? e.a : e.h;
    const r = me[1] > op[1] ? "G" : me[1] < op[1] ? "P" : me[2] != null && op[2] != null ? (me[2] > op[2] ? "G" : "P") : "E";
    return `<i class="${r}">${r}</i>`;
  }).join("");
  const status = !pos ? "" : pos === 1 ? "Final por el 1er ascenso" : pos <= 8 ? "Zona de Reducido" : pos >= rows.length - 1 ? "Zona de descenso" : "";
  const tag = (e) => e.r === "reg" ? "Primera Nacional" : NROUND[e.r];
  const nm = NAMES["full" + id] || teamName(id);
  return `<div class="card"><div class="chead">${img(id)}<div><h1>${esc(nm)}</h1><div style="color:var(--muted);font-size:13px">Primera Nacional${z ? " · Zona " + z : ""}</div></div>
      <button class="star${favs.has(id) ? " on" : ""}" data-fav="${id}">${favs.has(id) ? "★ Favorito" : "☆ Seguir"}</button></div>
    <div class="stats">
      <div class="stat${pos >= rows.length - 1 && pos ? " bad" : ""}"><b>${pos || "-"}°</b><span>Zona ${z || ""}${status ? " · " + status : ""}</span></div>
      <div class="stat"><b>${row?.pts ?? "-"}</b><span>Puntos · ${row?.pj ?? "-"} PJ</span></div>
      <div class="stat"><b>${row ? (row.gf - row.gc > 0 ? "+" : "") + (row.gf - row.gc) : "-"}</b><span>Diferencia de gol</span></div>
      <div class="stat"><div class="form">${form || "-"}</div><span>Últimos 5</span></div>
    </div></div>
    <div class="grid2">
      <div>
        ${evs.some((e) => e.st !== "post") ? `<div class="card"><h2>Próximos / en juego</h2>${matchesByDay(evs.filter((e) => e.st !== "post"), tag)}</div>` : ""}
        <div class="card"><h2>Últimos resultados</h2>${matchesByDay(played.slice(-8).reverse(), tag)}</div>
      </div>
      <div class="card"><h2>Noticias de ${esc(teamName(id))}</h2>${(fetchClubNews(id), clubNews(id).length || S.news) ? newsList(clubNews(id)) : `<p class="loading">Cargando…</p>`}</div>
    </div>`;
}

// ---------- Copa Argentina ----------
const CROUND = { pre: "Fase preliminar", r64: "32avos de final", r32: "16avos de final", r16: "Octavos de final", qf: "Cuartos de final", sf: "Semifinales", f: "Final", x: "Otros" };
const CORDER = ["pre", "r64", "r32", "r16", "qf", "sf", "f", "x"];
const cLabel = (r) => CROUND[r] || r;
const isCA = (e) => e.t === "CA";
function cYears() { return [...new Set([...S.events.values()].filter(isCA).map(evYear))].sort((a, b) => b - a); }
// Edición vigente: la más nueva con partidos; se puede elegir otra
function cSeason() { const ys = cYears(); return S.sel.cYear && ys.includes(S.sel.cYear) ? S.sel.cYear : (ys[0] || new Date().getFullYear()); }
const cEvents = () => { const y = cSeason(); return [...S.events.values()].filter((e) => isCA(e) && evYear(e) === y); };
const cWinner = (e) => e.st !== "post" ? null : e.h[3] ? e.h : e.a[3] ? e.a : (e.h[2] != null && e.a[2] != null ? (e.h[2] > e.a[2] ? e.h : e.a) : null);
function cYearSeg() {
  const ys = cYears();
  return ys.length > 1 ? `<div class="seg">${ys.map((y) => `<button data-cyear="${y}" class="${y === cSeason() ? "act" : ""}">Copa ${y}</button>`).join("")}</div>` : "";
}
function cChampion(evs) {
  const fin = evs.find((e) => e.r === "f" && e.st === "post");
  const w = fin && cWinner(fin);
  return w ? `<div class="champ">${img(w[0])}🏆 <b>${esc(nameOf(w))}</b> campeón de la Copa Argentina ${cSeason()}</div>` : "";
}
function viewCPartidos() {
  const evs = cEvents();
  if (!evs.length) return `${cYearSeg()}<div class="card"><h2>Copa Argentina</h2><p class="empty">${S.events.size ? "Todavía no hay partidos de la Copa Argentina publicados." : "Cargando…"}</p></div>`;
  const keys = [...new Set(evs.map((e) => e.r))].sort((a, b) => CORDER.indexOf(a) - CORDER.indexOf(b));
  let round = S.sel.cRound && keys.includes(S.sel.cRound) ? S.sel.cRound : null;
  if (!round) {
    const sorted = [...evs].sort((a, b) => a.d.localeCompare(b.d));
    const pick = sorted.find((e) => e.st === "in") || sorted.find((e) => e.st === "pre" && e.sn !== "STATUS_POSTPONED") || sorted.at(-1);
    round = pick ? pick.r : keys[0];
  }
  const liveR = new Set(evs.filter((e) => e.st === "in").map((e) => e.r));
  const list = evs.filter((e) => e.r === round).sort((a, b) => a.d.localeCompare(b.d) || nameOf(a.h).localeCompare(nameOf(b.h)));
  const done = list.filter((e) => e.st === "post").length;
  return `${liveBlock()}${cYearSeg()}${cChampion(evs)}<div class="chips">${keys.map((k) => `<button class="chip${k === round ? " act" : ""}${liveR.has(k) ? " live" : ""}" data-cround="${k}">${cLabel(k)}</button>`).join("")}</div>
    <div class="card"><h2>Copa Argentina ${cSeason()} · ${cLabel(round)}<small>${done}/${list.length} jugados · partido único</small></h2>${matchesByDay(list, () => "")}</div>`;
}
// ---------- Cuadro completo estilo Promiedos (32avos → final) ----------
const BR_ROUNDS = ["r64", "r32", "r16", "qf", "sf", "f"];
const BR_TITLE = { r64: "32avos de final", r32: "16avos de final", r16: "Octavos de final", qf: "Cuartos de final", sf: "Semifinales", f: "Final" };
const teamsOf = (e) => e ? [e.h[0], e.a[0]] : [];
// Devuelve, para cada ronda, la lista de partidos ubicados en su lugar del cuadro (null = a confirmar)
function buildBracket(evs, draw) {
  const by = Object.fromEntries(BR_ROUNDS.map((r) => [r, evs.filter((e) => e.r === r).sort((a, b) => a.d.localeCompare(b.d) || a.id.localeCompare(b.id))]));
  const size = (k) => 2 ** (BR_ROUNDS.length - 1 - k);
  const slots = BR_ROUNDS.map((r, k) => Array(size(k)).fill(null));
  const fillRest = (k) => { // partidos que no se pudieron ubicar: a los huecos libres, por fecha
    const placed = new Set(slots[k].filter(Boolean).map((e) => e.id));
    const rest = by[BR_ROUNDS[k]].filter((e) => !placed.has(e.id));
    for (let i = 0; i < slots[k].length && rest.length; i++) if (!slots[k][i]) slots[k][i] = rest.shift();
  };
  if (draw?.length) {
    // Orden oficial de los 32avos, y de ahí para arriba se ubica cada partido por los clubes que vienen de abajo
    slots[0] = draw.map((id) => by.r64.find((e) => teamsOf(e).includes(id)) || null);
    fillRest(0);
    const part = [slots[0].map(teamsOf)];
    for (let k = 1; k < BR_ROUNDS.length; k++) {
      part[k] = [];
      for (let j = 0; j < slots[k].length; j++) {
        const pool = [...part[k - 1][2 * j], ...part[k - 1][2 * j + 1]];
        slots[k][j] = by[BR_ROUNDS[k]].find((e) => teamsOf(e).some((t) => pool.includes(t))) || null;
        part[k][j] = slots[k][j] ? teamsOf(slots[k][j]) : pool;
      }
      fillRest(k);
    }
    return slots;
  }
  // Sin orden oficial: se arma de arriba hacia abajo desde la ronda más avanzada que se jugó
  let top = BR_ROUNDS.length - 1;
  while (top > 0 && !by[BR_ROUNDS[top]].length) top--;
  by[BR_ROUNDS[top]].slice(0, size(top)).forEach((e, i) => { slots[top][i] = e; });
  for (let k = top - 1; k >= 0; k--) {
    const used = new Set();
    for (let j = 0; j < slots[k + 1].length; j++) {
      const p = slots[k + 1][j];
      if (!p) continue;
      p.h && [p.h[0], p.a[0]].forEach((t, side) => {
        const c = by[BR_ROUNDS[k]].find((e) => !used.has(e.id) && teamsOf(e).includes(t));
        if (c) { slots[k][2 * j + side] = c; used.add(c.id); }
      });
    }
    fillRest(k);
  }
  return slots;
}
function cbMatch(e) {
  if (!e) return `<div class="cb-m tbd"><div class="cb-t"><span class="cb-ball">⚽</span><span>A confirmar</span></div><div class="cb-t"><span class="cb-ball">⚽</span><span>A confirmar</span></div></div>`;
  const w = cWinner(e);
  const when = e.st === "pre" ? (e.tbd ? "A confirmar" : fShort.format(new Date(e.d)) + " " + fHour.format(new Date(e.d))) : statusLabel(e);
  const row = (s) => `<div class="cb-t${w && w[0] === s[0] ? " w" : ""}${w && w[0] !== s[0] ? " l" : ""}">${img(s[0])}<span>${esc(nameOf(s))}</span><b>${e.st === "pre" ? "" : (s[1] ?? 0)}${s[2] != null ? `<small>(${s[2]})</small>` : ""}</b></div>`;
  return `<a class="cb-m ${e.st}" href="#/copa" data-goto="${e.id}" title="${esc(when + (e.v ? " · " + e.v : ""))}">${row(e.h)}${row(e.a)}</a>`;
}
function viewCCuadro() {
  const evs = cEvents();
  const slots = buildBracket(evs, S.cuadro?.[cSeason()]);
  const cols = BR_ROUNDS.map((r, k) => {
    const list = slots[k];
    const pairs = [];
    for (let i = 0; i < list.length; i += 2) pairs.push(list.slice(i, i + 2));
    const body = k === BR_ROUNDS.length - 1
      ? `<div class="cb-pair solo"><div class="cb-slot">${cbMatch(list[0])}</div></div>`
      : pairs.map((p) => `<div class="cb-pair">${p.map((e) => `<div class="cb-slot">${cbMatch(e)}</div>`).join("")}</div>`).join("");
    return `<div class="cb-col${k ? " in" : ""}"><h3>${BR_TITLE[r]}</h3><div class="cb-body">${body}</div></div>`;
  }).join("");
  return `${cYearSeg()}<div class="card cb-card"><h2>Cuadro · Copa Argentina ${cSeason()}<small>Deslizá para ver todas las rondas →</small></h2>
    ${cChampion(evs)}
    <div class="cb-wrap"><div class="cb">${cols}</div></div></div>`;
}
function viewCNoticias() {
  if (!S.news) return `<p class="loading">Cargando noticias…</p>`;
  const items = [...(S.news.copa || [])].sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="card"><h2>Noticias de la Copa Argentina<small>act. ${ago(S.news.updated)}</small></h2>${items.length ? newsList(items) : `<p class="empty">Las noticias de la Copa aparecen en la próxima actualización automática (cada 30 minutos).</p>`}</div>`;
}
// Clubes que no están en Primera ni en la Nacional (Federal A, B Metro, etc.): sólo sus partidos de Copa
function viewClubCopa(id) {
  const evs = [...S.events.values()].filter((e) => isCA(e) && (e.h[0] === id || e.a[0] === id)).sort((a, b) => a.d.localeCompare(b.d));
  if (!evs.length) return `<p class="empty">Club no encontrado.</p>`;
  const side = evs[0].h[0] === id ? evs[0].h : evs[0].a;
  return `<div class="card"><div class="chead">${img(id)}<div><h1>${esc(nameOf(side))}</h1><div style="color:var(--muted);font-size:13px">Copa Argentina</div></div>
      <button class="star${favs.has(id) ? " on" : ""}" data-fav="${id}">${favs.has(id) ? "★ Favorito" : "☆ Seguir"}</button></div></div>
    <div class="card"><h2>Partidos en la Copa Argentina</h2>${matchesByDay(evs, evTag)}</div>`;
}

function render(keepScroll = true) {
  const y = window.scrollY;
  const { r, arg, lg } = route();
  if (r !== "tv") S.lg = lg;
  paintNav(r === "tv" ? (S.lg || "lp") : lg, r);
  const v = $("#view");
  if (!S.ready) { v.innerHTML = `<p class="loading">Cargando…</p>`; return; }
  const views = { partidos: viewPartidos, posiciones: viewPosiciones, anual: viewAnual, promedios: viewPromedios, playoffs: viewPlayoffs, clubes: viewClubes, noticias: viewNoticias, tv: viewTV, 
    "n-partidos": viewNPartidos, "n-zonas": viewNZonas, "n-ascenso": viewNAscenso, "n-clubes": viewNClubes, "n-noticias": viewNNoticias,
    "c-partidos": viewCPartidos, "c-cuadro": viewCCuadro, "c-noticias": viewCNoticias };
  document.body.classList.toggle("tv", r === "tv");
  keepAwake(r === "tv");
  if (r === "simulador" && document.activeElement?.dataset?.sim) return; // no pisar lo que se está escribiendo
  v.innerHTML = r === "club" ? (TEAMS[arg] ? viewClub(arg) : viewClubN(arg)) : (views[r] || viewPartidos)();
  renderLiveStrip();
  v.querySelector(".chip.act")?.scrollIntoView({ block: "nearest", inline: "center" });
  if (keepScroll) window.scrollTo(0, y);
}

function renderLiveStrip() {
  const live = liveEvents(), el = $("#live-strip");
  el.hidden = !live.length;
  el.innerHTML = live.map((e) => `<a href="#/" data-goto="${e.id}"><span class="min">${statusLabel(e)}</span>${img(e.h[0])}${esc(nameOf(e.h))} <b>${e.h[1] ?? 0}-${e.a[1] ?? 0}</b> ${esc(nameOf(e.a))}${img(e.a[0])}</a>`).join("");
}

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-cround],[data-cyear],[data-promt],[data-mbell],[data-nround],[data-torneo],[data-round],[data-ttabla],[data-tplay],[data-fav],[data-goto],[data-nextfact],[data-fs],[data-simt],[data-simr],[data-simtab],[data-simreset],[data-simclear],.match");
  if (!t) return;
  if (t.dataset.nround) { S.sel.nRound = t.dataset.nround; render(); return; }
  if (t.dataset.cround) { S.sel.cRound = t.dataset.cround; render(); return; }
  if (t.dataset.cyear) { S.sel.cYear = +t.dataset.cyear; S.sel.cRound = null; render(); return; }
  if (t.dataset.mbell) { toggleMatchBell(t.dataset.mbell); return; }
  if (t.dataset.promt) { S.sel.promT = t.dataset.promt; render(); return; }
  if (t.dataset.nextfact !== undefined) { S.sel.fact++; render(); }
  else if (t.dataset.fs !== undefined) { const d = document.documentElement; document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen?.().catch(() => {}); ensureAudio(); }
  else if (t.dataset.simt) { S.sel.simT = t.dataset.simt; S.sel.simR = null; render(false); }
  else if (t.dataset.simr) { S.sel.simR = +t.dataset.simr; render(); }
  else if (t.dataset.simtab) { S.sel.simTab = t.dataset.simtab; $("#simres").innerHTML = simResults(); }
  else if (t.dataset.simreset) { delete sim[t.dataset.simreset]; store.set("sim", sim); render(); }
  else if (t.dataset.simclear !== undefined) { sim = {}; store.set("sim", sim); render(); }
  else if (t.dataset.torneo) { S.sel.torneo = t.dataset.torneo; S.sel.round = null; render(false); }
  else if (t.dataset.round) { S.sel.round = t.dataset.round; render(); }
  else if (t.dataset.ttabla) { S.sel.tTabla = t.dataset.ttabla; render(); }
  else if (t.dataset.tplay) { S.sel.tPlay = t.dataset.tplay; render(); }
  else if (t.dataset.fav) {
    const id = t.dataset.fav;
    const added = !favs.has(id);
    added ? favs.add(id) : favs.delete(id);
    store.set("favs", [...favs]); render();
    if (alertMode !== "off") syncPush();
    favToast(id, added);
  } else if (t.dataset.goto) {
    ev.preventDefault();
    const e = S.events.get(t.dataset.goto);
    if (e && e.t === "CA") {
      S.sel.cYear = evYear(e); S.sel.cRound = e.r;
      S.open.add(e.id);
      location.hash = "#/copa";
      render(false);
      document.querySelector(`.match[data-id="${e.id}"]`)?.scrollIntoView({ block: "center" });
    } else if (e && e.t === "N") {
      const idx = roundsInfo("N");
      S.sel.nRound = e.r === "reg" ? "F" + idx[e.id] : e.r;
      S.open.add(e.id);
      location.hash = "#/nacional";
      render(false);
      document.querySelector(`.match[data-id="${e.id}"]`)?.scrollIntoView({ block: "center" });
    } else if (e) {
      S.sel.torneo = e.t;
      const idx = roundsInfo(e.t);
      S.sel.round = e.r === "reg" ? "F" + idx[e.id] : e.r;
      S.open.add(e.id);
      location.hash = "#/";
      render(false);
      document.querySelector(`.match[data-id="${e.id}"]`)?.scrollIntoView({ block: "center" });
    }
  } else if (t.classList.contains("match")) {
    const id = t.dataset.id;
    S.open.has(id) ? S.open.delete(id) : S.open.add(id);
    t.classList.toggle("open");
  }
});
document.addEventListener("input", (ev) => {
  const el = ev.target;
  if (!el.dataset?.sim) return;
  const id = el.dataset.sim, e = S.events.get(id);
  const ins = document.querySelectorAll(`input[data-sim="${id}"]`);
  const h = ins[0].value, a = ins[1].value;
  if (h === "" || a === "") delete sim[id];
  else {
    const v = [Math.max(0, Math.min(20, +h)), Math.max(0, Math.min(20, +a))];
    if (e?.st === "post" && v[0] === e.h[1] && v[1] === e.a[1]) delete sim[id]; else sim[id] = v;
  }
  store.set("sim", sim);
  el.closest(".simrow")?.classList.toggle("chg", !!sim[id]);
  $("#simres").innerHTML = simResults();
});
document.addEventListener("change", (ev) => {
  if (ev.target.id === "newsSel") { S.sel.newsClub = ev.target.value; render(false); }
  if (ev.target.id === "nNewsSel") { S.sel.nNews = ev.target.value; render(false); }
});
window.addEventListener("hashchange", () => render(false));

// ---------- Campanita de gol ----------
let audio = null;
function ensureAudio() {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch {}
}
function bell() {
  if (!audio) return;
  const now = audio.currentTime;
  [0, 0.45].forEach((off) => {
    [[880, 0.5], [1320, 0.25], [1760, 0.18], [2640, 0.08]].forEach(([f, v]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + off);
      g.gain.exponentialRampToValueAtTime(v, now + off + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + off + 1.6);
      o.connect(g).connect(audio.destination);
      o.start(now + off); o.stop(now + off + 1.7);
    });
  });
}
function paintBell() {
  const b = $("#bell");
  b.textContent = alertMode === "all" ? "🔔 Goles: todos" : alertMode === "favs" ? "⭐ Goles: favoritos" : "🔕 Goles";
  b.classList.toggle("on", alertMode !== "off");
}
$("#bell").addEventListener("click", () => {
  alertMode = alertMode === "off" ? "all" : alertMode === "all" ? (favs.size ? "favs" : "off") : "off";
  store.set("alertMode", alertMode);
  paintBell();
  if (alertMode !== "off") {
    ensureAudio(); bell();
  }
  // El permiso se pide en el mismo toque (algunos navegadores lo exigen)
  if (alertMode !== "off" && "Notification" in window && Notification.permission === "default") Notification.requestPermission().then(() => syncPush()).catch(() => {});
  else syncPush();
});

// ---------- Campanita por partido ----------
function toggleMatchBell(id) {
  const e = S.events.get(id);
  if (!e) return;
  const was = notifies(e);
  // Si cambiarlo lo deja igual que la regla general, se borra la excepción
  const want = !was;
  if (want === followsByDefault(e)) delete matchPref[id]; else matchPref[id] = want ? "on" : "off";
  store.set("matchPref", matchPref);
  ensureAudio();
  render();
  const vs = `${nameOf(e.h)} vs ${nameOf(e.a)}`;
  const t = document.createElement("div");
  t.className = "toast fav-toast";
  t.innerHTML = want ? `<div><b>🔔 ${esc(vs)}</b><div>Te vamos a avisar cada gol de este partido.</div></div>` : `<div><b>🔕 ${esc(vs)}</b><div>Partido silenciado: no te van a llegar sus goles.</div></div>`;
  $("#toasts").prepend(t); setTimeout(() => t.remove(), 4000);
  if (want && "Notification" in window && Notification.permission === "default") Notification.requestPermission().then(() => syncPush()).catch(() => {});
  else syncPush();
}
// Limpia excepciones de partidos que ya terminaron hace más de un día
function pruneMatchPref() {
  let ch = false;
  for (const id of Object.keys(matchPref)) {
    const e = S.events.get(id);
    if (!e || (e.st === "post" && Date.now() - new Date(e.d) > 86400000)) { delete matchPref[id]; ch = true; }
  }
  if (ch) store.set("matchPref", matchPref);
}
const prefLists = () => ({ on: Object.keys(matchPref).filter((k) => matchPref[k] === "on"), off: Object.keys(matchPref).filter((k) => matchPref[k] === "off") });

// ---------- Notificaciones push (goles con la pantalla apagada) ----------
const pushOK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64ToBytes = (s) => { const b = atob((s + "===".slice((s.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
const postJSON = (path, body) => fetch(PUSH_API + path, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body) }).then((r) => r.json());
async function syncPush(fromClick = false) {
  if (!pushOK) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (alertMode === "off" && !prefLists().on.length) {
      if (sub) { await postJSON("/baja", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
      paintPush(); return;
    }
    if (Notification.permission === "default" && fromClick) await Notification.requestPermission();
    if (Notification.permission !== "granted") { paintPush(); return; }
    if (!sub) {
      const { key } = await (await fetch(PUSH_API + "/clave")).json();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    }
    await postJSON("/suscribir", { sub: sub.toJSON(), mode: alertMode === "off" ? "none" : alertMode, favs: [...favs], ...prefLists() });
  } catch (e) { console.warn("push", e); }
  paintPush();
}
async function paintPush() {
  const el = $("#push-info"), btn = $("#probar-push");
  if (!el) return;
  let txt = "", show = false;
  if (!pushOK) txt = "Este navegador no permite avisos con la pantalla apagada" + (/iPhone|iPad/.test(navigator.userAgent) ? " (en iPhone, agregá la app a inicio)." : ".");
  else if (alertMode === "off" && !prefLists().on.length) txt = "📳 Activá 🔔 Goles arriba para recibir avisos aunque tengas la pantalla apagada.";
  else if (Notification.permission === "denied") txt = "📳 Las notificaciones están bloqueadas. Habilitalas en los permisos del sitio para recibir goles con la pantalla apagada.";
  else if (Notification.permission === "granted") {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { txt = `📳 Avisos de gol con pantalla apagada: <b>activados</b> (${alertMode === "favs" ? "favoritos" : alertMode === "all" ? "todos los partidos" : "solo partidos elegidos"}${prefLists().on.length || prefLists().off.length ? ", con excepciones por partido" : ""}).`; show = true; }
  } else txt = "📳 Tocá 🔔 Goles para permitir avisos con la pantalla apagada.";
  el.innerHTML = txt; btn.hidden = !show;
}
$("#probar-push").addEventListener("click", async () => {
  const btn = $("#probar-push");
  btn.disabled = true; btn.textContent = "Enviando…";
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    const r = await postJSON("/prueba", { endpoint: sub.endpoint });
    btn.textContent = r.ok ? "✅ Enviada: apagá la pantalla y mirá" : "No se pudo enviar";
  } catch { btn.textContent = "No se pudo enviar"; }
  setTimeout(() => { btn.disabled = false; btn.textContent = "📳 Probar notificación"; }, 6000);
});
// Los navegadores sólo permiten sonido después de un toque del usuario
["click", "touchstart", "keydown"].forEach((t) => document.addEventListener(t, () => alertMode !== "off" && ensureAudio(), { passive: true }));

function goalAlert(e, side) {
  const other = side === e.h ? e.a : e.h;
  const wants = notifies(e);
  const last = [...e.g].reverse().find((g) => g[0] === side[0]);
  const txt = `${nameOf(e.h)} ${e.h[1]} - ${e.a[1]} ${nameOf(e.a)}`;
  const who = last ? `${last[2]} ${last[1]}${last[3] === "o" ? " (en contra)" : last[3] === "p" ? " (penal)" : ""}` : (e.clk || "");
  S.flash.add(e.id); setTimeout(() => S.flash.delete(e.id), 2500);
  const isTV = route().r === "tv";
  const fav = favs.has(side[0]);
  if (isTV) tvGoal(e, side, who);
  else if (fav) confetti(TEAMS[side[0]]?.col);
  if (!wants && !isTV) return;
  if (wants) fav ? fiestaSound(audio) : bell();
  if (isTV) return;
  navigator.vibrate?.([200, 100, 200]);
  const t = document.createElement("div");
  t.className = "toast";
  t.dataset.goto = e.id;
  t.innerHTML = `${img(side[0])}<div><b>¡GOL de ${esc(nameOf(side))}!</b><div>${esc(txt)}</div><small>${esc(who)}</small></div>`;
  $("#toasts").prepend(t);
  setTimeout(() => t.remove(), 12000);
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification(`⚽ ¡GOL de ${nameOf(side)}!`, { body: `${txt}\n${who}`, icon: logo(side[0]), tag: "gol-" + e.id }); } catch {}
  }
}

$("#probar").addEventListener("click", () => {
  ensureAudio();
  const done = [...S.events.values()].filter((x) => x.st === "post" && x.g.length);
  const e = done.filter((x) => x.g.some((g) => favs.has(g[0]))).at(-1) || done.at(-1);
  if (!e) return bell();
  const prev = alertMode; if (alertMode === "off") alertMode = "all";
  const g = [...e.g].reverse().find((x) => favs.has(x[0])) || e.g.at(-1);
  goalAlert(e, g[0] === e.a[0] ? e.a : e.h);
  alertMode = prev;
});

// ---------- En vivo ----------
let pollTimer = null, lastStandings = 0, lastFixture = 0;
function activeKeys() {
  const now = Date.now(), keys = new Set();
  for (const e of S.events.values()) {
    const t = new Date(e.d).getTime();
    if (e.st === "in" || (e.st === "pre" && !e.tbd && t - now < 15 * 60000 && now - t < 4 * 3600000)) keys.add(lgOf(e) + "|" + espnKey(e.d));
  }
  return keys;
}

async function poll() {
  clearTimeout(pollTimer);
  const keys = activeKeys();
  const urls = [...Object.entries(SB_OF), ...[...keys].map((k) => { const [lg, d] = k.split("|"); return [lg, `${SB_OF[lg]}?dates=${d}`]; })];
  let changed = false, finished = false, playoffDone = false;
  const res = await Promise.allSettled(urls.map(([lg, u]) => getJSON(u).then((j) => ({ lg, j }))));
  for (const r of res) {
    if (r.status !== "fulfilled") continue;
    for (const raw of r.value.j.events || []) {
      const e = compactEvent(raw, r.value.lg);
      const prev = S.events.get(e.id);
      if (prev && JSON.stringify(prev) === JSON.stringify(e)) continue;
      S.events.set(e.id, e);
      changed = true;
      if (prev && prev.st === "in" && e.st === "post") { finished = true; if (e.r !== "reg") playoffDone = true; }
      if (!liveBase) continue; // primera lectura al abrir o volver a la app: sin avisos de goles viejos
      if (prev && prev.st !== "pre" && prev.h[1] != null) {
        if ((e.h[1] ?? 0) > (prev.h[1] ?? 0)) goalAlert(e, e.h);
        if ((e.a[1] ?? 0) > (prev.a[1] ?? 0)) goalAlert(e, e.a);
      } else if (prev && prev.st === "pre" && e.st === "in") {
        if ((e.h[1] ?? 0) > 0) goalAlert(e, e.h);
        if ((e.a[1] ?? 0) > 0) goalAlert(e, e.a);
      }
    }
  }
  const now = Date.now();
  const isLive = liveEvents().length > 0 || activeKeys().size > 0;
  if (finished || now - lastStandings > (isLive ? 2 * 60000 : STANDINGS_MS)) { lastStandings = now; await loadStandings(); changed = true; }
  if (now - lastFixture > FIXTURE_MS) { lastFixture = now; await loadFixture().catch(() => {}); changed = true; }
  // Terminó un partido de playoff: buscar ya los cruces de la ronda siguiente (y otra vez en unos minutos,
  // porque ESPN a veces tarda en cargarlos); además se revisa cada 10 minutos
  if (playoffDone) { refreshUpcoming(true); setTimeout(() => refreshUpcoming(true), 5 * 60000); setTimeout(() => refreshUpcoming(true), 20 * 60000); }
  else refreshUpcoming();
  if (changed) { render(); stamp(); }
  if (res.some((r) => r.status === "fulfilled")) liveBase = true;
  pollTimer = setTimeout(poll, isLive ? LIVE_MS : IDLE_MS);
}

function stamp() { $("#updated").textContent = "Actualizado " + fHour.format(new Date()) + (liveEvents().length ? " · en vivo cada 12 s" : ""); }

// Sólo se avisan los goles que pasan con la app abierta. Al abrirla o volver a ella después
// de un rato, la primera lectura actualiza los resultados en silencio.
let liveBase = false, hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (Date.now() - hiddenAt > 20000) liveBase = false;
  clearTrayNotifications();
  poll();
});
// Saca de la bandeja del celular las notificaciones de gol que ya quedaron viejas al abrir la app
function clearTrayNotifications() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready.then((reg) => reg.getNotifications?.()).then((ns) => (ns || []).forEach((n) => n.close())).catch(() => {});
}

// ---------- App instalable ----------
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
document.body.classList.toggle("app", !!standalone);
// Botón "Actualizar app": borra las copias guardadas y vuelve a cargar todo desde el servidor
document.getElementById("actualizar")?.addEventListener("click", async (ev) => {
  ev.target.textContent = "⏳ Actualizando…";
  try {
    // Sin desregistrar el service worker, para no perder los avisos de gol
    for (const r of (await navigator.serviceWorker?.getRegistrations?.()) || []) await r.update().catch(() => {});
    for (const k of (await caches?.keys?.()) || []) await caches.delete(k);
  } catch {}
  location.replace(location.pathname + "?r=" + Date.now() + location.hash);
});
// Actualización automática: al volver a la app se busca una versión nueva y, si la hay, se recarga sola
if ("serviceWorker" in navigator) {
  const hadSW = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadSW || reloading) return;
    reloading = true; location.reload();
  });
  navigator.serviceWorker.register("sw.js").then((reg) => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    setInterval(check, 30 * 60000);
  }).catch((e) => console.warn("sw", e));
}
let installEvt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); installEvt = e;
  $("#install").hidden = false; $("#install-hint").hidden = true;
});
$("#install").addEventListener("click", async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => {});
  installEvt = null; $("#install").hidden = true;
});
window.addEventListener("appinstalled", () => { $("#install").hidden = true; $("#install-hint").hidden = true; });
const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
if (!standalone && isIOS) {
  $("#install-hint").innerHTML = '📲 Para tenerla como app en iPhone o iPad: abrila en <b>Safari</b>, tocá <b>Compartir</b> (el cuadrado con la flecha ↑) → <b>Agregar a inicio</b>.';
  $("#install-hint").hidden = false;
} else if (!standalone && /Android/i.test(navigator.userAgent)) setTimeout(() => { if (!installEvt) $("#install-hint").hidden = false; }, 4000);

// ---------- Inicio ----------
(async function init() {
  paintBell();
  syncPush();
  clearTrayNotifications();
  await Promise.all([loadFixture().catch((e) => console.warn(e)), loadStandings()]);
  lastFixture = lastStandings = Date.now();
  pruneMatchPref();
  S.ready = true;
  render(false); stamp();
  loadNews().then(() => render());
  refreshUpcoming(true);
  loadVideos().then(() => render());
  setInterval(() => loadVideos().then(() => render()), 15 * 60000);
  setInterval(() => loadNews().then(() => { const r = route().r; if (r === "noticias" || r === "club") render(); }), 15 * 60000);
  poll();
})();
