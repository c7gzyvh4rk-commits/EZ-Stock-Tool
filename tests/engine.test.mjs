// Tests der Rechen-Engine aus public/index.html
// Ausführen: npm test
// Fixtures: echte SEC-Companyfacts (auf genutzte Tags gekürzt) + Yahoo-Monatskurse, Stand Dez. 2026
// (erzeugt mit tools/make-fixture.mjs). Damodaran-Daten: Snapshot-Block in public/index.html.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, "..", "public", "index.html"), "utf8");
const code = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const Engine = new Function(code + "; return Engine;")();
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);

const fx = (n) => JSON.parse(fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const bench = Engine.parseYahoo(JSON.parse(fs.readFileSync(path.join(here, "fixtures", "SPY.json"), "utf8")));
const rf = Engine.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const cache = {};
function run(t) {
  if (!cache[t]) {
    const f = fx(t);
    cache[t] = Engine.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices: Engine.parseYahoo(f.yahoo), bench, rf, damo, settings: {} });
  }
  return cache[t];
}
// Variante mit eigenen Einstellungen, Kurs oder Zins (ohne Cache)
function runWith(t, { settings = {}, price, rfx = rf, damoX = damo, facts } = {}) {
  const f = fx(t);
  const p = Engine.parseYahoo(f.yahoo);
  if (isFinite(price)) p.price = price;
  return Engine.analyze({ ticker: t, facts: facts || f.facts, submissions: f.submissions, prices: p, bench, rf: rfx, damo: damoX, settings });
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

test("FRED-Parser liest den letzten Wert als Dezimalzahl", () => {
  assert.equal(rf, 0.0507);
  assert.ok(near(Engine.parseFred("observation_date,DGS10\n2026-01-01,4.1\n2026-01-02,\n"), 0.041, 1e-12));
});

test("Yahoo-Parser: Monatsbalken ohne Duplikat im laufenden Monat, Splits erkannt", () => {
  const p = Engine.parseYahoo(fx("NVDA").yahoo);
  const months = p.monthly.map((b) => new Date(b.t).toISOString().slice(0, 7));
  assert.equal(new Set(months).size, months.length);
  assert.ok(p.splits.some((s) => s.ratio === 10), "10:1-Split 2024");
  assert.ok(p.splits.some((s) => s.ratio === 4), "4:1-Split 2021");
});

test("Stooq-Parser lehnt HTML-Antworten ab", () => {
  assert.equal(Engine.parseStooq("<!DOCTYPE html><html>"), null);
  const p = Engine.parseStooq("Date,Open,High,Low,Close,Volume\n2026-10-31,1,2,1,1.5,100\n2026-11-30,1.5,2.5,1.4,2,100");
  assert.equal(p.price, 2);
});

test("AAPL: Umsatz-Tags über Jahre zusammengeführt, TTM plausibel", () => {
  const r = run("AAPL");
  assert.ok(r.years.length >= 10);
  for (const y of r.years) assert.ok(y.revenue > 150e9, `Umsatz ${y.end}`);
  assert.ok(r.ttm.revenue >= r.years[r.years.length - 1].revenue * 0.95);
  // Split-bereinigt: verwässerte Aktien 2016 ~22 Mrd. (4:1-Split 2020 berücksichtigt)
  assert.ok(near(r.years[0].sharesDil / 1e9, 22, 1.5));
  assert.equal(r.cls.type, "quality");
});

test("Marktkapitalisierung = Kurs × Aktienzahl, Aktienzahl nahe verwässerter Zahl", () => {
  for (const t of ["AAPL", "NVDA", "KO", "JPM", "XOM", "O"]) {
    const r = run(t);
    assert.ok(near(r.val.mcap, r.price * r.shares, 1), t);
    const ratio = r.shares / r.ttm.sharesDil;
    assert.ok(ratio > 0.9 && ratio < 1.1, `${t}: ${ratio}`);
  }
});

test("Klassifizierung der Referenzaktien", () => {
  assert.equal(run("XOM").cls.type, "cyclical");
  assert.equal(run("NVDA").cls.type, "cyclical_growth");
  assert.equal(run("JPM").cls.type, "financial");
  assert.equal(run("O").cls.type, "reit");
  assert.ok(["quality", "value"].includes(run("KO").cls.type));
  assert.equal(run("F").cls.type, "cyclical");
});

test("Typgerechte Methoden: Banken ohne DCF, REITs über FFO, Zykliker normalisiert", () => {
  const keys = (t) => run(t).val.methods.map((m) => m.key);
  assert.ok(keys("JPM").includes("pbJust") && !keys("JPM").includes("dcf"));
  assert.ok(keys("O").includes("pffo") && keys("O").includes("ddm"));
  assert.ok(keys("NVDA").includes("dcfRev"));
  assert.ok(keys("XOM").includes("dcf"));
  for (const t of ["AAPL", "NVDA", "XOM", "JPM", "O", "KO", "F"]) {
    const v = run(t).val;
    assert.ok(v.fair && v.fair.low <= v.fair.mid && v.fair.mid <= v.fair.high, t);
    const w = v.methods.reduce((s, m) => s + m.weight, 0);
    assert.ok(near(w, 1, 1e-9), `${t} Gewichte`);
    assert.ok(v.verdict && typeof v.verdict.label === "string", t);
  }
});

test("Reverse-DCF findet die eingepreiste Wachstumsrate (Rundreise)", () => {
  const base = 100, gT = 0.025, r = 0.09;
  const pv = Engine.dcfFcf(base, 0.12, gT, r).pv;
  const g = Engine.solve((g0) => Engine.dcfFcf(base, g0, gT, r).pv, pv);
  assert.ok(near(g, 0.12, 1e-5));
  const imp = run("AAPL").val.implied;
  assert.ok(imp && imp.cagr > 0 && imp.cagr < 0.4);
});

test("Piotroski und Altman liefern gültige Werte", () => {
  const r = run("AAPL");
  const n = r.years.length;
  const pf = Engine.piotroski(r.years[n - 1], r.years[n - 2]);
  assert.ok(pf.max >= 8 && pf.score >= 0 && pf.score <= pf.max);
  const az = Engine.altman(r.years[n - 1], r.val.mcap, true);
  assert.ok(az && az.z > az.safe);
  // Bei Finanzwerten wird kein Piotroski-Score gezeigt
  assert.ok(!run("JPM").metrics.quality.some((m) => m.label.startsWith("Piotroski")));
});

test("Ford: fehlende Schulden bleiben unbekannt, Mindest- und Höchstbetrag werden ausgewiesen", () => {
  const r = run("F");
  assert.equal(r.ttm.debtProxy, true);
  // Audit 2D (C1): Die Obergrenze gilt nicht mehr als Schuldenbetrag; bekannt ist nur der Teilbetrag Finance Leases
  assert.ok(Number.isNaN(r.ttm.debt) && r.ttm.debtStatus === "partial");
  assert.ok(r.ttm.debtPart > 0 && r.ttm.debtBound > 200e9);
  assert.ok(r.dataIssues.some((s) => s.includes("Finanzschulden unvollständig")));
  assert.ok(r.rc.risks.some((x) => x.title === "Schuldenangabe unsicher") || r.rc.risks.length === 5);
});

test("Realty Income: Lücken im Umsatz-Tag lassen keine Geschäftsjahre aus", () => {
  const r = run("O");
  for (let i = 1; i < r.years.length; i++) {
    const d = (Date.parse(r.years[i].end) - Date.parse(r.years[i - 1].end)) / 864e5;
    assert.ok(d > 300 && d < 430, `Lücke vor ${r.years[i].end}`);
  }
});

test("Risiken und Chancen: maximal fünf, nach Schwere sortiert", () => {
  for (const t of ["AAPL", "NVDA", "XOM", "JPM", "O", "KO", "F"]) {
    const { risks, chances } = run(t).rc;
    assert.ok(risks.length <= 5 && chances.length <= 5);
    for (const l of [risks, chances]) for (let i = 1; i < l.length; i++) assert.ok(l[i - 1].sev >= l[i].sev);
  }
});

test("Heuristische Split-Erkennung ohne Kursdaten-Splits", () => {
  const f = fx("NVDA");
  const p = Engine.parseYahoo(f.yahoo);
  p.splits = []; p.splitsKnown = false;
  const r = Engine.analyze({ ticker: "NVDA", facts: f.facts, submissions: f.submissions, prices: p, bench, rf });
  const sh = r.years.map((y) => y.sharesDil);
  for (let i = 1; i < sh.length; i++) assert.ok(sh[i] / sh[i - 1] < 1.5 && sh[i] / sh[i - 1] > 0.67, `Sprung bei ${r.years[i].end}`);
});

test("Aktualität: 8-K mit Quartalszahlen nach dem letzten 10-Q wird erkannt", () => {
  const recent = (rows) => ({ filings: { recent: { form: rows.map((x) => x[0]), filingDate: rows.map((x) => x[1]), reportDate: rows.map((x) => x[2]), items: rows.map((x) => x[3] || "") } } });
  const s1 = Engine.filingStatus(recent([["8-K", "2026-11-19", "2026-11-19", "2.02,9.01"], ["10-Q", "2026-08-27", "2026-07-26"]]), "2026-07-26");
  assert.equal(s1.pendingEarnings, true);
  assert.equal(s1.staleCache, false);
  const s2 = Engine.filingStatus(recent([["10-Q", "2026-11-20", "2026-10-25"], ["8-K", "2026-11-19", "2026-11-19", "2.02"]]), "2026-07-26");
  assert.equal(s2.staleCache, true);
  assert.equal(s2.pendingEarnings, false);
  const s3 = Engine.filingStatus(recent([["8-K", "2026-09-02", "2026-09-02", "5.02"], ["10-Q", "2026-08-27", "2026-07-26"]]), "2026-07-26");
  assert.ok(!s3.pendingEarnings && !s3.staleCache);
  assert.equal(Engine.filingStatus({ name: "x" }, "2026-07-26"), null);
  // Integration: Warnung landet in den Datenqualitäts-Hinweisen
  const f = fx("NVDA");
  const r = Engine.analyze({ ticker: "NVDA", facts: f.facts, submissions: { ...f.submissions, ...recent([["8-K", "2026-11-19", "2026-11-19", "2.02"], ["10-Q", "2026-08-27", "2026-07-26"]]) }, prices: Engine.parseYahoo(f.yahoo), bench, rf });
  assert.ok(r.filings.pendingEarnings);
  assert.ok(r.dataIssues.some((s) => s.includes("8-K am 2026-11-19")));
});

test("Kontextabhängige Ampeln: Piotroski und Rule of 40 bei NVDA nur als Info", () => {
  const q = run("NVDA").metrics;
  const pf = q.quality.find((m) => m.label === "Piotroski F-Score");
  if (pf) assert.equal(pf.light, "n");
  const r40 = q.growth.find((m) => m.label === "Rule of 40");
  assert.equal(r40.light, "n");
  assert.ok(!run("NVDA").rc.risks.some((x) => x.title === "Schwacher Piotroski-Score"));
  const az = run("AAPL").metrics.quality.find((m) => m.label.startsWith("Altman"));
  if (az && az.fmt === "gt") assert.equal(az.value, 10);
});

// ======================================================================= Abzinsung und Endwert
test("Zinspfad: konstanter Satz = klassische Formel; Pfad = kumuliertes Produkt der Jahresfaktoren", () => {
  const flows = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
  const r = 0.09, gT = 0.025;
  let classic = 0;
  flows.forEach((f, i) => { classic += f / (1 + r) ** (i + 1); });
  classic += (flows[9] * (1 + gT)) / (r - gT) / (1 + r) ** 10;
  assert.ok(near(Engine.pvFlows(flows, r, gT).pv, classic, 1e-9));
  // Pfad r=0,11 (Jahre 1–5) -> rT=0,08 (Jahre 6–10 linear), Endwert mit rT
  const disc = { r: 0.11, rT: 0.08 };
  const rates = flows.map((_, i) => Engine.rateAt(disc, i + 1));
  assert.deepEqual(rates.slice(0, 5), [0.11, 0.11, 0.11, 0.11, 0.11]);
  assert.ok(near(rates[9], 0.08, 1e-12) && near(rates[7], 0.11 - 0.03 * 3 / 5, 1e-12));
  let df = 1, pv = 0;
  flows.forEach((f, i) => { df *= 1 + rates[i]; pv += f / df; });
  pv += (flows[9] * (1 + gT)) / (0.08 - gT) / df;
  assert.ok(near(Engine.pvFlows(flows, disc, gT).pv, pv, 1e-9));
  // r = rT als Pfad ist identisch mit konstantem Satz
  assert.ok(near(Engine.pvFlows(flows, { r: 0.09, rT: 0.09 }, gT).pv, classic, 1e-9));
});

test("Endwert (Werttreiber): geschlossene Formel, RONIC = rT ergibt NOPAT/rT, RONIC → ∞ = Gordon auf NOPAT", () => {
  const flows = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
  const r = 0.09, g = 0.025, nopatNext = 30, df = 1.09 ** 10;
  const leg = Engine.pvFlows(flows, r, g);
  // RONIC = rT: Endwert = NOPAT_{N+1} / rT
  const a = Engine.pvFlows(flows, r, g, false, { nopatNext, ronic: "rT" });
  assert.ok(near(a.pvTV, nopatNext / r / df, 1e-9));
  assert.ok(near(a.pvExplicit, leg.pvExplicit, 1e-12), "Jahre 1–10 unverändert");
  // allgemeine Form NOPAT × (1 − g/RONIC)/(r − g)
  const b = Engine.pvFlows(flows, r, g, false, { nopatNext, ronic: 0.2 });
  assert.ok(near(b.pvTV, nopatNext * (1 - g / 0.2) / (r - g) / df, 1e-9));
  // RONIC → ∞: Gordon-Modell auf NOPAT (keine Reinvestition nötig)
  const c = Engine.pvFlows(flows, r, g, false, { nopatNext, ronic: Infinity });
  assert.ok(near(c.pvTV, nopatNext / (r - g) / df, 1e-9));
  assert.ok(near(Engine.pvFlows(flows, r, g, false, { nopatNext, ronic: 1e12 }).pv, c.pv, 1e-6));
  // Zinspfad: RONIC = Terminal-Satz rT, nicht der Satz der Jahre 1–5
  const p = Engine.pvFlows(flows, { r: 0.11, rT: 0.08 }, g, false, { nopatNext, ronic: "rT" });
  assert.ok(near(p.ronic, 0.08, 1e-12) && near(p.cfT / (0.08 - g), nopatNext / 0.08, 1e-9));
  // NOPAT ≤ 0 -> Endwert 0; RONIC ≤ gT -> kein Endwert
  assert.equal(Engine.pvFlows(flows, r, g, false, { nopatNext: -5, ronic: "rT" }).pvTV, 0);
  const low = Engine.pvFlows(flows, r, g, false, { nopatNext, ronic: 0.02 });
  assert.ok(low.ronicLow && Number.isNaN(low.pv));
});

test("Endwert: gPath getrennt von gT; ohne Optionen identisch mit der bisherigen Rechnung", () => {
  const disc = { r: 0.1, rT: 0.085 };
  const old = Engine.dcfFcf(100, 0.12, 0.025, disc);
  assert.ok(near(Engine.dcfFcf(100, 0.12, 0.025, disc, 10, { gPath: 0.025 }).pv, old.pv, 1e-9));
  // anderes ewiges Wachstum bei festem Pfad: Jahre 1–10 unverändert, nur der Endwert ändert sich
  const fixed = Engine.dcfFcf(100, 0.12, 0.035, disc, 10, { gPath: 0.025 });
  assert.ok(near(fixed.pvExplicit, old.pvExplicit, 1e-9) && fixed.pvTV > old.pvTV);
  // ohne gPath verschiebt gT auch die Jahre 1–10 (bisheriges Verhalten)
  assert.ok(Engine.dcfFcf(100, 0.12, 0.035, disc).pvExplicit > old.pvExplicit);
  // Umsatzpfad: NOPAT-Marge auf den Umsatz in Jahr N+1
  const rv = Engine.dcfRevenue(1000, 0.2, 0.025, 0.1, 0.2, disc, 5, 10, { tv: { nopatM: 0.25, ronic: "rT" } });
  let df = 1; for (let t = 1; t <= 10; t++) df *= 1 + Engine.rateAt(disc, t, 10);
  assert.ok(near(rv.pvTV, rv.revEnd * 1.025 * 0.25 / 0.085 / df, 1e-9));
});

test("Endwert in der Bewertung: RONIC = rT, NOPAT-Marge mit Grenzsteuersatz (Audit 2B, M1), INTU ≈ 395 $", () => {
  // INTU: 2A 474 $ -> 2B 395 $ (Reinvestition läuft von −55 % auf g/RONIC, Zielmarge symmetrisch normalisiert; siehe docs)
  const intu = run("INTU");
  const m = intu.val.methods.find((x) => x.key === "dcfRev");
  assert.ok(near(m.mid, 395, 5), `INTU ${m.mid}`);
  // Marge ohne die Erträge der in der Überleitung addierten Bestände (F3: opMarginTv/pretaxMarginTv), Steuer im Endwert = tM
  const k = run("KO"), ka = k.val.assumptions;
  assert.equal(ka.tv.mode, "valueDriver");
  assert.ok(near(k.ttm.opMarginTv, k.ttm.opMargin, 1e-12));
  assert.ok(near(ka.tv.margin, k.ttm.opMarginTv * (1 - ka.tM), 1e-12), "Qualität: TTM-Marge × (1 − Grenzsteuersatz)");
  assert.ok(ka.tM === 0.25 && ka.tMSrc.kind === "damodaran");
  const x = run("XOM"), xa = x.val.assumptions;
  const med10 = Engine.quantile(x.years.slice(-10).map((y) => y.opMarginTv).filter(Engine.isNum), 0.5);
  assert.ok(near(xa.tv.margin, med10 * (1 - xa.tM), 1e-12), "Zykliker: 10J-Median-Marge × (1 − tM)");
  const p = run("PLTR"), pa = p.val.assumptions;
  assert.equal(pa.useFcff, false);
  assert.equal(pa.tv.label, "Gewinn");
  assert.ok(near(pa.tv.margin, pa.path.omT * (1 - pa.tM), 1e-12), "Eigenkapitalebene: Vorsteuer-Zielmarge × (1 − tM)");
  // Basisszenario: Endwert = NOPAT_{N+1}/rT (KO: konstanter Satz)
  const b = ka.dcfBase;
  assert.ok(near(b.cfT / (ka.rT - ka.gT), b.nopatNext / ka.rT, 1e-6 * b.nopatNext));
  // bisherige Formel CF_N × (1 + g)/(r − g) auf demselben Pfad: bei g = Pfadende ist CF_N = NOPAT_N × (1 − g/rT), also gleich der Basis
  const leg = Engine.dcfNopat({ ...ka.path, g0: ka.scen.base.g }, ka.disc, 10, { ronic: "legacy" });
  const legCell = k.val.sens.tv.rows.find((r) => near(r.gT, 0.025, 1e-12)).legacy.v;
  assert.ok(near(legCell, (leg.pv - ka.bridge) / k.shares, 1e-9));
  assert.ok(near(legCell, k.val.methods.find((x) => x.key === "dcf").mid, 1e-9));
});

test("Sensitivität C: ewiges Wachstum × Endwert-Annahme, Jahre 1–10 getrennt vom Endwert", () => {
  for (const t of ["KO", "INTU", "NVDA"]) {
    const r = run(t), C = r.val.sens.tv, A = r.val.assumptions;
    assert.deepEqual(C.rows.map((x) => x.gT), [0.015, 0.025, 0.035]);
    const mid = r.val.methods.find((m) => m.key === "dcf" || m.key === "dcfRev").mid;
    const base = C.rows[1];
    assert.ok(near(base.base.v, mid, 1e-9), `${t}: Basiszelle = DCF-Basiswert`);
    assert.ok(near(base.path.v, mid, 1e-9), `${t}: Pfadende = 2,5 % ist der Basisfall`);
    // fester Pfad: Jahre 1–10 in allen Zeilen gleich; „Pfadende = g“ verschiebt sie
    assert.ok(C.rows.every((x) => near(x.base.ex, base.base.ex, 1e-9) && near(x.legacy.ex, base.base.ex, 1e-9)));
    // „Pfadende = g“: mehr Wachstum heißt seit Audit 2B (M2) auch mehr Reinvestition (Pfad endet bei g/RONIC). Der Barwert der
    // Jahre 1–10 sinkt deshalb mit g, der Endwert steigt; mit RONIC = rT ändert sich der Gesamtwert kaum.
    assert.ok(C.rows[2].path.ex < base.base.ex && C.rows[0].path.ex > base.base.ex);
    assert.ok(C.rows[2].path.tv > base.base.tv && C.rows[0].path.tv < base.base.tv);
    assert.ok(Math.abs(C.rows[2].path.v / mid - 1) < Math.abs(C.rows[2].legacy.v / mid - 1));
    // RONIC = rT: Endwert hängt kaum von g ab (nur über NOPAT_{N+1} = NOPAT_N × (1 + g))
    assert.ok(Math.abs(C.rows[2].base.tv / C.rows[0].base.tv - 1.035 / 1.015) < 1e-9);
    // bisherige Formel reagiert deutlich stärker auf g
    assert.ok(C.rows[2].legacy.tv / C.rows[0].legacy.tv > C.rows[2].base.tv / C.rows[0].base.tv);
    assert.equal(C.histLabel, A.useFcff ? "ROIC" : "ROE");
  }
  // Zeilen nur unter rT und höchstens rf
  const lowRf = runWith("KO", { rfx: 0.03 });
  assert.ok(lowRf.val.sens.tv.rows.every((x) => x.gT <= 0.03 + 1e-12));
});

test("Schutzregel: nur der Terminal-Satz muss über gT liegen; sonst kein Endwert, keine Anhebung", () => {
  const flows = new Array(10).fill(100);
  // expliziter Satz unter gT ist zulässig, solange rT > gT
  const ok = Engine.pvFlows(flows, { r: 0.01, rT: 0.07 }, 0.025);
  assert.ok(isFinite(ok.pv) && !ok.noTV);
  for (const rT of [0.025, 0.02]) {
    const bad = Engine.pvFlows(flows, { r: 0.09, rT }, 0.025);
    assert.ok(bad.noTV && Number.isNaN(bad.pv));
  }
});

test("Endwert-Anteil: > 100 % bei negativen Cashflows möglich, bei operativem Wert 0 nicht definiert", () => {
  const neg = Engine.pvFlows([-50, -40, -30, -20, -10, 0, 10, 20, 30, 40], 0.09, 0.025);
  assert.ok(isFinite(neg.tvShare) && neg.tvShare > 1, `tvShare ${neg.tvShare}`);
  assert.ok(near(neg.pvExplicit + neg.pvTV, neg.pv, 1e-9));
  // Fluss so wählen, dass pv exakt 0 ergibt: Endwert kompensiert explizite Phase
  const base = [-100, 0, 0, 0, 0, 0, 0, 0, 0, 1];
  const p = Engine.pvFlows(base, 0.1, 0.025);
  const k = -p.pvExplicit; // Skalierung des letzten Flusses bis pv = 0
  const lastPv = (1 / 1.1 ** 10) * (1 + (1.025) / (0.1 - 0.025));
  const flows0 = base.slice(); flows0[9] = 1 + (-p.pv) / lastPv;
  const z = Engine.pvFlows(flows0, 0.1, 0.025);
  assert.ok(Math.abs(z.pv) < 1e-9 || Number.isNaN(z.tvShare));
  const exact = Engine.pvFlows([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0.1, 0.025);
  assert.equal(exact.pv, 0);
  assert.ok(Number.isNaN(exact.tvShare));
  assert.ok(k > 0);
});

// Operativer Barwert des primären DCF unabhängig von der Engine-Bewertung nachgerechnet
// (Endwert mit RONIC = Terminal-Satz und der NOPAT- bzw. Gewinnmarge aus den Annahmen)
function pvOf(r, g0, disc) {
  // Seit Audit 2B (M1/M2): NOPAT-Pfad aus den veröffentlichten Annahmen (Umsatzbasis, Margenpfad, Steuersatz effektiv →
  // Grenzsteuersatz, Reinvestition heute → g/RONIC); Endwert mit RONIC = Terminal-Satz. Ohne Marge: bisherige Rechnung.
  const a = r.val.assumptions, P = a.path;
  if (P) return Engine.dcfNopat({ rev0: P.rev0, om0: P.om0, omT: P.omT, ramp: P.ramp, tax0: P.tax0, taxT: P.taxT, rm0: P.rm0, gT: a.gT, g0 }, disc).pv;
  return a.m0 !== undefined
    ? Engine.dcfRevenue(r.ttm.revenue, g0, a.gT, a.m0, a.mT, disc, a.ramp, 10).pv
    : Engine.dcfFcf(a.cfNorm, g0, a.gT, disc, 10).pv;
}

test("Reverse-DCF mit dynamischem Zinspfad: Rundreise (NVDA) und konstanter Satz (KO)", () => {
  for (const t of ["NVDA", "KO"]) {
    const r = run(t), v = r.val, a = v.assumptions, imp = v.implied;
    assert.ok(imp && !imp.unsolved && isFinite(imp.g0), t);
    const target = v.mcap + a.bridge;
    const pv = pvOf(r, imp.g0, a.disc);
    assert.ok(Math.abs(pv / target - 1) < 1e-3, `${t}: ${pv} vs ${target}`);
  }
  // NVDA ist ein Wachstumstyp mit Pfad, KO behält konstanten Satz
  assert.equal(typeof run("NVDA").val.assumptions.disc, "object");
  assert.equal(typeof run("KO").val.assumptions.disc, "number");
});

test("Reverse-WACC: Rundreise, äquivalenter konstanter Satz und nicht lösbare Fälle", () => {
  for (const t of ["NVDA", "KO", "AAPL"]) {
    const r = run(t), v = r.val, a = v.assumptions, ir = v.impliedR;
    assert.equal(ir.status, "ok", t);
    assert.ok(ir.r > a.gT, `${t}: Lösung über gT`);
    const raw = (c) => pvOf(r, a.scen.base.g, c);
    assert.ok(Math.abs(raw(ir.r) / ir.target - 1) < 1e-3, `${t} Rundreise`);
    // äquivalenter konstanter Satz liefert denselben Wert wie der Zinspfad
    assert.ok(Math.abs(raw(ir.rEq) / a.dcfBase.pv - 1) < 1e-6, `${t} rEq`);
    if (typeof a.disc === "number") assert.equal(ir.rEq, a.disc);
    else assert.ok(ir.rEq < a.disc.r && ir.rEq > a.disc.rT, "rEq liegt zwischen r und rT");
  }
  // Kurs extrem hoch -> nicht einmal knapp über gT erreichbar; extrem niedrig -> selbst 100 % reichen nicht
  const hi = runWith("KO", { price: run("KO").price * 1e6 }).val;
  assert.equal(hi.impliedR.status, "aboveMax");
  assert.ok(Number.isNaN(hi.impliedR.r));
  // Kurs unter dem Barwert bei 100 % Kapitalkosten (EK-DCF, PLTR: Ziel = Börsenwert − Cash > 0, aber winzig)
  const pl = run("PLTR");
  const tiny = (pl.ttm.cashAll + 1e6) / pl.shares;
  const lo = runWith("PLTR", { price: tiny }).val;
  assert.equal(lo.impliedR.status, "belowMin");
  assert.ok(Number.isNaN(lo.impliedR.r));
  // Kurs unter dem Cash-Bestand: Zielwert ≤ 0
  const neg = runWith("PLTR", { price: pl.price * 1e-6 }).val;
  assert.equal(neg.impliedR.status, "targetNonPos");
  // auch der Reverse-DCF meldet „nicht lösbar“ statt NaN
  assert.ok(hi.implied.unsolved === true);
  assert.ok(neg.implied.unsolved === true);
});

// ======================================================================= Kapitalkosten
test("Bottom-up-Beta: unverschuldetes Branchenbeta, neu verschuldet zu Marktwerten (KO)", () => {
  const r = run("KO"), a = r.val.assumptions;
  assert.equal(a.betaKind, "bottomUp");
  assert.equal(a.industry.name, "Beverage (Soft)");
  const de = r.ttm.debt / r.val.mcap;
  assert.ok(near(a.de, de, 1e-12));
  // Neuverschuldung mit (D + L)/E inkl. Operating Leases (Audit 2C, M9), passend zu Damodarans Entschuldung; WACC-Gewicht nur D
  assert.ok(near(a.deBeta, (r.ttm.debt + r.ttm.lease.ol.val) / r.val.mcap, 1e-12));
  assert.ok(near(a.wD, r.ttm.debt / (r.ttm.debt + r.val.mcap), 1e-12));
  assert.ok(near(a.beta, a.industry.buUse * (1 + (1 - a.tM) * a.deBeta), 1e-12));
  assert.ok(near(a.re, a.rf + a.beta * a.erp, 1e-12));
  assert.ok(near(a.r, (1 - a.wD) * a.re + a.wD * a.rd * (1 - a.t), 1e-12));
  // Regressionsbeta bleibt sichtbar, wird aber nicht verwendet
  assert.ok(isFinite(a.betaReg) && a.betaReg !== a.beta);
  // ERP aus dem Damodaran-Snapshot
  assert.equal(a.erpSrc, "damodaran");
  assert.equal(a.erp, damo.erp.value);
});

test("Kleine Branchen (< 20 Firmen) nutzen Damodarans 5-Jahres-Mittel des unverschuldeten Betas", () => {
  // datenunabhängig (der Snapshot wird jährlich ersetzt): jede Branche über ihren Ticker-Eintrag prüfen
  const F = damo.betas.fields, iN = F.indexOf("n"), iAvg = F.indexOf("buCashAvg");
  const tickerFor = (idx) => Object.keys(damo.map.tickers).find((k) => damo.map.tickers[k] === idx);
  const small = damo.betas.industries.findIndex((r) => r[iN] < 20 && typeof r[iAvg] === "number" && tickerFor(damo.betas.industries.indexOf(r)));
  const large = damo.betas.industries.findIndex((r) => r[iN] >= 20 && tickerFor(damo.betas.industries.indexOf(r)));
  assert.ok(small >= 0 && large >= 0);
  const ind = Engine.industryFor(tickerFor(small), "", damo);
  assert.ok(ind.n < 20 && ind.smallSample);
  assert.equal(ind.buUse, ind.buCashAvg);
  const big = Engine.industryFor(tickerFor(large), "", damo);
  assert.ok(!big.smallSample && big.buUse === big.buCash);
  // Zuordnung über SIC, wenn der Ticker fehlt; Aktiengattungen (BRK-B -> BRK.B)
  const bySic = Engine.industryFor("ZZZZ", "3674", damo);
  assert.equal(bySic.src, "sic");
  assert.equal(Engine.industryFor("ZZZZ", "", damo), null);
  assert.equal(Engine.industryFor("NVDA", "3674", null), null);
});

test("Banken, REITs und Finanzierungstöchter: verschuldetes Branchenbeta ohne Neuverschuldung", () => {
  assert.equal(run("JPM").val.assumptions.betaKind, "industryLevered");
  assert.equal(run("O").val.assumptions.betaKind, "industryLevered");
  const f = run("F").val.assumptions;
  assert.equal(f.betaKind, "industryLeveredNoRelever");
  assert.equal(f.useFcff, false);
  assert.ok(near(f.beta, f.industry.beta, 1e-12));
});

test("Keine harte Kappung: hohe Betas/ERP ergeben hohe Sätze, mit Hinweis außerhalb 5–16 %", () => {
  const r = runWith("NVDA", { settings: { erp: 0.1 } }).val.assumptions;
  assert.equal(r.erpSrc, "manual");
  assert.ok(r.r > 0.16, `r ${r.r}`);
  assert.ok(r.warn.some((w) => w.code === "range"));
  assert.ok(!("rCapped" in r));
});

test("ERP: manuelle Vorgabe > Damodaran > 5 % Standard; Beta ohne Branchendaten aus Regression", () => {
  const man = runWith("KO", { settings: { erp: 0.055 } }).val.assumptions;
  assert.equal(man.erp, 0.055); assert.equal(man.erpSrc, "manual");
  const none = runWith("KO", { damoX: null });
  const a = none.val.assumptions;
  assert.equal(a.erp, 0.05); assert.equal(a.erpSrc, "default");
  assert.equal(a.betaKind, "regression");
  assert.ok(near(a.beta, none.mkt.beta, 1e-12));
  assert.ok(none.dataIssues.some((s) => /Branche|Damodaran/.test(s)));
  assert.ok(none.dataIssues.some((s) => /ERP|Marktrisikoprämie/.test(s)));
  // ungültige manuelle Werte werden ignoriert
  assert.equal(runWith("KO", { settings: { erp: 0.5 } }).val.assumptions.erpSrc, "damodaran");
});

test("rf und ERP konsistent: Hinweis bei Abweichung vom T-Bond-Satz der ERP-Berechnung", () => {
  const tb = damo.erp.tbond;
  assert.ok(!runWith("KO", { rfx: tb }).val.assumptions.warn.some((w) => w.code === "rfErp"));
  assert.ok(runWith("KO", { rfx: tb + 0.01 }).val.assumptions.warn.some((w) => w.code === "rfErp"));
});

// ======================================================================= Terminal-WACC
test("Reifephase: reife Typen behalten ihren Satz, Wachstumstypen gleiten auf einen gewichteten Reife-WACC", () => {
  for (const t of ["KO", "AAPL", "XOM", "JPM", "O"]) {
    const a = run(t).val.assumptions;
    assert.equal(a.rT, a.r, t);
    assert.equal(a.term, null, t);
  }
  const r = run("NVDA"), a = r.val.assumptions, T = a.term;
  assert.equal(T.mode, "market");
  assert.equal(T.betaT, 1);
  assert.ok(near(T.deT, a.industry.de, 1e-12));
  // Gewichte ohne Leasing (Audit 2C, M9): D/E der Branche × (1 − Leasinganteil an den Schulden)
  assert.ok(near(T.deW, a.industry.de * (1 - a.industry.leaseShare), 1e-12));
  assert.ok(near(T.wDT, T.deW / (1 + T.deW), 1e-12));
  assert.ok(near(T.reT, a.rf + a.erp, 1e-12));
  // echter WACC aus EK- und FK-Kosten, nicht nur CAPM
  assert.ok(near(a.rT, (1 - T.wDT) * T.reT + T.wDT * T.rdT * (1 - T.tT), 1e-12));
  assert.ok(a.rT < T.reT);
  assert.equal(T.kind, "WACC");
  assert.ok(isFinite(a.tvShare));
});

test("Reifephase: Terminal-Beta konfigurierbar (Wert oder langfristiges Branchenbeta)", () => {
  const b12 = runWith("NVDA", { settings: { terminalBetaValue: 1.2 } }).val.assumptions;
  assert.equal(b12.term.betaT, 1.2);
  assert.ok(b12.rT > run("NVDA").val.assumptions.rT);
  const ind = runWith("NVDA", { settings: { terminalBeta: "industry" } }).val.assumptions;
  assert.equal(ind.term.mode, "industry");
  assert.ok(near(ind.term.betaT, ind.industry.buUse * (1 + (1 - ind.tM) * ind.industry.de), 1e-12));
  // Eigenkapital-DCF (PLTR): Reifesatz = EK-Kosten mit βT
  const p = run("PLTR").val.assumptions;
  assert.equal(p.useFcff, false);
  assert.equal(p.term.kind, "EK-Kosten");
  assert.ok(near(p.rT, p.rf + p.term.betaT * p.erp, 1e-12));
});

test("Terminal-Satz ≤ gT: kein DCF (keine Anhebung), Begründung sichtbar; knapper Abstand -> Warnung", () => {
  const dmLow = { ...damo, erp: { ...damo.erp, value: 0.01 } };
  const r = runWith("NVDA", { rfx: 0.005, damoX: dmLow, settings: { terminalBetaValue: 0.5 } });
  const v = r.val;
  assert.ok(v.assumptions.rT <= Engine.G_TERMINAL);
  assert.ok(v.assumptions.dcfInvalid && /kein Endwert/.test(v.assumptions.dcfInvalid));
  assert.ok(!v.methods.some((m) => m.key === "dcfRev"));
  assert.equal(v.impliedR, null);
  assert.ok(v.assumptions.warn.some((w) => w.code === "noTV"));
  // knapp: rT zwischen gT und gT + 2 Pp.
  const t = runWith("KO", { rfx: 0.02, settings: { erp: 0.02 } }).val.assumptions;
  assert.ok(t.rT > t.gT && t.rT - t.gT < 0.02, `rT ${t.rT}`);
  assert.ok(t.warn.some((w) => w.code === "tight"));
});

// ======================================================================= Sensitivität
test("Sensitivität: ±2 Pp. auf r und rT, monoton; Basiszelle = DCF-Basiswert; Zeile ohne Reifephase", () => {
  for (const t of ["NVDA", "KO"]) {
    const v = run(t).val, s = v.sens;
    assert.equal(s.rows.length, 5);
    assert.deepEqual(s.rows.map((x) => x.d), [-0.02, -0.01, 0, 0.01, 0.02]);
    const dcf = v.methods.find((m) => m.key === "dcf" || m.key === "dcfRev");
    assert.ok(near(s.rows[2].vals[1], dcf.mid, 1e-6));
    assert.ok(near(s.grid[1].vals[1], dcf.mid, 1e-6));
    for (let i = 1; i < 5; i++) if (!s.rows[i - 1].noTV) assert.ok(s.rows[i].vals[1] < s.rows[i - 1].vals[1], `${t} monoton`);
    for (const row of s.rows) assert.ok(near(row.rT - row.r, v.assumptions.rT - v.assumptions.r, 1e-12));
    // höhere Zielmarge/Niveau -> höherer Wert
    assert.ok(s.grid[2].vals[1] > s.grid[1].vals[1] && s.grid[1].vals[1] > s.grid[0].vals[1]);
  }
  assert.ok(run("NVDA").val.sens.noFade && run("NVDA").val.sens.noFade.rT === run("NVDA").val.assumptions.r);
  assert.equal(run("KO").val.sens.noFade, null);
});

// ======================================================================= Geschäftsmodelle
test("Kapitalarme Finanzwerte: HLNE als Vermögensverwalter, nicht über Bank-KBV; ohne Aktienzahl ‚Nicht bewertbar‘", () => {
  const r = run("HLNE");
  assert.equal(r.cls.finSub.kind, "assetmgr");
  assert.equal(r.cls.finSub.balance, false);
  assert.notEqual(r.cls.type, "financial");
  assert.ok(!r.val.methods.some((m) => m.key === "pbJust"));
  assert.ok(!(r.shares > 0));
  assert.equal(r.val.verdict.label, "Nicht bewertbar");
  assert.equal(r.confidence, "niedrig");
  assert.ok(r.blockers.some((b) => b.includes("Aktienanzahl")));
});

// letzter eingereichter Wert eines Tags zu einem Stichtag direkt aus der Fixture (USD)
const rawAt = (t, tag, end) => {
  const a = (fx(t).facts.facts["us-gaap"][tag] || { units: { USD: [] } }).units.USD.filter((e) => e.end === end && !e.start);
  return a.length ? a.reduce((p, e) => (e.filed > p.filed ? e : p)).val : NaN;
};

test("Banken bleiben beim Buchwertansatz (JPM)", () => {
  const r = run("JPM");
  assert.equal(r.cls.finSub.kind, "bank");
  assert.equal(r.cls.type, "financial");
  assert.ok(r.val.methods.some((m) => m.key === "pbJust"));
  assert.equal(r.blockers.length, 0);
});

test("JPM: Buchwert je Stammaktie = (Eigenkapital − Vorzugsaktien zum Bilanzbuchwert) / Aktien, laut Fixture", () => {
  const r = run("JPM"), d = r.ttm.balanceDate;
  const eq = rawAt("JPM", "StockholdersEquity", d);
  const pref = rawAt("JPM", "PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount", d);
  const liq = rawAt("JPM", "PreferredStockLiquidationPreferenceValue", d);
  assert.ok(eq > 300e9 && pref > 20e9 && liq > pref, "Fixture enthält Eigenkapital, Buchwert und (höhere) Liquidationspräferenz");
  assert.equal(r.ttm.prefUsed, pref, "Bilanzbuchwert, nicht die Liquidationspräferenz");
  assert.ok(near(r.val.assumptions.bvps, (eq - pref) / r.shares, 1e-9));
  assert.ok(r.val.methods.find((m) => m.key === "pbJust").note.includes("Vorzugsaktien"));
  // KBV-Kennzahl und historisches KBV auf dieselbe Basis
  const kbv = r.metrics.valuation.find((m) => m.label.startsWith("Kurs/Buchwert"));
  assert.ok(near(kbv.value, r.val.mcap / (eq - pref), 1e-9));
  // ROE der Stammaktionäre: Gewinn nach Vorzugsdividenden
  const y = r.years[r.years.length - 1], p = r.years[r.years.length - 2];
  assert.ok(y.prefDivUsed > 0 && near(y.netIncomeCommon, y.netIncome - y.prefDivUsed, 1));
  assert.ok(near(y.roe, y.netIncomeCommon / ((p.equityCommon + y.equityCommon) / 2), 1e-12));
});

// Audit 2C (M4): Residualgewinnmodell mit Persistenzszenarien statt gerechtfertigtem KBV mit ewiger Überrendite; g = gT statt min(3 %, r − 2 %)
test("Banken-Rückrechnung = Residualgewinnmodell rückwärts (JPM-Rundreise)", () => {
  const r = run("JPM"), im = r.val.implied, a = r.val.assumptions, B = a.bank;
  const pb = (roeT, rr) => Engine.residualIncome({ b0: 1, roe0: im.roe5, roeT, r: rr, g0: B.gBook, gT: im.g }, im.N).pv;
  assert.equal(im.kind, "pb");
  assert.ok(im.inRange);
  assert.equal(im.cagr, undefined, "kein Gewinn-DCF im Reverse-Teil");
  assert.ok(!im.bigCo);
  assert.ok(near(im.pb, r.price / a.bvps, 1e-9), "Markt-KBV auf den Buchwert der Stammaktionäre");
  assert.ok(near(im.r, r.val.r, 1e-12) && im.g === Engine.G_TERMINAL);
  // vorwärts eingesetzt ergibt der eingepreiste ROE genau das Markt-KBV
  assert.ok(near(pb(im.roeImpl, im.r), im.pb, 1e-6));
  assert.ok(near(im.omega, (im.roeImpl - im.r) / (im.roe5 - im.r), 1e-12));
  // implizite Eigenkapitalkosten bei der Persistenz des Basisszenarios (ROE_T hängt von r ab, deshalb numerisch gelöst)
  assert.ok(near(pb(im.rImpl + im.refOmega * (im.roe5 - im.rImpl), im.rImpl), im.pb, 1e-6));
  // Rundreise über den Kurs: Kurs = Basiswert des Modells -> eingepreister ROE = Basisszenario und r = Modell-r
  const mid = r.val.methods.find((m) => m.key === "pbJust").mid;
  const r2 = runWith("JPM", { price: mid }), im2 = r2.val.implied;
  assert.ok(im2.inRange);
  assert.ok(near(im2.roeImpl, im2.ref, 1e-6));
  assert.ok(near(im2.omega, 0.5, 1e-5));
  assert.ok(near(im2.rImpl, im2.r, 1e-6));
  // Chance/Risiko nur bei > 3 Pp. Abstand zum Basisszenario desselben Modells
  const gap = im.roeImpl - im.ref;
  const hasRisk = r.rc.risks.some((x) => x.title === "Hohe Erwartungen eingepreist");
  const hasChance = r.rc.chances.some((x) => x.title === "Niedrige Erwartungen eingepreist");
  assert.equal(hasRisk, gap > 0.03);
  assert.equal(hasChance, gap < -0.03);
});

test("Banken-Rückrechnung: Markt-KBV außerhalb 0,3–4 -> außerhalb des Modellbereichs", () => {
  const base = run("JPM");
  for (const price of [base.price * 10, base.price * 0.05]) {
    const r = runWith("JPM", { price }), im = r.val.implied;
    assert.equal(im.kind, "pb");
    assert.ok(im.pb > 4 || im.pb < 0.3, `KBV ${im.pb}`);
    assert.equal(im.inRange, false);
    assert.equal(im.roeImpl, undefined);
    assert.equal(im.rImpl, undefined);
    assert.ok(!r.rc.risks.some((x) => x.title === "Hohe Erwartungen eingepreist"));
    assert.ok(!r.rc.chances.some((x) => x.title === "Niedrige Erwartungen eingepreist"));
  }
});

// Bis f05f7af: TDG „Teuer“ bei Kurs > 50 % über dem Basiswert. Der Abstand war ein Artefakt fehlender Zinsen (Audit F1):
// Seit der Zins-Quellenreihenfolge (Stufe 3, opInc − Vorsteuer) liegt der Basiswert nahe am Kurs, Urteil „Fair bewertet“.
test("Urteil nennt Abstand zum Basiswert und Spanne (TDG nach F1-Korrektur: „Fair bewertet“)", () => {
  const r = run("TDG"), vd = r.val.verdict, I = r.val.intrinsic;
  assert.equal(vd.label, "Fair bewertet");
  assert.ok(near(vd.dist.rel, r.price / I.mid - 1, 1e-12));
  assert.ok(vd.dist.rel > 0 && vd.dist.rel < 0.3, `Abstand ${vd.dist.rel}`);
  assert.match(vd.dist.text, /^Kurs \d+ % über dem Basiswert von \$[\d.]+, Spanne \$[\d.]+–\$[\d.]+$/);
  // „unter dem Basiswert“ an INTU (JPM liegt seit dem Residualgewinnmodell, Audit 2C M4, über dem Basiswert)
  assert.match(run("INTU").val.verdict.dist.text, /unter dem Basiswert/);
  // Blocker: kein Abstand ausweisen
  assert.ok(run("F").val.verdict.unreliable);
});

test("Konfidenz: nachvollziehbare Abzüge, Blocker ersetzen alle anderen", () => {
  for (const t of ["NVDA", "KO", "TDG", "INTU", "JPM", "AAPL", "XOM", "PLTR"]) {
    const r = run(t);
    const score = 3 - r.confParts.reduce((a, [, p]) => a + p, 0);
    assert.ok(near(score, r.confScore, 1e-12), t);
    assert.equal(r.confidence, score >= 2.5 ? "hoch" : score >= 1.5 ? "mittel" : "niedrig", t);
  }
  const f = run("F");
  assert.deepEqual(f.confParts, [["Blocker (keine belastbare Bewertung)", 3]]);
  assert.equal(f.confidence, "niedrig");
});

test("Größen-Check nur bei eingepreister Umsatz-CAGR (gleiche Messgröße und Laufzeit)", () => {
  for (const t of ["NVDA", "KO", "INTC", "AAPL", "XOM", "MCD", "PLTR", "TDG", "JPM"]) {
    const r = run(t), im = r.val.implied;
    const flagged = r.rc.risks.some((x) => x.title === "Anspruchsvoll für diese Unternehmensgröße");
    if (im.bigCo) assert.equal(im.kind, "rev", t);
    if (flagged) assert.ok(im.bigCo, t);
    if (im.kind === "cf") assert.ok(!im.bigCo, `${t}: Cashflow-CAGR wird nicht mit einer Umsatz-Faustregel verglichen`);
  }
  const nv = run("NVDA").val.implied;
  assert.ok(nv.kind === "rev" && nv.bigCo && nv.cagr > 0.1);
  const txt = run("NVDA").rc.risks.find((x) => x.title === "Anspruchsvoll für diese Unternehmensgröße");
  if (txt) { assert.match(txt.text, /Faustregel/); assert.doesNotMatch(txt.text, /Mauboussin/); }
});

test("Mischkonzern (BRK): Beteiligungsgewinne bereinigt, keine belastbare Standardbewertung", () => {
  const r = run("BRK-B");
  assert.ok(r.cls.holding);
  assert.ok(r.ttm.niAdj !== 0);
  assert.ok(near(r.ttm.niAdj, r.ttm.eqGain * 0.79, 1));
  assert.ok(near(r.ttm.netIncome, r.ttm._niReported - r.ttm.niAdj, 1));
  assert.ok(r.dataIssues.some((s) => s.includes("Aktienbeteiligungen")));
  assert.equal(r.confidence, "niedrig");
  assert.ok(r.val.verdict.unreliable);
  assert.ok(r.blockers.some((b) => b.includes("Beteiligungsholding")));
  // nur ein zusammengefasstes Blocker-Risiko
  assert.equal(r.rc.risks.filter((x) => x.title === "Keine belastbare Standardbewertung").length, 1);
});

test("Bereinigung um Beteiligungsgewinne ist idempotent und greift nur bei wesentlichen Beträgen", () => {
  const y = { _niReported: 100, _epsReported: 1, netIncome: 100, eps: 1, eqGain: 2, sharesDil: 100 };
  Engine.derive(y);
  assert.equal(y.niAdj, 0);
  const z = { netIncome: 100, eps: 1, eqGain: 40, sharesDil: 100, pretax: 120, interest: 0 };
  Engine.derive(z); const n1 = z.netIncome; Engine.derive(z);
  assert.equal(z.netIncome, n1);
  assert.ok(near(n1, 100 - 40 * 0.79, 1e-9));
});

test("Finanzierungstochter (F): ‚Nicht belastbar bewertbar‘, Kennzahlen bleiben sichtbar", () => {
  const r = run("F");
  assert.ok(r.cls.captiveFinance && r.cls.captiveFinance.share > 0.2);
  assert.equal(r.val.verdict.label, "Nicht belastbar bewertbar");
  assert.equal(r.confidence, "niedrig");
  assert.ok(r.metrics.valuation.length > 0);
});

test("Negatives Eigenkapital (TDG): keine Buchwert-Methoden, Hinweis, Bewertung läuft", () => {
  const r = run("TDG");
  assert.ok(r.cls.negEquity);
  assert.ok(!r.val.methods.some((m) => ["pbJust", "pbHist"].includes(m.key)));
  assert.ok(r.cls.reasons.some((s) => s.includes("Negatives Eigenkapital")));
  assert.ok(r.rc.risks.some((x) => x.title === "Negatives Eigenkapital") || r.rc.risks.length === 5);
  assert.ok(r.val.intrinsic && r.val.intrinsic.mid > 0);
});

test("INTC: Verlustjahr wird über normalisierte Margen bewertet, kein Absturz", () => {
  const r = run("INTC");
  assert.ok(["cyclical", "unprofitable"].includes(r.cls.type));
  assert.ok(r.val.intrinsic && isFinite(r.val.intrinsic.mid));
  assert.ok(r.val.verdict && typeof r.val.verdict.label === "string");
});

// ======================================================================= Doppelzählungen
test("Brücke: FCFF-DCF zieht die Nettoverschuldung genau einmal ab; EK-DCF addiert nur Cash", () => {
  const k = run("KO"), ak = k.val.assumptions;
  assert.equal(ak.useFcff, true);
  // weitere Ansprüche (hier Minderheiten) kommen getrennt hinzu, die Nettoverschuldung genau einmal
  assert.ok(near(ak.bridge, k.ttm.netDebt + ak.claims.total, 1e-9));
  const dcf = k.val.methods.find((m) => m.key === "dcf");
  assert.ok(near(dcf.mid, (ak.dcfBase.pv - k.ttm.netDebt - ak.claims.total) / k.shares, 1e-6));
  const p = run("PLTR"), ap = p.val.assumptions;
  assert.equal(ap.useFcff, false);
  assert.ok(near(ap.bridge, -p.ttm.cashAll + ap.claims.total, 1e-6), "Schulden stecken in den Zinsen und werden nicht erneut abgezogen");
  assert.ok(!ap.bridgeItems.some((x) => x.key === "debt" && x.status === "applied"));
});

test("Überleitung: Summe der angewendeten Zeilen ergibt den DCF-Wert je Aktie; EV mit denselben Ansprüchen", () => {
  for (const t of ["NVDA", "KO", "TDG", "INTU", "DECK", "INTC", "PLTR", "AAPL", "XOM", "MCD"]) {
    const r = run(t), A = r.val.assumptions;
    const m = r.val.methods.find((x) => x.key === "dcf" || x.key === "dcfRev");
    assert.ok(A.bridgeItems, t);
    const s = A.bridgeItems.filter((x) => x.status === "applied").reduce((a, x) => a + x.value, 0);
    // Optionen/RSUs (Detailmodus, z. B. MCD) stehen als eigene Zeile nach dem Eigenkapitalwert
    assert.ok(near((s - (A.shareClaim || 0)) / r.shares, m.mid, 1e-6 * m.mid), `${t}: ${(s - (A.shareClaim || 0)) / r.shares} vs ${m.mid}`);
    for (const x of A.bridgeItems.filter((x) => !x.key.startsWith("pv") && x.key !== "debt")) assert.ok(x.tag && x.end, `${t}: ${x.key} mit Tag und Stichtag`);
    // EV = Börsenwert + Nettoverschuldung + dieselben Ansprüche
    const cE = Engine.claimsOf(r.ttm, A.tM, true);
    // ohne bekannte Schuldenhöhe gibt es keinen EV (Audit 2D, C1)
    if (r.ttm.debtKnown) assert.ok(near(r.val.ev, r.val.mcap + r.ttm.netDebt + cE.total, 1));
    else assert.ok(Number.isNaN(r.val.ev), t);
  }
});

test("Minderheiten (INTC): 16,6 Mrd. $ werden abgezogen, auch im EV und in der Reverse-Rechnung", () => {
  const r = run("INTC"), A = r.val.assumptions;
  assert.equal(r.ttm.balanceDate, "2026-09-26");
  assert.equal(A.claims.nci, rawAt("INTC", "MinorityInterest", "2026-09-26"));
  assert.ok(near(A.claims.nci, 16.642e9, 1e6));
  const row = A.bridgeItems.find((x) => x.key === "nci");
  assert.equal(row.status, "applied"); assert.equal(row.tag, "MinorityInterest"); assert.equal(row.end, "2026-09-26");
  // Reverse-DCF: das eingepreiste Wachstum reproduziert den Börsenwert inkl. Ansprüchen
  const imp = r.val.implied;
  assert.ok(imp && !imp.unsolved);
  const pv = pvOf(r, imp.g0, A.disc);
  assert.ok(near(pv - A.bridge, r.val.mcap, 1e-6 * r.val.mcap));
  // Pensionssaldo: nur zum Geschäftsjahresende gemeldet, ≤ 380 Tage alt -> übernommen (nach Steuern)
  assert.equal(r.ttm.src.pensionFunded.end, "2025-12-27");
  assert.ok(near(A.claims.pension, -rawAt("INTC", "DefinedBenefitPlanFundedStatusOfPlan", "2025-12-27") * (1 - A.tM), 1));
});

test("Prüfregel Einheit/Stichtag: fremde Währung und veraltete Werte werden nicht übernommen, sondern gemeldet", () => {
  const base = run("INTC");
  // Einheit: Minderheiten nur in EUR -> nicht übernommen
  const fE = structuredClone(fx("INTC").facts);
  const mi = fE.facts["us-gaap"].MinorityInterest;
  mi.units = { EUR: mi.units.USD };
  // Seit Audit 2E folgt der Anteil sonst aus den beiden Eigenkapital-Tags; hier geht es um den Tag selbst
  const EQ_ALL = "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest";
  const viaEquity = runWith("INTC", { facts: structuredClone(fE) });
  assert.equal(viaEquity.val.assumptions.claims.nci, base.val.assumptions.claims.nci);
  assert.ok(viaEquity.ttm.src.nci.derived);
  delete fE.facts["us-gaap"][EQ_ALL];
  const rE = runWith("INTC", { facts: fE });
  assert.equal(rE.val.assumptions.claims.nci, 0);
  // Stichtag: letzter Wert ein Quartal vor dem Bilanzstichtag -> nicht abgezogen, Datenhinweis (wesentlich)
  const fS = structuredClone(fx("INTC").facts);
  delete fS.facts["us-gaap"][EQ_ALL];
  fS.facts["us-gaap"].MinorityInterest.units.USD = fS.facts["us-gaap"].MinorityInterest.units.USD.filter((e) => e.end < "2026-09-01");
  const rS = runWith("INTC", { facts: fS });
  assert.equal(rS.val.assumptions.claims.nci, 0);
  assert.equal(rS.ttm.src.nci.status, "stale");
  assert.ok(rS.dataIssues.some((s) => s.startsWith("Minderheitsanteile zuletzt am 2026-06-27")));
  assert.equal(rS.val.assumptions.bridgeItems.find((x) => x.key === "nci").status, "shown");
  assert.ok(rS.val.intrinsic.mid > base.val.intrinsic.mid);
  // Pensionssaldo älter als 380 Tage -> nicht übernommen
  const fP = structuredClone(fx("INTC").facts);
  for (const t of ["DefinedBenefitPlanFundedStatusOfPlan", "PensionAndOtherPostretirementDefinedBenefitPlansLiabilitiesNoncurrent"])
    fP.facts["us-gaap"][t].units.USD = fP.facts["us-gaap"][t].units.USD.filter((e) => e.end < "2025-06-01");
  assert.equal(runWith("INTC", { facts: fP }).val.assumptions.claims.pension, 0);
});

test("Prüfregel Überlappung: Eigenkapital inkl. Minderheiten, Pensionen in geschätzten Schulden, Liquidationspräferenz", () => {
  const mk = (o) => Engine.derive({ revenue: 100, ocf: 20, capex: 5, netIncome: 10, cash: 10, debt: 50, ...o });
  // Eigenkapital-Tag inkl. Minderheiten: diese stecken im Buchwert und gehören nicht den Stammaktionären
  assert.equal(mk({ equity: 100, equityTag: "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", nci: 10, pref: 5 }).equityCommon, 85);
  assert.equal(mk({ equity: 100, equityTag: "StockholdersEquity", nci: 10, pref: 5 }).equityCommon, 95);
  // Pensionsdefizit: bei geschätzten Schulden nur dort, wo diese abgezogen werden (EV), nicht doppelt
  const p = mk({ equity: 100, pensionFunded: -8, debtProxy: true });
  assert.equal(p.pensionDeficit, 8);
  assert.equal(Engine.claimsOf(p, 0.25, true).pension, 0);
  assert.equal(Engine.claimsOf(p, 0.25, false).pension, 6);
  // überdeckte Pläne: kein Abzug, auch wenn eine Brutto-Verbindlichkeit gemeldet ist
  assert.equal(mk({ equity: 100, pensionFunded: 3, pensionLiab: 2 }).pensionDeficit, 0);
  // Liquidationspräferenz allein ist kein Bilanzbuchwert
  assert.equal(mk({ equity: 100, prefLiq: 7 }).prefUsed, 0);
  // Minderheiten: Gesamt-Tag schlägt die Summe der Teile (keine Doppelzählung kündbarer Anteile)
  assert.equal(mk({ equity: 100, nciTotal: 12, nci: 10, nciRedeemable: 2 }).nciUsed, 12);
  assert.equal(mk({ equity: 100, nci: 10, nciRedeemable: 2 }).nciUsed, 12);
});

test("Bereits im Cashflow: Zinserträge und at-equity-Ausschüttungen werden aus der DCF-Basis herausgerechnet", () => {
  const k = run("KO"), y = k.ttm;
  assert.equal(y.intIncStatus, "ok");
  assert.ok(near(y.fcffOp, y.fcff - y.intInc * (1 - y.taxRate), 1));
  assert.ok(k.val.assumptions.cfAdjust.some((x) => x.key === "intInc" && x.status === "applied" && x.tag === "InvestmentIncomeInterest"));
  // KO: at-equity-Beteiligungen ohne gemeldete Ausschüttungen -> nur ausgewiesen, nicht addiert
  const eqRow = k.val.assumptions.bridgeItems.find((x) => x.key === "eqMethod");
  assert.equal(eqRow.status, "shown");
  assert.equal(k.val.assumptions.claims.eqAdd, 0);
  // mit gemeldeten Ausschüttungen: Buchwert addiert, Ausschüttungen aus der Basis entfernt
  const f = structuredClone(fx("KO").facts);
  const ends = k.years.slice(-4).map((x) => x.end);
  f.facts["us-gaap"].EquityMethodInvestmentDividendsOrDistributions = { units: { USD: ends.map((e) => ({ start: String(+e.slice(0, 4) - 1) + e.slice(4), end: e, val: 1e9, fy: +e.slice(0, 4), fp: "FY", form: "10-K", filed: e.slice(0, 4) + "-12-31" })) } };
  // Audit 2E (N2): Ausschüttungen auch unterjährig gemeldet, sonst rechnet das DCF mit dem Geschäftsjahr (eigener Test in audit-2e)
  const tE = k.ttm.end, back = (d) => String(+d.slice(0, 4) - 1) + d.slice(4), y0 = ends[3];
  for (const [start, end] of [[y0, tE], [back(y0), back(tE)]]) f.facts["us-gaap"].EquityMethodInvestmentDividendsOrDistributions.units.USD.push({ start, end, val: 0.7e9, form: "10-Q", filed: "2026-11-01" });
  const r = runWith("KO", { facts: f });
  assert.ok(r.ttm.eqMethodAdd);
  assert.equal(r.val.assumptions.claims.eqAdd, r.ttm.eqMethod);
  assert.ok(near(r.ttm.fcffOp, r.ttm.fcff - r.ttm.intIncAT - 1e9, 1));
  assert.equal(r.val.assumptions.bridgeItems.find((x) => x.key === "eqMethod").status, "applied");
  // Zinserträge mit unplausibler Rendite auf den Bestand (> 10 %): enthalten operative Zinsen -> nicht verwendet
  const g = structuredClone(fx("KO").facts);
  for (const e of g.facts["us-gaap"].InvestmentIncomeInterest.units.USD) e.val *= 40;
  const q = runWith("KO", { facts: g });
  assert.equal(q.ttm.intIncStatus, "implausible");
  assert.equal(q.ttm.intIncAT, 0);
  // AAPL: Tag nur bis 2023 -> im TTM unbekannt, Hinweis in der Überleitung
  const a = run("AAPL");
  assert.equal(a.ttm.intIncStatus, "unknown");
  assert.ok(a.val.assumptions.cfAdjust.some((x) => x.key === "intInc" && x.status === "shown" && /doppelt/.test(x.note)));
});

test("Leasingverbindlichkeiten zählen nicht als Finanzschulden (Miete steckt im operativen Cashflow)", () => {
  const f = structuredClone(fx("KO").facts);
  const base = run("KO");
  f.facts["us-gaap"].OperatingLeaseLiability = { units: { USD: [{ end: base.ttm.balanceDate, val: 50e9, fy: 2026, fp: "Q3", form: "10-Q", filed: "2026-10-25" }] } };
  const r = runWith("KO", { facts: f });
  assert.equal(r.ttm.debt, base.ttm.debt);
  assert.equal(r.val.assumptions.D, base.val.assumptions.D);
  assert.equal(r.val.assumptions.wD, base.val.assumptions.wD);
  assert.equal(r.val.assumptions.bridge, base.val.assumptions.bridge);
  // Seit Audit 2C (M9) hebeln Operating Leases das Beta: höhere Eigenkapitalkosten, sonst keine Wirkung
  assert.ok(r.val.assumptions.beta > base.val.assumptions.beta);
  assert.ok(r.val.intrinsic.mid < base.val.intrinsic.mid);
});

test("Beteiligungen werden nicht zum DCF-Wert addiert (nur Hinweis), Holding-Regel greift bei hohem Anteil", () => {
  const base = run("KO");
  const add = (share) => {
    const f = structuredClone(fx("KO").facts);
    f.facts["us-gaap"].LongTermInvestments = { units: { USD: [{ end: base.ttm.balanceDate, val: base.ttm.assets * share, fy: 2026, fp: "Q3", form: "10-Q", filed: "2026-10-25" }] } };
    return runWith("KO", { facts: f });
  };
  const small = add(0.15);
  const d0 = base.val.methods.find((m) => m.key === "dcf").mid, d1 = small.val.methods.find((m) => m.key === "dcf").mid;
  assert.ok(near(d0, d1, 1e-9));
  assert.ok(small.val.assumptions.invNote && small.val.assumptions.invNote.inv >= base.ttm.assets * 0.15 - 1);
  assert.ok(!small.cls.holding);
  const big = add(0.4);
  assert.ok(big.cls.holding);
  assert.equal(big.val.verdict.label, "Nicht belastbar bewertbar");
});

test("Wertpapiere (AAPL): langfristige Anleihen zählen zur Liquidität, nicht zu den Beteiligungen", () => {
  const r = run("AAPL");
  assert.ok(near(r.ttm.ltSec, 80.21e9, 0.01e9), "MarketableSecuritiesNoncurrent übernommen");
  assert.equal(r.ttm.ltSecUsed, r.ttm.ltSec);
  // −56,8 Mrd. $ zuzüglich 1,46 Mrd. $ Finance Leases (seit Audit 2C, M9, Finanzschuld)
  assert.ok(near(r.ttm.netDebt, -55.3e9, 0.1e9), "Nettoliquidität statt Nettoschulden");
  assert.ok(!r.cls.holding);
  // Regression: Nach der früheren Regel hätten die Anleihen allein 2018–2024 die Holding-Sperre ausgelöst
  const sicI = Engine.sicInfo(r.sic);
  const old = r.years.filter((y) => y.end >= "2018" && y.end < "2025");
  assert.equal(old.length, 7);
  for (const y of old) {
    assert.ok(y.ltSec / y.assets > 0.25, `${y.end}: Anleihen > 25 % der Bilanzsumme (Vorbedingung)`);
    const c = Engine.classify({ years: r.years.filter((z) => z.end <= y.end), ttm: y, sicI, industry: r.industry });
    assert.equal(c.holding, null, `${y.end}: keine Beteiligungsholding`);
  }
});

test("Wertpapiere: Überlappungen werden nicht doppelt gezählt, nur US-Dollar-Werte übernommen", () => {
  // NVDA meldet kurzfristige Wertpapiere über den Gesamt-Tag (kurz- + langfristig): langfristige nicht zusätzlich addieren
  const base = run("NVDA");
  assert.equal(base.ttm.stInvTag, "AvailableForSaleSecuritiesDebtSecurities");
  const f = structuredClone(fx("NVDA").facts);
  f.facts["us-gaap"].MarketableSecuritiesNoncurrent = { units: { USD: [{ end: base.ttm.balanceDate, val: 10e9, fy: 2027, fp: "Q2", form: "10-Q", filed: "2026-08-27" }] } };
  const r = runWith("NVDA", { facts: f });
  assert.equal(r.ttm.ltSec, 10e9);
  assert.equal(r.ttm.ltSecUsed, 0);
  assert.ok(near(r.ttm.cashAll, base.ttm.cashAll, 1));
  // LongTermInvestments enthält die langfristigen Wertpapiere: für die Holding-Prüfung zählt nur die Differenz
  // INTC meldet kurzfristige Wertpapiere über einen reinen Kurzfrist-Tag: langfristige kommen hinzu
  const k = run("INTC"), A = k.ttm.assets;
  assert.equal(k.ttm.stInvTag, "AvailableForSaleSecuritiesDebtSecuritiesCurrent");
  const entry = (val) => ({ end: k.ttm.balanceDate, val, fy: 2026, fp: "Q3", form: "10-Q", filed: "2026-10-30" });
  const g = structuredClone(fx("INTC").facts);
  g.facts["us-gaap"].LongTermInvestments = { units: { USD: [entry(0.4 * A)] } };
  g.facts["us-gaap"].MarketableSecuritiesNoncurrent = { units: { USD: [entry(0.35 * A)] } };
  const o = runWith("INTC", { facts: g });
  assert.ok(!o.cls.holding, "Anleihen in LongTermInvestments lösen keine Holding-Sperre aus");
  assert.ok(near(o.ttm.cashAll - k.ttm.cashAll, 0.35 * A, 1));
  // Einheit: Werte in anderer Währung als USD werden nicht übernommen
  const h = structuredClone(fx("INTC").facts);
  h.facts["us-gaap"].MarketableSecuritiesNoncurrent = { units: { EUR: [entry(5e9)] } };
  const u = runWith("INTC", { facts: h });
  assert.ok(!Engine.isNum(u.ttm.ltSec));
  assert.ok(near(u.ttm.cashAll, k.ttm.cashAll, 1));
});

const CAPEX_TAGS = ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsForCapitalImprovements",
  "PaymentsToAcquireOtherPropertyPlantAndEquipment", "PaymentsToAcquirePropertyPlantAndEquipmentAndIntangibleAssets"];

test("Capex unbekannt (INTU, KO): kein freier Cashflow, kein FCF-Modell, Konfidenz sinkt, Hinweis sichtbar", () => {
  const RANK = { niedrig: 0, mittel: 1, hoch: 2 };
  for (const t of ["INTU", "KO"]) {
    const conf0 = run(t).confidence;
    const f = structuredClone(fx(t).facts);
    for (const k of CAPEX_TAGS) delete f.facts["us-gaap"][k];
    const r = runWith(t, { facts: f });
    assert.equal(r.ttm.capexStatus, "unknown");
    assert.ok(r.years.every((y) => y.capexStatus === "unknown"));
    assert.ok(!Engine.isNum(r.ttm.fcf) && !Engine.isNum(r.ttm.fcfAdj) && !Engine.isNum(r.ttm.fcff), "Capex wird nicht als 0 angenommen");
    assert.ok(!r.val.methods.some((m) => ["dcf", "dcfRev", "fcfy"].includes(m.key)), "keine FCF-basierte Methode");
    assert.equal(r.val.intrinsic, null, "kein (höherer) innerer Wert ohne Capex");
    assert.match(r.val.assumptions.dcfInvalid, /Capex/);
    assert.ok(r.dataIssues.some((s) => s.startsWith("Capex im TTM nicht gefunden")));
    assert.notEqual(r.confidence, "hoch");
    // nicht höher als mit Capex (der Abzug für widersprüchliche Methoden entfällt ohne DCF, der Capex-Abzug kommt hinzu)
    assert.ok(RANK[r.confidence] <= RANK[conf0], `${t}: Konfidenz steigt nicht (${conf0} -> ${r.confidence})`);
    const fy = r.metrics.valuation.find((m) => m.label === "FCF-Rendite (nach SBC)");
    assert.ok(!Engine.isNum(fy.value));
    assert.equal(fy.sub, "Capex unbekannt");
  }
});

test("Capex: gemeldete 0 bleibt ‚gemeldet‘ und wird weder geschätzt noch angemahnt", () => {
  const f = structuredClone(fx("KO").facts);
  const g = f.facts["us-gaap"];
  for (const k of CAPEX_TAGS) if (g[k]) for (const arr of Object.values(g[k].units)) for (const e of arr) e.val = 0;
  const r = runWith("KO", { facts: f });
  assert.equal(r.ttm.capexStatus, "reported");
  assert.equal(r.ttm.capex, 0);
  assert.ok(near(r.ttm.fcf, r.ttm.ocf, 1e-6));
  assert.ok(!r.dataIssues.some((s) => /Capex/.test(s)));
});

test("Nicht mehr gemeldete Wertpapiere: Basisfall ohne sie, letzter Wert nur als Alternativszenario", () => {
  const f = structuredClone(fx("NVDA").facts);
  const g = f.facts["us-gaap"];
  // synthetisch: Wertpapier-Tag endet vor dem letzten Bilanzstichtag (Wechsel auf firmeneigenen Tag)
  g.AvailableForSaleSecuritiesDebtSecurities.units.USD = g.AvailableForSaleSecuritiesDebtSecurities.units.USD.filter((x) => x.end <= "2025-10-26");
  const r = runWith("NVDA", { facts: f });
  assert.ok(r.ttm.stInvStale, "erkannt");
  const alt = r.val.assumptions.secAlt;
  assert.ok(alt && alt.lastVal > 0 && near(alt.perShare, alt.lastVal / r.shares, 1e-9));
  // Basisfall: Cash ohne Wertpapiere; das Alternativszenario verändert die Spanne nicht
  assert.ok(near(r.ttm.cashAll, r.ttm.cash, 1));
  assert.ok(r.val.intrinsic.low <= r.val.intrinsic.mid && r.val.intrinsic.mid <= r.val.intrinsic.high);
  const ev = r.metrics.valuation.find((m) => m.label === "EV/EBIT");
  assert.equal(ev.sub, "eingeschränkt");
  assert.ok(r.dataIssues.some((s) => s.includes("Wertpapier")));
});

// ======================================================================= Fehlende Daten, Urteil
test("Fehlende Daten: ohne Kurs, ohne Benchmark, ohne Damodaran kein Absturz und kein NaN-Urteil", () => {
  const f = fx("KO");
  const p = Engine.parseYahoo(f.yahoo);
  const noBench = Engine.analyze({ ticker: "KO", facts: f.facts, submissions: f.submissions, prices: p, bench: null, rf, damo: null, settings: {} });
  assert.ok(noBench.val.verdict && typeof noBench.val.verdict.label === "string");
  assert.ok(["default", "regression"].includes(noBench.val.assumptions.betaKind));
  const noPrice = Engine.analyze({ ticker: "KO", facts: f.facts, submissions: f.submissions, prices: null, bench, rf, damo, settings: {} });
  assert.ok(noPrice.val);
  const noRf = Engine.analyze({ ticker: "KO", facts: f.facts, submissions: f.submissions, prices: p, bench, rf: NaN, damo, settings: {} });
  assert.ok(isFinite(noRf.val.assumptions.r));
});

test("Strukturbruch (NVDA): hist. Multiples eingeschränkt vergleichbar, kein ‚Widersprüchlich‘", () => {
  const v = run("NVDA").val;
  assert.ok(v.relLimit && v.relLimit.reasons.length >= 1);
  assert.notEqual(v.verdict.label, "Widersprüchlich");
  assert.equal(v.verdict.conflict, false);
  // auch bei gegensätzlichem Ergebnis (hohe ERP -> innerer Wert teuer) entscheidet der innere Wert
  const hi = runWith("NVDA", { settings: { erp: 0.08 } }).val;
  assert.equal(hi.verdict.conflict, false);
  assert.equal(hi.verdict.basis, "intrinsic");
});

test("Widersprüchlich nur ohne Strukturbruch (AAPL bei Kurs 150: DCF teuer, Multiples günstig)", () => {
  const v = runWith("AAPL", { price: 150, settings: { erp: 0.04 } }).val; // feste ERP: unabhängig vom monatlichen Snapshot
  assert.equal(v.relLimit, null);
  assert.ok(v.verdict.opposite);
  assert.equal(v.verdict.label, "Widersprüchlich");
});

test("MCD: in Mio. gemeldete Aktienanzahl (708.3 ‚shares‘) wird erkannt und skaliert", () => {
  const r = run("MCD"), a = r.val.assumptions;
  // Deckblattzahl; Optionen und RSUs gehen als Anspruch ein (Detailmodus, Audit F4), nicht als TSM-Zusatzaktien (1,7 Mio.)
  assert.ok(near(r.sharesBasic, 705.8e6, 1e6), `Aktien ${r.sharesBasic}`);
  assert.equal(r.shareBasis.kind, "detailed");
  assert.ok(near(r.shares, 705.8e6, 1e6), `Aktienbasis ${r.shares}`);
  assert.ok(r.ttm.shareClaim > 0.5e9 && r.ttm.shareClaim < 0.8e9, `Anspruch ${r.ttm.shareClaim}`);
  assert.ok(near(r.ttm.sharesDil, 708.3e6, 1e5));
  assert.ok(near(r.ttm.eps, 12.7, 0.1), `EPS ${r.ttm.eps}`);
  for (const y of r.years) assert.ok(y.sharesDil > 6e8 && y.sharesDil < 1.1e9, `${y.end}: ${y.sharesDil}`);
  assert.ok(a.beta > 0.5 && a.beta < 2, `Beta ${a.beta}`);
  assert.ok(r.val.intrinsic.mid > 150 && r.val.intrinsic.mid < 300, `innerer Wert ${r.val.intrinsic.mid}`);
  assert.ok(r.val.relative.mid > 200 && r.val.relative.mid < 450, `Multiples ${r.val.relative.mid}`);
  assert.equal(r.blockers.length, 0);
  assert.ok(r.dataIssues.some((s) => /Mio\./.test(s) && /korrigiert/.test(s)));
  // ohne Fehler gemeldete Zahlen bleiben unberührt, Hinweis nur bei Korrektur im genutzten Zeitraum
  for (const t of ["KO", "AAPL", "NVDA"]) assert.ok(!run(t).dataIssues.some((s) => /korrigiert/.test(s)), t);
});

test("Skalierungsreparatur: synthetische Fakten mit ‚in Tsd.‘ gemeldeten Aktien, kein Fehlalarm als Split", () => {
  const f = fx("KO");
  const facts = JSON.parse(JSON.stringify(f.facts));
  const ents = facts.facts["us-gaap"].WeightedAverageNumberOfDilutedSharesOutstanding.units.shares;
  const lastEnd = ents.reduce((m, e) => (e.end > m ? e.end : m), "");
  for (const e of ents) if (e.end >= lastEnd.slice(0, 4) - 2 + lastEnd.slice(4)) e.val /= 1000;
  const r = runWith("KO", { facts }), ref = run("KO");
  assert.ok(near(r.ttm.sharesDil, ref.ttm.sharesDil, 1), `${r.ttm.sharesDil} vs ${ref.ttm.sharesDil}`);
  assert.ok(near(r.shares, ref.shares, 1));
  assert.ok(near(r.val.intrinsic.mid, ref.val.intrinsic.mid, 1e-6));
  assert.ok(r.dataIssues.some((s) => /korrigiert/.test(s)));
});

test("Schutzgeländer: unplausibel kleine Marktkapitalisierung blockiert das Urteil", () => {
  const f = fx("KO");
  const facts = JSON.parse(JSON.stringify(f.facts));
  // Aktienzahl ohne Referenz (kein dei, kein EPS) künstlich auf 1/10⁶ setzen
  delete facts.facts.dei;
  for (const t of ["EarningsPerShareDiluted", "EarningsPerShareBasic", "EarningsPerShareBasicAndDiluted"]) delete facts.facts["us-gaap"][t];
  for (const t of ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic", "CommonStockSharesOutstanding"]) {
    const u = facts.facts["us-gaap"][t]; if (u) for (const e of u.units.shares) e.val /= 1e6;
  }
  const r = runWith("KO", { facts });
  assert.ok(r.blockers.some((s) => /unplausibel/.test(s)), r.blockers.join(" "));
  assert.ok(r.val.verdict.unreliable);
  assert.equal(r.confidence, "niedrig");
});

test("Alle 15 Testunternehmen: Analyse läuft, Urteil vorhanden, nicht bewertbare Fälle klar benannt", () => {
  for (const t of ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"]) {
    const r = run(t), v = r.val;
    assert.ok(v.verdict && v.verdict.label, t);
    if (r.blockers.length) { assert.ok(v.verdict.unreliable, t); assert.equal(r.confidence, "niedrig", t); continue; }
    assert.ok(v.intrinsic || v.relative, t);
    for (const m of v.methods) assert.ok(isFinite(m.low) && isFinite(m.mid) && isFinite(m.high), `${t} ${m.key}`);
    if (isFinite(v.assumptions.tvShare)) assert.ok(Number.isFinite(v.assumptions.tvShare), t);
    assert.ok(r.industry, `${t}: Branche zugeordnet`);
  }
});

test("Hauptansicht: wichtigster Vorbehalt nach fester Rangfolge", () => {
  const RANK = ["blocker", "noTV", "data", "tight", "conflict", "break", "tvShare", "debtApprox"];
  const all = ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"];
  for (const t of all) {
    const cv = run(t).caveats;
    const ranks = cv.map((c) => RANK.indexOf(c.kind));
    assert.ok(ranks.every((x) => x >= 0), t);
    for (let i = 1; i < ranks.length; i++) assert.ok(ranks[i - 1] <= ranks[i], `${t}: Reihenfolge ${cv.map((c) => c.kind)}`);
    for (const c of cv) assert.ok(c.label && c.text, t);
  }
  // Blocker verdrängen alle anderen Vorbehalte
  for (const t of ["F", "HLNE", "BRK-B"]) assert.deepEqual(run(t).caveats.map((c) => c.kind), ["blocker"], t);
  assert.equal(run("F").caveats[0].text, run("F").blockers.join(" "));
  // Datenlücke (PLTR: Schulden unbekannt). Seit Audit 2C (M9b) entfällt dort das EV-Multiple und mit ihm der Strukturbruch-Hinweis
  assert.deepEqual(run("PLTR").caveats.map((c) => c.kind), ["data"]);
  assert.match(run("PLTR").caveats[0].text, /Finanzschulden/);
  assert.equal(run("MCD").caveats[0].kind, "conflict");
  assert.equal(run("NVDA").caveats[0].kind, "break");
  assert.deepEqual(run("JPM").caveats, []);
  // Endwertanteil > 80 % nur mit innerem Wert
  for (const t of all) {
    const r = run(t), a = r.val.assumptions;
    assert.equal(r.caveats.some((c) => c.kind === "tvShare"), !r.blockers.length && a.tvShare > 0.8 && !!r.val.intrinsic, t);
  }
});

test("Werttreiber-Endwert: kein Risiko „Endwert ohne Reinvestition“ mehr", () => {
  for (const t of ["INTU", "TDG", "KO", "AAPL", "NVDA"]) {
    const r = run(t);
    if (r.val.assumptions.tv && r.val.assumptions.tv.mode === "valueDriver")
      assert.ok(!r.rc.risks.some((x) => x.title === "Endwert ohne Reinvestition"), t);
  }
});
