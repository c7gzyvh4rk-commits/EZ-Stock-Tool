// Tests zu Audit 2B – DCF-Methodik und Endwert (Befunde M1, M2, M6, M8).
// M1: Grenzsteuersatz im Endwert, Übergang vom effektiven Satz in den Jahren 6–10.
// M2: Expliziter Cashflow = NOPAT − Reinvestition, Reinvestitionsquote läuft auf g/RONIC, kein Sprung zum Endwert.
// M6: Symmetrische Margen-Normalisierung mit einstellbarem Anteil λ.
// M8: Bewertungsstichtag (TTM-Ende) und Abzinsungskonvention ausgewiesen; Wert unabhängig vom Kursdatum.
// Allgemeine Regeln werden synthetisch geprüft, die Fixtures zeigen, dass alle DCF-Firmen ihnen folgen.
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
const analyze = (t, o = {}) => {
  const f = fx(t), prices = E.parseYahoo(f.yahoo);
  if (o.priceTime) prices.priceTime = o.priceTime;
  return E.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices, bench, rf, damo: o.damo === undefined ? damo : o.damo, settings: o.settings || {} });
};
const R = Object.fromEntries(TICKERS.map((t) => [t, analyze(t)]));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const dcfMethod = (v) => v.methods.find((m) => m.key === "dcf" || m.key === "dcfRev");
const pathFirms = TICKERS.filter((t) => { const a = R[t].val.assumptions; return a.path && !a.dcfInvalid && dcfMethod(R[t].val); });
const afterTax = (m, tx) => (m > 0 ? m * (1 - tx) : m);
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

// synthetischer Pfad (Werte frei gewählt, keine Firmendaten)
const SYN = { rev0: 1000, om0: 0.28, omT: 0.24, ramp: 5, tax0: 0.12, taxT: 0.25, rm0: 0.246 - 0.33, gT: 0.025 };
const SYN_DISC = 0.09;

test("Abdeckung: alle DCF-Firmen mit operativer Marge rechnen über den NOPAT-Pfad", () => {
  // Niveau-Typen (Qualität, Wert, Zykliker) und Margen-Typen (Wachstum, zyklisches Wachstum)
  // Audit 2D (C1): F entfällt. Schulden sind nur teilweise bekannt und die Nettokreditaufnahme ist wesentlich (80 % des Cashflows nach
  // Zinsen), ohne sie ist dieser Cashflow kein FCFE -> kein innerer Wert
  assert.deepEqual(pathFirms.sort(), ["AAPL", "DECK", "INTC", "INTU", "KO", "MCD", "NVDA", "PLTR", "TDG", "XOM"]);
  for (const t of pathFirms) assert.equal(R[t].val.assumptions.tv.mode, "valueDriver", t);
});

// ======================================================================= M1 – Grenzsteuersatz im Endwert
test("M1: Grenzsteuersatz stammt aus Damodarans betas.xls (25 %, Stand 2026-01-05) und ist als Quelle ausgewiesen", () => {
  assert.equal(damo.betas.marginalTax, 0.25);
  for (const t of pathFirms) {
    const a = R[t].val.assumptions;
    assert.equal(a.tM, damo.betas.marginalTax, t);
    assert.deepEqual(a.tMSrc, { kind: "damodaran", asOf: "2026-01-05" }, t);
    assert.equal(a.tv.taxT, a.tM, t);
    assert.deepEqual(a.tv.taxSrc, a.tMSrc, t);
    assert.equal(a.path.taxT, a.tM, t);
  }
});

