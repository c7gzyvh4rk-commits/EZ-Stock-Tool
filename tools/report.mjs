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
//   node tools/report.mjs --fixture O=tests/fixtures/O-ergaenzt.json -> andere Fixture-Datei für einen Ticker
//   node tools/report.mjs --capital            -> zusätzlich Schuldenstatus, Leasing, Verschuldung für Beta und WACC-Gewicht (ab 2C)
//   node tools/report.mjs --confidence         -> zusätzlich Konfidenzpunkte mit allen Abzügen und ihren Eingangsgrößen
//   node tools/report.mjs --periods            -> zusätzlich Periodenbasis (TTM oder Geschäftsjahr) je Berechnung, Gewinnüberleitung, Veränderung seit
//                                                 dem Geschäftsjahr (ab 2E)
//   node tools/report.mjs --sector             -> zusätzlich Persistenzszenarien der Banken und Dividendenmodell der REITs (ab 2C)
//
// Spalte „eingepreist (10J)“: Umsatz-CAGR bei Wachstumsfirmen, Cashflow- bzw. Dividenden-CAGR bei den übrigen, ROE bei Banken.
// Stände vor der Nachkorrektur zu Audit 2B zeigen auch bei Niveau-Typen die Wachstumsrate des Umsatzes („Treiber“).
//
// Konfidenz: Heuristik aus Abzügen, keine Trefferwahrscheinlichkeit. Höchstabzüge für nicht messbare oder nicht vergleichbare Bausteine
// (ab 2E) sind konservativ gesetzt und empirisch nicht validiert.
//
// „Stichtag“ ist der Bewertungsstichtag (TTM-Ende, bei Geschäftsjahresbasis das Geschäftsjahresende „(GJ)“): Barwerte gelten zu diesem Datum, der Kurs stammt vom „Kurs vom“-Datum.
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
// --fixture O=pfad.json: für einen Ticker eine andere Fixture-Datei verwenden (z. B. die ergänzte Fassung)
const alt = Object.fromEntries(args.flatMap((a, i) => (a === "--fixture" && args[i + 1] ? [args[i + 1].split("=")] : [])).map(([t, p]) => [t, path.resolve(p)]));
const bench = Engine.parseYahoo(JSON.parse(fs.readFileSync(path.join(fxDir, "SPY.json"), "utf8")));
const rf = Engine.parseFred(fs.readFileSync(path.join(fxDir, "DGS10.csv"), "utf8"));

const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v.toFixed(d) : "–");
const pct = (v, d = 1) => (typeof v === "number" && isFinite(v) ? (v * 100).toFixed(d) + " %" : "–");

