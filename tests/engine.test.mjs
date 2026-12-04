// Tests der Rechen-Engine aus public/index.html
// Ausführen: node --test tests/
// Fixtures: echte SEC-Companyfacts (auf genutzte Tags gekürzt) + Yahoo-Monatskurse, Stand Dez. 2026.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, "..", "public", "index.html"), "utf8");
const code = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const Engine = new Function(code + "; return Engine;")();

const fx = (n) => JSON.parse(fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const bench = Engine.parseYahoo(JSON.parse(fs.readFileSync(path.join(here, "fixtures", "SPY.json"), "utf8")));
const rf = Engine.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const cache = {};
function run(t) {
  if (!cache[t]) {
    const f = fx(t);
    cache[t] = Engine.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices: Engine.parseYahoo(f.yahoo), bench, rf });
  }
  return cache[t];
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

test("Ford: fehlender Schulden-Tag wird konservativ genähert und markiert", () => {
  const r = run("F");
  assert.equal(r.ttm.debtProxy, true);
  assert.ok(r.ttm.debt > 50e9);
  assert.ok(r.dataIssues.some((s) => s.includes("Näherung")));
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

test("Innerer Wert und relative Bewertung werden getrennt ausgewiesen", () => {
  for (const t of ["AAPL", "NVDA", "XOM", "JPM", "O", "KO"]) {
    const v = run(t).val;
    assert.ok(v.intrinsic && v.relative, t);
    for (const g of [v.intrinsic, v.relative]) assert.ok(g.low <= g.mid && g.mid <= g.high, t);
    for (const m of v.methods) assert.ok(["intrinsic", "relative"].includes(m.kind), `${t} ${m.key}`);
    assert.equal(v.verdict.basis, "intrinsic", t);
  }
  // Ford: DCF wegen geschätzter Schulden ≤ 0 -> nur relative Bewertung, Grund wird mitgeliefert
  const f = run("F").val;
  assert.equal(f.intrinsic, null);
  assert.equal(f.verdict.basis, "relative");
  assert.ok(f.assumptions.dcfDropped <= 0);
});

test("NVDA: DCF und hist. Multiples widersprechen sich -> kein eindeutiges Urteil", () => {
  const r = run("NVDA"), v = r.val;
  assert.ok(r.price > v.intrinsic.high && r.price < v.relative.low);
  assert.equal(v.verdict.label, "Widersprüchlich");
  assert.equal(v.verdict.conflict, true);
  assert.ok(r.rc.risks.some((x) => x.title === "Bewertungsmethoden widersprechen sich"));
});

test("Reverse-DCF: Vergleich mit dem eigenen Basisszenario, nicht mit Vergangenheitswachstum", () => {
  const v = run("NVDA").val, imp = v.implied;
  assert.equal(imp.refType, "model");
  assert.ok(imp.g0 > v.assumptions.gBase, "eingepreistes Startwachstum über dem Basisszenario");
  assert.ok(near(imp.ref, Engine.dcfFcf(1, v.assumptions.gBase, 0.025, 0.1).cagr, 1e-12));
  assert.ok(imp.cagr < imp.g0 && imp.cagr > 0.025, "CAGR eines abklingenden Pfads");
  assert.ok(near(imp.endVal, run("NVDA").ttm.revenue * imp.mult, 1));
  assert.equal(imp.bigCo, true);
  const rc = run("NVDA").rc;
  assert.ok(!rc.chances.some((x) => x.title === "Niedrige Erwartungen eingepreist"));
  assert.ok(rc.risks.some((x) => x.title === "Hohe Erwartungen eingepreist"));
  // Konsistenz: Kurs über dem DCF-Basiswert <=> eingepreistes Wachstum über dem Basisszenario
  for (const t of ["AAPL", "KO", "XOM"]) {
    const w = run(t).val;
    assert.equal(run(t).price > w.intrinsic.mid, w.implied.g0 > w.assumptions.gBase, t);
  }
});

test("DCF diskontiert FCFF mit WACC; Diskontsatz-Kappe wird ausgewiesen", () => {
  const ko = run("KO"), a = ko.val.assumptions;
  assert.ok(a.wacc && a.wacc.wD > 0 && a.wacc.value < a.re, "WACC unter Eigenkapitalkosten bei Fremdkapital");
  assert.ok(ko.ttm.fcff > ko.ttm.fcfAdj, "FCFF = FCF + Zinsen nach Steuern");
  const nv = run("NVDA").val.assumptions;
  assert.ok(nv.reCapm > nv.rMax && nv.rCapped && nv.re === nv.rMax);
  // Finanzwerte/REITs: Eigenkapitalebene, kein WACC
  assert.equal(run("JPM").val.assumptions.wacc, null);
  assert.equal(run("O").val.assumptions.wacc, null);
  // Sensitivität: höherer Diskontsatz -> niedrigerer Wert, Bulle > Basis > Bär
  const s = run("KO").val.sens;
  assert.equal(s.rows.length, 3);
  for (let i = 1; i < 3; i++) assert.ok(s.rows[i].vals[1] < s.rows[i - 1].vals[1]);
  for (const row of s.rows) assert.ok(row.vals[0] < row.vals[1] && row.vals[1] < row.vals[2]);
  assert.ok(near(s.rows[1].vals[1], run("KO").val.intrinsic.mid, 1e-9));
});

test("Datenqualität: fehlende Wertpapiere und geschätzte Capex-Jahre werden benannt", () => {
  const r = run("NVDA");
  assert.ok(r.ttm.stInvStale && r.ttm.stInvStale.since === "2025-10-26");
  assert.ok(r.dataIssues.some((s) => s.startsWith("Wertpapiere seit 2025-10-26")));
  assert.ok(r.dataIssues.some((s) => s.includes("GJ 2016–2021") && s.includes("TTM und übrige Jahre gemeldet")));
  const nd = r.metrics.quality.find((m) => m.label === "Nettoverschuldung/EBITDA");
  assert.equal(nd.light, "n");
  assert.equal(run("AAPL").ttm.stInvStale, undefined);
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