test("M1: ohne Damodaran-Grenzsteuersatz greift der ausgewiesene Rückfall 25 %; ein anderer Damodaran-Wert wird übernommen", () => {
  const noTax = { ...damo, betas: { ...damo.betas, marginalTax: null } };
  const a = analyze("KO", { damo: noTax }).val.assumptions;
  assert.equal(a.tM, 0.25);
  assert.deepEqual(a.tMSrc, { kind: "fallback", asOf: null });
  assert.equal(a.path.taxT, 0.25);
  // ganz ohne Damodaran-Daten ebenso
  const a0 = analyze("KO", { damo: null }).val.assumptions;
  assert.equal(a0.tM, 0.25);
  assert.equal(a0.tMSrc.kind, "fallback");
  // kein fest verdrahteter Satz: ein anderer Wert in den Daten wirkt bis in den Endwert
  const t30 = { ...damo, betas: { ...damo.betas, marginalTax: 0.3 } };
  const a30 = analyze("KO", { damo: t30 }).val.assumptions;
  assert.equal(a30.tM, 0.3);
  assert.equal(a30.path.taxT, 0.3);
  assert.ok(near(a30.tv.margin, a30.path.omT * 0.7, 1e-12));
});

test("M1: Steuersatz im Pfad – effektiver TTM-Satz in den Jahren 1–5, linear auf den Grenzsteuersatz in den Jahren 6–10", () => {
  for (const t of pathFirms) {
    const a = R[t].val.assumptions, P = a.path, ys = P.years;
    assert.equal(ys.length, 10, t);
    assert.ok(near(P.tax0, R[t].ttm.taxRate, 1e-12), `${t}: tax0 ${P.tax0} vs TTM ${R[t].ttm.taxRate}`);
    for (const y of ys) {
      const exp = y.t <= 5 ? P.tax0 : P.tax0 + (a.tM - P.tax0) * (y.t - 5) / 5;
      assert.ok(near(y.tax, exp, 1e-12), `${t} Jahr ${y.t}: ${y.tax} vs ${exp}`);
    }
    assert.ok(near(ys[9].tax, a.tM, 1e-12), t);
  }
});

test("M1: Endwert-Marge = Zielmarge × (1 − Grenzsteuersatz), unabhängig vom effektiven TTM-Satz", () => {
  for (const t of pathFirms) {
    const a = R[t].val.assumptions;
    assert.ok(near(a.tv.margin, afterTax(a.path.omT, a.tM), 1e-12), t);
    assert.ok(near(a.tv.margin, a.path.nmT, 1e-12), t);
  }
  // synthetisch: zwei sehr verschiedene effektive Sätze -> gleicher Endwert, nur die Jahre 1–9 unterscheiden sich
  const lo = E.dcfNopat({ ...SYN, tax0: 0.02, g0: 0.12 }, SYN_DISC), hi = E.dcfNopat({ ...SYN, tax0: 0.33, g0: 0.12 }, SYN_DISC);
  assert.ok(near(lo.nopatNext, hi.nopatNext, 1e-9));
  assert.ok(near(lo.pvTV, hi.pvTV, 1e-9));
  assert.ok(near(lo.path[9].nopat, hi.path[9].nopat, 1e-9));
  assert.ok(lo.path[0].nopat > hi.path[0].nopat);
  // Die Eingabe tax0 = taxT reproduziert einen konstanten Satz
  const flat = E.dcfNopat({ ...SYN, tax0: 0.25, g0: 0.12 }, SYN_DISC);
  assert.ok(flat.path.every((y) => near(y.tax, 0.25, 1e-15)));
});

