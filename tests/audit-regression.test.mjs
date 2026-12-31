// Regressionstests zum Abschlussaudit (Stand f05f7af, Befunde F1, F1b, F2, F3, F4, T1, T2).
// Die Nachweistests des Audits belegten jeweils einen Fehlzustand; hier steht die umgekehrte Aussage: Der Fehlzustand
// liegt nicht mehr vor. Dazu kommen synthetische Tests der allgemeinen Regeln (keine Sonderfälle je Ticker) und die
// Konsistenz-Rundreisen (Reverse-DCF, Reverse-WACC, Banken-Rückrechnung) für alle DCF-Firmen.
// Ausführen: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker, { SlidingWindowGate } from "../worker.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const fx = (n) => JSON.parse(fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const bench = E.parseYahoo(JSON.parse(fs.readFileSync(path.join(here, "fixtures", "SPY.json"), "utf8")));
const rf = E.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const TICKERS = ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"];
const analyze = (t, facts) => { const f = fx(t); return E.analyze({ ticker: t, facts: facts || f.facts, submissions: f.submissions, prices: E.parseYahoo(f.yahoo), bench, rf, damo, settings: {} }); };
const R = Object.fromEntries(TICKERS.map((t) => [t, analyze(t)]));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const G = (facts) => facts.facts["us-gaap"];
const dcfMethod = (v) => v.methods.find((m) => m.key === "dcf" || m.key === "dcfRev");
const dcfFirms = TICKERS.filter((t) => { const a = R[t].val.assumptions; return a.dcfBase && !a.dcfInvalid && dcfMethod(R[t].val); });

// Barwert des primären DCF mit den Annahmen der Analyse (dasselbe Modell wie vorwärts)
function pvOf(r, g0, disc) {
  // Seit Audit 2B (M1/M2): NOPAT-Pfad aus den veröffentlichten Annahmen (Umsatzbasis, Margenpfad, Steuersatz effektiv →
  // Grenzsteuersatz, Reinvestition heute → g/RONIC); Endwert mit RONIC = Terminal-Satz. Ohne Marge: bisherige Rechnung.
  const a = r.val.assumptions, P = a.path;
  if (P) return E.dcfNopat({ rev0: P.rev0, om0: P.om0, omT: P.omT, ramp: P.ramp, tax0: P.tax0, taxT: P.taxT, rm0: P.rm0, gT: a.gT, g0 }, disc).pv;
  return a.m0 !== undefined
    ? E.dcfRevenue(r.ttm.revenue, g0, a.gT, a.m0, a.mT, disc, a.ramp, 10).pv
    : E.dcfFcf(a.cfNorm, g0, a.gT, disc, 10).pv;
}

// ======================================================================= Konsistenz: Rundreisen (Regel 5)
test("Rundreise: Reverse-DCF trifft den Kurs auf 0,1 % genau, vorwärts = (Barwert − Brücke − Anspruch)/Aktienbasis (alle DCF-Firmen)", () => {
  assert.ok(dcfFirms.length >= 9, dcfFirms.join(","));
  let n = 0;
  for (const t of dcfFirms) {
    const r = R[t], v = r.val, a = v.assumptions;
    const mid = dcfMethod(v).mid;
    assert.ok(near(mid, (pvOf(r, a.gBase, a.disc) - a.bridge - (a.shareClaim || 0)) / r.shares, 1e-6 * Math.abs(mid)), t + " vorwärts");
    if (!v.implied || v.implied.unsolved) continue;
    // eingepreister Wert je Aktie = Kurs (gleiche Aktienbasis und Ansprüche wie vorwärts)
    const perShare = (pvOf(r, v.implied.g0, a.disc) - a.bridge - (a.shareClaim || 0)) / r.shares;
    assert.ok(Math.abs(perShare / r.price - 1) < 1e-3, `${t}: ${perShare} vs ${r.price}`);
    n++;
  }
  assert.ok(n >= 8, `Rundreisen: ${n}`);
});

test("Rundreise: Reverse-WACC trifft den Kurs auf 0,1 % genau (alle DCF-Firmen mit Lösung)", () => {
  for (const t of dcfFirms) {
    const r = R[t], v = r.val, a = v.assumptions, ir = v.impliedR;
    if (!ir || ir.status !== "ok") continue;
    assert.ok(Math.abs(pvOf(r, a.scen.base.g, ir.r) / ir.target - 1) < 1e-3, t);
    assert.ok(near(ir.target, v.mcap + a.bridge, 1), t + ": Ziel = Börsenwert (Aktienbasis) + Brücke");
  }
});

// Seit Audit 2C (M4) ist das Hauptmodell das Residualgewinnmodell; geprüft wird unverändert: Rückrechnung = dasselbe Modell rückwärts
test("Rundreise: Banken-Rückrechnung invertiert das Residualgewinnmodell auf Basis desselben Börsenwerts (JPM)", () => {
  const r = R.JPM, im = r.val.implied;
  assert.ok(im.inRange);
  assert.ok(near(im.pb, r.val.mcap / r.ttm.equityCommon, 1e-12), "Markt-KBV aus dem Börsenwert der Aktienbasis");
  const B = r.val.assumptions.bank;
  const fwd = E.residualIncome({ b0: r.ttm.equityCommon, roe0: im.roe5, roeT: im.roeImpl, r: im.r, g0: B.gBook, gT: im.g }, im.N).pv;
  assert.ok(near(fwd / r.ttm.equityCommon, im.pb, 1e-3 * im.pb));
  // Modell-KBV je Aktie = (KBV × Eigenkapital − Anspruch) / Aktienbasis; mit dem Markt-KBV ergibt das den Kurs
  assert.ok(near((im.pb * r.ttm.equityCommon - (r.ttm.shareClaim || 0)) / r.shares, r.price, 1e-6 * r.price));
});

test("Rundreise mit einzeln erfassten Optionen/RSUs (synthetisch): Reverse-DCF trifft den Kurs weiterhin auf 0,1 %", () => {
  const f = withSba(fx("KO"));
  const r = analyze("KO", f.facts), v = r.val, a = v.assumptions;
  assert.equal(r.shareBasis.kind, "detailed");
  assert.ok(a.shareClaim > 0);
  const perShare = (pvOf(r, v.implied.g0, a.disc) - a.bridge - a.shareClaim) / r.shares;
  assert.ok(Math.abs(perShare / r.price - 1) < 1e-3, `${perShare} vs ${r.price}`);
  assert.ok(near(v.mcap, r.price * r.shares + a.shareClaim, 1));
});

