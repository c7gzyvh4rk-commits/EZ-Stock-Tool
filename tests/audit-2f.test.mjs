// Regressionstests zu Audit 2F – Datenintegrität: Geschäftsjahre (Nr. 1), Versicherer (Nr. 2), Schulden (Nr. 4, Z1, Z2), Vorsteuergewinn (Nr. 5),
// Umsatz-Tag (Nr. 6), ausländische Emittenten und Währung (Nr. 9, Z4), Ersatzkurse (Z3).
// Tests mit „Gegenprobe“ im Namen sichern Verhalten, das gleich bleiben muss; alle anderen schlagen auf dem Stand vor Audit 2F fehl.
// Reale Fälle: tests/fixtures/faelle (reduziert mit tools/make-fixture.mjs --reduce).
// Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/audit-2f.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..");
const html = fs.readFileSync(process.env.ENGINE_HTML || path.join(root, "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const cache = {}, raw = (n) => (cache[n] = cache[n] || fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const fx = (n) => JSON.parse(raw(n)), fall = (n) => fx("faelle/" + n);
const bench = E.parseYahoo(fx("SPY")), rf = E.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const run = (f, o = {}) => {
  if (o.gaap) o.gaap(f.facts.facts["us-gaap"], f);
  if (o.yahoo) o.yahoo(f.yahoo.chart.result[0], f);
  return E.analyze({ ticker: f.ticker, facts: f.facts, submissions: f.submissions, prices: o.prices || E.parseYahoo(f.yahoo), bench, rf, damo, settings: {}, now: o.now || f.now });
};
const memo = {}, R = new Proxy({}, { get: (_, t) => (memo[t] = memo[t] || run(fall(t))) });
const B = 1e9, M = 1e6, DAY = 864e5;
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg || ""} ${a} statt ${b}`);
const usd = (g, tag) => g[tag].units.USD;

// ======================================================================= Nr. 1 – Geschäftsjahre
test("Nr. 1: rollierende 12-Monats-Werte aus 10-Q sind keine Geschäftsjahre (AMZN)", () => {
  const y = R.AMZN.years;
  assert.ok(y.length >= 9, `${y.length} Jahre`); assert.ok(y.every((x) => /-12-31$/.test(x.end)), y.map((x) => x.end).join());
  assert.equal(R.AMZN.ttm.end, "2026-09-30"); assert.ok(R.AMZN.ttm.isTTM); assert.ok(R.AMZN.val.verdict);
});
test("Nr. 1: 10-Q/A ebenso; 10-K/A zählt, die spätere Einreichung hat Vorrang", () => {
  const e = (start, end, val, form, filed) => ({ start, end, val, form, filed });
  const f = (l) => E.flowSeries({ facts: { "us-gaap": { Revenues: { units: { USD: l } } } } }, ["Revenues"], "revenue");
  const K = [e("2023-01-01", "2023-12-31", 100, "10-K", "2024-02-01"), e("2024-01-01", "2024-12-31", 110, "10-K", "2025-02-01")];
  for (const form of ["10-Q", "10-Q/A", "10-QT"]) {
    const s = f([...K, e("2024-04-01", "2025-03-31", 999, form, "2025-05-01")]);
    assert.deepEqual([...s.map.keys()].sort(), ["2023-12-31", "2024-12-31"], form);
    assert.ok(s.per[0].ents.some((x) => x.val === 999), "Einträge bleiben für das TTM erhalten");
  }
  assert.equal(f([...K, e("2024-01-01", "2024-12-31", 120, "10-K/A", "2025-06-01")]).map.get("2024-12-31").val, 120);
  assert.equal(f([e("2024-01-01", "2024-12-31", 120, "10-K/A", "2025-01-15"), ...K]).map.get("2024-12-31").val, 110);
});

// ======================================================================= Nr. 2 – Versicherer
test("Nr. 2: „Financial Svcs. (Non-bank & Insurance)“ macht niemanden zum Versicherer (MA)", () => {
  assert.ok(R.MA.cls.finSub); assert.notEqual(R.MA.cls.finSub.kind, "insurer"); assert.notEqual(R.MA.cls.finSub.label, "Versicherer");
});

// ======================================================================= Schulden: Tags je Stichtag auf der Basis von KO
const KEEP = ["Assets", "AssetsCurrent", "Liabilities", "LiabilitiesCurrent", "StockholdersEquity", "NetIncomeLoss", "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"];
const END = "2026-10-02";
const KURZ = { nc: "LongTermDebtNoncurrent", ncL: "LongTermDebtAndCapitalLeaseObligations", cur: "LongTermDebtCurrent", curL: "LongTermDebtAndCapitalLeaseObligationsCurrent", tot: "LongTermDebt", totL: "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
  all: "DebtLongtermAndShorttermCombinedAmount", dc: "DebtCurrent", st: "ShortTermBorrowings", cp: "CommercialPaper", flc: "FinanceLeaseLiabilityCurrent", fln: "FinanceLeaseLiabilityNoncurrent", fl: "FinanceLeaseLiability" };
const debt = (tags, extra) => {
  const facts = fx("KO").facts, src = facts.facts["us-gaap"], g = {};
  for (const t of KEEP) if (src[t]) g[t] = src[t];
  for (const [k, v] of Object.entries(tags)) g[KURZ[k]] = { units: { USD: [{ end: END, val: v * B, form: "10-Q", filed: "2026-10-28" }] } };
  if (extra) extra(g);
  return E.buildFundamentals({ ...facts, facts: { ...facts.facts, "us-gaap": g } }, []).ttm;
};
const is = (t, status, val, msg) => { assert.equal(t.debtStatus, status, msg); if (val !== undefined) close(t.debt, val * B, 1e-9, msg); };

test("Z1: DebtCurrent kleiner als die enthaltenen Teile ist ein Widerspruch", () => {
  const a = debt({ nc: 30, cur: 4, dc: 2 }); is(a, "partial"); assert.ok(a.debtPart >= 34 * B - 1); assert.match(a.debtConflict.join(), /DebtCurrent .* kleiner als die enthaltenen Teile/);
  const b = debt({ nc: 30, cur: 2, st: 3, dc: 4 }); is(b, "partial"); assert.ok(b.debtPart >= 35 * B - 1);
  is(debt({ nc: 30, tot: 34, dc: 2 }), "partial", undefined, "fälliger Teil nur als Differenz");
});
test("Z1: bis 2 % der Schulden gilt der höhere Betrag", () => is(debt({ nc: 30, cur: 4, dc: 3.6 }), "reported", 34));
test("Z1, Gegenprobe: ShortTermBorrowings = DebtCurrent = fälliger Teil ist eine Zeile, kein Widerspruch", () => {
  is(debt({ nc: 30, cur: 3, st: 3, dc: 3 }), "reported", 33); is(debt({ nc: 30, cur: 2, cp: 1, st: 3, dc: 3 }), "reported", 33);
  is(debt({ nc: 30, cur: 4, dc: 6 }), "reported", 36);
});
// Nachtrag zu Z1: ShortTermBorrowings mit demselben Betrag wie DebtCurrent gilt als dieselbe Bilanzzeile, auch wenn der fällige Teil sie nicht belegt
// (Entscheidung des Nutzers; bis dahin war 30 / 2 / 3 / 3 „partial“). Heuristische Annahme, nur bei gleichem Stichtag und gleicher Einheit.
const dollar = (val, end = END) => [{ end, val, form: "10-Q", filed: "2026-10-28" }];
const zeile = (t) => t.debtNotes.filter((x) => /dieselbe Bilanzzeile/.test(x));
test("Z1-Nachtrag: gleicher Betrag ist eine Zeile (PepsiCo, Johnson & Johnson)", () => {
  is(debt({ nc: 30, cur: 2, st: 3, dc: 3 }), "reported", 33);
  is(debt({ nc: 25.881, cur: 1.469, st: 3.451, dc: 3.5 }), "reported", 29.381);
});
test("Z1-Nachtrag, Gegenproben: die Teile übersteigen DebtCurrent trotzdem", () => {
  is(debt({ nc: 30, cur: 4, dc: 2 }), "partial"); is(debt({ nc: 30, cur: 2, st: 3, dc: 4 }), "partial");
  const c = debt({ nc: 30, cur: 2, st: 3, dc: 3, cp: 2 }); is(c, "partial"); assert.match(c.debtConflict.join(), /kleiner als die enthaltenen Teile/);
});
test("Z1-Nachtrag: anderer Stichtag oder andere Einheit – Betragsähnlichkeit allein genügt nicht", () => {
  const mit = (units) => debt({ nc: 30, cur: 2, dc: 3 }, (g) => { g.ShortTermBorrowings = { units }; });
  const gleich = mit({ USD: dollar(3 * B) }); is(gleich, "reported", 33); assert.equal(zeile(gleich).length, 1);
  for (const [was, u] of [["sechs Tage früher", { USD: dollar(3 * B, "2026-09-26") }], ["ein Tag früher", { USD: dollar(3 * B, "2026-10-01") }]]) {
    const t = mit(u); is(t, "partial", undefined, was); assert.ok(t.debtPart >= 35 * B - 1, was); assert.equal(zeile(t).length, 0, was);
  }
  // Nur in EUR gemeldet: Bis Audit 2I galt der Fall als partial mit mindestens 35, weil 3 Mrd. EUR als 3 Mrd. $ addiert wurden. Der Widerspruch
  // bestand nur zwischen Beträgen verschiedener Währung. DebtCurrent in USD deckt den kurzfristigen Teil laut Definition ab: 30 + 3 = 33.
  const eur = mit({ EUR: dollar(3 * B) }); is(eur, "reported", 33, "EUR"); assert.equal(zeile(eur).length, 0, "EUR");
  // auch wenn der fällige Teil DebtCurrent schon ergibt
  is(debt({ nc: 30, cur: 3, dc: 3 }, (g) => { g.ShortTermBorrowings = { units: { USD: dollar(3 * B, "2026-09-26") } }; }), "partial");
});
test("Z1-Nachtrag: Grenze |a − b| ≤ 2 % × max(|a|, |b|), auf den Dollar genau", () => {
  const mit = (dc, st) => debt({ nc: 30 }, (g) => { g.LongTermDebtCurrent = { units: { USD: dollar(2000 * M) } }; g.DebtCurrent = { units: { USD: dollar(dc) } }; g.ShortTermBorrowings = { units: { USD: dollar(st) } }; });
  // [DebtCurrent, ShortTermBorrowings, eine Zeile?]; es gilt der höhere Betrag
  for (const [dc, st, eine] of [[5000 * M, 4900 * M + 1, true], [5000 * M, 4900 * M, true], [5000 * M, 4900 * M - 1, false], [4900 * M, 5000 * M - 1, true], [4900 * M, 5000 * M, true], [4900 * M, 5000 * M + 1, false]]) {
    const t = mit(dc, st), msg = `${dc} / ${st}`;
    assert.equal(t.debtStatus, eine ? "reported" : "partial", msg); assert.equal(zeile(t).length, eine ? 1 : 0, msg);
    if (eine) assert.equal(t.debt, 30 * B + Math.max(dc, st), msg);
  }
});
test("Z1-Nachtrag: Die Zusammenfassung steht mit den ursprünglichen Beträgen in debtNotes", () => {
  const n = zeile(debt({ nc: 39.4, cur: 2, st: 8.495, dc: 8.5 }));
  assert.deepEqual(n, ["ShortTermBorrowings $8.495 Mio. und DebtCurrent $8.500 Mio. (beide 02.10.2026) als dieselbe Bilanzzeile gewertet (Abweichung 0,06 %, Annahme bis 2 %)"]);
  // höherer Betrag gilt, genannt wird der gemeldete
  assert.match(zeile(debt({ nc: 30, cur: 2, st: 5, dc: 4.95 })).join(), /\$5\.000 Mio\. und DebtCurrent \$4\.950 Mio\./);
  for (const t of [{ nc: 30, cur: 2, st: 3, dc: 5 }, { nc: 30, st: 3, dc: 3 }]) assert.equal(zeile(debt(t)).length, 0, "nichts zusammengefasst");
});

// Z2 a: flSplit addiert Leasing, das im Gesamt-Tag schon steckt
test("Z2 a: Gesamt-Tag inkl. Leasing deckt gemischte Teile – nichts addieren", () => {
  // wahr: 30 langfristig + 4 fällig + 1 Leasing = 35
  const s = { flc: 0.2, fln: 0.8, st: 0 };
  is(debt({ totL: 35, ncL: 30.8, cur: 4.2, ...s }), "reported", 35); is(debt({ totL: 35, nc: 30.8, curL: 4.2, ...s }), "reported", 35); is(debt({ totL: 35, nc: 30.8, cur: 4.2, ...s }), "reported", 35);
  const x = debt({ totL: 35, nc: 30.8, curL: 4.2, dc: 4.2, ...s }); is(x, "reported", 35, "mit DebtCurrent"); assert.equal(x.flAdded, 0);
});
test("Z2 a: Gesamtschuld ohne Leasing im Namen = Summe mit Leasing-Tag – nichts addieren, Höchstbetrag ausweisen", () => {
  const x = debt({ all: 39, ncL: 30, dc: 9, flc: 1, fln: 2 }); is(x, "reported", 39); close(x.flGap, 3 * B, 1e-9); assert.match(x.flGapWhy, /laut Definition ohne Leasing/);
});
test("Z2 a, Gegenprobe: Leasing außerhalb der Schulden-Tags wird weiter addiert", () => { is(debt({ nc: 30, cur: 4, tot: 34, st: 0, flc: 1, fln: 2 }), "reported", 37); is(debt({ all: 34, nc: 30, cur: 4, st: 0, flc: 1, fln: 2 }), "reported", 37); });

// Z2 b: debtAt zählt das kurzfristige Leasing über DebtCurrent − fälliger Teil, vor flSplit
test("Z2 b: Pflichtfall 10/2/3/1/2 ergibt 10, nicht 11", () => { const x = debt({ totL: 10, cur: 2, dc: 3, flc: 1, fln: 2 }); is(x, "reported", 10); assert.equal(x.flAdded, 0); });
test("Z2 b: echte kurzfristige Kredite über dem Leasing zählen weiter", () => is(debt({ totL: 10, cur: 2, dc: 4, flc: 1, fln: 2 }), "reported", 11));
test("Z2 b: kurzfristiges Leasing auch aus Gesamt − langfristig", () => is(debt({ totL: 10, cur: 2, dc: 3, fl: 3, fln: 2 }), "reported", 10));
test("Z2 b: ohne Leasingangabe ist der Überschuss nicht zuordenbar – Lücke statt Zuschlag", () => {
  const x = debt({ totL: 10, cur: 2, dc: 3 }); assert.notEqual(x.debtStatus, "reported"); assert.ok(!(x.debt > 10 * B + 1)); if (x.debtGap) close(x.debtGap.B, 1 * B, 1e-9);
});
test("Z2 b: umgekehrte Abgrenzung (Gesamt-Tag ohne, fälliger Teil mit Leasing) verliert kein Leasing", () => is(debt({ tot: 10, curL: 3, dc: 5, flc: 1, fln: 2 }), "reported", 15));

// Nr. 4
const flow = (g, tag, start, end, v) => ((g[tag] = g[tag] || { units: { USD: [] } }).units.USD.push({ start, end, val: v * B, form: "10-Q", filed: "2026-10-28" }));
const bal = (g, end, v) => (g.CommercialPaper = { units: { USD: [...((g.CommercialPaper && usd(g, "CommercialPaper")) || []), { end, val: v * B, form: "10-K", filed: "2026-02-01" }] } });
const Q = { all: 14.6, nc: 12.6, cur: 2, dc: 2.5 }, IN = "ProceedsFromIssuanceOfCommercialPaper", OUT = "RepaymentsOfCommercialPaper";
test("Nr. 4: QCOM – fehlende kurzfristige Kredite sind über Commercial Paper bestätigt, Herkunft dokumentiert", () => {
  const t = R.QCOM.ttm; assert.equal(t.debtStatus, "reported"); close(t.debt, 15112 * M, 1e-6); assert.match(t.debtNotes.join(), /Commercial Paper fortgeschrieben: Bestand 2025-09-28 .* Ausgabe .* Rückzahlung .*2025-09-29 bis 2026-09-27/);
  assert.ok(R.QCOM.val.intrinsic); assert.ok(R.QCOM.dataIssues.some((x) => /Commercial Paper fortgeschrieben/.test(x)));
});
test("Nr. 4: Überschuss durch gemeldeten Bestand oder vollständige Fortschreibung bestätigt", () => {
  is(debt({ ...Q, cp: 0.5 }), "reported", 15.1); is(debt({ ...Q, st: 0.5 }), "reported", 15.1);
  is(debt(Q, (g) => { bal(g, "2025-12-31", 0.2); flow(g, IN, "2026-01-01", END, 3.3); flow(g, OUT, "2026-01-01", END, 3); }), "reported", 15.1);
  is(debt({ ...Q, cp: 0.4, flc: 0.1, fln: 0 }), "reported", 15.1, "Kredite 0,4 + Leasing 0,1");
});
test("Nr. 4, Gegenprobe: unbestätigter, unvollständiger oder widersprechender Überschuss bleibt gesperrt", () => {
  const S0 = "2026-01-01", ok = (g) => { bal(g, "2025-12-31", 0.2); flow(g, IN, S0, END, 3.3); flow(g, OUT, S0, END, 3); };
  const cases = {
    "nichts gemeldet": debt(Q), "Überschuss ist Leasing": debt({ ...Q, flc: 0.5, fln: 1 }), "gemeldeter Bestand widerspricht": debt({ ...Q, cp: 0.2 }),
    "Bestand hat Vorrang vor der Fortschreibung": debt(Q, (g) => { ok(g); bal(g, END, 0.1); }),
    "Rückzahlung fehlt": debt(Q, (g) => { bal(g, "2025-12-31", 0.2); flow(g, IN, S0, END, 0.3); }), "Ausgabe fehlt": debt(Q, (g) => { bal(g, "2025-12-31", 0.8); flow(g, OUT, S0, END, 0.3); }),
    "andere Zeiträume": debt(Q, (g) => { bal(g, "2025-12-31", 0.2); flow(g, IN, S0, END, 3.3); flow(g, OUT, "2026-04-01", END, 3); }),
    "Anfangsbestand fehlt": debt(Q, (g) => { flow(g, IN, S0, END, 3.5); flow(g, OUT, S0, END, 3); }), "Anfangsbestand von einem anderen Tag": debt(Q, (g) => { bal(g, "2025-12-28", 0.2); flow(g, IN, S0, END, 3.3); flow(g, OUT, S0, END, 3); }),
    "zwei Zeiträume widersprechen sich": debt(Q, (g) => { ok(g); bal(g, "2026-03-31", 0.2); flow(g, IN, "2026-04-01", END, 2); flow(g, OUT, "2026-04-01", END, 2); }),
  };
  for (const [n, t] of Object.entries(cases)) assert.equal(t.debtStatus, "partial", n);
});

// ======================================================================= Nr. 5 – Vorsteuergewinn
test("Nr. 5: MU – Vorsteuergewinn periodengleich hergeleitet, at-equity einheitlich enthalten", () => {
  const t = R.MU.ttm; close(t.pretax, 148910 * M, 1e-6); assert.equal(t.pretaxSrc.status, "check"); assert.ok(t.pretaxSrc.periodEnd < t.end, "der gemeldete Tag endet früher");
  assert.ok(R.MU.confParts.some((p) => /Vorsteuergewinn/.test(p[0])), "Prüfwert kostet weiter Konfidenz"); assert.equal(R.MU.val.assumptions.fyBasis || null, null);
});

// ======================================================================= Nr. 6 – Umsatz-Tag
test("Nr. 6: ABBV – TTM-Umsatz vollständig aus dem gleichwertigen Tag, im Datenstand genannt", () => {
  const t = R.ABBV.ttm; close(t.revenue, 66014 * M, 1e-4); assert.equal(t.revAlt.tag, "Revenues"); assert.ok(t.revAlt.years >= 2); assert.ok(R.ABBV.dataIssues.some((x) => /vollständig aus dem Tag Revenues/.test(x)));
});
test("Nr. 6: abweichende, zu wenige, fremde oder uneinige Ersatz-Tags gelten nicht", () => {
  const A = "RevenueFromContractWithCustomerExcludingAssessedTax", C = "SalesRevenueNet";
  const y = (n, v) => ({ start: `${n}-01-01`, end: `${n}-12-31`, val: v, form: "10-K", filed: `${n + 1}-02-01` }), q = (n, v) => ({ start: `${n}-01-01`, end: `${n}-09-30`, val: v, form: "10-Q", filed: `${n}-10-30` });
  const t = (o) => { const facts = { facts: { "us-gaap": Object.fromEntries(Object.entries(o).map(([k, [u, l]]) => [k, { units: { [u]: l } }])) } }; const s = E.flowSeries(facts, [A, "Revenues", C], "revenue"); return E.revenueAlt(facts, s, ["2023-12-31", "2024-12-31", "2025-12-31"]); };
  const a = [y(2023, 90), y(2024, 100), y(2025, 110)], r = [...a, q(2025, 80), q(2026, 95)];
  assert.equal(t({ [A]: ["USD", a], Revenues: ["USD", r] }).val, 125); // 110 + 95 − 80, alles aus Revenues
  assert.equal(t({ [A]: ["USD", a], Revenues: ["USD", r.map((e) => (e.end === "2024-12-31" ? { ...e, val: 101 } : e))] }), null, "Jahreswert abweichend");
  assert.equal(t({ [A]: ["USD", a], Revenues: ["USD", r.filter((e) => e.end >= "2025-09-01")] }), null, "nur ein gemeinsames Jahr");
  assert.equal(t({ [A]: ["USD", a], Revenues: ["USD", r.filter((e) => e.end !== "2025-12-31")] }), null, "letztes Jahr fehlt");
  assert.equal(t({ [A]: ["USD", a], Revenues: ["EUR", r] }), null, "andere Währung");
  assert.equal(t({ [A]: ["USD", a], Revenues: ["USD", r.filter((e) => e.end !== "2025-09-30")] }), null, "Vorjahreszeitraum fehlt");
  assert.equal(t({ [A]: ["USD", a], Revenues: ["USD", r], [C]: ["USD", [...a, q(2025, 80), q(2026, 70)]] }), null, "zwei Ersatz-Tags uneinig");
});

// ======================================================================= Nr. 9 / Z4 – Emittent und Währung
test("Nr. 9: ausländische Emittenten bekommen eine klare Meldung statt einer Bewertung (CNI, BABA, IFRS)", () => {
  assert.throws(() => run(fall("CNI")), /40-F .*US-GAAP-Berichten/s); assert.throws(() => run(fall("BABA")), /20-F/);
  assert.throws(() => run({ ...fall("BABA"), facts: { cik: 1, facts: { "ifrs-full": { Assets: { units: { EUR: [] } } }, dei: {} } } }), /IFRS/);
});
const toEur = (g, tags) => { for (const t of tags) g[t] = { units: { EUR: usd(g, t) } }; };
test("Nr. 9: Berichtswährung nach jüngster Bilanz und jüngstem Gewinn", () => {
  assert.throws(() => run(fx("KO"), { gaap: (g) => toEur(g, ["Assets"]) }), /berichtet in EUR/); assert.throws(() => run(fx("KO"), { gaap: (g) => toEur(g, ["NetIncomeLoss", "ProfitLoss"].filter((t) => g[t])) }), /berichtet in EUR/);
});
test("Nr. 9, Gegenprobe: einzelne Fremdwährungs-Tags und ein früherer 20-F sperren nicht", () => {
  const f = fx("KO"); toEur(f.facts.facts["us-gaap"], ["CommercialPaper"].filter((t) => f.facts.facts["us-gaap"][t]));
  usdPlus(f.facts.facts["us-gaap"].Assets.units, "EUR", { end: "2019-12-31", val: 1, form: "10-K", filed: "2020-02-01" });
  const rc = f.submissions.filings.recent; rc.form.push("20-F"); rc.filingDate.push("2015-03-01"); (rc.reportDate || []).push("2014-12-31"); (rc.items || []).push("");
  assert.ok(run(f).val.verdict);
});
function usdPlus(units, u, e) { (units[u] = units[u] || []).push(e); }
test("Z4: Kurs in anderer Währung als die Finanzdaten wird abgelehnt", () => assert.throws(() => run(fx("KO"), { yahoo: (r) => (r.meta.currency = "EUR") }), /Kurs liegt in EUR vor/));
test("Z4: fehlende Kurswährung ist keine Bestätigung von USD", () => {
  const base = run(fx("KO")), us = run(fx("KO"), { yahoo: (r) => delete r.meta.currency });
  assert.equal(E.parseYahoo({ chart: { result: [{ meta: {}, timestamp: [], indicators: { quote: [{}] } }] } }).currency, null);
  assert.equal(base.priceCurrency.src, "source"); assert.equal(us.priceCurrency.src, "exchange"); assert.ok(us.dataIssues.some((x) => /als USD abgeleitet/.test(x))); assert.ok(us.confScore < base.confScore); assert.equal(us.val.verdict.label, base.val.verdict.label);
  const no = run(fx("KO"), { yahoo: (r, f) => { delete r.meta.currency; f.submissions.exchanges = ["OTC"]; } });
  assert.equal(no.val.verdict.label, "Kein aktuelles Urteil"); assert.equal(no.val.verdict.unreliable, true); assert.ok(no.val.intrinsic.mid > 0, "innerer Wert bleibt sichtbar"); assert.equal(no.confScore, 0);
});

// ======================================================================= Z3 – Ersatzkurse
const T = (s) => Date.parse(s) / 1000;
const chart = (bars, meta = {}) => ({ chart: { result: [{ meta: { currency: "USD", ...meta }, timestamp: bars.map((b) => T(b[0])), indicators: { quote: [{ close: bars.map((b) => b[1]), high: bars.map((b) => b[1]) }] } }] } });
test("Z3: Ersatzkurs trägt nie die Marktzeit der Quelle", () => {
  const p = E.parseYahoo(chart([["2026-10-01T04:00:00Z", 70], ["2026-11-01T04:00:00Z", 71]], { regularMarketTime: T("2027-06-22T20:00:00Z") }));
  assert.equal(p.price, 71); assert.equal(p.priceTime, null); assert.equal(p.priceKind, "bar"); assert.equal(E.priceStatus(p, T("2026-12-04T00:00:00Z") * 1000).label, "Monatskurs 11/2026");
});
test("Z3: mehrere Beobachtungen im selben Monat – Zeitpunkt der jüngsten mit gültigem Kurs", () => {
  const p = E.parseYahoo(chart([["2026-11-01T04:00:00Z", 70], ["2026-12-01T05:00:00Z", 71], ["2026-12-04T21:00:02Z", 72]]));
  assert.equal(p.monthly.length, 2); assert.equal(p.price, 72); assert.equal(p.priceTime, T("2026-12-04T21:00:02Z") * 1000);
  assert.equal(new Date(p.monthly.at(-1).t).toISOString().slice(0, 7), "2026-12");
  const q = E.parseYahoo(chart([["2026-12-01T05:00:00Z", 71], ["2026-12-04T21:00:02Z", null]])); assert.equal(q.price, 71); assert.equal(q.priceTime, null);
});
test("Z3: Stooq behält das gemeldete Datum", () => {
  const p = E.parseStooq("Date,Open,High,Low,Close,Volume\n2026-10-31,1,2,1,70,1\n2026-11-30,1,2,1,71,1\n"); assert.equal(p.priceTime, Date.parse("2026-11-30T00:00:00Z")); assert.equal(p.currency, null);
  assert.equal(new Date(p.monthly.at(-1).t).toISOString().slice(0, 10), "2026-11-01");
  assert.equal(E.priceStatus(p, Date.parse("2026-12-10T00:00:00Z")).stale, false); assert.equal(E.priceStatus(p, Date.parse("2026-12-11T01:00:00Z")).stale, true);
});
const noMarket = (r) => { delete r.meta.regularMarketPrice; };
test("Z3: veralteter Ersatzkurs ergibt kein aktuelles Urteil, innerer Wert bleibt", () => {
  const last = Math.max(...fx("KO").yahoo.chart.result[0].timestamp) * 1000, fresh = run(fx("KO"), { yahoo: noMarket, now: last + 2 * DAY }), old = run(fx("KO"), { yahoo: noMarket, now: last + 40 * DAY });
  assert.ok(fresh.val.verdict.basis !== "none"); assert.ok(fresh.dataIssues.some((x) => /Kein aktueller Kurs/.test(x))); assert.match(fresh.priceLabel, /^Monatskurs/);
  assert.equal(old.val.verdict.label, "Kein aktuelles Urteil"); assert.equal(old.val.verdict.basis, "none"); assert.ok(old.val.intrinsic.mid > 0); assert.equal(old.confidence, "niedrig"); assert.equal(old.caveats[0].kind, "price");
  assert.ok(![...old.rc.chances, ...old.rc.risks].some((x) => /Spanne|Erwartungen|Bewertung am/.test(x.title)));
});
test("Z3, Gegenprobe: ein Balken nur mit Monatsanfang gilt bis zum Monatsende als möglich", () => {
  const p = E.parseYahoo(chart([["2026-10-01T04:00:00Z", 70], ["2026-11-01T04:00:00Z", 71]]));
  assert.equal(E.priceStatus(p, Date.parse("2026-11-25T00:00:00Z")).stale, false); assert.equal(E.priceStatus(p, Date.parse("2026-12-09T00:00:00Z")).stale, false); assert.equal(E.priceStatus(p, Date.parse("2026-12-12T00:00:00Z")).stale, true);
});