const rows = [];
for (const t of TICKERS) {
  const f = JSON.parse(fs.readFileSync(alt[t] || path.join(fxDir, t + ".json"), "utf8"));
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
    implied: v.implied ? (v.implied.kind === "pb" ? v.implied.roeImpl ?? v.implied.roeMin ?? v.implied.roeMax : v.implied.cagr) : NaN,
    impliedBound: v.implied && v.implied.status === "atUpper" ? "≥ " : v.implied && v.implied.status === "atLower" ? "≤ " : "", impliedStatus: v.implied ? v.implied.status || null : null, rStatus: v.implied ? v.implied.rStatus || null : null, impliedKind: v.implied && v.implied.kind, impliedR: v.impliedR ? v.impliedR.r : v.implied && v.implied.kind === "pb" ? v.implied.rImpl : NaN, tvShare: a.tvShare,
    impliedWhat: !v.implied || v.implied.unsolved ? null : v.implied.kind === "pb" ? "ROE" : v.implied.what || (v.implied.kind === "rev" ? "Umsatz" : "Treiber"),
    impliedRef: v.implied ? v.implied.ref : NaN,
    impliedDetail: v.implied && v.implied.what ? { driver: v.implied.driver, g0: v.implied.g0, refG0: v.implied.refG0, revCagr: v.implied.revCagr, refRev: v.implied.refRev, cf0: v.implied.cf0, cfEnd: v.implied.cfEnd,
      cfMult: v.implied.cfMult, cfCagr: v.implied.cfCagr, note: v.implied.cfCagrNote || null } : null,
    dist: v.verdict && v.verdict.dist && !v.verdict.unreliable ? v.verdict.dist.rel : NaN, confScore: r.confScore, confInputs: r.confInputs || null,
    debt: r.ttm.debt, debtKnown: r.ttm.debtKnown, debtStatus: r.ttm.debtStatus || (r.ttm.debtKnown ? "reported" : r.ttm.debtProxy ? "Näherung" : "nicht gefunden"), debtLast: r.ttm.debtLast || null,
    debtPart: r.ttm.debtPart, debtBound: r.ttm.debtBound, debtWhy: r.ttm.debtWhy || null, debtNotes: r.ttm.debtNotes || null, flGap: r.ttm.flGap, netDebt: r.ttm.netDebt, ev: v.ev, ffo: r.ttm.ffo, ffoStatus: r.cls.type === "reit" ? r.ttm.ffoStatus : null, ffoMissing: r.cls.type === "reit" ? r.ttm.ffoMissing : null,
    debtGap: a.debtGap ? { P: a.debtGap.P, B: a.debtGap.B, src: a.debtGap.src, effect: a.debtGap.effect, flat: a.debtGap.flat, basis: a.debtGap.basis, lowPlain: a.lowPlain, low: a.debtGap.low, accept: a.debtGap.accept, support: a.debtGap.support, reasons: a.debtGap.reasons } : null,
    nka: a.nka ? { known: a.nka.known, share: a.nka.share, absShare: a.nka.absShare, rangeShare: a.nka.rangeShare, accept: a.nka.accept, text: a.nka.text } : null, noValue: a.dcfInvalid || null,
    lease: r.ttm.lease || null, flAdded: r.ttm.flAdded, debtInclFl: r.ttm.debtInclFl, deBeta: a.deBeta ?? a.de, wD: a.wacc ? a.wD : NaN, taxWacc: a.wacc ? a.wacc.t : NaN, term: a.term ? { deT: a.term.deT, deW: a.term.deW, wDT: a.term.wDT } : null,
    level: a.useFcff === undefined ? "–" : a.useFcff ? "FCFF/WACC" : "Eigenkapital",
    bank: a.bank ? { roe0: a.bank.roe0, payout: a.bank.payout, gBook: a.bank.gBook, cases: a.bank.cases, implied: v.implied && { roeImpl: v.implied.roeImpl, omega: v.implied.omega, rImpl: v.implied.rImpl } } : null,
    reit: a.ddm ? { ...a.ddm, gPerp: v.implied ? v.implied.gPerp : NaN } : null,
    methods: v.methods.map((m) => `${m.name}: ${num(m.mid)}`).join("; "),
    issues: r.dataIssues.length,
    // Herkunft der Daten (Audit F1/F2/F4); ältere Engine-Stände liefern diese Felder nicht
    interest: r.ttm.interest, interestStage: r.interestSource ? r.interestSource.stage : undefined,
    interestText: r.interestSource ? r.interestSource.text : (Number.isFinite(r.ttm.interest) ? "gemeldet (keine Quellenangabe)" : "fehlt"),
    pretax: r.ttm.pretax, pretaxStatus: r.pretaxSource ? r.pretaxSource.status : "–",
    shares: r.shares, sharesBasic: r.sharesBasic ?? r.shares, shareKind: r.shareBasis ? `${r.shareBasis.kind} (${r.shareBasis.basicKind}${r.shareBasis.stale ? `, Deckblatt veraltet ${r.shareBasis.stale.date}` : ""})` : `basic (${r.sharesDate ? "dei " + r.sharesDate : "dei"})`,
    shareClaim: r.shareBasis ? r.shareBasis.claim : 0, confParts: (r.confParts || []).map(([k, p]) => `${k} ${p}`).join("; "),
    // Bewertungsstichtag (TTM-Ende) und Kursdatum (Audit 2B, M8); ältere Stände ohne valDate: Datum aus TTM und Kurszeit
    valDate: a.valDate && a.valDate.fy ? `${a.valDate.date} (GJ)` : r.ttm.end,
    periods: v.bases ? { fy: Object.entries(v.bases).filter(([, b]) => b.fy).map(([k, b]) => ({ calc: k, end: b.end, stale: b.stale })), bridge: r.ttm.niBridge || null, change: a.fyBasis ? a.fyBasis.change : null, lock: a.fyBasis ? a.fyBasis.lock : null, ageMonths: a.fyBasis ? a.fyBasis.ageMonths : null, text: a.fyBasis ? a.fyBasis.text : null } : null,
    hypo: a.hypo || null, relGaps: v.relGaps || null, priceDate: a.valDate ? a.valDate.priceDate : (r.priceTime ? new Date(r.priceTime).toISOString().slice(0, 10) : null),
    tM: a.tM, tvMargin: a.tv ? a.tv.margin : NaN, path: a.path ? { kind: a.path.kind, om0: a.path.om0, omT: a.path.omT, omMed5: a.path.omMed5, tax0: a.path.tax0, taxT: a.path.taxT,
      nm0: a.path.nm0, cfm0: a.path.cfm0, rr0: a.path.rr0, rrT: a.path.rrT, nmT: a.path.nmT, jumpTV: a.path.jumpTV, lambda: a.path.lambda } : null,
  });
}

