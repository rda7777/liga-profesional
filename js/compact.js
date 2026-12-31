// Convierte un evento del scoreboard de ESPN a un formato chico.
// Lo usan el navegador (en vivo) y el script de GitHub Actions (fixture completo).
const ROUND = {
  "round-of-16": "r16", "quarterfinals": "qf", "semifinals": "sf", "final": "f",
};

// Primera Nacional (arg.2): fase regular, Reducido y final por el primer ascenso
const ROUND_PN = [["championship-final", "fa"], ["first-round", "p1"], ["quarterfinals", "qf"], ["semifinals", "sf"], ["finals", "f"]];

// Copa Argentina (arg.copa): eliminación directa a partido único
export function copaRound(slug) {
  const s = String(slug || "").toLowerCase();
  if (/round-of-64|64/.test(s)) return "r64";
  if (/round-of-32|32/.test(s)) return "r32";
  if (/round-of-16|16|octav/.test(s)) return "r16";
  if (/quarter|cuart/.test(s)) return "qf";
  if (/semi/.test(s)) return "sf";
  if (/final/.test(s)) return "f";
  if (/prelim|first-round|qualif/.test(s)) return "pre";
  return "x";
}

export function compactEvent(e, lg = "lp") {
  const c = e.competitions?.[0] || {};
  const slug = e.season?.slug || "";
  let t, r = "reg";
  if (lg === "ca") {
    t = "CA";
    r = copaRound(slug);
  } else if (lg === "pn") {
    t = "N";
    for (const [k, v] of ROUND_PN) if (slug.endsWith(k)) { r = v; break; }
  } else {
    t = slug.includes("apertura") ? "A" : slug.includes("clausura") ? "C" : "?";
    for (const [k, v] of Object.entries(ROUND)) if (slug.endsWith(k)) r = v;
  }
  const side = (ha) => {
    const x = (c.competitors || []).find((k) => k.homeAway === ha) || {};
    return [String(x.team?.id || ""), x.score != null ? Number(x.score) : null,
      x.shootoutScore != null ? Number(x.shootoutScore) : null, !!x.winner,
      (x.team?.shortDisplayName || "").trim()];
  };
  const g = [], rc = [];
  for (const d of c.details || []) {
    const who = d.athletesInvolved?.[0]?.shortName || d.athletesInvolved?.[0]?.displayName || "";
    if (d.scoringPlay && !d.shootout) g.push([String(d.team?.id || ""), d.clock?.displayValue || "", who, d.ownGoal ? "o" : d.penaltyKick ? "p" : ""]);
    if (d.redCard) rc.push([String(d.team?.id || ""), d.clock?.displayValue || "", who]);
  }
  const st = e.status || c.status || {};
  return {
    id: String(e.id), d: e.date, y: e.season?.year || null, t, r,
    st: st.type?.state || "pre", sn: st.type?.name || "", sd: st.type?.shortDetail || "",
    clk: st.displayClock || "", tbd: st.type?.shortDetail === "TBD",
    v: c.venue?.fullName || e.venue?.fullName || "",
    h: side("home"), a: side("away"), g, rc,
  };
}