// ======================================================================= F1: TDG – Zinsaufwand
test("F1 (umgekehrt): TDG – Zinsaufwand gemeldet als Nettozinsaufwand (Stufe 2), gekennzeichnet, im FCFF", () => {
  // TDG meldet die GuV-Zeile „Interest expense – net“ im 10-K als InterestIncomeExpenseNet (−2.008 Mio. $, GJ bis 30.09.2026),
  // in den 10-Q zusätzlich als InterestExpenseNonoperating (475 + 484 + 514 Mio. $) – dieselbe Zeile
  const r = R.TDG, T = r.ttm, s = r.interestSource;
  assert.equal(s.stage, 2);
  assert.equal(s.kind, "net");
  assert.equal(s.tag, "InterestIncomeExpenseNet");
  assert.ok(near(T.interest, 2.008e9, 1e6), `Zinsen ${T.interest}`);
  assert.match(s.text, /^gemeldet als Nettozinsaufwand/);
  // Plausibilität gegen die gemeldeten Quartalszinsen (1.473 Mio. $ in 3 Quartalen; Q4 = 2.008 − 1.473 = 535)
  assert.ok(s.q && s.q.n === 3 && near(s.q.sum, 1.473e9, 1e6));
  assert.ok(T.interest >= 0.9 * s.q.sum && T.interest <= 1.25 * s.q.sum * 4 / 3);
  // FCFF addiert die Zinsen nach Steuern zurück (vorher: FCFF = FCF nach SBC)
  assert.ok(near(T.fcff, T.fcfAdj + T.interest * (1 - T.taxRate), 1));
  assert.ok(T.fcff > T.fcfAdj);
  // Zinserträge sind im Nettowert verrechnet: keine zweite Bereinigung, kein Hinweis auf Doppelzählung
  assert.equal(T.intIncStatus, "inNet");
  assert.equal(T.intIncAT, 0);
  assert.equal(r.val.assumptions.cfAdjust.find((x) => x.key === "intInc").status, "inCf");
  // gekennzeichnet (Untergrenze des Brutto-Zinsaufwands), aber gemeldet: kein Abzug für eine Schätzung
  assert.ok(r.dataIssues.some((x) => /^Zinsaufwand im TTM gemeldet als Nettozinsaufwand .*Untergrenze/.test(x)));
  assert.ok(!r.confParts.some(([k]) => /Zins/.test(k)));
  // Wirkung (Audit-Orientierung: „Teuer“ -> „Fair bewertet“, Basiswert > +45 %). Band seit Audit 2B (M1/M2/M6): 2A 1.075 $ -> 992 $
  assert.equal(r.val.verdict.label, "Fair bewertet");
  assert.ok(r.val.intrinsic.mid > 930 && r.val.intrinsic.mid < 1050, String(r.val.intrinsic.mid));
  // Stufe je Geschäftsjahr ausgewiesen: alle Jahre netto gemeldet
  assert.ok(r.years.every((y) => y.interestSrc && y.interestSrc.stage === 2 && y.interestSrc.kind === "net"));
  // ohne Zinsergebnis: Schätzung nach Stufe 3 (operatives Ergebnis − Vorsteuergewinn), gekennzeichnet, mit Abzug
  const est = tdgWith(() => {}), e = est.interestSource;
  assert.equal(e.stage, 3);
  assert.equal(e.how, "opPretax");
  assert.ok(near(est.ttm.interest, 2.047e9, 1e6));
  assert.match(e.text, /^geschätzt: operatives Ergebnis − Vorsteuergewinn/);
  assert.ok(!Number.isFinite(est.ttm.interestReported));
  assert.ok(est.dataIssues.some((x) => /Zinsaufwand im TTM geschätzt/.test(x)));
  assert.ok(est.confParts.some(([k, p]) => k === "Zinsaufwand geschätzt" && p === 0.5));
  assert.notEqual(est.confidence, "hoch", "Konfidenz nicht „hoch“, wenn die Zinsen nur geschätzt sind (Audit M7)");
});

test("Zinsen Stufe 2 netto: nur Nettoaufwand, nur ohne Brutto-Zinsaufwand und ohne gesondert gemeldete Zinserträge, nur plausibel", () => {
  const NET = "InterestIncomeExpenseNet";
  // Brutto-Zinsaufwand der Periode gemeldet -> Vorrang (Stufe 1)
  const gross = analyze("TDG", (() => { const f = fx("TDG"); G(f.facts).InterestExpenseDebt = { units: { USD: [{ start: TTM_S, end: TTM_E, val: 1.9e9, filed: "2026-11-15", form: "10-K" }] } }; return f.facts; })());
  assert.equal(gross.interestSource.stage, 1);
  // Zinserträge gesondert gemeldet: Verrechnung unklar -> kein Nettowert (Schätzung)
  const inc = analyze("TDG", (() => { const f = fx("TDG"); G(f.facts).InvestmentIncomeInterest = { units: { USD: [{ start: TTM_S, end: TTM_E, val: 0.1e9, filed: "2026-11-15", form: "10-K" }] } }; return f.facts; })());
  assert.notEqual(inc.interestSource.kind, "net");
  assert.equal(inc.interestSource.stage, 3);
  // positives Zinsergebnis (Zinsüberschuss, z. B. Banken) ist kein Zinsaufwand
  const pos = analyze("TDG", (() => { const f = fx("TDG"); for (const e of G(f.facts)[NET].units.USD) e.val = Math.abs(e.val); return f.facts; })());
  assert.notEqual(pos.interestSource.kind, "net");
  assert.ok(R.JPM.years.concat([R.JPM.ttm]).every((y) => !y.interestSrc || y.interestSrc.kind !== "net"), "JPM: Zinsüberschuss nicht als Zinsaufwand");
  // unplausibel (Satz über 15 % der Ø-Finanzschulden) -> nicht verwendet
  const hi = analyze("TDG", (() => { const f = fx("TDG"); for (const e of G(f.facts)[NET].units.USD) e.val *= 4; return f.facts; })());
  assert.notEqual(hi.interestSource.kind, "net");
  // gleiche Kennzeichnung in Hinweis und Bericht
  assert.equal(E.interestSourceText(R.TDG.interestSource), R.TDG.interestSource.text);
});

test("F1 (umgekehrt): Doku erklärt TDG nicht mehr mit „Reinvestition 52 %“; die Reinvestition ist mit Zinsen gering", () => {
  const doc = fs.readFileSync(path.join(root, "docs", "vergleich-2026-12-endwert.md"), "utf8");
  const tdg = doc.split("\n").filter((l) => /TDG/.test(l)).join("\n");
  assert.ok(!/Reinvestition 52 %[^\n]*wertvernichtend/.test(tdg) || /Artefakt/.test(tdg), "TDG-Erklärung korrigiert");
  assert.match(doc, /Artefakt/);
  const a = R.TDG.val.assumptions;
  assert.ok(a.ronic && a.ronic.reinv < 0.2, `Reinvestition ${a.ronic && a.ronic.reinv}`);
});

