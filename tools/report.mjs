// Bewertungsübersicht aller Test-Fixtures, z. B. für Vorher/Nachher-Vergleiche.
//
//   node tools/report.mjs                      -> aktuelle Engine, Markdown-Tabelle
//   node tools/report.mjs --html alt.html      -> Engine aus einer anderen index.html (z. B. alter Stand aus git)
//   node tools/report.mjs --json out.json      -> zusätzlich Rohwerte als JSON
//   node tools/report.mjs --sources            -> zusätzlich Zinsquelle, Vorsteuergewinn und Aktienbasis je Firma
//                                                 (ältere Stände ohne diese Angaben zeigen „–“)
//   node tools/report.mjs --dcf                -> zusätzlich DCF-Pfad: Steuersatz effektiv → Grenzsteuersatz, Margen,
//                                                 Reinvestition heute → g/RONIC, Übergang Jahr 10 → Endwert (ab Audit 2B)
//   node tools/report.mjs --implied            -> zusätzlich Reverse-DCF: Startwachstum und CAGR des Modelltreibers (Umsatz bzw.
//                                                 Dividende), Cashflow heute → Jahr 10, Multiplikator, Cashflow-CAGR, Basisszenario
//
// Spalte „eingepreist (10J)“: Umsatz-CAGR bei Wachstumsfirmen, Cashflow- bzw. Dividenden-CAGR bei den übrigen, ROE bei Banken.
// Stände vor der Nachkorrektur zu Audit 2B zeigen auch bei Niveau-Typen die Wachstumsrate des Umsatzes („Treiber“).
//
// „Stichtag“ ist der Bewertungsstichtag (TTM-Ende): Barwerte gelten zu diesem Datum, der Kurs stammt vom „Kurs vom“-Datum.
//
// Alle Läufe nutzen dieselben Fixtures, Kurse, Bewertungsstichtage und denselben risikofreien Zins
// (tests/fixtures/DGS10.csv), damit sich Unterschiede allein aus der Methodik ergeben.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const htmlPath = opt("--html") || path.join(root, "public", "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const Engine = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const dm = html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/);
const damo = dm ? JSON.parse(dm[1]) : null;

const fxDir = path.join(root, "tests", "fixtures");
export const TICKERS = ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"];
const bench = Engine.parseYahoo(JSON.parse(fs.readFileSync(path.join(fxDir, "SPY.json"), "utf8")));
const rf = Engine.parseFred(fs.readFileSync(path.join(fxDir, "DGS10.csv"), "utf8"));

const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v.toFixed(d) : "–");
const pct = (v, d = 1) => (typeof v === "number" && isFinite(v) ? (v * 100).toFixed(d) + " %" : "–");

const rows = [];
for (const t of TICKERS) {
  const f = JSON.parse(fs.readFileSync(path.join(fxDir, t + ".json"), "utf8"));
  let r;
  try {
    r = Engine.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices: Engine.parseYahoo(f.yahoo), bench, rf, damo, settings: {} });
  } catch (e) {
    rows.push({ t, error: String(e.message || e) });
    continue;
  }
  const v = r.val, a = v.assumptions || {};
  const rg = (x) => (x ? `${num(x.low)}–${num(x.mid)}–${num(x.high)}` : "–");
  rows.push({
    t, type: r.cls.label, price: r.price ?? (r.prices && r.prices.price),
    verdict: v.verdict ? v.verdict.label : "–", conf: r.confidence,
    intrinsic: rg(v.intrinsic), relative: rg(v.relative),
    intrinsicMid: v.intrinsic && v.intrinsic.mid, relativeMid: v.relative && v.relative.mid,
    beta: a.betaUsed ?? a.beta, betaReg: r.mkt && r.mkt.beta, r: a.r ?? v.r, rT: a.rT,
    implied: v.implied ? (v.implied.kind === "pb" ? v.implied.roeImpl : v.implied.cagr) : NaN, impliedKind: v.implied && v.implied.kind, impliedR: v.impliedR ? v.impliedR.r : v.implied && v.implied.kind === "pb" ? v.implied.rImpl : NaN, tvShare: a.tvShare,
    impliedWhat: !v.implied || v.implied.unsolved ? null : v.implied.kind === "pb" ? "ROE" : v.implied.what || (v.implied.kind === "rev" ? "Umsatz" : "Treiber"),
    impliedRef: v.implied ? v.implied.ref : NaN,
    impliedDetail: v.implied && v.implied.what ? { driver: v.implied.driver, g0: v.implied.g0, refG0: v.implied.refG0, revCagr: v.implied.revCagr, refRev: v.implied.refRev, cf0: v.implied.cf0, cfEnd: v.implied.cfEnd,
      cfMult: v.implied.cfMult, cfCagr: v.implied.cfCagr, note: v.implied.cfCagrNote || null } : null,
    methods: v.methods.map((m) => `${m.name}: ${num(m.mid)}`).join("; "),
    issues: r.dataIssues.length,
    // Herkunft der Daten (Audit F1/F2/F4); ältere Engine-Stände liefern diese Felder nicht
    interest: r.ttm.interest, interestStage: r.interestSource ? r.interestSource.stage : undefined,
    interestText: r.interestSource ? r.interestSource.text : (Number.isFinite(r.ttm.interest) ? "gemeldet (keine Quellenangabe)" : "fehlt"),
    pretax: r.ttm.pretax, pretaxStatus: r.pretaxSource ? r.pretaxSource.status : "–",
    shares: r.shares, sharesBasic: r.sharesBasic ?? r.shares, shareKind: r.shareBasis ? `${r.shareBasis.kind} (${r.shareBasis.basicKind}${r.shareBasis.stale ? `, Deckblatt veraltet ${r.shareBasis.stale.date}` : ""})` : `basic (${r.sharesDate ? "dei " + r.sharesDate : "dei"})`,
    shareClaim: r.shareBasis ? r.shareBasis.claim : 0, confParts: (r.confParts || []).map(([k, p]) => `${k} ${p}`).join("; "),
    // Bewertungsstichtag (TTM-Ende) und Kursdatum (Audit 2B, M8); ältere Stände ohne valDate: Datum aus TTM und Kurszeit
    valDate: r.ttm.end, priceDate: a.valDate ? a.valDate.priceDate : (r.priceTime ? new Date(r.priceTime).toISOString().slice(0, 10) : null),
    tM: a.tM, tvMargin: a.tv ? a.tv.margin : NaN, path: a.path ? { kind: a.path.kind, om0: a.path.om0, omT: a.path.omT, omMed5: a.path.omMed5, tax0: a.path.tax0, taxT: a.path.taxT,
      nm0: a.path.nm0, cfm0: a.path.cfm0, rr0: a.path.rr0, rrT: a.path.rrT, nmT: a.path.nmT, jumpTV: a.path.jumpTV, lambda: a.path.lambda } : null,
  });
}

