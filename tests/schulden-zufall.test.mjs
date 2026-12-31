// Eigenschaftstest der Schuldenermittlung (Audit 2E, Restprüfung): zufällige „wahre“ Schulden, daraus widerspruchsfreie XBRL-Tags,
// zufällig ausgelassen. Geprüft wird: nichts doppelt gezählt, keine Lücke ohne Kennzeichen, Höchstbeträge nicht zu klein.
// Der Zufallsgenerator ist mulberry32; die Fälle sind nachweislich verschieden (ein früherer Generator wiederholte sich nach 10.466 Zügen).
// Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/schulden-zufall.test.mjs · mehr Fälle: SCHULDEN_N=6000 SCHULDEN_SEED=1

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(process.env.ENGINE_HTML || path.join(here, "..", "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const N = Number(process.env.SCHULDEN_N || 6000), SEED = Number(process.env.SCHULDEN_SEED || 1), END = "2026-10-02";
const mulberry32 = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const KEEP = ["Assets", "AssetsCurrent", "Liabilities", "LiabilitiesCurrent", "StockholdersEquity", "NetIncomeLoss", "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"];

// mode "" = widerspruchsfreie Tags einer Abgrenzung; "gemischt" = jeder Teil und der Gesamtbetrag einzeln mit oder ohne Leasing, dazu der
// Gesamtbetrag aller Schulden; "widerspruch" = DebtCurrent liegt unter den Teilen, die es laut Definition enthält (beides Audit 2F).
// eur > 0: Dieser Anteil der Tags (auch Leasing) liegt nur in EUR vor, mit einem anderen Betrag (Audit 2I). Bekannt sind dann nur die Dollar-Tags;
// der Betrag in EUR darf nirgends eingehen, die belegte Existenz aber auch nicht als 0 oder als „kein Leasing“ enden.
function worlds(n, seed, mode = "", eur = 0) {
  const rnd = mulberry32(seed), facts = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "KO.json"), "utf8")).facts, src = facts.facts["us-gaap"];
  const fixed = {};
  for (const t of KEEP) if (src[t]) fixed[t] = { units: Object.fromEntries(Object.entries(src[t].units).map(([u, l]) => [u, l.filter((e) => e.end >= "2023")])) };
  const seen = new Set(), bad = {}, status = {}, add = (k, x) => { (bad[k] = bad[k] || []).push(x); };
  let runs = 0;
  while (runs < n) {
    const amt = (p) => (rnd() < p ? 0 : Math.round(rnd() * 40) * 1e8 + 1e8);
    // a langfristig, b fälliger Teil, c kurzfristige Schulden; fn/fc lang- und kurzfristiges Finance Leasing
    const a = amt(0.2), b = amt(0.3), c1 = amt(0.4), c2 = amt(0.6), c = c1 + c2, fn = amt(0.4) / 4, fc = fn ? Math.round(fn / 5) : 0;
    const truth = a + b + c, truthFl = truth + fc + fn, lease = rnd() < 0.5; // Emittent nutzt Tags inkl. Leasing
    const all = { ...(lease ? { LongTermDebtAndCapitalLeaseObligations: a + fn, LongTermDebtAndCapitalLeaseObligationsCurrent: b + fc } : { LongTermDebtNoncurrent: a, LongTermDebtCurrent: b, LongTermDebt: a + b }),
      DebtCurrent: b + c + fc, ShortTermBorrowings: c, CommercialPaper: c1, OtherShortTermBorrowings: c2, DebtInstrumentCarryingAmount: a + b, FinanceLeaseLiabilityCurrent: fc, FinanceLeaseLiabilityNoncurrent: fn, FinanceLeaseLiability: fc + fn };
    if (mode === "gemischt") {
      for (const k of ["LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsCurrent", "LongTermDebtNoncurrent", "LongTermDebtCurrent", "LongTermDebt"]) delete all[k];
      Object.assign(all, rnd() < 0.5 ? { LongTermDebtAndCapitalLeaseObligations: a + fn } : { LongTermDebtNoncurrent: a }, rnd() < 0.5 ? { LongTermDebtAndCapitalLeaseObligationsCurrent: b + fc } : { LongTermDebtCurrent: b },
        rnd() < 0.5 ? { LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities: a + b + fn + fc } : { LongTermDebt: a + b }, rnd() < 0.3 ? { DebtLongtermAndShorttermCombinedAmount: truth } : {});
    }
    const short = mode === "widerspruch" ? Math.round((b + c) * rnd() * 0.95) : NaN;
    if (mode === "widerspruch") { if (!(b > 0 && short > 0)) continue; all.DebtCurrent = short; for (const k of ["LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsCurrent"]) delete all[k]; Object.assign(all, { LongTermDebtNoncurrent: a, LongTermDebtCurrent: b, LongTermDebt: a + b }); }
    const sel = Object.fromEntries(Object.entries(all).filter(() => rnd() < 0.5));
    // Umklassifizierung (ASC 470-10-45-14): Gleicht der Gesamt-Tag dem langfristigen Teil neben einem gemeldeten fälligen Teil, gilt dieser als schon
    // enthalten. Bei gemischter Leasing-Abgrenzung kann die Gleichheit Zufall sein (fälliger Teil nur Leasing oder so groß wie das langfristige
    // Leasing). Die Regel ist nicht Gegenstand von Audit 2F; der Fall steht in README „Grenzen“ und ist hier ausgenommen.
    if (mode === "gemischt") {
      const v = (...k) => k.map((x) => sel[x]).find((x) => x !== undefined), tt = v("LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities", "LongTermDebt"), nn = v("LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations");
      if (tt > 0 && nn > 0 && Math.abs(tt - nn) <= 0.005 * Math.max(tt, nn) && v("LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent") > 0) continue;
    }
    const id = JSON.stringify([sel, truthFl]);
    if (seen.has(id)) continue; // nur verschiedene Fälle zählen
    seen.add(id); runs++;
    const g = { ...fixed };
    const fremd = {};
    for (const [t, v] of Object.entries(sel)) {
      const eu = eur > 0 && rnd() < eur, e = (val) => [{ end: END, val, accn: "x", fy: 2026, fp: "Q3", form: "10-Q", filed: "2026-10-28" }];
      g[t] = { units: eu ? { EUR: e(v * 2) } : { USD: e(v) } };
      if (eu) { fremd[t] = v; delete sel[t]; }
    }
    if (Object.values(fremd).some((v) => v > 0)) status.fremd = (status.fremd || 0) + 1;
    const t = E.buildFundamentals({ ...facts, facts: { ...facts.facts, "us-gaap": g } }, []).ttm, st = t.debtStatus;
    status[st] = (status[st] || 0) + 1;
    const fl = ["FinanceLeaseLiability", "FinanceLeaseLiabilityCurrent", "FinanceLeaseLiabilityNoncurrent"].some((k) => sel[k] > 0 || fremd[k] > 0), flagged = t.flGap > 0 || t.flPartial, known = ["reported", "approx"].includes(st);
    const gapB = Number.isFinite(t.flGapB) ? t.flGapB : t.flGap || 0, x = `${id} → ${st} ${t.debt} flGap ${t.flGap}`;
    if (mode === "widerspruch") {
      // Widerspruch ist nur an den Tags erkennbar, die gemeldet sind: fälliger Teil + bekannte kurzfristige Kredite über DebtCurrent
      if (!(sel.DebtCurrent > 0) || !(sel.LongTermDebtCurrent > 0) || !("LongTermDebtNoncurrent" in sel)) continue;
      // ShortTermBorrowings bis 2 % neben DebtCurrent gilt als dieselbe Zeile (Annahme, Nachtrag zu Z1): kein weiterer Bestandteil, aber Mindestbetrag
      const stb = sel.ShortTermBorrowings || 0, einzeln = (sel.CommercialPaper || 0) + (sel.OtherShortTermBorrowings || 0), sameLine = stb > 0 && Math.abs(stb - sel.DebtCurrent) <= 0.02 * Math.max(stb, sel.DebtCurrent);
      const parts = sameLine ? Math.max(sel.LongTermDebtCurrent + einzeln, stb) : sel.LongTermDebtCurrent + Math.max(stb, einzeln);
      if (sameLine) status.eineZeile = (status.eineZeile || 0) + 1;
      if (st === "reported" && t.debt < a + parts - 1) add("DebtCurrent unter den Teilen: Betrag zu niedrig", x);
      if (st === "reported" && parts - sel.DebtCurrent > 0.025 * (a + parts)) add("Widerspruch in DebtCurrent nicht erkannt", x);
      if (known && t.debt > truthFl + 1) add("Doppelzählung", x);
      if (Object.keys(fremd).length && t.debtNotes.some((z) => /EUR/.test(z))) add("EUR in einer Dollarzeile", x);
      continue;
    }
    if (st === "zero" && Object.entries(fremd).some(([k, v]) => v > 0 && !/^FinanceLease/.test(k))) add("Null trotz Schulden in Fremdwährung", x);
    if (st === "zero" && truth > 0) add("unbelegte Null", x);
    if (known && t.debt > truthFl + 1) add("Doppelzählung", x);
    if (st === "reported" && t.debt < truth - 1) add("gemeldet, aber zu niedrig", x);
    if (st === "reported" && fl && !flagged && Math.abs(t.debt - truthFl) > 1) add("Finance Leasing falsch ohne Kennzeichen", x);
    if (st === "reported" && fl && flagged && t.debt + gapB < truthFl - 1) add("Höchstbetrag des Finance Leasings zu klein", x);
    if (st === "approx" && t.debtGap.B + t.debt < truth - 1) add("Obergrenze der Schuldenlücke zu klein", x);
    if (["partial", "unknown"].includes(st) && t.debtPart > truthFl + 1) add("Mindestbetrag über der Wahrheit", x);
    if (["partial", "unknown"].includes(st) && t.debtBound < truth - 1) add("Höchstbetrag der Schulden zu klein", x);
  }
  return { bad, status, distinct: seen.size };
}