// ======================================================================= F1b: AAPL – fortgeschriebener Zinssatz
test("F1b (umgekehrt): AAPL – Zinsaufwand als gekennzeichnete Schätzung (zuletzt gemeldeter Satz × Ø-Schulden)", () => {
  const r = R.AAPL, T = r.ttm, s = r.interestSource;
  assert.equal(s.stage, 3);
  assert.equal(s.how, "carry");
  assert.equal(s.refEnd.slice(0, 7), "2023-09");
  // Satz GJ 2023: 3.933 Mio. $ auf Ø-Schulden (111.088 + 120.069)/2
  assert.ok(near(s.rate, 3933 / ((111088 + 120069) / 2), 2e-4), `Satz ${s.rate}`);
  assert.ok(near(T.interest, s.rate * s.debtRef, 1));
  assert.match(s.text, /^geschätzt: zuletzt gemeldeter Zinssatz/);
  assert.ok(r.confParts.some(([k, p]) => k === "Zinsaufwand geschätzt" && p === 0.5));
  // Jahre nach dem letzten gemeldeten Wert ebenfalls Stufe 3, davor gemeldet
  for (const y of r.years) assert.equal(y.interestSrc.stage, y.end <= "2023-10-01" ? 1 : 3, y.end);
});

// ======================================================================= F1/F1b: Quellenreihenfolge, synthetisch
// Die Stufen 2–4 werden an TDG ohne das gemeldete Zinsergebnis geprüft (sonst gilt Stufe 2 netto)
function tdgWith(mod) { const f = fx("TDG"); delete G(f.facts).InterestIncomeExpenseNet; mod(G(f.facts)); return analyze("TDG", f.facts); }
const TTM_S = "2025-10-01", TTM_E = "2026-09-30";

test("Zinsen Stufe 1: gemeldeter Jahreswert aus einem anderen Tag hat Vorrang vor jeder Schätzung", () => {
  const r = tdgWith((g) => { g.InterestExpenseDebt = { units: { USD: [{ start: TTM_S, end: TTM_E, val: 1.9e9, filed: "2026-11-15", form: "10-K" }] } }; });
  assert.equal(r.interestSource.stage, 1);
  assert.equal(r.interestSource.kind, "reported");
  assert.equal(r.ttm.interest, 1.9e9);
  assert.ok(!r.confParts.some(([k]) => /Zins/.test(k)));
});

test("Zinsen Stufe 2: lückenlos gemeldete Teilperioden ergeben das Jahr; Lücke -> keine Stufe 2", () => {
  const q4 = { start: "2026-06-28", end: TTM_E, val: 0.52e9, filed: "2026-11-15", form: "10-K" };
  const r = tdgWith((g) => { g.InterestExpenseNonoperating.units.USD.push(q4); });
  assert.equal(r.interestSource.stage, 2);
  assert.equal(r.interestSource.how, "pieces");
  assert.ok(near(r.ttm.interest, 1.472e9 + 0.52e9, 1e6), String(r.ttm.interest));
  assert.match(r.interestSource.text, /^gemeldet, TTM aus \d lückenlosen Teilperioden/);
  // Lücke: Q4 beginnt einen Monat zu spät -> nicht lückenlos -> Schätzung (Stufe 3)
  const r2 = tdgWith((g) => { g.InterestExpenseNonoperating.units.USD.push({ ...q4, start: "2026-07-28", val: 0.35e9 }); });
  assert.equal(r2.interestSource.stage, 3);
});

test("Zinsen Stufe 3 nur plausibel: Schätzung unvereinbar mit den Quartalszinsen -> Stufe 4 (annualisiert)", () => {
  // Quartalszinsen halbiert: 1.473/2 in 3 Quartalen -> obere Grenze 1,25 × 736 × 4/3 ≈ 1.228 < 2.047
  const r = tdgWith((g) => { for (const e of g.InterestExpenseNonoperating.units.USD) e.val /= 2; });
  const s = r.interestSource;
  assert.equal(s.stage, 4);
  assert.equal(s.kind, "annualized");
  assert.ok(near(r.ttm.interest, (1.473e9 / 2) * 4 / 3, 1e6));
});

test("Zinsen Stufe 4: annualisierte Quartalszinsen (TDG ohne operatives Ergebnis: 1.473 × 4/3 ≈ 1.964), gekennzeichnet, Abzug ≥ Stufe 3", () => {
  const r = tdgWith((g) => { delete g.OperatingIncomeLoss; });
  const s = r.interestSource;
  assert.equal(s.stage, 4);
  assert.equal(s.n, 3);
  assert.ok(near(r.ttm.interest, 1.473e9 * 4 / 3, 1e6), String(r.ttm.interest));
  assert.equal(s.text, "annualisiert aus 3 Quartalen (01.10.2025–27.06.2026) – nicht gemeldet");
  assert.ok(!Number.isFinite(r.ttm.interestReported), "nie als gemeldet");
  const p = r.confParts.find(([k]) => k === "Zinsaufwand geschätzt");
  assert.ok(p && p[1] >= 0.5 && p[1] === 0.75);
  // gleiche Kennzeichnung in Hinweis und Bericht (Text aus derselben Funktion)
  assert.ok(r.dataIssues.some((x) => x.includes("annualisiert aus 3 Quartalen")));
  assert.equal(E.interestSourceText(s), s.text);
});

test("T2: Schulden > 5 % des Unternehmenswerts und kein Zinsaufwand -> Datenlücke mit Hinweis und Abzug 1,0", () => {
  // ShortTermBorrowings = 0 ergänzt (Audit 2D): Der Fall prüft den fehlenden Zinsaufwand bei vollständig bekannten Schulden
  const r = tdgWith((g) => { delete g.OperatingIncomeLoss; delete g.InterestExpenseNonoperating; g.ShortTermBorrowings = { units: { USD: [{ end: "2026-09-30", val: 0, filed: "2026-11-10", form: "10-K" }] } }; });
  assert.equal(r.interestSource.stage, null);
  assert.ok(!Number.isFinite(r.ttm.interest));
  assert.ok(r.ttm.debt > 0.05 * r.val.ev);
  assert.ok(r.confParts.some(([k, p]) => k === "Zinsaufwand fehlt trotz Schulden" && p === 1));
  assert.ok(r.caveats.some((c) => c.kind === "data" && /Zinsaufwand trotz Finanzschulden/.test(c.text)));
  assert.ok(r.dataIssues.some((x) => /Zinsaufwand trotz Finanzschulden/.test(x)));
  // ohne wesentliche Schulden keine Lücke
  for (const t of ["PLTR", "DECK"]) assert.ok(!R[t].confParts.some(([k]) => /Zins/.test(k)), t);
});