test("M1: Marge auf Eigenkapitalebene = (Vorsteuer − Zinserträge − at-equity-Ergebnis im Vorsteuer-Tag) / Umsatz (synthetisch)", () => {
  // Zinsertrag 20 auf Cash 1000 (2 %, plausibel); at-equity-Buchwert 500 mit bekannten Ausschüttungen -> wird addiert
  const base = { revenue: 1000, pretax: 200, intInc: 20, cash: 1000, taxRate: 0.21, netIncome: 160, eqMethod: 500, eqDist: 25, eqMethodInc: 30 };
  const d = (o) => { const r = { ...base, ...o }; E.derive(r, null); return r; };
  const tagIncl = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
  const tagExcl = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments";
  const r1 = d({ src: { pretax: { tag: tagIncl } } });
  assert.equal(r1.intIncStatus, "ok");
  assert.equal(r1.eqMethodAdd, true);
  assert.ok(near(r1.pretaxMarginTv, (200 - 20 - 30) / 1000, 1e-12));
  // Vorsteuer-Tag ohne at-equity-Ergebnis: nichts doppelt abziehen
  assert.ok(near(d({ src: { pretax: { tag: tagExcl } } }).pretaxMarginTv, 0.18, 1e-12));
  // Buchwert nicht addiert (Ausschüttungen unbekannt): at-equity-Ergebnis bleibt in der Marge
  assert.ok(near(d({ eqDist: NaN, src: { pretax: { tag: tagIncl } } }).pretaxMarginTv, 0.18, 1e-12));
  // Zinserträge nur abziehen, wenn sie belegt und plausibel sind (Rendite ≤ 10 % auf den Bestand)
  assert.ok(near(d({ eqMethod: 0, intInc: NaN }).pretaxMarginTv, 0.2, 1e-12));
  assert.ok(near(d({ eqMethod: 0, intInc: 150 }).pretaxMarginTv, 0.2, 1e-12));
});

test("M1: Firmen auf Eigenkapitalebene (PLTR, DECK) rechnen mit der Vorsteuer-Marge, der Steuersatz kommt erst im Pfad", () => {
  const eq = pathFirms.filter((t) => !R[t].val.assumptions.useFcff);
  // DECK kam mit Audit 2C (M9b) dazu: Schulden sind nicht gemeldet, „nicht gefunden“ gilt nicht mehr als 0
  // F entfällt seit Audit 2D (kein innerer Wert, siehe „Abdeckung“)
  assert.deepEqual(eq.sort(), ["DECK", "PLTR"]);
  const P = R.PLTR.val.assumptions.path, tt = R.PLTR.ttm;
  assert.equal(P.omLabel, "Vorsteuer-Marge");
  assert.ok(near(P.om0, tt.pretaxMarginTv, 1e-12));
  // TTM-Steuersatz 1,4 % wirkt nur in den Jahren 1–5; Jahr 10 und Endwert mit 25 %
  assert.ok(P.tax0 < 0.02, P.tax0);
  assert.ok(near(P.years[9].nm, P.omT * (1 - 0.25), 1e-12));
});

// ======================================================================= M2 – Cashflow = NOPAT − Reinvestition, kein Sprung
test("M2: Pfad je Jahr – NOPAT = Umsatz × Marge × (1 − Steuer), Cashflow = NOPAT − Reinvestition (alle Pfad-Firmen)", () => {
  for (const t of pathFirms) {
    const b = R[t].val.assumptions.dcfBase;
    b.path.forEach((y, i) => {
      assert.ok(near(y.nopat, y.rev * afterTax(y.om, y.tax), 1e-9 * Math.abs(y.rev)), `${t} Jahr ${y.t} NOPAT`);
      assert.ok(near(y.cf, y.nopat - y.reinv, 1e-9 * Math.abs(y.rev)), `${t} Jahr ${y.t} CF`);
      assert.ok(near(b.flows[i], y.cf, 1e-9 * Math.abs(y.rev)), `${t} Jahr ${y.t} Barwert-Fluss`);
    });
  }
});

