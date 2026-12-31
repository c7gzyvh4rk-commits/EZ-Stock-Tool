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
  // ShortTermBorrowings = 0 ergänzt (Audit 2D): Der Fall prüft das Wachstum, nicht die Schuldenlücke
  const r = analyze("INTU", { gaap: (g) => { g.ShortTermBorrowings = inst(R.INTU.ttm.balanceDate, 0); for (const e of g.PaymentsToAcquirePropertyPlantAndEquipment.units.USD) e.val *= 60; } });
  const im = r.val.implied;
  assert.ok(im.cf0 < 0 && im.cfEnd > 0);
  assert.ok(Number.isNaN(im.cfCagr) && Number.isNaN(im.cfMult));
  assert.match(im.cfCagrNote, /Start-Cashflow ist nicht positiv/);
  assert.ok(E.isNum(im.cagr) && im.what === "Umsatz");
});

test("Nachkorrektur 2B: Anzeige, Risiken und Bericht benennen die Größe; Reverse-WACC nennt die mitlaufende Reinvestition", () => {
  for (const s of ["Startwachstum</b>", "Umsatzwachstum über 10 Jahre", "imp.cfCagrNote", "growWord(imp.what)"]) assert.ok(appJs.includes(s), s);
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

// ======================================================================= M3 – REITs
test("M3: zweistufiges Dividendenmodell – Wachstum läuft auf G_TERMINAL aus, kein höheres ewiges Wachstum (O)", () => {
  const v = R.O.val, a = v.assumptions, d = a.ddm, m = v.methods.find((x) => x.key === "ddm");
  assert.equal(d.gT, E.G_TERMINAL);
  close(d.g0, Math.min(0.12, Math.max(-0.02, d.ffoG)), 1e-12);
  // unabhängig nachgerechnet: 10 Jahre linear auf 2,5 %, danach ewig 2,5 %
  const ddm = (D, g0) => { let x = D, pv = 0; for (let t = 1; t <= 10; t++) { x *= 1 + g0 + (0.025 - g0) * (t - 1) / 9; pv += x / (1 + a.r) ** t; } return pv + x * 1.025 / (a.r - 0.025) / (1 + a.r) ** 10; };
  close(m.mid, ddm(d.dps, d.g0), 1e-9);
  for (const [k, s] of [["low", "bear"], ["high", "bull"]]) close(m[k], ddm(d.dps * a.scen[s].m, a.scen[s].g), 1e-9, k);
  // synthetisch: sehr hohes FFO-Wachstum hebt den Wert nur über die 10 Jahre, das ewige Wachstum bleibt 2,5 %
  const x = E.dcfFcf(1, 0.12, 0.025, 0.08);
  close(x.pvTV, x.cfEnd * 1.025 / 0.055 / 1.08 ** 10, 1e-12);
});

test("M3: REIT-Rückrechnung = dasselbe Dividendenmodell, Rundreise auf 0,1 % (O, mehrere Kurse)", () => {
  for (const f of [0.7, 1, 1.3]) {
    const r = analyze("O", { price: R.O.price * f }), im = r.val.implied, d = r.val.assumptions.ddm;
    assert.equal(im.what, "Dividende"); close(im.cf0, d.divTotal, 1e-12);
    const pv = E.dcfFcf(d.divTotal, im.g0, d.gT, d.r).pv;
    close((pv - (r.ttm.shareClaim || 0)) / r.shares, r.price, 1e-3, `Kurs × ${f}`);
    // Orientierung: konstantes ewiges Wachstum im einstufigen Modell
    const mc = r.val.mcap; close(d.divTotal * (1 + im.gPerp) / (d.r - im.gPerp), mc, 1e-9);
  }
  // Kurs = Basiswert -> eingepreistes Startwachstum = Basisszenario
  const mid = R.O.val.intrinsic.mid, b = analyze("O", { price: mid });
  close(b.val.implied.g0, b.val.assumptions.gBase, 1e-6); close(b.val.implied.cagr, b.val.implied.ref, 1e-6);
});

test("M3: FFO nach Nareit – Veräußerungsgewinne abgezogen, Wertminderungen addiert; fehlende Tags als Näherung ausgewiesen", () => {
  const base = { netIncome: 100, da: 80, revenue: 500, sharesDil: 10, ocf: 150 };
  const f = (x) => { const y = E.derive({ ...base, src: {}, ...x }, null); return [y.ffo, y.ffoStatus]; };
  assert.deepEqual(f({}), [180, "approx"]);
  // Audit 2D (C3): Die Rechnung bleibt, die Einstufung „nareit“ nicht – allgemeine Abschreibungen und Tags ohne Herkunft belegen
  // keinen Immobilienbezug, Beteiligungen/Minderheiten sind offen (siehe audit-2d.test.mjs)
  assert.deepEqual(f({ reGain: 30, reImpair: 12 }), [162, "approx"]);
  assert.deepEqual(f({ reGain: -5, reImpair: 0 }), [185, "approx"]);
  assert.deepEqual(f({ reImpair: 12 }), [192, "approx"]);
  assert.deepEqual(f({ prefDiv: 7 }), [173, "approx"], "nach Vorzugsdividenden");
  // O-Fixture enthält die Tags nicht: ausgewiesene Näherung mit Konfidenzabzug
  assert.equal(R.O.ttm.ffoStatus, "approx");
  assert.ok(R.O.dataIssues.some((x) => /Nareit/.test(x)));
  assert.ok(R.O.confParts.some(([k]) => /Nareit/.test(k)));
});

// ======================================================================= M4 – Banken
const RI = { b0: 100, roe0: 0.17, roeT: 0.125, r: 0.08, g0: 0.065, gT: 0.025 };
test("M4: Residualgewinn = Barwert der Ausschüttungen; Grenzfälle Gordon-KBV und Buchwert (synthetisch)", () => {
  for (const p of [RI, { ...RI, roeT: 0.08 }, { ...RI, roe0: 0.05, roeT: 0.065 }, { ...RI, g0: 0 }]) for (const N of [5, 10, 20]) {
    const x = E.residualIncome(p, N);
    close(x.pv, x.pvDdm, 1e-12, "Clean Surplus");
    for (const y of x.path) close(y.div, y.roe * y.b0 - (y.b1 - y.b0), 1e-9);
  }
  // ewige Überrendite mit g = gT ist genau das frühere gerechtfertigte KBV (ROE − g)/(r − g)
  close(E.residualIncome({ ...RI, roeT: 0.17, g0: 0.025 }).pv, 100 * (0.17 - 0.025) / (0.08 - 0.025), 1e-12);
  // ROE = r: Wert = Buchwert, unabhängig vom Wachstum
  for (const g0 of [0, 0.03, 0.1]) close(E.residualIncome({ ...RI, roe0: 0.08, roeT: 0.08, g0 }).pv, 100, 1e-12);
  assert.ok(E.residualIncome({ ...RI, r: 0.02 }).noTV);
});

test("M4: Persistenzszenarien bilden die Spanne, gT wie in allen Modellen, Wachstum und Ausschüttung passen zusammen (JPM)", () => {
  const r = R.JPM, a = r.val.assumptions, B = a.bank, m = r.val.methods.find((x) => x.key === "pbJust");
  assert.equal(B.gT, E.G_TERMINAL);
  assert.deepEqual(B.cases.map((c) => c.omega), [0, 0.5, 1]);
  close(B.cases[0].roeT, a.r, 1e-12); close(B.cases[2].roeT, a.roe5, 1e-12); close(B.cases[1].roeT, (a.r + a.roe5) / 2, 1e-12);
  assert.deepEqual([m.low, m.mid, m.high], B.cases.map((c) => c.v10));
  for (const c of B.cases) { assert.ok(m.note.includes(c.label), c.label); assert.ok(c.v20 > c.v10, "langsamere Anpassung einer Überrendite ist mehr wert"); }
  // Ausschüttung inkl. Rückkäufen: Wachstum = (1 − Ausschüttung) × ROE; der Pfad unterstellt am Anfang dieselbe Quote
  close(B.gBook, (1 - B.payout) * a.roe5, 1e-12);
  assert.ok(B.payout > 0.5 && B.payout < 0.7, String(B.payout));
  assert.ok(B.payoutOk);
  close(B.base.path[0].payout, 1 - B.gBook / B.base.path[0].roe, 1e-12);
  close(B.base.payoutT, 1 - B.gT / B.cases[1].roeT, 1e-12);
});

test("M4: Banken-Rückrechnung = eingepreiste Persistenz desselben Modells, Rundreise auf 0,1 % (JPM, mehrere Kurse)", () => {
  for (const f of [0.6, 1, 1.4]) {
    const r = analyze("JPM", { price: R.JPM.price * f }), im = r.val.implied, B = r.val.assumptions.bank;
    assert.ok(im.inRange);
    const v = (roeT, rr) => (E.residualIncome({ b0: r.ttm.equityCommon, roe0: im.roe5, roeT, r: rr, g0: B.gBook, gT: B.gT }, im.N).pv - (r.ttm.shareClaim || 0)) / r.shares;
    close(v(im.roeImpl, im.r), r.price, 1e-3, `ROE, Kurs × ${f}`);
    close(v(im.rImpl + 0.5 * (im.roe5 - im.rImpl), im.rImpl), r.price, 1e-3, `r, Kurs × ${f}`);
    close(im.r + im.omega * (im.roe5 - im.r), im.roeImpl, 1e-9);
  }
});

test("M4: ohne Ausschüttungsangaben startet das Buchwertwachstum bei gT; Unterrendite dreht die Reihenfolge der Szenarien", () => {
  const no = analyze("JPM", { gaap: (g) => { for (const k of ["PaymentsOfDividends", "PaymentsOfDividendsCommonStock", "PaymentsOfOrdinaryDividends", "PaymentsForRepurchaseOfCommonStock"]) delete g[k]; } });
  assert.ok(Number.isNaN(no.val.assumptions.bank.payout)); assert.equal(no.val.assumptions.bank.gBook, E.G_TERMINAL);
  const low = analyze("JPM", { gaap: (g) => { for (const k of ["NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersDiluted"]) if (g[k]) for (const e of g[k].units.USD) e.val *= 0.35; } });
  const m = low.val.methods.find((x) => x.key === "pbJust"), B = low.val.assumptions.bank;
  assert.ok(B.roe0 < B.r);
  assert.ok(m.low <= m.mid && m.mid <= m.high); assert.equal(m.low, B.cases[2].v10, "dauerhafte Unterrendite ist der pessimistische Fall");
});

// ======================================================================= M5 – Zykliker-Multiples
test("M5: beide Seiten gleich normalisiert – historisch Kurs/Ø-EPS bis zum Stichtag, heute × Ø-EPS (Zykliker)", () => {
  for (const t of ["XOM", "INTC", "F"]) {
    const r = R[t], v = r.val, m = v.methods.find((x) => x.key === "pe");
    assert.ok(m.norm, t); assert.equal(m.basis, v.epsNorm);
    const ys = [];
    r.years.forEach((y, i) => {
      const w = r.years.slice(Math.max(0, i - 9), i + 1).map((x) => x.eps).filter(E.isNum), p = v.hist[i].price;
      if (i >= r.years.length - 10 && w.length >= 5 && E.isNum(p)) ys.push(w.reduce((a, b) => a + b, 0) / w.length / p);
    });
    const q = (x) => Math.min(60, Math.max(5, 1 / E.quantile(ys, x)));
    close(m.mult[1], q(0.5), 1e-9, t); close(m.mult[0], q(0.75), 1e-9, t);
    close(m.mid, q(0.5) * v.epsNorm, 1e-9, t);
  }
  // XOM: CAPE-konsistent rund 114 $ statt 72 $ (Stichtags-KGV × Ø-EPS)
  const x = R.XOM.val.methods.find((m) => m.key === "pe");
  assert.ok(x.mid > 112 && x.mid < 116, String(x.mid));
});

test("M5: Verlustjahre zählen über negative Gewinnrenditen; Median ≤ 0 -> Methode entfällt (synthetisch)", () => {
  const neg = (ends) => (g) => { for (const k of ["NetIncomeLoss", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"]) if (g[k]) for (const e of g[k].units.USD) if (ends.some((x) => e.end.startsWith(x)) && e.start && Date.parse(e.end) - Date.parse(e.start) > 330 * 864e5) e.val = -Math.abs(e.val); };
  const base = R.KO.val.methods.find((m) => m.key === "pe");
  const two = analyze("KO", { gaap: neg(["2017", "2018"]) });
  const m = two.val.methods.find((x) => x.key === "pe");
  assert.match(m.note, /davon 2 mit Verlust/);
  // Gewinnrenditen inkl. Verlustjahren: niedrigere Quartile, also höhere mittlere Multiples – die Jahre fallen nicht weg
  assert.equal(two.val.histNorm.filter((h) => h.eyPoint < 0).length, 2);
  assert.ok(m.mult[1] >= base.mult[1]);
  const many = analyze("KO", { gaap: neg(["2015", "2016", "2017", "2018", "2019", "2020", "2021"]) });
  assert.ok(!many.val.methods.some((x) => x.key === "pe"), "Median der Gewinnrenditen negativ");
});

test("M5: keine gemischte Rechnung – zu kurze Historie fällt auf beiden Seiten auf Stichtagswerte zurück", () => {
  for (const t of TICKERS) for (const m of R[t].val.methods.filter((x) => x.key === "pe" || x.key === "evebit")) {
    const cyc = /cyclical/.test(R[t].cls.type);
    assert.equal(m.norm, cyc, `${t} ${m.key}`);
    if (!m.norm && m.key === "evebit") assert.equal(m.basis, R[t].ttm.ebit);
  }
  // XOM mit nur sechs Geschäftsjahren: höchstens zwei Stichtage mit 5-Jahres-Fenster
  const short = analyze("XOM", { gaap: (g) => { for (const x of Object.values(g)) for (const u of Object.values(x.units)) for (let i = u.length - 1; i >= 0; i--) if (u[i].end < "2020-06-01") u.splice(i, 1); } });
  const m = short.val.methods.find((x) => x.key === "pe");
  if (/cyclical/.test(short.cls.type) && m) { assert.equal(m.norm, false); assert.match(m.note, /Stichtag × Stichtag/); close(m.basis, short.ttm.eps, 1e-6); }
});

// ======================================================================= M7 – Konfidenz
test("M7: stetige Rampen statt Stufen, Schwellen in CONF und README dokumentiert", () => {
  const [a, b, max] = E.CONF.width;
  assert.equal(E.confRamp(a, E.CONF.width), 0); assert.equal(E.confRamp(b, E.CONF.width), max); assert.equal(E.confRamp(9, E.CONF.width), max);
  assert.equal(E.confRamp(NaN, E.CONF.width), 0);
  for (const k of ["width", "tvShare", "methods", "amount"]) for (let x = 0; x < 1.2; x += 0.01) {
    const d = E.confRamp(x + 0.01, E.CONF[k]) - E.confRamp(x, E.CONF[k]);
    assert.ok(d >= 0 && d < 0.06, `${k} bei ${x}: Sprung ${d}`);
  }
  // die früheren Stufen 0,3 -> 0,5 und 0,5 -> 1 liegen auf der Rampe
  close(E.confRamp(0.3, E.CONF.methods), 0.5, 1e-9); close(E.confRamp(0.5, E.CONF.methods), 1, 1e-9);
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  for (const s of ["20 %", "60 %", "Spannweite", "Endwertanteil", "Wesentlichkeit", "keine Trefferwahrscheinlichkeit"]) assert.ok(readme.includes(s), s);
});

test("M7: Spannweite und Endwertanteil wirken; TDG mit −54/+46 % ist nicht mehr „hoch“", () => {
  for (const t of TICKERS.filter((x) => !R[x].blockers.length)) {
    // Audit 2D: Eine genäherte Schuldenlücke senkt den pessimistischen Wert, hat aber einen eigenen Abzug -> Spannweite ohne sie
    const r = R[t], v = r.val, g = v.intrinsic || v.relative, low = v.intrinsic && v.assumptions.debtGap && v.assumptions.debtGap.accept ? v.assumptions.lowPlain : g.low, w = (g.high - low) / 2 / g.mid, part = (k) => (r.confParts.find(([x]) => x === k) || [0, 0])[1];
    close(r.confInputs.width, w, 1e-12, t);
    assert.ok(Math.abs(part("Spannweite der Szenarien") - E.confRamp(w, E.CONF.width)) < 0.006, t);
    if (v.intrinsic) assert.ok(Math.abs(part("Gewicht des Endwerts") - E.confRamp(v.assumptions.tvShare, E.CONF.tvShare)) < 0.006, t);
    close(r.confScore, 3 - r.confParts.reduce((a, [, p]) => a + p, 0), 1e-9, t);
  }
  assert.ok(R.TDG.confInputs.width > 0.45); assert.notEqual(R.TDG.confidence, "hoch");
});

test("M7: Wesentlichkeit statt Anzahl – folgenlose Hinweise ohne Abzug, große Lücken mit vollem Abzug", () => {
  // PLTR: Schulden unbekannt, aber alle Verbindlichkeiten sind klein gegen den Börsenwert -> kleiner Abzug für die Lücke selbst.
  // Audit 2E (N4): Der Posten steigt auf 1, weil ohne Schulden auch der Vergleich über EV/Umsatz entfällt; gezählt wird nur der größere.
  assert.equal(R.PLTR.confInputs.debtPenalty, 0.25);
  assert.equal(R.PLTR.confParts.find(([k]) => k === "Finanzschulden unbekannt")[1], E.CONF_NO_COMPARE);
  // dieselbe Lücke bei kleinerem Börsenwert wiegt schwerer
  const cheap = analyze("PLTR", { price: 2 }).confInputs.debtPenalty;
  assert.ok(cheap > 0.5, String(cheap));
  // veralteter Anspruch: 0,5 % des Börsenwerts ohne Abzug, 25 % mit vollem Abzug
  const pref = (share) => { const r = analyze("KO", { gaap: (g) => { g.PreferredStockValue = inst("2025-12-31", share * R.KO.val.mcap); } }); return (r.confParts.find(([k]) => /Vorzugsaktien fehlen/.test(k)) || [0, 0])[1]; };
  assert.equal(pref(0.005), 0); assert.equal(pref(0.25), 1);
});

test("M7: Schätzkennzeichen aus 2A wirken (Zins, Vorsteuer-Prüfwert, verwässerte Näherung)", () => {
  const has = (t, k) => R[t].confParts.some(([x, p]) => x === k && p > 0);
  assert.ok(has("AAPL", "Zinsaufwand geschätzt"));
  for (const t of TICKERS.filter((x) => !R[x].blockers.length && !["financial", "reit"].includes(R[x].cls.type)))
    assert.equal(has(t, "Vorsteuergewinn aus Prüfwert"), ["check", "derived"].includes(R[t].ttm.pretaxSrc.status), t);
  assert.ok(has("DECK", "Vorsteuergewinn aus Prüfwert"));
  for (const t of ["PLTR", "TDG", "XOM"]) assert.ok(has(t, "Aktienbasis (Verwässerung)"), t);
});

test("M7: Lage des Kurses zum Basiswert steht neben dem Urteil und im Bericht; Konfidenz hängt nicht am Kursverlauf", () => {
  assert.match(R.JPM.val.verdict.dist.short, /^Kurs \d+ % über Basiswert$/);
  assert.match(R.O.val.verdict.dist.short, /^Kurs \d+ % unter Basiswert$/);
  assert.ok(appJs.includes('class="vpos">${esc(vd.dist.short)}'));
  // andere Kurshistorie bei gleichem aktuellen Kurs und gleichen Multiples-Stichtagen: gleiche Konfidenz
  const f = fx("TDG"), prices = E.parseYahoo(f.yahoo);
  prices.monthly = prices.monthly.map((b) => ({ ...b, adj: b.adj * 0.5, high: b.high * 3 }));
  const r = E.analyze({ ticker: "TDG", facts: f.facts, submissions: f.submissions, prices, bench, rf, damo, settings: {} });
  assert.equal(r.confScore, R.TDG.confScore);
});

// ======================================================================= M9 – Leasing
test("M9: Variante (a) Mietaufwand und (b) voll kapitalisiert ergeben denselben Eigenkapitalwert (synthetisch)", () => {
  // Firma im stabilen Wachstum: EBIT vor Miete X, Leasingschuld L (Zins rl), Finanzschuld D (Zins rd), Steuersatz t, Reinvestition I
  const p = { X: 120, L: 200, D: 300, rl: 0.05, rd: 0.05, t: 0.25, g: 0.025, reinv: 20, bu: 0.8, rf: 0.045, erp: 0.045 };
  // Miete = Zins + Abschreibung; neue Leasingverträge halten L im Gleichlauf mit dem Wachstum
  const dep = 30, rent = p.rl * p.L + dep;
  const fcffA = (p.X - rent) * (1 - p.t) - p.reinv; // Miete als operativer Aufwand
  const fcffB = (p.X - dep) * (1 - p.t) - p.reinv - p.g * p.L; // EBIT nach Abschreibung, neue Leasingverträge als Investition
  const pv = (cf1, r) => { const flows = Array.from({ length: 10 }, (_, i) => cf1 * (1 + p.g) ** i); return E.pvFlows(flows, r, p.g).pv; };
  const re = (e) => p.rf + p.bu * (1 + (1 - p.t) * (p.D + p.L) / e) * p.erp; // Neuverschuldung in beiden Varianten mit (D + L)/E
  const solveE = (f) => { let e = 1000; for (let i = 0; i < 500; i++) e = 0.5 * e + 0.5 * f(e); return e; };
  const wA = (e) => (e * re(e) + p.D * p.rd * (1 - p.t)) / (e + p.D);
  const wB = (e) => (e * re(e) + (p.D * p.rd + p.L * p.rl) * (1 - p.t)) / (e + p.D + p.L);
  const eA = solveE((e) => pv(fcffA, wA(e)) - p.D), eB = solveE((e) => pv(fcffB, wB(e)) - p.D - p.L);
  assert.ok(eA > 0); close(eA, eB, 1e-6, "Eigenkapitalwert (a) gegen (b)");
  // Gegenproben: gemischte Behandlungen erfassen das Leasing doppelt oder gar nicht und weichen deutlich ab
  const doubleCount = solveE((e) => Math.max(1, pv(fcffA, wA(e)) - p.D - p.L)), wrongWeights = solveE((e) => pv(fcffA, wB(e)) - p.D);
  assert.ok(Math.abs(doubleCount / eA - 1) > 0.1); assert.ok(Math.abs(wrongWeights / eA - 1) > 0.02);
});

test("M9: jede Leasingverbindlichkeit genau einmal erfasst (alle Firmen, synthetisch an KO)", () => {
  for (const t of TICKERS) {
    const r = R[t], T = r.ttm, a = r.val.assumptions, L = T.lease;
    // Operating Leases: nie in Schulden, WACC-Gewicht oder angewendeten Zeilen der Überleitung
    if (a.bridgeItems) for (const x of a.bridgeItems.filter((y) => y.key === "opLease")) assert.notEqual(x.status, "applied", t);
    if (a.wacc && r.val.mcap > 0) { close(a.wD, a.D / (a.D + r.val.mcap), 1e-12, t); close(a.D, T.debt, 1e-12, t); } // HLNE: Aktienzahl unbekannt, kein Börsenwert
    // Finance Leases: im Schulden-Tag enthalten oder addiert, nie beides
    assert.ok(!(T.debtInclFl && T.flAdded > 0), t);
    if (T.debtKnown && L.fl.status === "ok" && L.fl.val > 0) assert.ok(T.debtInclFl || T.flAdded === L.fl.val, t);
    // Reifephase: Gewichte ohne Leasing, Beta-Verschuldung mit Leasing
    if (a.term && a.wacc) { close(a.term.deW, a.industry.de * (1 - damo.leases.share[a.industry.name]), 1e-12, t); assert.ok(a.term.deW < a.term.deT, t); }
  }
  assert.ok(R.TDG.ttm.debtInclFl && R.TDG.ttm.flAdded === 0, "TDG: Finance Leases stecken im Schulden-Tag");
  const end = R.INTU.ttm.balanceDate, fl = analyze("INTU", { gaap: (g) => { g.FinanceLeaseLiability = inst(end, 5e9); } });
  close(fl.ttm.debt, R.INTU.ttm.debt + 5e9, 1e-12); close(fl.val.assumptions.bridge, R.INTU.val.assumptions.bridge + 5e9, 1e-9);
  // steht der Finance Lease schon im Schulden-Tag, ändert die gesonderte Angabe nichts
  const inTag = analyze("TDG", { gaap: (g) => { for (const e of g.FinanceLeaseLiability.units.USD) e.val *= 3; } });
  assert.equal(inTag.ttm.debt, R.TDG.ttm.debt);
});

test("M9: MCD – Teil-Tags enthalten Finance Leases und werden zerlegt; veraltete Werte (INTC 2021) werden nicht verwendet", () => {
  const m = R.MCD.ttm;
  close(m.lease.fl.val, 2352e6, 1e-3); assert.equal(m.lease.ol.flRemoved, m.lease.fl.val);
  close(m.lease.ol.val + m.lease.fl.val, 14715e6, 1e-3); close(m.flAdded, 2352e6, 1e-3);
  const i = R.INTC;
  assert.equal(i.ttm.lease.ol.status, "stale"); assert.ok(i.ttm.lease.ol.end.startsWith("2021"));
  assert.equal(i.val.assumptions.L, 0); assert.equal(i.val.assumptions.deBeta, i.val.assumptions.de);
  assert.ok(i.dataIssues.some((x) => /Operating-Lease-Verbindlichkeit zuletzt am 2021/.test(x)));
});

test("M9: ohne Leasinganteil der Branche bleibt das D/E mit Leasing, gekennzeichnet", () => {
  const { leases, ...noLease } = damo;
  assert.ok(leases.asOf && leases.source);
  const t = analyze("NVDA", { damo: noLease }).val.assumptions.term;
  assert.equal(t.deWSrc, "inclLease"); assert.equal(t.deW, t.deT);
  assert.equal(R.NVDA.val.assumptions.term.deWSrc, "exLease");
});

// ======================================================================= M9b – Schuldenstatus
const DEBT_TAGS = ["LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations", "LongTermNotesPayable", "SeniorLongTermNotes", "LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent", "DebtCurrent", "LongTermDebt",
  "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities", "DebtLongtermAndShorttermCombinedAmount", "DebtInstrumentCarryingAmount", "ShortTermBorrowings", "CommercialPaper", "OtherShortTermBorrowings", "NotesPayable",
  "SecuredDebt", "UnsecuredDebt", "SeniorNotes", "LineOfCredit", "LongTermLineOfCredit"];
const intuDebt = (add) => analyze("INTU", { gaap: (g) => { for (const k of DEBT_TAGS) delete g[k]; add(g, R.INTU.ttm.balanceDate); } });

test("M9b: fehlende Schulden-Tags oder fehlender Zinsaufwand sind nie eine Null (synthetisch, DECK, PLTR)", () => {
  const cases = {
    "keine Tags": () => {},
    "nur Teil-Tag 0": (g, e) => { g.CommercialPaper = inst(e, 0); },
    "nur kurzfristiger Teil 0": (g, e) => { g.LongTermDebtCurrent = inst(e, 0); },
    "Null aus alter Bilanz": (g) => { g.LongTermDebtNoncurrent = inst("2021-12-31", 0); },
    "kein Zinsaufwand": (g) => { for (const k of ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestAndDebtExpense", "InterestExpenseOther", "InterestIncomeExpenseNet"]) delete g[k]; },
  };
  for (const [n, f] of Object.entries(cases)) {
    const r = intuDebt(f), a = r.val.assumptions;
    assert.equal(r.ttm.debtStatus, "unknown", n); assert.equal(r.ttm.debtKnown, false, n);
    assert.equal(a.useFcff, false, n + ": Eigenkapitalebene"); assert.equal(a.D, 0); assert.notEqual(r.interestSource.kind, "noDebt", n);
    assert.ok(!r.val.methods.some((m) => ["evebit", "evs"].includes(m.key)), n + ": keine EV-Multiples");
    assert.ok(r.caveats.some((c) => c.kind === "data" && /Finanzschulden unbekannt/.test(c.text)), n);
    // Audit 2E (N4): wesentliche Lücke = einziger Posten mit vollem Abzug
    assert.ok(r.confParts.some(([k, p]) => /^Finanzschulden unbekannt|^Wesentliche Schuldenlücke/.test(k) && p >= 0.25), n);
  }
  for (const t of ["DECK", "PLTR"]) assert.equal(R[t].ttm.debtStatus, "unknown", t);
  assert.deepEqual([R.PLTR.ttm.debtLast.end, R.PLTR.ttm.debtLast.val], ["2021-12-31", 0]);
});

test("M9b: belegte Null nur bei voller Abdeckung (lang- und kurzfristig) = 0 zum Bilanzstichtag und ohne widersprechenden Tag", () => {
  // Audit 2D (C1): Der langfristige Teil allein sagt nichts über kurzfristige Schulden
  assert.equal(intuDebt((g, e) => { g.LongTermDebtNoncurrent = inst(e, 0); }).ttm.debtStatus, "unknown");
  const zero = intuDebt((g, e) => { g.LongTermDebtNoncurrent = inst(e, 0); g.DebtCurrent = inst(e, 0); });
  assert.equal(zero.ttm.debtStatus, "zero"); assert.ok(zero.ttm.debtKnown); assert.ok(zero.val.assumptions.useFcff);
  assert.ok(!zero.confParts.some(([k]) => k === "Finanzschulden unbekannt"));
  // ein einzelnes Instrument ist nur ein Mindestbetrag
  const other = intuDebt((g, e) => { g.LongTermDebtNoncurrent = inst(e, 0); g.NotesPayable = inst(e, 3e9); });
  assert.equal(other.ttm.debtStatus, "partial"); assert.ok(Number.isNaN(other.ttm.debt)); assert.equal(other.ttm.debtPart, 3e9);
});

test("M9b: der innere Wert hängt nicht von der Obergrenze der Schulden ab (PLTR)", () => {
  const r = analyze("PLTR", { gaap: (g) => { for (const e of g.Liabilities.units.USD) e.val *= 1.5; } });
  assert.ok(r.ttm.debtBound > R.PLTR.ttm.debtBound); assert.ok(Number.isNaN(r.ttm.debt), "die Obergrenze ist kein Schuldenbetrag (Audit 2D)");
  close(r.val.intrinsic.mid, R.PLTR.val.intrinsic.mid, 1e-12); assert.equal(r.val.verdict.label, R.PLTR.val.verdict.label);
});

// ======================================================================= M10 – Steuersatz im WACC
test("M10: Steuervorteil der Zinsen zum Grenzsteuersatz, unabhängig vom effektiven Satz", () => {
  for (const t of TICKERS) { const a = R[t].val.assumptions; if (a.wacc) { assert.equal(a.wacc.t, a.tM, t); close(a.wacc.value, (1 - a.wD) * a.re + a.wD * a.rd * (1 - a.tM), 1e-12, t); } }
  assert.ok(Math.abs(R.KO.ttm.taxRate - R.KO.val.assumptions.tM) > 0.02, "KO: effektiver Satz weicht ab");
});

test("Bericht: Kapitalkosten, Konfidenz und Sektormodelle laufen mit der aktuellen Engine", () => {
  const out = spawnSync(process.execPath, [path.join(root, "tools", "report.mjs"), "--capital", "--confidence", "--sector"], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  for (const s of ["Kurs zum Basiswert", "veraltet: 1455 (2021-12-25), nicht verwendet", "Residualgewinnmodell", "Dividendenmodell", "unknown (zuletzt LongTermDebtNoncurrent 0 am 2021-12-31)"]) assert.ok(out.stdout.includes(s), s);
});