// ======================================================================= F2/T2: Vorsteuergewinn
test("F2 (umgekehrt): kein …BeforeIncomeTaxesForeign mehr; DECK und MCD mit Prüfwert Gewinn + Steuern", () => {
  // Bänder seit Audit 2B (M1/M2/M6): DECK 166 -> 151 $, MCD 191 -> 178 $ (siehe docs/vergleich-2026-12-korrektur-2b.md)
  for (const [t, want, lo, hi] of [["DECK", 0.228, 145, 158], ["MCD", 0.213, 172, 184]]) {
    const r = R[t], T = r.ttm;
    assert.ok(!r.tagsUsed.pretax.includes("IncomeLossFromContinuingOperationsBeforeIncomeTaxesForeign"), t);
    assert.equal(T.pretaxSrc.status, "derived", t);
    assert.ok(near(T.pretax, T._niReported + T.tax, 1), t);
    assert.ok(near(T.taxRate, want, 0.005), `${t}: ${T.taxRate}`);
    // Audit-Orientierung: DECK 154 -> 166, MCD 173 -> 191
    assert.ok(r.val.intrinsic.mid > lo && r.val.intrinsic.mid < hi, `${t}: ${r.val.intrinsic.mid}`);
  }
  assert.ok(R.DECK.years.filter((y) => y.taxRate === 0.35).length <= 1, "DECK nicht mehr an der Kappung");
});

test("T2: Vorsteuer weicht > 10 % vom Prüfwert ab -> Prüfwert und Hinweis; ≤ 10 % -> gemeldeter Wert", () => {
  const set = (k) => (g) => {
    const tag = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
    for (const e of g[tag].units.USD) e.val *= k;
  };
  const base = R.KO;
  const off = analyze("KO", (() => { const f = fx("KO"); set(1.2)(G(f.facts)); return f.facts; })());
  assert.equal(off.ttm.pretaxSrc.status, "check");
  assert.ok(near(off.ttm.pretax, base.ttm.pretaxSrc.chk, 1), "Prüfwert verwendet");
  assert.ok(off.dataIssues.some((x) => /^Vorsteuergewinn .*TTM .* weicht vom Prüfwert/.test(x)), off.dataIssues.join(" | "));
  const ok = analyze("KO", (() => { const f = fx("KO"); set(1.05)(G(f.facts)); return f.facts; })());
  assert.equal(ok.ttm.pretaxSrc.status, "reported");
  assert.ok(near(ok.ttm.pretax, base.ttm.pretax * 1.05, 1e7));
  // andere Periode (INTU: Tag nur bis GJ-Ende, TTM läuft weiter) -> Prüfwert, Hinweis ohne Abzug
  const intu = R.INTU.ttm.pretaxSrc;
  assert.equal(intu.status, "check");
  assert.ok(intu.periodEnd);
  assert.ok(R.INTU.dataIssues.some((x) => /stammt aus einer anderen Periode/.test(x)));
});

test("T2 an echten Daten: INTU 2016 – Prüfwert stimmt mit dem Ergebnis aufgegebener Geschäftsbereiche (173 Mio. $)", () => {
  // Vorher fehlte IncomeLossFromDiscontinuedOperationsNetOfTax in der Fixture: Prüfwert 12,6 % über dem gemeldeten Wert
  const y = R.INTU.years.find((x) => x.end === "2016-07-31");
  assert.equal(y.discOps, 173e6);
  assert.equal(y.pretaxSrc.status, "reported");
  assert.ok(y.pretaxSrc.dev < 0.001, String(y.pretaxSrc.dev));
  // in keinem Jahr einer Fixture weicht der gemeldete Vorsteuergewinn noch über 10 % vom Prüfwert ab
  for (const t of TICKERS) for (const x of R[t].years) assert.notEqual(x.pretaxSrc && x.pretaxSrc.status, "check", `${t} ${x.end}`);
});

test("T2: Prüfwert synthetisch – Minderheiten, aufgegebene Geschäftsbereiche, at-equity beim Tag ohne at-equity-Ergebnis", () => {
  const ck = (r) => E.checkPretax(r, null);
  // Gewinn inkl. Minderheiten (ProfitLoss) + Steuern
  let r = { end: "2025-12-31", pretax: 130, profitLoss: 100, tax: 30, revenue: 1000, src: {} };
  assert.equal(ck(r).status, "reported");
  // NetIncomeLoss + Minderheitenanteil; aufgegebene Bereiche herausgerechnet
  r = { end: "2025-12-31", pretax: 100, niParent: 90, niNci: 10, discOps: 20, tax: 20, revenue: 1000, src: {} };
  assert.equal(ck(r).status, "reported");
  assert.equal(r.pretaxSrc.chk, 100);
  // Tag ohne at-equity-Ergebnis: dieses abziehen
  r = { end: "2025-12-31", pretax: 100, niParent: 100, tax: 25, eqMethodInc: 25, revenue: 1000, src: { pretax: { tag: "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments" } } };
  assert.equal(ck(r).status, "reported");
  assert.equal(r.pretaxSrc.chk, 100);
  // Tag fehlt -> Prüfwert ohne Hinweis
  r = { end: "2025-12-31", niParent: 80, tax: 20, revenue: 1000, src: {} };
  assert.equal(ck(r).status, "derived");
  assert.equal(r.pretax, 100);
});

// ======================================================================= F3: Zinserträge im EK-Endwert
test("F3 (umgekehrt): PLTR – Endwert-Marge ohne Zinserträge auf das addierte Cash (seit 2B auf Vorsteuerbasis mit Grenzsteuersatz)", () => {
  const r = R.PLTR, a = r.val.assumptions, T = r.ttm;
  assert.equal(a.useFcff, false);
  // Gewinnmarge (2A): ohne Zinserträge nach Steuern, 50,3 % -> 46,3 %
  assert.ok(near(T.netMarginTv, (T.netIncome - T.intIncAT - T.eqIncUsed) / T.revenue, 1e-12));
  assert.ok(near(T.netMarginTv, 0.463, 0.002), String(T.netMarginTv));
  // Endwert seit Audit 2B (M1): (Vorsteuergewinn − Zinserträge) × (1 − tM) / Umsatz; die Zinserträge fehlen auch hier
  assert.equal(T.intIncStatus, "ok");
  assert.ok(near(T.pretaxMarginTv, (T.pretax - T.intInc) / T.revenue, 1e-12));
  assert.ok(T.pretaxMarginTv < T.pretax / T.revenue);
  assert.ok(near(a.path.om0, T.pretaxMarginTv, 1e-12), "Startmarge = Vorsteuer-Marge ohne Zinserträge");
  assert.ok(near(a.tv.margin, a.path.omT * (1 - a.tM), 1e-12));
  // explizite Phase, Endwert und Überleitung behandeln das Cash gleich: Zinserträge raus, Bestand in der Brücke
  assert.ok(near(T.fcfAdjOp, T.fcfAdj - T.intIncAT, 1));
  assert.ok(a.bridgeItems.find((x) => x.key === "cash").status === "applied");
});