test("M2: Reinvestitionsquote läuft bis Jahr 10 auf g/RONIC (RONIC = Kapitalkosten der Reifephase), Reinvestition je Umsatz-Dollar linear", () => {
  for (const t of pathFirms) {
    const a = R[t].val.assumptions, P = a.path, ys = P.years;
    const rrT = a.gT / a.rT;
    assert.ok(near(P.rrT, rrT, 1e-12), t);
    if (ys[9].nm > 0) assert.ok(near(ys[9].rr, rrT, 1e-9), `${t}: RR Jahr 10 ${ys[9].rr} vs ${rrT}`);
    for (const y of ys) {
      const exp = y.t <= 5 ? P.rm0 : P.rm0 + (P.rmT - P.rm0) * (y.t - 5) / 5;
      assert.ok(near(y.rm, exp, 1e-12), `${t} Jahr ${y.t}`);
    }
    // heutige Reinvestition aus heutigem Cashflow und heutiger NOPAT-Marge
    assert.ok(near(P.rm0, P.nm0 - P.cfm0, 1e-12), t);
  }
});

test("M2: Übergang Jahr 10 -> Endwert ohne Sprung, höchstens so groß wie die Änderung der Reinvestitionsquote im letzten Schritt", () => {
  for (const t of pathFirms) {
    const a = R[t].val.assumptions, P = a.path, b = a.dcfBase, last = P.years[9];
    // Endwert-Cashflow = NOPAT_11 × (1 − g/RONIC)
    assert.ok(near(b.nopatNext, last.rev * (1 + a.gT) * P.nmT, 1e-9 * last.rev), t);
    assert.ok(near(b.cfT, b.nopatNext * (1 - a.gT / a.rT), 1e-9 * last.rev), t);
    assert.ok(Math.abs(P.jumpTV) <= Math.abs(P.drrLast) + 1e-9, `${t}: Sprung ${P.jumpTV}, ΔRR ${P.drrLast}`);
    assert.ok(Math.abs(P.jumpTV) < 1e-9, `${t}: Sprung ${P.jumpTV}`);
  }
});

test("M2: kein Sprung auch in Szenarien, beim eingepreisten Wachstum und auf einem Raster synthetischer Pfade", () => {
  // alle Szenarien und das eingepreiste Wachstum einer Firma mit stark negativer Reinvestition heute (INTU)
  const a = R.INTU.val.assumptions, P = a.path;
  const gs = [a.scen.bear.g, a.scen.base.g, a.scen.bull.g, R.INTU.val.implied && R.INTU.val.implied.g0].filter(Number.isFinite);
  for (const g0 of gs) for (const mF of [0.9, 1, 1.1]) {
    const b = E.dcfNopat({ ...P, omT: P.omT * mF, g0 }, a.disc);
    const y = b.path[9];
    assert.ok(near(b.cfT, y.cf * (1 + a.gT), 1e-9 * y.rev), `g0 ${g0}, mF ${mF}`);
  }
  // Raster: Wachstum, Margen, Steuersätze, heutige Reinvestition (auch negativ), Diskontsatz
  let n = 0;
  for (const g0 of [-0.05, 0.03, 0.15, 0.4]) for (const om0 of [0.05, 0.3, 0.6]) for (const omT of [0.1, 0.4]) for (const tax0 of [0, 0.15, 0.35])
    for (const rm0 of [-0.2, 0, 0.1]) for (const d of [0.07, 0.12]) {
      const b = E.dcfNopat({ rev0: 500, om0, omT, ramp: 5, tax0, taxT: 0.25, rm0, gT: 0.025, g0 }, d);
      const y = b.path[9];
      assert.ok(near(y.rr, 0.025 / d, 1e-9), `rr ${y.rr}`);
      assert.ok(near(b.cfT, y.cf * 1.025, 1e-9 * y.rev), `Sprung bei g0 ${g0}, om0 ${om0}, omT ${omT}, tax0 ${tax0}, rm0 ${rm0}, d ${d}`);
      n++;
    }
  assert.equal(n, 432);
});