const md = [
  `| Ticker | Typ | Stichtag | Kurs vom | Kurs | Urteil | Konfidenz | Innerer Wert (pess.–Basis–opt.) | Hist. Multiples | Beta | r | rT | eingepreist (10J) | impl. r | TV-Anteil |`,
  `|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
  ...rows.map((x) => x.error ? `| ${x.t} | Fehler: ${x.error} |||||||||||||| ` :
    `| ${x.t} | ${x.type} | ${x.valDate || "–"} | ${x.priceDate || "–"} | ${num(x.price, 2)} | ${x.verdict} | ${x.conf} | ${x.intrinsic} | ${x.relative} | ${num(x.beta, 2)} | ${pct(x.r)} | ${pct(x.rT)} | ${x.impliedWhat ? x.impliedWhat + " " : ""}${pct(x.implied)} | ${pct(x.impliedR)} | ${pct(x.tvShare, 0)} |`),
].join("\n");
console.log(md);
if (args.includes("--sources")) {
  const mio = (v) => num(v / 1e6, 1);
  console.log("\n| Ticker | Zinsaufwand TTM (Mio. $) | Stufe | Zinsquelle | Vorsteuergewinn TTM (Mio. $) | Vorsteuer-Status | Aktienbasis (Mio.) | davon ausstehend (Mio.) | Basis-Art (Quelle der ausstehenden Aktien) |");
  console.log("|---|---|---|---|---|---|---|---|---|");
  for (const x of rows) if (!x.error) console.log(`| ${x.t} | ${num(x.interest / 1e6)} | ${x.interestStage ?? "–"} | ${x.interestText} | ${num(x.pretax / 1e6)} | ${x.pretaxStatus} | ${mio(x.shares)} | ${mio(x.sharesBasic)} | ${x.shareKind} |`);
}
if (args.includes("--dcf")) {
  console.log("\n| Ticker | Pfad | Marge heute → Ziel (5J-Median, λ) | Steuer effektiv → Grenzsteuersatz | NOPAT-Marge heute → Endwert | Cashflow-Marge heute | Reinvestition heute → g/RONIC | Sprung Jahr 10 → Endwert |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const x of rows) if (!x.error && x.path) {
    const P = x.path;
    console.log(`| ${x.t} | ${P.kind === "level" ? "Niveau" : "Marge"} | ${pct(P.om0)} → ${pct(P.omT)}${P.kind === "margin" ? ` (${pct(P.omMed5)}, ${num(P.lambda, 2)})` : ""} | ${pct(P.tax0)} → ${pct(P.taxT, 0)} | ${pct(P.nm0)} → ${pct(P.nmT)} | ${pct(P.cfm0)} | ${pct(P.rr0, 0)} → ${pct(P.rrT, 0)} | ${pct(P.jumpTV, 2)} |`);
  }
}
if (args.includes("--implied")) {
  const mio = (v) => num(v / 1e6);
  console.log("\n| Ticker | Treiber | Startwachstum (Basisszenario) | Umsatz-CAGR 10J (Basisszenario) | Cashflow heute → Jahr 10 (Mio. $) | Multiplikator | Cashflow-CAGR 10J | verglichen wird | Basisszenario |");
  console.log("|---|---|---|---|---|---|---|---|---|");
  for (const x of rows) if (!x.error && x.impliedDetail) {
    const d = x.impliedDetail;
    console.log(`| ${x.t} | ${d.driver} | ${pct(d.g0)} (${pct(d.refG0)}) | ${pct(d.revCagr, 2)} (${pct(d.refRev, 2)}) | ${mio(d.cf0)} → ${mio(d.cfEnd)} | ${num(d.cfMult, 2)}× | ${d.note || pct(d.cfCagr, 2)} | ${x.impliedWhat} ${pct(x.implied, 2)} | ${pct(x.impliedRef, 2)} |`);
  }
}
if (args.includes("--methods")) for (const x of rows) if (!x.error) console.log(`\n${x.t}: ${x.methods}`);
const jp = opt("--json");
if (jp) fs.writeFileSync(jp, JSON.stringify(rows, null, 1));
