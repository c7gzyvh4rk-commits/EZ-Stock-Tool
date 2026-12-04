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