test("M2: Gegenprobe – der bisherige Umsatz × Cashflow-Marge-Pfad springt bei hoher Cashflow-Marge, der NOPAT-Pfad nicht (synthetisch)", () => {
  // Cashflow-Marge 33 % über der NOPAT-Marge 24,6 % (negative Reinvestition heute), 15 % Wachstum; Werte frei gewählt
  const d = SYN_DISC, gT = 0.025, nmT = SYN.omT * (1 - SYN.taxT);
  const old = E.dcfRevenue(SYN.rev0, 0.15, gT, 0.33, 0.33, d, 5, 10, { tv: { nopatM: nmT, ronic: "rT" } });
  const oldJump = old.cfT / (old.cfEnd * (1 + gT)) - 1;
  assert.ok(oldJump < -0.3, `bisheriger Sprung ${oldJump}`);
  const neu = E.dcfNopat({ ...SYN, g0: 0.15 }, d);
  assert.ok(near(neu.cfT / (neu.cfEnd * (1 + gT)) - 1, 0, 1e-12));
  // Jahre 1–5 unverändert auf dem heutigen Cashflow-Niveau (Marge × (1 − Steuer) − Reinvestition = 33 % bei om0 = omT)
  const flat = E.dcfNopat({ ...SYN, om0: 0.24, omT: 0.24, tax0: 0.25, rm0: 0.18 - 0.33, g0: 0.15 }, d);
  for (let t = 0; t < 5; t++) assert.ok(near(flat.path[t].cf / flat.path[t].rev, 0.33, 1e-12));
});

test("M2: Niveau-Typen – Jahre 1–5 entsprechen dem bisherigen Cashflow-Pfad (normalisierter Start-Cashflow × Wachstum)", () => {
  const lv = pathFirms.filter((t) => R[t].val.assumptions.path.kind === "level");
  assert.deepEqual(lv.sort(), ["AAPL", "INTC", "KO", "MCD", "XOM"]);
  for (const t of lv) {
    const a = R[t].val.assumptions, ys = a.path.years;
    let f = a.cfNorm;
    for (let i = 0; i < 5; i++) {
      f *= 1 + ys[i].g;
      assert.ok(near(ys[i].cf, f, 1e-9 * Math.abs(f)), `${t} Jahr ${i + 1}: ${ys[i].cf} vs ${f}`);
    }
  }
});

test("M2: Verluste ohne Steuergutschrift, Zielmarge nach Steuern unprofitabler Firmen erreicht (synthetisch)", () => {
  const mTu = 0.15, b = E.dcfNopat({ rev0: 100, om0: -0.3, omT: mTu / (1 - 0.25), ramp: 7, tax0: 0.21, taxT: 0.25, rm0: 0.05, gT: 0.025, g0: 0.4 }, 0.11);
  const loss = b.path.filter((y) => y.om <= 0);
  assert.ok(loss.length >= 1);
  for (const y of loss) { assert.ok(near(y.nm, y.om, 1e-15)); assert.ok(Number.isNaN(y.rr)); }
  assert.ok(near(b.nmT, mTu, 1e-12));
  assert.ok(near(b.cfT, b.cfEnd * 1.025, 1e-9 * b.revEnd));
});

test("M2: Reverse-DCF verwendet den Cashflow des NOPAT-Pfads (Endjahr und Multiplikator)", () => {
  for (const t of pathFirms) {
    const r = R[t], v = r.val, a = v.assumptions, P = a.path;
    if (!v.implied || v.implied.unsolved || !Number.isFinite(v.implied.g0)) continue;
    const run = E.dcfNopat({ ...P, g0: v.implied.g0 }, a.disc);
    if (v.implied.kind === "rev") {
      // Umsatz in Jahr 10 und Cashflow des Pfads (nicht Umsatz × Zielmarge)
      assert.ok(near(v.implied.endVal, run.revEnd, 1e-6 * run.revEnd), `${t} Umsatz Jahr 10`);
      assert.ok(near(v.implied.cfEnd, run.cfEnd, 1e-6 * Math.abs(run.cfEnd)), `${t} Cashflow Jahr 10`);
    } else {
      assert.equal(v.implied.kind, "cf", t);
      assert.ok(near(v.implied.endVal, run.cfEnd, 1e-6 * Math.abs(run.cfEnd)), `${t} Cashflow Jahr 10`);
      assert.ok(near(v.implied.mult, run.cfEnd / v.implied.base0, 1e-9), `${t} Multiplikator`);
    }
    assert.equal(v.implied.run, undefined, t);
  }
});

