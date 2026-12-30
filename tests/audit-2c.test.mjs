// Tests zu Audit 2C – Nachkorrekturen zu 2B (Reverse-DCF/-WACC), Sektormodelle (M3 REIT, M4 Banken), Zykliker-Multiples (M5),
// Konfidenz nach Wesentlichkeit (M7), Leasing (M9), Schuldenstatus (M9b) und Steuersatz im WACC (M10).
// Allgemeine Regeln werden synthetisch geprüft, die Fixtures zeigen, dass alle Firmen ihnen folgen.
// Ausführen: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const appJs = html.match(/<script id="app">([\s\S]*?)<\/script>/)[1];
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const fx = (n) => JSON.parse(fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const bench = E.parseYahoo(fx("SPY"));
const rf = E.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const TICKERS = ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"];
// o.gaap(g, f): Fixture im Speicher verändern (synthetischer Fall); o.price: anderer Kurs
const analyze = (t, o = {}) => {
  const f = fx(t);
  if (o.gaap) o.gaap(f.facts.facts["us-gaap"], f);
  const prices = E.parseYahoo(f.yahoo);
  if (o.price) prices.price = o.price;
  return E.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices, bench, rf, damo: o.damo === undefined ? damo : o.damo, settings: o.settings || {} });
};
const R = Object.fromEntries(TICKERS.map((t) => [t, analyze(t)]));
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg || ""} ${a} statt ${b}`);
const inst = (end, val) => ({ units: { USD: [{ end, val, fy: 2026, fp: "Q3", form: "10-Q", filed: "2026-10-25" }] } });

// ======================================================================= Nachkorrektur 2B – Reverse-DCF und Reverse-WACC
const growthFirms = TICKERS.filter((t) => R[t].val.implied && R[t].val.implied.what);

test("Nachkorrektur 2B: CAGR, Startwert, Cashflow in Jahr 10 und Multiplikator passen zusammen (alle Firmen mit Reverse-Rechnung)", () => {
  for (const t of ["KO", "AAPL", "MCD", "XOM", "INTC"]) assert.ok(growthFirms.includes(t), t);
  for (const t of growthFirms) {
    const im = R[t].val.implied;
    if (im.cf0 > 0 && im.cfEnd > 0) {
      close(im.cf0 * (1 + im.cfCagr) ** 10, im.cfEnd, 1e-9, t + " Cashflow-CAGR");
      close(im.cfMult, im.cfEnd / im.cf0, 1e-12, t + " Multiplikator");
    } else assert.ok(Number.isNaN(im.cfCagr) && im.cfCagrNote, t);
    // angezeigte Größe, Endwert, Multiplikator und Vergleichswert haben dieselbe Bezugsgröße
    close(im.base0 * (1 + im.cagr) ** 10, im.endVal, 1e-9, t + " angezeigte CAGR");
    close(im.mult, im.endVal / im.base0, 1e-9, t);
    if (im.kind === "rev") { assert.equal(im.what, "Umsatz"); assert.equal(im.cagr, im.revCagr); }
    else { assert.notEqual(im.what, "Umsatz", t); assert.equal(im.cagr, im.cfCagr, t); assert.equal(im.base0, im.cf0, t); }
  }
});

test("Nachkorrektur 2B: Niveau-Typen trennen Umsatzwachstum (Modelltreiber) und Cashflow-Wachstum; Referenz auf derselben Größe", () => {
  for (const t of ["KO", "AAPL", "MCD", "XOM", "INTC"]) {
    const v = R[t].val, im = v.implied, a = v.assumptions, p = { ...a.path, gT: a.gT };
    assert.equal(im.kind, "cf", t); assert.equal(im.driver, "Umsatz", t);
    // unabhängig nachgerechnet: derselbe NOPAT-Pfad mit dem eingepreisten bzw. dem Startwachstum des Basisszenarios
    const run = E.dcfNopat({ ...p, g0: im.g0 }, a.disc), ref = E.dcfNopat({ ...p, g0: a.gBase }, a.disc);
    close(im.cfEnd, run.cfEnd, 1e-9, t); close(im.revCagr, run.cagr, 1e-9, t);
    close(im.cfCagr, (run.cfEnd / a.cfNorm) ** 0.1 - 1, 1e-9, t);
    close(im.ref, (ref.cfEnd / a.cfNorm) ** 0.1 - 1, 1e-9, t);
    close(im.refRev, ref.cagr, 1e-9, t);
    assert.ok(Math.abs(im.revCagr - im.cfCagr) > 0.002, `${t}: beide Raten sind verschieden`);
  }
});

test("Nachkorrektur 2B: nicht positive Cashflows ergeben keine Wachstumsrate (synthetisch)", () => {
  close(E.amtCagr(100, 200), 2 ** 0.1 - 1, 1e-12);
  for (const [a, b] of [[0, 5], [-3, 5], [5, 0], [5, -3], [-5, -3], [NaN, 5]]) assert.ok(Number.isNaN(E.amtCagr(a, b)), `${a} → ${b}`);
  // Wachstumsfirma mit negativem Start-Cashflow (Capex × 60): Umsatz-CAGR bleibt, Cashflow-CAGR und -Multiplikator entfallen mit Begründung
  const r = analyze("INTU", { gaap: (g) => { for (const e of g.PaymentsToAcquirePropertyPlantAndEquipment.units.USD) e.val *= 60; } });
  const im = r.val.implied;
  assert.ok(im.cf0 < 0 && im.cfEnd > 0);
  assert.ok(Number.isNaN(im.cfCagr) && Number.isNaN(im.cfMult));
  assert.match(im.cfCagrNote, /Start-Cashflow ist nicht positiv/);
  assert.ok(E.isNum(im.cagr) && im.what === "Umsatz");
});

test("Nachkorrektur 2B: Anzeige, Risiken und Bericht benennen die Größe; Reverse-WACC nennt die mitlaufende Reinvestition", () => {
  for (const s of ["Startwachstum</b>", "Umsatzwachstum über 10 Jahre", "imp.cfCagrNote", "esc(imp.what)"]) assert.ok(appJs.includes(s), s);
  assert.ok(!appJs.includes("unverändertem operativem Basisszenario"));
  assert.ok(appJs.includes("unveränderten Umsatz- und Margenannahmen"));
  assert.match(appJs, /langfristige Reinvestition bleibt dabei nicht fest/);
  for (const t of ["KO", "AAPL"]) {
    const x = [...R[t].rc.risks, ...R[t].rc.chances].find((y) => /Erwartungen eingepreist/.test(y.title));
    assert.ok(x && x.text.includes("Cashflowwachstum") && x.text.includes("Startwachstum des Umsatzes"), t);
  }
  const out = spawnSync(process.execPath, [path.join(root, "tools", "report.mjs"), "--implied"], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const p2 = (x) => (x * 100).toFixed(2) + " %";
  const row = out.stdout.split("\n").filter((l) => l.startsWith("| KO |"))[1], im = R.KO.val.implied;
  for (const s of [p2(im.revCagr), p2(im.cfCagr), p2(im.ref), im.cfMult.toFixed(2) + "×"]) assert.ok(row.includes(s), `${s} in ${row}`);
});

test("Nachkorrektur 2B: Reverse-WACC – Umsatz, Marge und Steuersatz bleiben, die langfristige Reinvestition folgt dem Satz (g/RONIC)", () => {
  const a = R.KO.val.assumptions, p = { ...a.path, gT: a.gT, g0: a.gBase };
  const x = E.dcfNopat(p, 0.05), y = E.dcfNopat(p, 0.09);
  for (let i = 0; i < 10; i++) for (const k of ["rev", "om", "tax", "nopat"]) assert.equal(x.path[i][k], y.path[i][k], k);
  for (let i = 0; i < 5; i++) assert.equal(x.path[i].reinv, y.path[i].reinv);
  close(x.path[9].rr, 0.025 / 0.05, 1e-9); close(y.path[9].rr, 0.025 / 0.09, 1e-9);
});