test("F3: at-equity – wird der Buchwert addiert, fehlt das at-equity-Ergebnis in der Endwertmarge (synthetisch)", () => {
  const y = { netIncome: 100, revenue: 1000, intIncAT: 5, eqMethodAdd: true, eqMethodInc: 15, eqDistUsed: 8 };
  const m = (y.netIncome - y.intIncAT - y.eqMethodInc) / y.revenue;
  // derive() setzt dieselbe Größe; hier über eine minimale Periode geprüft
  const r = { end: "2025-12-31", revenue: 1000, netIncome: 100, tax: 25, pretax: 125, intInc: 6.6667, cash: 200, eqMethod: 500, eqDist: 8, eqMethodInc: 15, src: {} };
  E.derive(r, null);
  assert.ok(r.eqMethodAdd);
  assert.ok(near(r.netMarginTv, (100 - r.intIncAT - 15) / 1000, 1e-12));
  assert.ok(near(m, 0.08, 1e-12));
  // ohne at-equity-Ergebnis: ersatzweise die Ausschüttungen
  const r2 = { ...r, eqMethodInc: NaN, src: {} };
  E.derive(r2, null);
  assert.ok(near(r2.netMarginTv, (100 - r2.intIncAT - 8) / 1000, 1e-12));
});

// ======================================================================= F4: Aktienbasis und aktienbasierte Ansprüche
// KO mit vollständigen Angaben zur aktienbasierten Vergütung zum letzten GJ-Ende (synthetisch, keine echten KO-Daten)
const SBA = "ShareBasedCompensationArrangementByShareBasedPaymentAward";
function withSba(f, { nOut = 10e6, kOut = 40, nEx = 6e6, kEx = 30, nRsu = 5e6, uc = 150e6 } = {}) {
  const g = G(f.facts), e = (val, unit) => ({ units: { [unit]: [{ end: "2025-12-31", val, filed: "2026-02-20", form: "10-K" }] } });
  // null: Angabe fehlt – auch echte Werte der Fixture und Ersatz-Tags entfernen
  if (nOut === null) for (const t of Object.keys(g)) if (t.startsWith(SBA + "Options")) delete g[t];
  if (nRsu === null) { delete g[SBA + "EquityInstrumentsOtherThanOptionsNonvestedNumber"]; delete g[SBA + "NonOptionEquityInstrumentsOutstandingNumber"]; }
  if (uc === null) delete g.EmployeeServiceShareBasedCompensationNonvestedAwardsTotalCompensationCostNotYetRecognized;
  if (nOut !== null) {
    g[SBA + "OptionsOutstandingNumber"] = e(nOut, "shares");
    g[SBA + "OptionsOutstandingWeightedAverageExercisePrice"] = e(kOut, "USD/shares");
    g[SBA + "OptionsExercisableNumber"] = e(nEx, "shares");
    g[SBA + "OptionsExercisableWeightedAverageExercisePrice"] = e(kEx, "USD/shares");
  }
  if (nRsu !== null) g[SBA + "EquityInstrumentsOtherThanOptionsNonvestedNumber"] = e(nRsu, "shares");
  if (uc !== null) g.EmployeeServiceShareBasedCompensationNonvestedAwardsTotalCompensationCostNotYetRecognized = e(uc, "USD");
  return f;
}

test("F4: alle Instrumente synthetisch gegen einen von Hand hergeleiteten Wert je Aktie", () => {
  // Von Hand: Kurs 50, 100 Mio. ausstehende Aktien, Eigenkapitalwert 6.000 Mio. $
  //  ausübbare Optionen 6 Mio. zu 30: 6 × (50 − 30) = 120
  //  nicht ausübbare Optionen 4 Mio., Ausübungspreis (10 × 40 − 6 × 30)/4 = 55 > 50: innerer Wert 0
  //  nicht erdiente RSUs 5 Mio. × 50 = 250; noch nicht gebuchter Aufwand (UC) 150 steckt im SBC-Abzug -> 250 − 150 = 100
  //  erdiente, nicht ausgegebene Aktien: Überschuss der unverwässerten Zahl 8 Mio. − 6 Mio. ausübbare Optionen = 2 Mio.
  //  Anspruch 120 + 0 + 100 = 220; Aktienbasis 100 + 2 = 102; Wert je Aktie (6.000 − 220)/102 = 56,666…
  const fund = { sharesNow: 100e6, sharesNowKind: "dei", sharesNowDate: "2026-01-31",
    sba: { optOut: { val: 10e6, end: "2025-12-31" }, optOutK: { val: 40, end: "2025-12-31" }, optEx: { val: 6e6, end: "2025-12-31" },
      optExK: { val: 30, end: "2025-12-31" }, rsuNv: { val: 5e6, end: "2025-12-31" }, sbcUc: { val: 150e6, end: "2025-12-31" }, optOutEver: true, optExEver: true },
    tsm: { incr: 3e6, vested: 8e6, how: "diff", start: "2025-10-01", end: "2025-12-31" } };
  const sb = E.shareBasisOf(fund, { sbc: 80e6 }, 50);
  assert.equal(sb.kind, "detailed");
  assert.ok(near(sb.parts.kNv, 55, 1e-9));
  assert.ok(near(sb.parts.vEx, 120e6, 1) && sb.parts.vNv === 0 && near(sb.parts.vRsu, 250e6, 1));
  assert.ok(near(sb.claim, 220e6, 1), String(sb.claim));
  assert.ok(near(sb.shares, 102e6, 1), String(sb.shares));
  const perShare = (6000e6 - sb.claim) / sb.shares;
  assert.ok(near(perShare, 5780 / 102, 1e-9), String(perShare));
  // derselbe Weg in der vollständigen Analyse: Wert je Aktie = (Eigenkapitalwert − Anspruch)/Aktienbasis
  const r = analyze("KO", withSba(fx("KO")).facts), a = r.val.assumptions, S = r.price;
  const hand = 6e6 * (S - 30) + 4e6 * Math.max(0, S - 55) + Math.max(0, 5e6 * S - 150e6) - 0; // vNv + vRsu − UC
  assert.ok(near(r.shareBasis.claim, 6e6 * (S - 30) + 4e6 * Math.max(0, S - 55) + 5e6 * S - 150e6, 1), `${r.shareBasis.claim} vs ${hand}`);
  assert.ok(near(a.bridgePerShare, (a.bridgeEquity - r.shareBasis.claim) / r.shares, 1e-9));
  assert.ok(near(dcfMethod(r.val).mid, a.bridgePerShare, 1e-6 * a.bridgePerShare));
});