// ======================================================================= M6 – symmetrische Margen-Normalisierung
test("M6: Zielmarge rückt im Hoch und im Tief um denselben Anteil λ zum 5J-Median", () => {
  for (const lambda of [0, 0.25, 0.5, 1]) for (const med of [0.05, 0.2]) for (const dlt of [0.01, 0.1, 0.3]) {
    const up = E.targetMargin(med + dlt, med, lambda) - med, dn = E.targetMargin(med - dlt, med, lambda) - med;
    assert.ok(near(up, -dn, 1e-15), `λ ${lambda}, Median ${med}, Abstand ${dlt}`);
    assert.ok(near(up, (1 - lambda) * dlt, 1e-15));
  }
  assert.equal(E.targetMargin(0.3, NaN, 0.5), 0.3); // ohne Median: aktuelle Marge
  assert.equal(E.MARGIN_REVERSION, 0.5);
});

test("M6: alle Margen-Firmen folgen derselben Regel (keine Asymmetrie, kein max(m0, Median) mehr)", () => {
  const mg = pathFirms.filter((t) => R[t].val.assumptions.path.kind === "margin");
  assert.deepEqual(mg.sort(), ["DECK", "INTU", "NVDA", "PLTR", "TDG"]);
  for (const t of mg) {
    const P = R[t].val.assumptions.path;
    assert.equal(P.lambda, 0.5, t);
    assert.ok(near(P.omT, E.targetMargin(P.om0, P.omMed5, 0.5), 1e-15), t);
  }
  // NVDA (zyklisches Wachstum, im Hoch) und PLTR (Wachstum, Marge weit über dem Median): halber Abstand
  for (const t of ["NVDA", "PLTR"]) {
    const P = R[t].val.assumptions.path;
    assert.ok(P.om0 > P.omMed5, t);
    assert.ok(near(P.omT, (P.om0 + P.omMed5) / 2, 1e-12), t);
    assert.ok(P.omT < P.om0, `${t}: Wachstumsfirma bleibt nicht auf der aktuellen Marge`);
  }
});

test("M6: λ ist einstellbar (0 = aktuelle Marge, 1 = 5J-Median); ungültige Eingaben fallen auf 0,5 zurück", () => {
  const P0 = analyze("PLTR", { settings: { marginReversion: 0 } }).val.assumptions.path;
  const P1 = analyze("PLTR", { settings: { marginReversion: 1 } }).val.assumptions.path;
  const P = R.PLTR.val.assumptions.path;
  assert.ok(near(P0.omT, P.om0, 1e-15));
  assert.ok(near(P1.omT, P.omMed5, 1e-15));
  assert.equal(P0.lambda, 0);
  for (const bad of [1.5, -0.1, "0.3", NaN]) assert.equal(analyze("PLTR", { settings: { marginReversion: bad } }).val.assumptions.path.lambda, 0.5, String(bad));
  // Wert fällt monoton mit λ, wenn die Marge über dem Median liegt
  const v = (lm) => dcfMethod(analyze("PLTR", { settings: { marginReversion: lm } }).val).mid;
  assert.ok(v(0) > v(0.5) && v(0.5) > v(1));
  // Niveau-Typen sind nicht betroffen
  assert.equal(dcfMethod(analyze("KO", { settings: { marginReversion: 0 } }).val).mid, dcfMethod(R.KO.val).mid);
});

