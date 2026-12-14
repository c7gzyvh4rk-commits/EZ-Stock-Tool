// Bewertungsübersicht aller Test-Fixtures, z. B. für Vorher/Nachher-Vergleiche.
//
//   node tools/report.mjs                      -> aktuelle Engine, Markdown-Tabelle
//   node tools/report.mjs --html alt.html      -> Engine aus einer anderen index.html (z. B. alter Stand aus git)
//   node tools/report.mjs --json out.json      -> zusätzlich Rohwerte als JSON
//   node tools/report.mjs --sources            -> zusätzlich Zinsquelle, Vorsteuergewinn und Aktienbasis je Firma
//                                                 (ältere Stände ohne diese Angaben zeigen „–“)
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
    methods: v.methods.map((m) => `${m.name}: ${num(m.mid)}`).join("; "),
    issues: r.dataIssues.length,
    // Herkunft der Daten (Audit F1/F2/F4); ältere Engine-Stände liefern diese Felder nicht
    interest: r.ttm.interest, interestStage: r.interestSource ? r.interestSource.stage : undefined,
    interestText: r.interestSource ? r.interestSource.text : (Number.isFinite(r.ttm.interest) ? "gemeldet (keine Quellenangabe)" : "fehlt"),
    pretax: r.ttm.pretax, pretaxStatus: r.pretaxSource ? r.pretaxSource.status : "–",
    shares: r.shares, sharesBasic: r.sharesBasic ?? r.shares, shareKind: r.shareBasis ? `${r.shareBasis.kind} (${r.shareBasis.basicKind}${r.shareBasis.stale ? `, Deckblatt veraltet ${r.shareBasis.stale.date}` : ""})` : `basic (${r.sharesDate ? "dei " + r.sharesDate : "dei"})`,
    shareClaim: r.shareBasis ? r.shareBasis.claim : 0, confParts: (r.confParts || []).map(([k, p]) => `${k} ${p}`).join("; "),
  });
}

const md = [
  `| Ticker | Typ | Kurs | Urteil | Konfidenz | Innerer Wert (pess.–Basis–opt.) | Hist. Multiples | Beta | r | rT | eingepr. CAGR (Banken: ROE) | impl. r | TV-Anteil |`,
  `|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
  ...rows.map((x) => x.error ? `| ${x.t} | Fehler: ${x.error} |||||||||||| ` :
    `| ${x.t} | ${x.type} | ${num(x.price, 2)} | ${x.verdict} | ${x.conf} | ${x.intrinsic} | ${x.relative} | ${num(x.beta, 2)} | ${pct(x.r)} | ${pct(x.rT)} | ${x.impliedKind === "pb" ? "ROE " : ""}${pct(x.implied)} | ${pct(x.impliedR)} | ${pct(x.tvShare, 0)} |`),
].join("\n");
console.log(md);
if (args.includes("--sources")) {
  const mio = (v) => num(v / 1e6, 1);
  console.log("\n| Ticker | Zinsaufwand TTM (Mio. $) | Stufe | Zinsquelle | Vorsteuergewinn TTM (Mio. $) | Vorsteuer-Status | Aktienbasis (Mio.) | davon ausstehend (Mio.) | Basis-Art (Quelle der ausstehenden Aktien) |");
  console.log("|---|---|---|---|---|---|---|---|---|");
  for (const x of rows) if (!x.error) console.log(`| ${x.t} | ${num(x.interest / 1e6)} | ${x.interestStage ?? "–"} | ${x.interestText} | ${num(x.pretax / 1e6)} | ${x.pretaxStatus} | ${mio(x.shares)} | ${mio(x.sharesBasic)} | ${x.shareKind} |`);
}
if (args.includes("--methods")) for (const x of rows) if (!x.error) console.log(`\n${x.t}: ${x.methods}`);
const jp = opt("--json");
if (jp) fs.writeFileSync(jp, JSON.stringify(rows, null, 1));