test("F4: keine Doppelzählung – jedes Instrument genau ein Erfassungsort", () => {
  const d = "2025-12-31";
  const fund = { sharesNow: 100e6, sharesNowKind: "dei",
    sba: { optOut: { val: 10e6, end: d }, optOutK: { val: 40, end: d }, optEx: { val: 6e6, end: d }, optExK: { val: 30, end: d }, rsuNv: { val: 5e6, end: d }, sbcUc: { val: 150e6, end: d }, optOutEver: true },
    tsm: { incr: 3e6, vested: 8e6, how: "diff" } };
  assert.equal(E.shareBasisOf(fund, { sbc: 80e6 }, 50).kind, "detailed");
  const sb = E.shareBasisOf(fund, { sbc: 80e6 }, 50);
  // Optionen/RSUs als Anspruch -> die TSM-Zusatzaktien (dieselben Instrumente) zählen NICHT zusätzlich in der Aktienzahl
  assert.equal(sb.incr, 0);
  assert.equal(sb.shares, 100e6 + 2e6);
  // ausübbare Optionen stecken bei der Zwei-Klassen-Methode in der unverwässerten Zahl: dort nicht noch einmal
  assert.equal(sb.vested, 8e6 - 6e6);
  // UC genau einmal: im SBC-Abzug; im Anspruch gekürzt. Ohne SBC-Abzug keine Kürzung.
  assert.equal(sb.parts.cover, 150e6);
  const noSbc = E.shareBasisOf(fund, { sbc: NaN }, 50);
  assert.equal(noSbc.parts.cover, 0);
  assert.ok(near(noSbc.claim - sb.claim, 150e6, 1));
  // Zuordnungstabelle: jedes Instrument genau einmal, mit genau einem Ort
  const rows = E.shareInstruments(sb);
  const names = rows.map((x) => x.inst);
  assert.equal(new Set(names).size, names.length);
  for (const x of rows) assert.ok(typeof x.where === "string" && x.where.length > 0, x.inst);
  const where = Object.fromEntries(rows.map((x) => [x.inst, x.where]));
  assert.match(where["Ausübbare Optionen"], /^Anspruch/);
  assert.match(where["Nicht erdiente RSUs/PSUs"], /^Anspruch/);
  assert.match(where["Künftige Zuteilungen"], /^SBC-Abzug/);
  assert.match(where["Noch nicht gebuchter Aufwand bestehender Zuteilungen (UC)"], /^SBC-Abzug/);
  // Näherungsmodus: Instrumente stecken in der Aktienzahl, kein Anspruch
  const tsm = E.shareBasisOf({ ...fund, sba: {} }, { sbc: 80e6 }, 50);
  assert.equal(tsm.kind, "tsm");
  assert.equal(tsm.claim, 0);
  assert.equal(tsm.shares, 100e6 + 3e6 + 8e6);
  assert.ok(E.shareInstruments(tsm).filter((x) => /Optionen|RSUs/.test(x.inst)).every((x) => /^Aktienzahl/.test(x.where)));
});

test("F4: fehlende Bausteine gekennzeichnet, mit Konfidenzwirkung, keine stillschweigende Null", () => {
  const base = { sharesNow: 100e6, sharesNowKind: "dei", sba: {} };
  // nur TSM: fehlende Angaben benannt; ab 2 % Zusatzaktien Abzug 0,25
  const a = E.shareBasisOf({ ...base, tsm: { incr: 3e6, vested: 0, how: "diff" } }, { sbc: 10e6 }, 50);
  assert.equal(a.kind, "tsm");
  assert.ok(a.missing.length >= 3);
  assert.equal(a.penalty, 0.25);
  const small = E.shareBasisOf({ ...base, tsm: { incr: 1e6, vested: 0, how: "diff" } }, { sbc: 10e6 }, 50);
  assert.equal(small.penalty, 0);
  // Zuwachs aus einer Vorperiode: Abzug 0,5
  assert.equal(E.shareBasisOf({ ...base, tsm: { incr: 3e6, vested: 0, how: "diff", prior: true } }, { sbc: 10e6 }, 50).penalty, 0.5);
  // keine verwässerte Zahl gemeldet, aber SBC: Verwässerung unbekannt -> 0,5 (nicht 0)
  assert.equal(E.shareBasisOf({ ...base, tsm: null }, { sbc: 10e6 }, 50).penalty, 0.5);
  assert.equal(E.shareBasisOf({ ...base, tsm: { incr: 0, vested: 0, how: "basicOnly" } }, { sbc: 10e6 }, 50).penalty, 0.5);
  // SBC gar nicht gemeldet: ebenfalls unbekannt (nicht 0); gemeldete SBC von 0: keine Verwässerung zu erwarten
  const unk = E.shareBasisOf({ ...base, tsm: { incr: 0, vested: 0, how: "basicOnly" } }, { sbc: NaN }, 50);
  assert.equal(unk.penalty, 0.5);
  assert.ok(unk.missing.some((x) => /SBC/.test(x)));
  assert.equal(E.shareBasisOf({ ...base, tsm: { incr: 0, vested: 0, how: "basicOnly" } }, { sbc: 0 }, 50).penalty, 0);
  // XOM: weder SBC noch verwässerte Zahl in den Company Facts -> gekennzeichnet, Abzug 0,5
  assert.equal(R.XOM.shareBasis.kind, "basicOnly");
  assert.ok(R.XOM.confParts.some(([k, p]) => k === "Aktienbasis (Verwässerung)" && p === 0.5));
  assert.ok(R.XOM.dataIssues.some((x) => /SBC\) nicht gemeldet/.test(x)));
  assert.ok(R.XOM.shareBasis.instruments.find((x) => x.inst === "Künftige Zuteilungen").missing);
  // unvollständige Detailangaben (UC fehlt) -> kein Detailmodus, Näherung bleibt
  const partial = analyze("KO", withSba(fx("KO"), { uc: null }).facts);
  assert.equal(partial.shareBasis.kind, "tsm");
  assert.ok(partial.shareBasis.missing.some((x) => /UC/.test(x)));
  // PLTR: Näherung wesentlich (7 %) -> Abzug und Hinweis
  assert.ok(R.PLTR.confParts.some(([k, p]) => k === "Aktienbasis (Verwässerung)" && p === 0.25));
  assert.ok(R.PLTR.dataIssues.some((x) => /Aktienbasis nur Näherung/.test(x)));
});