// ======================================================================= M8 – Bewertungsstichtag und Konvention
test("M8: Bewertungsstichtag = TTM-Ende, Bilanzstichtag und Kursdatum ausgewiesen, Konvention nachschüssig", () => {
  const exp = { NVDA: "2026-07-26", XOM: "2026-03-31", KO: "2026-10-02", INTU: "2026-10-31" };
  for (const [t, d] of Object.entries(exp)) {
    const vd = R[t].val.assumptions.valDate;
    assert.equal(vd.date, d, t);
    assert.equal(vd.date, R[t].ttm.end, t);
    assert.equal(vd.balanceDate, R[t].ttm.balanceDate, t);
    assert.equal(vd.priceDate, "2026-12-04", t);
    assert.equal(vd.convention, "endOfYear", t);
    assert.ok(near(vd.stubYears, days(d, "2026-12-04") / 365.25, 1e-9), t);
  }
  assert.ok(near(R.NVDA.val.assumptions.valDate.stubYears, 0.359, 1e-3));
  assert.ok(near(R.XOM.val.assumptions.valDate.stubYears, 0.679, 1e-3));
});

test("M8: erster Cashflow ein volles Jahr ab TTM-Ende abgezinst, Endwert am Ende von Jahr 10 (synthetisch)", () => {
  const b = E.dcfNopat({ ...SYN, g0: 0.1 }, SYN_DISC);
  const pvx = b.flows.reduce((s, f, i) => s + f / (1 + SYN_DISC) ** (i + 1), 0);
  assert.ok(near(b.pvExplicit, pvx, 1e-9 * pvx));
  const tv = b.nopatNext * (1 - SYN.gT / SYN_DISC) / (SYN_DISC - SYN.gT);
  assert.ok(near(b.pvTV, tv / (1 + SYN_DISC) ** 10, 1e-9 * b.pvTV));
});

test("M8: der Wert hängt nicht vom Kursdatum ab (keine pauschale Fortschreibung), nur der Ausweis ändert sich", () => {
  const f = fx("XOM"), p = E.parseYahoo(f.yahoo);
  const later = p.priceTime + 90 * 864e5;
  const r2 = analyze("XOM", { priceTime: later });
  assert.equal(dcfMethod(r2.val).mid, dcfMethod(R.XOM.val).mid);
  assert.equal(r2.val.assumptions.valDate.date, "2026-03-31");
  assert.ok(r2.val.assumptions.valDate.stubYears > R.XOM.val.assumptions.valDate.stubYears + 0.2);
});

test("M8: Anzeige und Bericht weisen Bewertungsstichtag und Kursdatum aus", () => {
  assert.ok(appJs.includes("Bewertungsstichtag"));
  assert.ok(/A\.valDate|assumptions\.valDate/.test(appJs));
  const out = spawnSync(process.execPath, [path.join(root, "tools", "report.mjs"), "--dcf"], { cwd: root, encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.ok(out.stdout.includes("Stichtag"), "Spalte Stichtag fehlt");
  assert.ok(out.stdout.includes("Kurs vom"), "Spalte Kurs vom fehlt");
  assert.ok(/NVDA[^\n]*2026-07-26/.test(out.stdout), "NVDA-Stichtag fehlt");
  assert.ok(/XOM[^\n]*2026-03-31/.test(out.stdout), "XOM-Stichtag fehlt");
});

// ======================================================================= Anzeige = Rechenkern
test("Anzeige: Annahmen-Texte nennen Grenzsteuersatz mit Quelle und Rückfall, Reinvestition und λ", () => {
  assert.ok(appJs.includes("Grenzsteuersatz"));
  assert.ok(appJs.includes("betas.xls"));
  assert.ok(appJs.includes("Rückfall"));
  assert.ok(appJs.includes("setMargRev"));
  const note = dcfMethod(R.INTU.val).note;
  assert.ok(note.includes("Grenzsteuersatz, Damodaran"), note);
  assert.ok(note.includes("g/RONIC"), note);
  assert.ok(R.INTU.val.assumptions.normNote.includes("0,50 ×"), R.INTU.val.assumptions.normNote);
});