test(`Schulden: ${N} verschiedene Zufallsfälle ohne Doppelzählung und ohne Lücke ohne Kennzeichen`, () => {
  const w = worlds(N, SEED);
  assert.equal(w.distinct, N);
  for (const k of ["reported", "approx", "partial"]) assert.ok(w.status[k] > 0.02 * N, `Status ${k} kommt vor: ${w.status[k]}`);
  assert.deepEqual(Object.fromEntries(Object.entries(w.bad).map(([k, l]) => [k, [l.length, l[0]]])), {});
});

for (const [mode, what] of [["gemischt", "gemischte Leasing-Abgrenzung"], ["widerspruch", "DebtCurrent unter seinen Teilen"]])
  test(`Schulden (Audit 2F): ${N} Zufallsfälle, ${what}`, () => {
    const w = worlds(N, SEED + 100, mode);
    assert.equal(w.distinct, N);
    if (mode === "widerspruch") assert.ok(w.status.eineZeile > 0, "gleicher Betrag kommt vor");
    assert.deepEqual(Object.fromEntries(Object.entries(w.bad).map(([k, l]) => [k, [l.length, l[0]]])), {});
  });

for (const [mode, what] of [["", "eine Abgrenzung"], ["gemischt", "gemischte Leasing-Abgrenzung"], ["widerspruch", "DebtCurrent unter seinen Teilen"]])
  test(`Schulden (Audit 2I): ${N} Zufallsfälle, 30 % der Tags nur in EUR, ${what}`, () => {
    const w = worlds(N, SEED + 200, mode, 0.3);
    assert.equal(w.distinct, N); assert.ok(w.status.fremd > 0.3 * N, `Fremdwährung kommt vor: ${w.status.fremd}`);
    assert.deepEqual(Object.fromEntries(Object.entries(w.bad).map(([k, l]) => [k, [l.length, l[0]]])), {});
  });