const md = [
  `| Ticker | Typ | Stichtag | Kurs vom | Kurs | Urteil | Kurs zum Basiswert | Konfidenz | Innerer Wert (pess.–Basis–opt.) | Hist. Multiples | Beta | r | rT | eingepreist (10J) | impl. r | TV-Anteil |`,
  `|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
  ...rows.map((x) => x.error ? `| ${x.t} | Fehler: ${x.error} ||||||||||||||| ` :
    `| ${x.t} | ${x.type} | ${x.valDate || "–"} | ${x.priceDate || "–"} | ${num(x.price, 2)} | ${x.verdict} | ${Number.isFinite(x.dist) ? (x.dist > 0 ? "+" : "") + pct(x.dist, 0) : "–"} | ${x.conf} | ${x.intrinsic} | ${x.relative} | ${num(x.beta, 2)} | ${pct(x.r)} | ${pct(x.rT)} | ${x.impliedWhat ? x.impliedWhat + " " + (x.impliedBound || "") : ""}${pct(x.implied)} | ${pct(x.impliedR)} | ${pct(x.tvShare, 0)} |`),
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
if (args.includes("--capital")) {
  const mio = (v) => num(v / 1e6), lt = (l) => (!l ? "–" : l.status === "ok" ? `${mio(l.val)} (${l.end})` : l.status === "stale" ? `veraltet: ${mio(l.lastVal)} (${l.end}), nicht verwendet` : "nicht gemeldet");
  console.log("\n| Ticker | Schuldenstatus | Finanzschulden (Mio. $) | Operating Leases (Mio. $) | Finance Leases (Mio. $) | Rechenebene | D/E für Beta | FK-Anteil WACC | Steuersatz WACC | Reifephase: D/E Beta → Gewichte |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");
  for (const x of rows) if (!x.error) console.log(`| ${x.t} | ${x.debtStatus}${!x.debtKnown && x.debtLast ? ` (zuletzt ${x.debtLast.tag} ${mio(x.debtLast.val)} am ${x.debtLast.end})` : ""} | ${x.debtKnown ? mio(x.debt) : x.debtBound !== undefined ? `unbekannt (mindestens ${mio(x.debtPart)}, höchstens ${mio(x.debtBound)})` : `unbekannt${x.debt > 0 ? `, Obergrenze langfristig ${mio(x.debt)}` : ""}`} | ${lt(x.lease && x.lease.ol)} | ${lt(x.lease && x.lease.fl)}${x.flAdded > 0 ? ", addiert" : x.debtInclFl ? (x.lease && x.lease.fl.status === "ok" ? ", im Schulden-Tag" + (x.flGap > 0 ? " (Zuordnung nicht eindeutig)" : "") : "; Tag-Definition enthält Leasing") : ""} | ${x.level} | ${num(x.deBeta, 3)} | ${pct(x.wD)} | ${pct(x.taxWacc, 0)} | ${x.term ? `${num(x.term.deT, 3)} → ${num(x.term.deW ?? x.term.deT, 3)}` : "–"} |`);
}
if (args.includes("--capital")) {
  const mio = (v) => num(v / 1e6);
  const g = rows.filter((x) => x.debtGap);
  if (g.length) {
    console.log("\n| Ticker | fehlender Teil geschätzt P (Mio. $) | Quelle | Obergrenze B (Mio. $) | Wirkung (Neuberechnung) | pauschal P / Eigenkapitalwert | pessimistisch ohne → mit P | Entscheidung |\n|---|---|---|---|---|---|---|---|");
    for (const x of g) { const d = x.debtGap; console.log(`| ${x.t} | ${mio(d.P)} | ${d.src.kind === "history" ? "Höchstwert 3 Jahre, " + d.src.end : "Obergrenze"} | ${mio(d.B)} | ${pct(d.effect)}${d.basis === "mcap" ? " (Börsenwert)" : ""} | ${pct(d.flat)} | ${num(d.lowPlain, 1)} → ${num(d.low, 1)} | ${d.accept ? "Näherung" + (d.support && d.effect > 0.05 ? " (mit Gegenbeleg)" : "") : "unvollständig: " + d.reasons.join("; ")} |`); }
  }
  for (const x of rows) if (x.nka) console.log(`\n${x.t}: ${x.nka.text}${x.nka.accept ? "" : " → kein innerer Wert"}`);
}
if (args.includes("--confidence")) {
  console.log("\n| Ticker | Konfidenz | Punkte | Abzüge | halbe Spannweite | Endwertanteil | Streuung | Abweichung innerer Wert/Multiples |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const x of rows) if (!x.error) { const c = x.confInputs || {}; console.log(`| ${x.t} | ${x.conf} | ${num(x.confScore, 2)} | ${x.confParts || "keine"} | ${pct(c.width, 0)} | ${pct(c.tvShare, 0)} | ${pct(c.spread, 0)} | ${pct(c.divergence, 0)} |`); }
}
if (args.includes("--periods")) {
  console.log("\n| Ticker | Berechnungen auf Geschäftsjahresbasis (Grund) | Gewinnüberleitung im TTM | fehlende Vergleichsmethoden |\n|---|---|---|---|");
  for (const x of rows) if (!x.error) { const p = x.periods; console.log(`| ${x.t} | ${!p ? "–" : p.fy.map((b) => `${b.calc} bis ${b.end} (${Engine.staleText(b.stale)})`).join("; ") || "keine"} | ${p && p.bridge ? `${p.bridge.tag} = ${num(p.bridge.val / 1e6, 1)} Mio. $` : "–"} | ${(x.relGaps || []).map((g) => `${g.name}: ${g.why}`).join("; ") || "keine"} |`); }
  for (const x of rows) if (!x.error && x.periods && x.periods.text) console.log(`\n${x.t}: ${x.periods.text}${x.periods.lock ? " → kein Gesamturteil" : ""}`);
  for (const x of rows) if (!x.error && x.hypo) console.log(`\n${x.t}: ${x.hypo.text}: ${num(x.hypo.low)} / ${num(x.hypo.mid)} / ${num(x.hypo.high)}`);
}
if (args.includes("--sector")) for (const x of rows) if (!x.error) {
  if (x.bank) {
    console.log(`\n${x.t} – Residualgewinnmodell: ROE heute ${pct(x.bank.roe0)}, Ausschüttung inkl. Rückkäufen ${pct(x.bank.payout, 0)}, Buchwertwachstum ${pct(x.bank.gBook)} → 2.5 %, r ${pct(x.r)}`);
    console.log("| ROE läuft auf | ROE danach | in 10 Jahren | in 20 Jahren |\n|---|---|---|---|");
    for (const c of x.bank.cases) console.log(`| ${c.label} | ${pct(c.roeT)} | ${num(c.v10)} | ${num(c.v20)} |`);
    if (x.impliedBound) console.log(`Eingepreist: ROE ${x.impliedBound}${pct(x.implied)} nach 10 Jahren (Markt-KBV auf der Grenze des Modellbereichs, kein Einzelwert)`);
    else if (x.bank.implied) console.log(`Eingepreist: ROE ${pct(x.bank.implied.roeImpl)} nach 10 Jahren (${pct(x.bank.implied.omega, 0)} der Überrendite); Eigenkapitalkosten bei halber Persistenz ${pct(x.bank.implied.rImpl)}`);
  }
  if (x.reit) console.log(`\n${x.t} – Dividendenmodell: Dividende/Aktie ${num(x.reit.dps, 2)}, Wachstum ${pct(x.reit.g0)} → ${pct(x.reit.gT)}, r ${pct(x.reit.r)}, Ausschüttung ${pct(x.reit.payout, 0)} des FFO (FFO-Status: ${x.reit.ffoStatus}${x.ffoMissing && x.ffoMissing.length ? "; nicht belegt: " + x.ffoMissing.join(", ") : ""}); konstantes ewiges Wachstum im Kurs ${pct(x.reit.gPerp, 2)}`);
}
if (args.includes("--methods")) for (const x of rows) if (!x.error) console.log(`\n${x.t}: ${x.methods}`);
const jp = opt("--json");
if (jp) fs.writeFileSync(jp, JSON.stringify(rows, null, 1));
