// Regressionstests zu Audit 2D – Befunde C1 (Vollständigkeit der Finanzschulden), C2 (Finance Leases je Fristigkeit),
// C3 (FFO nach Nareit) und C4 (Rückrechnung der Banken an den Modellgrenzen).
// Ausführen: npm test. Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/audit-2d.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..");
const html = fs.readFileSync(process.env.ENGINE_HTML || path.join(root, "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const appJs = html.match(/<script id="app">([\s\S]*?)<\/script>/)[1];
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const raw = (n) => fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8");
const fx = (n) => JSON.parse(raw(n));
const bench = E.parseYahoo(fx("SPY"));
const rf = E.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const TICKERS = ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"];
const run = (t, f, o = {}) => {
  if (o.gaap) o.gaap(f.facts.facts["us-gaap"], f);
  const prices = E.parseYahoo(f.yahoo);
  if (o.price) prices.price = o.price;
  return E.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices, bench, rf, damo, settings: {} });
};
const analyze = (t, o) => run(t, fx(t), o);
const memo = {}, R = new Proxy({}, { get: (_, t) => (memo[t] = memo[t] || analyze(t)) });
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg || ""} ${a} statt ${b}`);
const M = 1e6, B = 1e9;
const inst = (...l) => ({ units: { USD: l.map(([end, val]) => ({ end, val, form: "10-Q", filed: "2026-10-25" })) } });
const flow = (rows) => ({ units: { USD: rows.map(([start, end, val]) => ({ start, end, val, form: "10-K", filed: end })) } });

// INTU ohne Schulden- und Finance-Lease-Tags als neutrale Grundlage; BAL = Bilanzstichtag des TTM
const DEBT_TAGS = ["LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations", "LongTermNotesPayable", "SeniorLongTermNotes", "LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent", "DebtCurrent", "LongTermDebt",
  "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities", "DebtLongtermAndShorttermCombinedAmount", "DebtInstrumentCarryingAmount", "ShortTermBorrowings", "CommercialPaper", "OtherShortTermBorrowings", "NotesPayable",
  "SecuredDebt", "UnsecuredDebt", "SeniorNotes", "LineOfCredit", "LongTermLineOfCredit", "FinanceLeaseLiability", "FinanceLeaseLiabilityCurrent", "FinanceLeaseLiabilityNoncurrent"];
const BAL = "2026-10-31";
const debt = (tags, more) => analyze("INTU", { gaap: (g) => {
  for (const k of DEBT_TAGS) delete g[k];
  for (const [k, v] of Object.entries(tags)) g[k] = Array.isArray(v) ? inst(...v) : inst([BAL, v]);
  if (more) more(g);
} });
const noDebtNumber = (r, n) => {
  const a = r.val.assumptions;
  assert.equal(r.ttm.debtKnown, false, n); assert.ok(Number.isNaN(r.ttm.debt), n + ": kein Schuldenbetrag"); assert.equal(a.useFcff, false, n + ": kein FCFF/WACC");
  assert.equal(a.wacc, null, n); assert.equal(a.D, 0, n);
  for (const k of ["netDebt", "roic", "investedCap"]) assert.ok(Number.isNaN(r.ttm[k]), `${n}: ${k}`);
  assert.ok(Number.isNaN(r.val.ev), n + ": kein EV");
  assert.ok(!r.val.methods.some((m) => ["evebit", "evs"].includes(m.key)), n + ": keine EV-Multiples");
  // Audit 2E (N4): Sperrt die Lücke den inneren Wert, ist sie der einzige Posten und zählt voll
  assert.ok(r.confParts.some(([k, p]) => /^Finanzschulden un|^Wesentliche Schuldenlücke/.test(k) && p >= 0.25), n + ": Konfidenzabzug");
};

// ======================================================================= C1 – Vollständigkeit der Finanzschulden
test("C1: Null eines Teil-Tags belegt keine Schuldenfreiheit (Fälle a und b)", () => {
  for (const k of ["LongTermNotesPayable", "DebtInstrumentCarryingAmount", "LongTermDebtNoncurrent", "LongTermDebtCurrent", "CommercialPaper", "NotesPayable", "ShortTermBorrowings"]) {
    const r = debt({ [k]: 0 });
    assert.equal(r.ttm.debtStatus, "unknown", k); noDebtNumber(r, k);
  }
});

test("C1: LongTermDebtNoncurrent = 0 neben LongTermDebt = 5 Mrd. ergibt 5 Mrd., nicht 0 (Fall c)", () => {
  // ohne Angabe zu kurzfristigen Krediten bleibt der Betrag Mindestbetrag bzw. Näherung
  const c = debt({ LongTermDebtNoncurrent: 0, LongTermDebt: 5 * B });
  assert.notEqual(c.ttm.debtStatus, "zero"); assert.equal(c.ttm.debtPart, 5 * B);
  const full = debt({ LongTermDebtNoncurrent: 0, LongTermDebt: 5 * B, ShortTermBorrowings: 0 });
  assert.equal(full.ttm.debtStatus, "reported"); assert.equal(full.ttm.debt, 5 * B); assert.equal(full.val.assumptions.useFcff, true);
});

test("C1: nur CommercialPaper = 1 Mrd. ist ein bekannter Teilbetrag, keine Gesamtverschuldung (Fall d)", () => {
  const r = debt({ CommercialPaper: 1 * B });
  assert.equal(r.ttm.debtStatus, "partial"); assert.equal(r.ttm.debtPart, 1 * B); assert.ok(r.ttm.debtBound > 10 * B);
  noDebtNumber(r, "CP");
  assert.ok(r.caveats.some((c) => c.kind === "data" && /Finanzschulden unvollständig/.test(c.text) && /mindestens/.test(c.text) && /höchstens/.test(c.text)));
  // dasselbe für jedes einzelne Instrument
  for (const k of ["NotesPayable", "LongTermNotesPayable", "SeniorNotes", "DebtInstrumentCarryingAmount", "LineOfCredit", "SecuredDebt", "UnsecuredDebt", "OtherShortTermBorrowings", "DebtCurrent"])
    assert.equal(debt({ [k]: 1 * B }).ttm.debtStatus, "partial", k);
});

test("C1: vollständige, widerspruchsfreie Schulden – jede Tag-Kombination ergibt denselben Betrag und FCFF/WACC", () => {
  const cases = {
    "Gesamt-Tag": { DebtLongtermAndShorttermCombinedAmount: 7 * B },
    "langfristig + DebtCurrent": { LongTermDebtNoncurrent: 5 * B, DebtCurrent: 2 * B },
    "langfristig + fällig + Kredite": { LongTermDebtNoncurrent: 5 * B, LongTermDebtCurrent: 1.5 * B, ShortTermBorrowings: 0.5 * B },
    "LongTermDebt + Kredite": { LongTermDebt: 6.5 * B, ShortTermBorrowings: 0.5 * B },
    "alles zusammen": { DebtLongtermAndShorttermCombinedAmount: 7 * B, LongTermDebt: 6.5 * B, LongTermDebtNoncurrent: 5 * B, LongTermDebtCurrent: 1.5 * B, DebtCurrent: 2 * B, ShortTermBorrowings: 0.5 * B, CommercialPaper: 0.5 * B, NotesPayable: 6 * B },
    "LongTermDebt + fällig + DebtCurrent": { LongTermDebt: 6.5 * B, LongTermDebtCurrent: 1.5 * B, DebtCurrent: 2 * B },
  };
  for (const [n, t] of Object.entries(cases)) {
    const r = debt(t), a = r.val.assumptions;
    assert.equal(r.ttm.debtStatus, "reported", n); close(r.ttm.debt, 7 * B, 1e-12, n); assert.ok(a.useFcff, n);
    close(a.wD, 7 * B / (7 * B + r.val.mcap), 1e-12, n); close(r.val.ev, r.val.mcap + 7 * B - r.ttm.cashAll + a.claims.total, 1e-9, n);
    assert.ok(!r.confParts.some(([k]) => /Finanzschulden/.test(k)), n);
  }
});

test("C1: belegte Schuldenfreiheit nur mit voller Abdeckung und ohne Widerspruch", () => {
  for (const t of [{ LongTermDebtNoncurrent: 0, DebtCurrent: 0 }, { LongTermDebt: 0, ShortTermBorrowings: 0 }, { DebtLongtermAndShorttermCombinedAmount: 0 }, { LongTermDebtNoncurrent: 0, LongTermDebtCurrent: 0, ShortTermBorrowings: 0 }]) {
    const r = debt(t), n = JSON.stringify(t);
    assert.equal(r.ttm.debtStatus, "zero", n); assert.equal(r.ttm.debt, 0, n); assert.ok(r.val.assumptions.useFcff, n); assert.equal(r.val.assumptions.wD, 0, n);
  }
  const w = debt({ LongTermDebtNoncurrent: 0, DebtCurrent: 0, NotesPayable: 3 * B });
  assert.equal(w.ttm.debtStatus, "partial"); assert.equal(w.ttm.debtPart, 3 * B);
});

test("C1: widersprüchliche Gesamt- und Teilbeträge -> Datenlücke, höherer belegter Betrag als Untergrenze", () => {
  for (const [t, lo] of [[{ LongTermDebt: 4 * B, LongTermDebtNoncurrent: 6 * B, ShortTermBorrowings: 0 }, 6 * B], [{ LongTermDebt: 9 * B, LongTermDebtNoncurrent: 5 * B, LongTermDebtCurrent: 1 * B, ShortTermBorrowings: 0 }, 9 * B],
    [{ LongTermDebtNoncurrent: 5 * B, DebtCurrent: 0, CommercialPaper: 1 * B }, 6 * B], [{ LongTermDebtNoncurrent: 5 * B, DebtCurrent: 1 * B, DebtInstrumentCarryingAmount: 12 * B }, 12 * B]]) {
    const r = debt(t), n = JSON.stringify(t);
    assert.equal(r.ttm.debtStatus, "partial", n); assert.ok(r.ttm.debtConflict.length, n); close(r.ttm.debtPart, lo, 1e-12, n); noDebtNumber(r, n);
  }
});

test("C1: veraltete und periodenfremde Angaben zählen nicht zum Stichtag", () => {
  const old = debt({ LongTermDebtNoncurrent: [["2025-07-31", 5 * B]], DebtCurrent: [["2025-07-31", 1 * B]] });
  assert.equal(old.ttm.debtStatus, "unknown"); assert.equal(old.ttm.debtPart, 0); noDebtNumber(old, "alt");
  // nur die kurzfristige Seite ist veraltet: der alte Wert ersetzt den fehlenden nicht, er ist nur die Schätzgröße P
  const st = debt({ LongTermDebt: [[BAL, 5 * B]], ShortTermBorrowings: [["2026-07-31", 0.3 * B]] });
  assert.equal(st.ttm.debtStatus, "approx"); assert.equal(st.ttm.debt, 5 * B); close(st.val.assumptions.debtGap.P, 0.3 * B, 1e-12);
});

test("C1: keine Doppelzählung – fälliger Teil, bereits als langfristig klassifizierte Kredite, MCD GJ 2025", () => {
  assert.equal(debt({ LongTermDebt: 7 * B, LongTermDebtNoncurrent: 5 * B, LongTermDebtCurrent: 2 * B, ShortTermBorrowings: 0 }).ttm.debt, 7 * B);
  assert.equal(debt({ LongTermDebt: 7 * B, LongTermDebtNoncurrent: 7 * B, LongTermDebtCurrent: 2 * B, ShortTermBorrowings: 1 * B }).ttm.debt, 7 * B, "umklassifiziert");
  const y = R.MCD.years.find((x) => x.end === "2025-12-31");
  close(y.debt - y.flAdded, 39973 * M, 1e-9, "MCD: 725 + 798 Mio. stecken im langfristigen Betrag"); assert.ok(y.debtNotes.length);
});

test("C1: Schätzgröße P und Obergrenze B getrennt; pessimistischer Wert = unabhängige Neuberechnung mit P", () => {
  for (const t of ["KO", "TDG", "MCD", "AAPL", "INTU"]) {
    const r = R[t], a = r.val.assumptions, g = a.debtGap, T = r.ttm;
    assert.equal(T.debtStatus, "approx", t); assert.ok(g.P > 0 && g.P <= g.B, t); assert.ok(a.useFcff, t);
    // unabhängig: Beta, EK-Kosten, WACC, Überleitung mit D + P; Fremdkapitalzins unverändert
    const mc = r.val.mcap, D = T.debt + g.P, beta = a.industry.buUse * (1 + (1 - a.tM) * (D + a.L) / mc), re = a.rf + beta * a.erp, wD = D / (D + mc);
    const w = (1 - wD) * re + wD * a.rd * (1 - a.tM), disc = typeof a.disc === "number" ? w : { r: w, rT: a.rT };
    const at = (s, lv) => (E.dcfNopat({ ...a.path, ...(a.path.kind === "level" ? { rev0: a.path.rev0 * s.m } : { omT: a.path.omT * s.m }), g0: s.g }, disc).pv - a.bridge - g.P - (T.shareClaim || 0)) / r.shares;
    close(g.low, at(a.scen.bear), 1e-9, t + " pessimistisch"); close(r.val.intrinsic.low, Math.min(g.low, a.lowPlain), 1e-12, t);
    close(g.effect, Math.abs((at(a.scen.base) * r.shares + (T.shareClaim || 0)) / a.dcfEquity - 1), 1e-9, t + " Wirkung");
    // die Unsicherheit wird einmal abgezogen: Spannweite ohne P, eigener Abzug nach Wirkung
    close(r.confInputs.width, (r.val.intrinsic.high - a.lowPlain) / 2 / r.val.intrinsic.mid, 1e-12, t);
    const p = r.confParts.filter(([k]) => /schulden/i.test(k));
    assert.ok(p.length <= 1 && (!p.length || p[0][0] === "Finanzschulden teilweise geschätzt"), t);
    assert.ok(r.dataIssues.some((x) => /sind eine Näherung/.test(x) && /Obergrenze/.test(x)), t);
  }
  assert.match(R.KO.dataIssues.find((x) => /sind eine Näherung/.test(x)), /keine Obergrenze/);
});

test("C1: Wesentlichkeit – bis 5 % Näherung, 5–10 % nur mit Gegenbeleg, darüber unvollständig", () => {
  const at = (p, more = {}) => debt({ LongTermDebt: 5 * B, ShortTermBorrowings: [["2026-07-31", p]], ...more });
  const small = at(2 * B); assert.equal(small.ttm.debtStatus, "approx"); assert.ok(small.val.assumptions.debtGap.effect < 0.05);
  const big = at(9 * B); // B begrenzt P; ohne Gegenbeleg
  assert.ok(big.val.assumptions.debtGap.effect > 0.05); assert.equal(big.ttm.debtStatus, "partial"); noDebtNumber(big, "groß");
  assert.match(big.ttm.debtWhy, /Wirkung/);
  // Gegenbeleg: letzte Angabe 0 und Bruttobetrag passt
  const g = debt({ LongTermDebt: 5 * B, DebtInstrumentCarryingAmount: 5.03 * B, ShortTermBorrowings: [["2023-07-31", 0]] });
  assert.ok(g.val.assumptions.debtGap.effect > 0.05 && g.val.assumptions.debtGap.support); assert.equal(g.ttm.debtStatus, "approx");
  assert.deepEqual([E.DEBT_GAP.ok, E.DEBT_GAP.max], [0.05, 0.1]);
});

test("C1: qualitativer Widerspruch schließt die Näherung auch unter 5 % aus", () => {
  const base = { LongTermDebt: 5 * B, ShortTermBorrowings: [["2026-07-31", 0.1 * B]] };
  const ok = debt(base); assert.equal(ok.ttm.debtStatus, "approx");
  // Zinsaufwand passt nicht zur bekannten Schuld (über 15 %)
  const r = debt(base, (g) => { for (const k of Object.keys(g)) if (/^InterestExpense/.test(k)) for (const e of g[k].units.USD) e.val *= 4; });
  const g = r.val.assumptions.debtGap;
  assert.ok(g.effect < 0.05, String(g.effect)); assert.equal(r.ttm.debtStatus, "partial"); assert.match(g.reasons.join(), /spricht für fehlende Schulden/); noDebtNumber(r, "Zins");
});

test("C1: Nettokreditaufnahme – vollständig, teilweise, fehlend, periodenfremd", () => {
  const Y = { end: "2026-12-31", isTTM: false };
  assert.deepEqual([E.netBorrowing({ ...Y, nbAllIn: 50, nbAllOut: 30 }).status, E.netBorrowing({ ...Y, nbAllIn: 50, nbAllOut: 30 }).val], ["full", 20]);
  assert.equal(E.netBorrowing({ ...Y, nbLtIn: 50, nbLtOut: 30, nbSt: -5 }).val, 15);
  const p = E.netBorrowing({ ...Y, nbLtIn: 50, nbLtOut: 30 });
  assert.equal(p.status, "partial"); assert.ok(Number.isNaN(p.val)); assert.deepEqual(p.missing, ["kurzfristig netto"]);
  assert.equal(E.netBorrowing({ ...Y }).status, "none");
  const t = { end: "2026-09-30", isTTM: true, nbAllIn: 50, nbAllOut: 30 };
  assert.equal(E.netBorrowing({ ...t, flowEnd: { nbAllIn: "2026-09-30", nbAllOut: "2026-09-30" } }).status, "full");
  assert.equal(E.netBorrowing({ ...t, flowEnd: { nbAllIn: "2026-09-30", nbAllOut: "2025-12-31" } }).status, "partial", "periodenfremd");
});

const nka = (nb, cf = 100, x = {}) => E.assessNka({ years: nb.map((v, i) => ({ end: `${2023 + i}-12-31`, fcfAdj: cf, nb: { status: "full", val: v } })), ttm: { debtKnown: false, debtPart: 0, debtBound: 50, nb: { status: "none" }, ...x } }, { assumptions: { dcfEquity: 1000 } });
test("C1: gegenläufige Nettokreditaufnahme mit Mittelwert 0 – Betrag und Schwankung ausgewiesen, sperren allein nicht", () => {
  const o = nka([40, -80, 40]);
  assert.equal(o.mean, 0); close(o.abs, 160 / 3, 1e-12); assert.equal(o.range, 120);
  assert.ok(o.accept && o.volatile); assert.match(o.text, /mittlerer Betrag/); assert.match(o.text, /Schwankungsbreite/);
  // in der Grauzone (5–10 %) geben sie den Ausschlag
  assert.ok(nka([7, 7, 7]).accept); assert.ok(!nka([47, -33, 7]).accept);
  assert.ok(!nka([20, 20, 20]).accept, "wesentlicher Mittelwert"); assert.ok(!nka([1, 1, 1], -5).accept, "nicht eingrenzbar");
});

test("C1: Eigenkapitalebene – Annahme sichtbar; wesentliche Lücke ergibt keinen inneren Wert", () => {
  for (const t of ["DECK", "PLTR"]) {
    const r = R[t]; assert.ok(r.val.intrinsic, t); assert.match(r.val.assumptions.nka.text, /konstanter Schuldenstand \(Nettokreditaufnahme = 0\), kein vollständiger FCFE/);
    assert.match(r.val.assumptions.bridgeItems.find((x) => x.key === "debt").note, /Nettokreditaufnahme = 0/); assert.match(r.caveats[0].text, /Nettokreditaufnahme/);
  }
  const r = debt({}); // Obergrenze 16,7 Mrd. $ gegen rund 100 Mrd. $ Eigenkapitalwert
  assert.equal(r.val.intrinsic, null); assert.match(r.val.assumptions.dcfInvalid, /Nettokreditaufnahme/); assert.ok(!r.val.assumptions.bridgeItems); assert.equal(r.val.impliedR, null);
  assert.equal(R.F.val.intrinsic, null); assert.match(R.F.val.assumptions.dcfInvalid, /Nettokreditaufnahme/);
});

// ======================================================================= C2 – Finance Leases je Fristigkeit
const FL = { FinanceLeaseLiability: 1 * B, FinanceLeaseLiabilityCurrent: 0.5 * B, FinanceLeaseLiabilityNoncurrent: 0.5 * B };
const ST0 = { ShortTermBorrowings: 0 };
test("C2: Fälle A und B – nur der nicht enthaltene Teil wird addiert, beide genau 7,5 Mrd.", () => {
  const a = debt({ LongTermDebtNoncurrent: 5 * B, LongTermDebtAndCapitalLeaseObligationsCurrent: 2 * B, ...ST0, ...FL }).ttm;
  const b = debt({ LongTermDebtAndCapitalLeaseObligations: 5 * B, LongTermDebtCurrent: 2 * B, ...ST0, ...FL }).ttm;
  assert.equal(a.debt, 7.5 * B); assert.equal(b.debt, 7.5 * B); assert.equal(a.flAdded, 0.5 * B); assert.equal(b.flAdded, 0.5 * B); assert.equal(a.flGap, 0); assert.ok(a.debtInclFl && b.debtInclFl);
});

test("C2: vollständig enthalten, vollständig separat, Aufteilung aus Gesamtwert, DebtCurrent laut Definition inkl. Leasing", () => {
  const f = (t) => { const y = debt({ ...ST0, ...t }).ttm; return [y.debt / B, y.flAdded / B, y.flGap / B]; };
  assert.deepEqual(f({ LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities: 7 * B, ...FL }), [7, 0, 0]);
  assert.deepEqual(f({ LongTermDebtAndCapitalLeaseObligations: 5 * B, LongTermDebtAndCapitalLeaseObligationsCurrent: 2 * B, ...FL }), [7, 0, 0]);
  assert.deepEqual(f({ LongTermDebt: 7 * B, ...FL }), [8, 1, 0]);
  assert.deepEqual(f({ LongTermDebtNoncurrent: 5 * B, LongTermDebtCurrent: 2 * B, FinanceLeaseLiability: 1 * B }), [8, 1, 0]);
  assert.deepEqual(f({ LongTermDebtNoncurrent: 5 * B, LongTermDebtAndCapitalLeaseObligationsCurrent: 2 * B, FinanceLeaseLiability: 1 * B, FinanceLeaseLiabilityCurrent: 0.2 * B }), [7.8, 0.8, 0]);
  assert.deepEqual(f({ LongTermDebtNoncurrent: 5 * B, DebtCurrent: 2 * B, ...FL }), [7.5, 0.5, 0]);
});

test("C2: fehlende Aufteilung und veraltete Leasingangaben – nichts geschätzt, Höchstbetrag ausgewiesen", () => {
  const m = debt({ LongTermDebtNoncurrent: 5 * B, LongTermDebtAndCapitalLeaseObligationsCurrent: 2 * B, ...ST0, FinanceLeaseLiability: 1 * B });
  assert.deepEqual([m.ttm.debt, m.ttm.flAdded, m.ttm.flGap], [7 * B, 0, 1 * B]); assert.ok(m.dataIssues.some((x) => /Finance Leases .*Aufteilung/.test(x)));
  const old = debt({ LongTermDebtNoncurrent: 5 * B, LongTermDebtCurrent: 2 * B, ...ST0, FinanceLeaseLiability: [["2024-07-31", 1 * B]] }).ttm;
  assert.equal(old.debt, 7 * B); assert.equal(old.lease.fl.status, "stale");
});

test("C2: Gesamtverschuldung unbekannt, Finance Leases bekannt -> Mindestbetrag, kein Schuldenbetrag", () => {
  const r = debt(FL); assert.equal(r.ttm.debtStatus, "partial"); assert.equal(r.ttm.debtPart, 1 * B); noDebtNumber(r, "nur FL");
  assert.equal(R.F.ttm.debtPart, 890 * M);
});

test("C2: Zahlengleichheit klassifiziert nicht um; TDG und die übrigen Fixtures", () => {
  // Summe inkl./ohne Leasing gleich dem Tag ohne Leasing: keine Addition, keine Umdeutung, Höchstbetrag ausgewiesen (Muster TDG)
  const t = R.TDG.ttm;
  assert.equal(t.flAdded, 0); assert.ok(t.debtInclFl); close(t.flGap, 344 * M, 1e-9); close(t.debt, 33890 * M, 1e-9); assert.ok(R.TDG.dataIssues.some((x) => /Finance Leases .*nicht eindeutig/.test(x)));
  const s = debt({ LongTermDebt: 7 * B, LongTermDebtAndCapitalLeaseObligations: 5 * B, LongTermDebtCurrent: 2 * B, ...ST0, ...FL }).ttm;
  assert.deepEqual([s.debt, s.flAdded, s.flGap], [7 * B, 0, 1 * B]);
  // Leasing gleich der Differenz zweier Tags ohne Leasing-Bezeichnung: bleibt separat
  assert.equal(debt({ LongTermDebtNoncurrent: 6 * B, LongTermDebtCurrent: 1 * B, ...ST0, FinanceLeaseLiability: 1 * B }).ttm.debt, 8 * B);
  close(R.MCD.ttm.flAdded, 2352 * M, 1e-3); close(R.AAPL.ttm.flAdded, 1456 * M, 1e-3); assert.equal(R.XOM.ttm.flAdded, 0);
  for (const x of TICKERS) for (const y of [...R[x].years, R[x].ttm]) {
    if (!y.debtKnown) { assert.ok(Number.isNaN(y.debt), x); assert.ok(!E.isNum(y.debtBound) || y.debtPart <= y.debtBound, `${x} ${y.end}`); continue; }
    const fl = y.lease.fl.status === "ok" ? y.lease.fl.val : 0;
    assert.ok(y.flAdded >= 0 && y.flAdded <= fl, x); assert.ok(!(y.flAdded > 0 && y.flGap > 0), x);
  }
});

// ======================================================================= C3 – FFO nach Nareit
const src = { da: "DepreciationDepletionAndAmortization", daRe: "RealEstateAccumulatedDepreciationDepreciationExpense", reGain: "GainsLossesOnSalesOfInvestmentRealEstate", reImpair: "ImpairmentOfRealEstate" };
const NONE = { eqMethodInc: 0, niNci: 0, ctrlGain: 0 };
const ffo = (x, tags = {}) => { const s = {}; for (const [k, tag] of Object.entries({ ...src, ...tags })) s[k] = { tag }; const y = E.derive({ end: "2026-12-31", netIncome: 100, revenue: 500, sharesDil: 10, ocf: 150, src: s, ...x }, null); return [y.ffo, y.ffoStatus, y.ffoMissing]; };
test("C3: ohne Abschreibungen gibt es kein FFO (100/30/12 ergibt nicht 82 „nareit“)", () => {
  const [v, s] = ffo({ reGain: 30, reImpair: 12 }); assert.ok(Number.isNaN(v)); assert.equal(s, "none");
  const r = analyze("O", { gaap: (g) => { delete g.DepreciationDepletionAndAmortization; } });
  assert.equal(r.ttm.ffoStatus, "none"); assert.ok(!r.val.methods.some((m) => m.key === "pffo")); assert.ok(Number.isNaN(r.val.assumptions.ddm.ffoG)); assert.equal(r.val.assumptions.ddm.g0, r.val.assumptions.gT); assert.ok(Number.isNaN(r.val.assumptions.ddm.payout));
  assert.ok(r.confParts.some(([k, p]) => k === "FFO nicht ermittelbar" && p === 0.5)); assert.ok(r.dataIssues.some((x) => /FFO nicht ermittelbar/.test(x)));
});

test("C3: vollständige Nareit-Daten, gemeldete Nullen, positive und negative Veräußerungsergebnisse", () => {
  assert.deepEqual(ffo({ ...NONE, da: 80, daRe: 80, reGain: 30, reImpair: 12 }), [162, "nareit", []]);
  assert.deepEqual(ffo({ ...NONE, da: 80, daRe: 80, reGain: 0, reImpair: 0 }).slice(0, 2), [180, "nareit"]);
  assert.deepEqual(ffo({ ...NONE, da: 80, daRe: 80, reGain: -5, reImpair: 0 }).slice(0, 2), [185, "nareit"]);
});

test("C3: Gebäudeabschreibung laut Schedule III ersetzt den Gesamtbetrag nicht (sie enthält keine Amortisation erworbener Mietverträge)", () => {
  const [v, st, m] = ffo({ ...NONE, da: 90, daRe: 60, reGain: 30, reImpair: 12 });
  assert.equal(v, 172); assert.equal(st, "partial"); assert.match(m.join(), /nur allgemein/);
  const [v2, st2, m2] = ffo({ ...NONE, daRe: 60, reGain: 30, reImpair: 12 });
  assert.equal(v2, 142); assert.equal(st2, "partial"); assert.match(m2.join(), /Mietverträge/);
});

test("C3: fehlende oder nur allgemeine Bestandteile ergeben keine Nareit-Einstufung", () => {
  assert.deepEqual(ffo({ ...NONE, da: 80, reGain: 30, reImpair: 12 }).slice(0, 2), [162, "partial"], "nur allgemeine Abschreibungen");
  assert.deepEqual(ffo({ ...NONE, da: 80, daRe: 80, reImpair: 12 }).slice(0, 2), [192, "partial"], "Gewinne fehlen");
  assert.deepEqual(ffo({ ...NONE, da: 80, daRe: 80, reGain: 30 }).slice(0, 2), [150, "partial"], "Wertminderungen fehlen");
  assert.equal(ffo({ ...NONE, da: 80, daRe: 80 })[1], "approx"); assert.equal(ffo({ ...NONE, da: 80, reGain: 30 })[1], "approx");
  assert.equal(ffo({ ...NONE, da: 80, daRe: 80, reGain: 30, reImpair: 12 }, { reGain: "GainLossOnSaleOfPropertyPlantEquipment" })[1], "partial");
  assert.equal(ffo({ ...NONE, da: 80, reGain: 30, reImpair: 12 }, { reImpair: "ImpairmentOfLongLivedAssetsHeldForUse" })[1], "approx");
});

test("C3: Beteiligungen, Minderheiten und Kontrollwechsel ungeklärt oder ≠ 0 -> höchstens partial, namentlich genannt", () => {
  const all = { da: 80, daRe: 80, reGain: 30, reImpair: 12 };
  for (const [x, w] of [[{ ...NONE, eqMethodInc: 3 }, /Beteiligungen/], [{ ...NONE, niNci: 2 }, /Minderheiten/], [{ niNci: 0, ctrlGain: 0 }, /Beteiligungen/], [{ eqMethodInc: 0, ctrlGain: 0 }, /Minderheiten/], [{ eqMethodInc: 0, niNci: 0 }, /Kontrollwechsel/], [{ ...NONE, ctrlGain: 9 }, /Kontrollwechsel/]]) {
    const [v, s, m] = ffo({ ...all, ...x }); assert.equal(v, 162, "Betrag nicht geschätzt"); assert.equal(s, "partial"); assert.match(m.join(), w);
  }
});

test("C3: periodenfremde Bestandteile im TTM bleiben außen vor", () => {
  const E1 = "2026-12-31", flowEnd = { da: E1, daRe: E1, reGain: E1, reImpair: "2026-06-30", eqMethodInc: E1, niNci: E1, ctrlGain: E1 };
  const [v, s] = ffo({ ...NONE, isTTM: true, flowEnd, da: 80, daRe: 80, reGain: 30, reImpair: 12 }); assert.equal(v, 150); assert.equal(s, "partial");
  assert.equal(ffo({ ...NONE, isTTM: true, flowEnd: { ...flowEnd, da: "2026-06-30", daRe: "2026-06-30" }, da: 80, daRe: 80, reGain: 30, reImpair: 12 })[1], "none");
});

test("C3: Gewinn und Abschreibungen aus derselben Periode – beendeter Gewinn-Tag wird durch den Gewinn der Stammaktionäre ersetzt (O)", () => {
  const r = R.O, T = r.ttm;
  // Audit 2E (N2): Der Konzerngewinn endet nicht mehr 2025, sondern wird aus ProfitLoss − Minderheiten übergeleitet
  assert.equal(T.flowEnd.netIncome, "2026-09-30"); assert.equal(T.flowEnd.niCommon, "2026-09-30");
  // TTM = GJ 2025 + 9M 2026 − 9M 2025 (Rohwerte in Tsd. $)
  close(T.ffo, ((1058590 + 1059663 - 762505) + (2524200 + 1922507 - 1888765)) * 1e3, 1e-9);
  const E1 = "2026-12-31", x = { ...NONE, isTTM: true, da: 80, daRe: 80, reGain: 0, reImpair: 0 };
  const fe = { netIncome: "2025-12-31", niCommon: E1, da: E1, daRe: E1, reGain: E1, reImpair: E1, eqMethodInc: E1, niNci: E1, ctrlGain: E1 };
  assert.equal(ffo({ ...x, flowEnd: fe, niCommon: 130 })[0], 210);
  const n = ffo({ ...x, flowEnd: { ...fe, niCommon: "2025-12-31" }, niCommon: 130 }); assert.ok(Number.isNaN(n[0])); assert.equal(n[1], "none"); assert.match(n[2].join(), /Gewinn der Stammaktionäre/);
});

test("C3: O mit ergänzten SEC-Tags – nur neue Tags bis zum Datenstichtag; FFO aus den Rohwerten, höchstens „teilweise nach Nareit“", () => {
  const o = fx("O"), n = fx("O-ergaenzt"), g = n.facts.facts["us-gaap"], old = o.facts.facts["us-gaap"];
  const added = Object.keys(g).filter((k) => !old[k]).sort();
  assert.deepEqual(added, ["GainLossOnSaleOfProperties", "ImpairmentOfRealEstate", "RealEstateAccumulatedDepreciationDepreciationExpense", "SECScheduleIIIRealEstateAccumulatedDepreciationDepreciationExpense"]);
  for (const k of added) { for (const l of Object.values(g[k].units)) for (const e of l) assert.ok(e.filed <= "2026-12-06", k); delete g[k]; }
  assert.deepEqual(n, o, "sonst unverändert (Rohwerte, Kurse, Stichtag)");
  const r = run("O", fx("O-ergaenzt")), T = r.ttm, y = r.years.at(-1);
  // Rohwerte in Tsd. $: Gewinn + Abschreibungen − Verkaufsgewinne + Wertminderungen
  close(y.ffo, (1058590 + 2524200 - 177640 + 471335) * 1e3, 1e-9);
  close(T.ffo, ((1058590 + 1059663 - 762505) + (2524200 + 1922507 - 1888765) - (177640 + 187767 - 110210) + (471335 + 255995 - 315063)) * 1e3, 1e-9);
  assert.equal(T.ffoStatus, "partial"); assert.match(T.ffoMissing.join(), /Beteiligungen.*Minderheiten/); assert.ok(r.years.every((x) => x.ffoComp === T.ffoComp));
  assert.ok(r.confParts.some(([k, p]) => /Nareit/.test(k) && Math.abs(p - 0.125) < 0.006));
});

test("C3: Multiples, Wachstum, Konfidenz und Anzeige folgen dem Status (O)", () => {
  const r = R.O; assert.equal(r.ttm.ffoStatus, "approx"); assert.ok(r.dataIssues.some((x) => /grobe Näherung/.test(x) && /Minderheiten/.test(x)));
  assert.ok(r.confParts.some(([k, p]) => /Nareit/.test(k) && p === 0.25));
  // Wertminderungen nur für das TTM und das letzte Jahr gemeldet: andere Zusammensetzung als in den Vorjahren -> nicht vergleichbar
  const y = r.years.at(-1).end, m = analyze("O", { gaap: (g) => { const F = g.DepreciationDepletionAndAmortization.units.USD; g.ImpairmentOfRealEstate = { units: { USD: F.filter((e) => e.end >= y || e.start >= "2025-01-01").map((e) => ({ ...e, val: Math.round(e.val / 10) })) } }; } });
  assert.notEqual(m.ttm.ffoComp, m.years.at(-4).ffoComp); assert.ok(Number.isNaN(m.val.assumptions.ddm.ffoG)); assert.ok(!m.val.methods.some((x) => x.key === "pffo"));
});

// ======================================================================= C4 – Rückrechnung an den Modellgrenzen
const J = () => R.JPM, priceAt = (pb) => { const r = J(); return (pb * r.ttm.equityCommon - (r.ttm.shareClaim || 0)) / r.shares; };
const jpm = (pb) => analyze("JPM", { price: priceAt(pb) }).val.implied;
test("C4: Markt-KBV genau 4,0 und genau 0,3 – Schranke statt Einzelwert, mehrere ROE ergeben denselben Modellwert", () => {
  const up = jpm(4), lo = jpm(0.3), bk = J().val.assumptions.bank, eq = J().ttm.equityCommon;
  assert.equal(up.status, "atUpper"); assert.equal(up.roeImpl, undefined); assert.equal(up.rImpl, undefined); assert.ok(up.roeMin > 0.2 && up.roeMax === undefined);
  assert.equal(lo.status, "atLower"); assert.equal(lo.roeImpl, undefined); assert.equal(lo.rImpl, undefined); assert.ok(lo.roeMax < 0.05 && lo.roeMin === undefined);
  for (const d of [0, 0.02, 0.05, 0.2]) { close(bk.lim(bk.ri(up.roeMin + d).pv) / eq, 4, 1e-6); close(bk.lim(bk.ri(lo.roeMax - d).pv) / eq, 0.3, 1e-6); }
  // Schranke der Eigenkapitalkosten: jeder niedrigere Satz bleibt an der Obergrenze
  assert.ok(up.rMax > 0); for (const f of [1, 0.95, 0.8]) { const r = 0.025 + (up.rMax - 0.025) * f; close(bk.lim(bk.ri(bk.roeT(bk.omega, r), r).pv) / eq, 4, 1e-6); }
});

test("C4: knapp innerhalb und knapp außerhalb beider Grenzen; relative Toleranz 1e-4", () => {
  assert.equal(E.PB_TOL, 1e-4);
  const S = E.pbStatus;
  assert.deepEqual([4, 4.000000000000001, 4 * (1 + 0.9e-4), 4 * (1 - 0.9e-4), 0.3, 0.3 * (1 - 0.9e-4)].map((x) => S(x)), ["atUpper", "atUpper", "atUpper", "atUpper", "atLower", "atLower"]);
  assert.deepEqual([4 * (1 + 2e-4), 4 * (1 - 2e-4), 0.3 * (1 + 2e-4), 0.3 * (1 - 2e-4)].map((x) => S(x)), ["outside", "unique", "unique", "outside"]);
  for (const pb of [3.99, 0.31]) { const im = jpm(pb), bk = J().val.assumptions.bank; assert.equal(im.status, "unique"); close(bk.ri(im.roeImpl).pv / J().ttm.equityCommon, pb, 1e-3, "Rundreise"); if (E.isNum(im.rImpl)) close(bk.ri(bk.roeT(bk.omega, im.rImpl), im.rImpl).pv / J().ttm.equityCommon, pb, 1e-3); }
  for (const pb of [4.01, 0.29]) { const im = jpm(pb); assert.equal(im.status, "outside"); for (const k of ["roeImpl", "roeMin", "roeMax", "rImpl"]) assert.equal(im[k], undefined); }
});

test("C4: Eigenkapitalkosten für KBV > 1 eindeutig (monoton fallend, gegen das Modell geprüft)", () => {
  for (const [roe0, g0, w] of [[0.15, 0.05, 0.5], [0.3, 0.12, 1], [0.12, 0, 0], [0.2, 0.08, 0.25]]) {
    const V = (r) => E.residualIncome({ b0: 1, roe0, roeT: r + w * (roe0 - r), r, g0, gT: 0.025 }).pv;
    let p = Infinity; for (let r = 0.026; r < roe0; r += 0.002) { const v = V(r); assert.ok(v < p); p = v; }
    for (const r of [0.05, 0.08, 0.11]) { const s = E.solveImpliedRe({ roe: roe0, omega: w, g0, gT: 0.025, pb: V(r), lo: 0.0251 }); assert.equal(s.status, "unique"); close(s.r, r, 1e-8); }
  }
});

test("C4: KBV < 1 mit zwei Lösungen ergibt keinen Einzelwert", () => {
  // ROE unter dem ewigen Wachstum, volle Persistenz: Der Modellwert steigt mit r erst und fällt dann
  let two = 0;
  for (const roe0 of [0.0, 0.01, 0.02, 0.024]) for (const w of [0, 0.5, 1]) for (const pb of [0.31, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
    const g0 = 0, gT = 0.025, V = (r) => E.residualIncome({ b0: 1, roe0, roeT: r + w * (roe0 - r), r, g0, gT }).pv - pb;
    const s = E.solveImpliedRe({ roe: roe0, omega: w, g0, gT, pb, lo: gT + 1e-4 });
    // unabhängige Rastersuche nach Vorzeichenwechseln
    let n = 0, a = V(gT + 1e-4); for (let i = 1; i <= 20000; i++) { const r = gT + 1e-4 + (1 - gT - 1e-4) * i / 20000, b = V(r); if (a * b < 0) n++; a = b; }
    assert.equal(s.status, n === 0 ? "none" : n === 1 ? "unique" : "multiple", `${roe0} ${w} ${pb}: ${n}`);
    if (n > 1) { two++; assert.ok(Number.isNaN(s.r) && s.roots.length === n); }
  }
  assert.ok(two > 0, "Fall mit zwei Lösungen vorhanden");
});

test("C4: JPM-Rundreise unverändert; Anzeige und Bericht nennen ≥ und ≤", () => {
  const r = J(), im = r.val.implied, bk = r.val.assumptions.bank;
  assert.equal(im.status, "unique"); close(bk.ri(im.roeImpl).pv, r.val.mcap, 1e-3); close(bk.ri(bk.roeT(bk.omega, im.rImpl), im.rImpl).pv, r.val.mcap, 1e-3);
  for (const s of ["roeMin", "roeMax", "ein einzelner Wert ist nicht bestimmbar", '"≥" : "≤"']) assert.ok(appJs.includes(s), s);
  const rep = fs.readFileSync(path.join(root, "tools", "report.mjs"), "utf8"); assert.ok(rep.includes("≥ ") && rep.includes("≤ "));
  const x = analyze("JPM", { price: priceAt(4) }); assert.ok(x.rc.risks.some((y) => /mindestens/.test(y.text)));
});

// ======================================================================= Rundreisen und Werkzeuge
test("Vorwärts/Rückwärts: Kurs = Basiswert ergibt das Basisszenario (0,1 %), auch mit genäherten Schulden", () => {
  for (const t of ["KO", "TDG", "INTU", "AAPL", "MCD", "NVDA", "DECK", "PLTR"]) {
    const v = R[t].val, a = v.assumptions, im = v.implied, target = v.mcap + a.bridge;
    if (im && !im.unsolved) close(E.dcfNopat({ ...a.path, g0: im.g0 }, a.disc).pv, target, 1e-3, t + " Wachstum");
    if (v.impliedR && E.isNum(v.impliedR.r)) close(E.dcfNopat({ ...a.path, g0: a.gBase }, v.impliedR.r).pv, target, 1e-3, t + " Kapitalkosten");
  }
});

test("make-fixture: --only und --out ergänzen eine eigene Datei, die Ursprungsdatei bleibt byteidentisch; kein Abruf ohne SEC_UA", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fx-")), before = raw("O"), o = JSON.parse(before), tool = path.join(root, "tools", "make-fixture.mjs");
  const e = (filed, val) => ({ start: "2025-01-01", end: "2025-12-31", val, filed, form: "10-K" });
  fs.writeFileSync(path.join(dir, "O.json"), JSON.stringify({ cik: o.facts.cik, facts: { "us-gaap": { ImpairmentOfRealEstate: { units: { USD: [e("2026-02-20", 5), e("2026-12-20", 9)] } }, ImpairmentOfLongLivedAssetsHeldForUse: { units: { USD: [e("2026-02-20", 7)] } }, NotesPayable: { units: { USD: [e("2026-02-20", 1)] } } } } }));
  const out = path.join(dir, "O-neu.json"), p = spawnSync(process.execPath, [tool, "--add-tags", "--from", dir, "--only", "ImpairmentOfRealEstate", "--out", out, "O"], { encoding: "utf8" });
  assert.equal(p.status, 0, p.stderr); assert.equal(raw("O"), before);
  const n = JSON.parse(fs.readFileSync(out, "utf8")); assert.deepEqual(n.facts.facts["us-gaap"].ImpairmentOfRealEstate.units.USD, [e("2026-02-20", 5)]);
  delete n.facts.facts["us-gaap"].ImpairmentOfRealEstate; assert.deepEqual(n, o, "Rohwerte, Kurse und Stichtag unverändert");
  const env = { ...process.env }; delete env.SEC_UA;
  assert.equal(spawnSync(process.execPath, [tool, "--add-tags", "--out", out, "O"], { env, encoding: "utf8" }).status, 1);
  fs.rmSync(dir, { recursive: true });
});