test("F4 an echten Daten: Detailmodus nur mit vollständigen Anhangangaben zu einem Stichtag (MCD), sonst gekennzeichnete Näherung", () => {
  // Stand der Fixtures (Einreichungen bis 06.12.2026): nur MCD meldet Optionen, ausübbare Optionen, RSUs und UC vollständig
  assert.deepEqual(TICKERS.filter((t) => R[t].shareBasis.kind === "detailed"), ["MCD"]);
  const m = R.MCD.shareBasis, S = R.MCD.price;
  assert.equal(m.sba.asOf, "2025-12-31");
  // 10-K 2025: 8,8 Mio. Optionen (Ø 228,19 $), davon 6,3 Mio. ausübbar (Ø 203,92 $), 1,2 Mio. nicht erdiente RSUs, UC 198 Mio. $
  assert.deepEqual([m.sba.nOut, m.sba.kOut, m.sba.nEx, m.sba.kEx, m.sba.nRsu, m.sba.uc], [8.8e6, 228.19, 6.3e6, 203.92, 1.2e6, 198e6]);
  // von Hand: nicht ausübbare Optionen 2,5 Mio. zu (8,8 × 228,19 − 6,3 × 203,92) / 2,5 = 289,35 $ > Kurs -> innerer Wert 0;
  // UC kürzt nur den Anspruch nicht erdienter Instrumente (RSUs 1,2 Mio. × Kurs), höchstens bis 0
  const kNv = (8.8e6 * 228.19 - 6.3e6 * 203.92) / 2.5e6;
  assert.ok(near(m.parts.kNv, kNv, 1e-6) && kNv > S);
  const hand = 6.3e6 * (S - 203.92) + 0 + 1.2e6 * S - Math.min(198e6, 1.2e6 * S);
  assert.ok(near(m.claim, hand, 1), `${m.claim} vs ${hand}`);
  // keine Doppelzählung: gemeldete TSM-Zusatzaktien (1,7 Mio.) nicht in der Aktienzahl, Instrumente nur als Anspruch
  assert.ok(near(m.tsm.incr, 1.7e6, 1));
  assert.equal(m.incr, 0);
  assert.equal(m.shares, m.basic + m.vested + m.other);
  assert.ok(near(R.MCD.val.mcap, S * m.shares + m.claim, 1));
  assert.ok(R.MCD.ttm.sbc > 0, "SBC-Abzug im Cashflow trägt künftige Zuteilungen und den UC");
  // Näherung bei allen anderen bewertbaren Firmen, fehlende Bausteine benannt (Datenlücken der Company Facts)
  const miss = (t) => R[t].shareBasis.missing.join("; ");
  assert.match(miss("NVDA"), /^Optionen \(Anzahl/);
  assert.equal(miss("KO"), "nicht erdiente RSUs/PSUs (Anzahl)");
  assert.equal(miss("INTU"), "noch nicht gebuchter Vergütungsaufwand (UC)");
  assert.equal(miss("PLTR"), "nicht erdiente RSUs/PSUs (Anzahl)");
  for (const t of ["TDG", "AAPL", "INTC", "JPM", "O"]) assert.match(miss(t), /Optionen/, t);
});

test("F4: Ersatz-Tags und gemeinsamer Stichtag der Anhangangaben (NVDA, PLTR)", () => {
  // NVDA meldet RSUs/PSUs nur als ausstehende Nicht-Options-Instrumente (189 Mio., 10-K zum 25.01.2026); UC auch im 10-Q.
  // Gemeinsamer Stichtag: 25.01.2026 (UC 14,8 Mrd. $), nicht der jüngere UC-Wert (19,4 Mrd. $) zu einem anderen Stichtag
  const n = R.NVDA.shareBasis.sba;
  assert.equal(n.nRsu, 189e6);
  assert.equal(n.asOf, "2026-01-25");
  assert.equal(n.uc, 14.8e9);
  // PLTR: ausübbare Optionen nur als „erdient und erwartet erdient, davon ausübbar“ gemeldet; Stichtag des 10-K (UC nur dort)
  const p = R.PLTR.shareBasis.sba;
  assert.equal(p.asOf, "2025-12-31");
  assert.ok(p.nEx > 0 && p.nEx <= p.nOut && Number.isFinite(p.kEx), JSON.stringify(p));
  // synthetisch: Angaben zu verschiedenen Stichtagen ohne gemeinsamen Stichtag -> kein Detailmodus
  const f = withSba(fx("KO"));
  G(f.facts).EmployeeServiceShareBasedCompensationNonvestedAwardsTotalCompensationCostNotYetRecognized.units.USD[0].end = "2026-06-30";
  const r = analyze("KO", f.facts);
  assert.equal(r.shareBasis.kind, "tsm");
});

test("F4: Zusatzaktien aus Termingeschäften über eigene Aktien und Optionsscheinen gehören zur Aktienbasis (O; synthetisch)", () => {
  // Realty Income Q3 2026: 0,665 Mio. aus Vergütung + 1,189 Mio. aus Termingeschäften (Forward-Verkäufe eigener Aktien)
  const o = R.O.shareBasis;
  assert.equal(o.tsm.how, "tag");
  assert.ok(near(o.other, 1.189e6, 1) && near(o.incr, 0.665e6 + 1.189e6, 1), `${o.incr} / ${o.other}`);
  assert.ok(near(o.shares, o.basic + o.incr, 1));
  assert.equal(E.shareInstruments(o).find((x) => /Termingeschäfte/.test(x.inst)).where, "Aktienzahl (Zusatzaktien nach TSM), in den Zusatzaktien enthalten");
  // Wandelanleihen: gemeldete Zusatzaktien aus Wandlung stecken in der verwässerten Zahl, sind aber schon als Schulden
  // Anspruch -> aus der Differenz herausgerechnet (NVDA, Differenzmethode, synthetisch 20 Mio. im jüngsten Quartal)
  const nv = analyze("NVDA", (() => { const f = fx("NVDA"); G(f.facts).IncrementalCommonSharesAttributableToConversionOfDebtSecurities = { units: { shares: [{ start: "2026-04-27", end: "2026-07-26", val: 20e6, filed: "2026-08-26", form: "10-Q" }] } }; return f.facts; })());
  assert.equal(nv.shareBasis.tsm.how, "diff");
  assert.ok(near(nv.shareBasis.tsm.conv, 20e6, 1));
  assert.ok(near(nv.shareBasis.incr, R.NVDA.shareBasis.incr - 20e6, 1), String(nv.shareBasis.incr));
  // Differenzmethode (verwässert − unverwässert) enthält Termingeschäfte/Optionsscheine bereits: kein zweites Mal
  const diff = E.shareBasisOf({ sharesNow: 100e6, sharesNowKind: "dei", sba: {}, tsm: { incr: 3e6, other: 1e6, vested: 0, how: "diff" } }, { sbc: 10e6 }, 50);
  assert.equal(diff.shares, 103e6);
  // Detailmodus: Optionen/RSUs als Anspruch, Termingeschäfte/Optionsscheine weiter als Zusatzaktien
  const sba = { optOut: { val: 10e6, end: "2025-12-31" }, optOutK: { val: 40, end: "2025-12-31" }, optEx: { val: 6e6, end: "2025-12-31" },
    optExK: { val: 30, end: "2025-12-31" }, rsuNv: { val: 5e6, end: "2025-12-31" }, sbcUc: { val: 150e6, end: "2025-12-31" } };
  const det = E.shareBasisOf({ sharesNow: 100e6, sharesNowKind: "dei", sba, tsm: { incr: 9e6, other: 2e6, vested: 0, how: "tag" } }, { sbc: 80e6 }, 50);
  assert.equal(det.kind, "detailed");
  assert.equal(det.shares, 102e6);
});

test("F4 (umgekehrt): eine Aktienbasis für Wert je Aktie, Börsenwert, D/E, Reverse-DCF und Multiples", () => {
  for (const [t, min] of [["PLTR", 0.06], ["TDG", 0.02]]) {
    const r = R[t], v = r.val, a = v.assumptions;
    assert.ok(r.shares / r.sharesBasic - 1 > min, `${t}: ${r.shares} vs ${r.sharesBasic}`);
    assert.ok(near(v.mcap, r.price * r.shares + (r.ttm.shareClaim || 0), 1), t + " Börsenwert");
    assert.ok(near(a.de, a.D / v.mcap, 1e-12), t + " D/E");
    assert.ok(near(a.bridgePerShare, (a.bridgeEquity - (r.ttm.shareClaim || 0)) / r.shares, 1e-9), t + " Wert je Aktie");
    // historische Multiples: verwässerte Durchschnittszahl je Jahr (das TSM-Gegenstück der Aktienbasis)
    const i = v.hist.length - 1, y = r.years[i];
    if (Number.isFinite(v.hist[i].price)) assert.ok(near(v.hist[i].pb, v.hist[i].price * y.sharesDil / y.equityCommon, 1e-9) || !(y.equityCommon > 0), t);
  }
  // PLTR: Aktienbasis 2.409 + 168 Mio. Zusatzaktien nach TSM; Wert −6 … −7 % gegenüber der Deckblattzahl
  const p = R.PLTR.shareBasis;
  assert.equal(p.kind, "tsm");
  assert.ok(near(p.incr, 168.2e6, 0.5e6), String(p.incr));
  // TDG: Zwei-Klassen-Methode – erdiente Optionen stecken in der unverwässerten Zahl (57,6 Mio. bei 54,6 Mio. ausstehend)
  assert.ok(near(R.TDG.shareBasis.vested, 1.28e6, 0.05e6), String(R.TDG.shareBasis.vested));
});

test("F4: veraltete Deckblatt-Aktienzahl ist keine aktuelle Aktienbasis (F: Stand 2011; KO synthetisch)", () => {
  // Ford meldet die Deckblattzahl seit 2011 nur noch je Aktiengattung (nicht in den Company Facts): 3.727 Mio. vom
  // 28.04.2011 bestanden die Plausibilitätsprüfung gegen die verwässerte Zahl, waren aber 15 Jahre alt
  const f = R.F.shareBasis;
  assert.equal(f.stale.date, "2011-04-28");
  assert.notEqual(f.basicKind, "dei");
  assert.equal(f.kind, "diluted");
  assert.ok(near(R.F.shares, 4076e6, 1e6), String(R.F.shares));
  assert.ok(R.F.dataIssues.some((x) => /veraltet/.test(x)));
  // synthetisch: KO ohne Deckblattangaben der letzten 400 Tage vor dem Bilanzstichtag -> Rückfall, gekennzeichnet
  const k = fx("KO");
  const dei = k.facts.facts.dei.EntityCommonStockSharesOutstanding.units.shares;
  k.facts.facts.dei.EntityCommonStockSharesOutstanding.units.shares = dei.filter((e) => e.end < "2025-08-01");
  const r = analyze("KO", k.facts);
  assert.ok(r.shareBasis.stale && r.shareBasis.stale.date < "2025-08-01");
  assert.notEqual(r.shareBasis.basicKind, "dei");
  assert.ok(near(r.shares, r.ttm.sharesDil, 1), `${r.shares} vs ${r.ttm.sharesDil}`);
  assert.ok(r.dataIssues.some((x) => /Aktienbasis nur Näherung.*veraltet/.test(x)));
  // aktuelle Deckblattangabe (Normalfall): keine Kennzeichnung
  assert.equal(R.KO.shareBasis.stale, null);
  assert.equal(R.KO.shareBasis.basicKind, "dei");
});

// ======================================================================= T1: SEC-Begrenzung
function maxInWindow(times, w = 1000) {
  const s = [...times].sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; i < s.length; i++) { while (s[i] - s[j] > w) j++; best = Math.max(best, i - j + 1); }
  return best;
}
test("T1 (umgekehrt): nie mehr als 10 SEC-Freigaben in einem 1-s-Fenster – nach Ruhephase und unter Dauerlast", () => {
  let now = 0;
  const g = new SlidingWindowGate({ now: () => now });
  const A = []; for (let i = 0; i < 30; i++) { const s = g.take(); if (s.ok) A.push(now + s.delayMs); }
  assert.ok(maxInWindow(A) <= 10, `Spitze: ${maxInWindow(A)}`);
  now = 0; const g2 = new SlidingWindowGate({ now: () => now }); const B = [];
  for (let t = 0; t < 10000; t += 50) { now = t; const s = g2.take(); if (s.ok) B.push(t + s.delayMs); }
  assert.ok(maxInWindow(B) <= 10, `Dauerlast inkl. Lastbeginn: ${maxInWindow(B)}`);
});

test("T1 (umgekehrt): kein Rückfall auf eine Begrenzung je Instanz – fehlt das Durable Object, kein SEC-Abruf (503)", async () => {
  const src = fs.readFileSync(path.join(root, "worker.js"), "utf8");
  assert.ok(!/localGate/.test(src), "kein localGate im Worker");
  const orig = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => (calls++, new Response("{}"));
  try {
    const req = new Request("https://ez.example.workers.dev/api?u=" + encodeURIComponent("https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json"));
    const r = await worker.fetch(req, { SEC_UA: "EZ-Stock-Tool test@example.com" }, null);
    assert.equal(r.status, 503);
    assert.ok(Number(r.headers.get("Retry-After")) > 0);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = orig; }
});
