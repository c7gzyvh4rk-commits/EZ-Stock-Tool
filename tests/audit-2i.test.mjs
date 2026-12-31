// Regressionstests zu Audit 2I – Fremdwährungsbeträge bei Schulden, Liquidität und Finance Leases (A), Gültigkeit des risikofreien Zinses (B),
// Zuordnung von Ticker und Börse (C).
// Tests mit „Gegenprobe“ im Namen sichern Verhalten, das gleich bleiben muss; alle anderen schlagen auf d4c760e (Stand vor Audit 2I) fehl.
// Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/audit-2i.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..");
const html = fs.readFileSync(process.env.ENGINE_HTML || path.join(root, "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const appJs = html.match(/<script id="app">([\s\S]*?)<\/script>/)[1];
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const cache = {}, fx = (n) => JSON.parse((cache[n] = cache[n] || fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8")));
const bench = E.parseYahoo(fx("SPY"));
const B = 1e9, DAY = 864e5, END = "2026-10-02";
const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(b), 1), `${msg || ""} ${a} statt ${b}`);
const at = (v, end = END) => [{ end, val: v * B, form: end < "2026" ? "10-K" : "10-Q", filed: end < "2026" ? "2026-02-20" : "2026-10-28" }];
// Zahl = USD in Mrd.; sonst { USD: …, EUR: … } mit Zahl oder fertiger Liste
const units = (v) => ({ units: Object.fromEntries(Object.entries(typeof v === "number" ? { USD: v } : v).map(([u, x]) => [u, Array.isArray(x) ? x : at(x)])) });
const eur = (v, end) => ({ EUR: end ? at(v, end) : v });

// Schulden-, Liquiditäts- und Leasing-Tags von KO vollständig durch die Vorgabe ersetzt
const KURZ = { nc: "LongTermDebtNoncurrent", cur: "LongTermDebtCurrent", tot: "LongTermDebt", ncL: "LongTermDebtAndCapitalLeaseObligations", all: "DebtLongtermAndShorttermCombinedAmount", dc: "DebtCurrent", st: "ShortTermBorrowings", cp: "CommercialPaper",
  other: "OtherShortTermBorrowings", brutto: "DebtInstrumentCarryingAmount", notes: "NotesPayable", fl: "FinanceLeaseLiability", flc: "FinanceLeaseLiabilityCurrent", fln: "FinanceLeaseLiabilityNoncurrent",
  cash: "CashAndCashEquivalentsAtCarryingValue", cashR: "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", sti: "ShortTermInvestments", msc: "MarketableSecuritiesCurrent", afs: "AvailableForSaleSecuritiesDebtSecurities", lts: "MarketableSecuritiesNoncurrent",
  liabCur: "LiabilitiesCurrent", assetsCur: "AssetsCurrent" };
const DEBT = /^(LongTermDebt|DebtCurrent$|DebtLongterm|ShortTermBorrow|CommercialPaper$|OtherShortTermBorrow|DebtInstrumentCarrying|Notes?Payable|LongTermNotes|Senior|SecuredDebt|UnsecuredDebt|LineOfCredit|LongTermLineOfCredit|FinanceLeaseLiab)/;
const LIQ = /^(Cash|CashAndDueFromBanks|CashAndCashEquivalentsAtCarryingValue|CashCashEquivalentsRestricted.*|MarketableSecurities.*|ShortTermInvestments|AvailableForSaleSecuritiesDebtSecurities.*|DebtSecuritiesAvailableForSaleCurrent|HeldToMaturitySecurities.*)$/;
const run = (o = {}) => {
  const f = fx(o.t || "KO"), g = f.facts.facts["us-gaap"];
  for (const [re, tags] of [[DEBT, o.debt], [LIQ, o.liq]]) if (tags) { for (const k of Object.keys(g)) if (re.test(k)) delete g[k]; for (const [k, v] of Object.entries(tags)) g[KURZ[k]] = units(v); }
  if (o.gaap) o.gaap(g);
  if (o.yahoo) o.yahoo(f.yahoo.chart.result[0], f);
  return E.analyze({ ticker: "KO", facts: f.facts, submissions: f.submissions, prices: E.parseYahoo(f.yahoo), bench, rf: 0.045, rfSource: "FRED DGS10", damo, settings: {}, ...o.args });
};
// nur die Fundamentaldaten (ohne die Prüfung der Schuldenlücke in analyze)
const KEEP = ["Assets", "AssetsCurrent", "Liabilities", "LiabilitiesCurrent", "StockholdersEquity", "NetIncomeLoss", "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"];
const debt = (tags, gaap) => {
  const facts = fx("KO").facts, src = facts.facts["us-gaap"], g = {};
  for (const t of KEEP) if (src[t]) g[t] = src[t];
  for (const [k, v] of Object.entries(tags)) g[KURZ[k]] = units(v);
  if (gaap) gaap(g);
  return E.buildFundamentals({ ...facts, facts: { ...facts.facts, "us-gaap": g } }, []).ttm;
};
const is = (t, status, val, msg) => { assert.equal(t.debtStatus, status, msg); if (val !== undefined) close(t.debt, val * B, msg); };
const verdict = (r) => r.val.verdict.label, issue = (r, re) => r.dataIssues.filter((x) => re.test(x)), pen = (r, re) => { const p = r.confParts.find((x) => re.test(x[0])); return p ? p[1] : 0; };
const LOCK = "Nicht belastbar bewertbar";

// ======================================================================= A – Schulden
test("A1: zwei Tags in EUR sind keine Dollarzeile; die kurzfristigen Kredite fehlen", () => {
  const T = { nc: 30, cur: 2, st: eur(3), dc: eur(3) }, t = debt(T);
  is(t, "approx", 32); assert.equal(t.debtGap.missing, "st"); assert.deepEqual(t.debtNotes, []); close(t.debtGap.P, t.debtGap.B);
  const r = run({ debt: T }); is(r.ttm, "partial"); close(r.ttm.debtPart, 32 * B); assert.equal(verdict(r), LOCK); assert.equal(r.confScore, 0);
  const i = issue(r, /Fremdwährung/).join(); assert.match(i, /ShortTermBorrowings 3\.000 Mio\. EUR/); assert.match(i, /DebtCurrent 3\.000 Mio\. EUR/); assert.ok(!/\$/.test(i), i);
});
test("A2: EUR-Kredite neben vollständigen USD-Angaben ändern den Betrag nicht und sperren nicht", () => {
  const T = { nc: 30, cur: 0.1, st: eur(3), dc: 3 }; is(debt(T), "reported", 33);
  const r = run({ debt: T }), ohne = run({ debt: { nc: 30, cur: 0.1, dc: 3 } }); is(r.ttm, "reported", 33); assert.equal(verdict(r), verdict(ohne)); assert.equal(r.confScore, ohne.confScore); close(r.val.intrinsic.mid, ohne.val.intrinsic.mid);
  assert.equal(issue(r, /Fremdwährung/).length, 1);
});
test("A3: ohne DebtCurrent fehlen die kurzfristigen Kredite; gesperrt wird wie ohne den EUR-Tag", () => {
  const T = { nc: 30, cur: 2, st: eur(3) }; is(debt(T), "approx", 32);
  const r = run({ debt: T }), ohne = run({ debt: { nc: 30, cur: 2 } });
  for (const x of [r, ohne]) { is(x.ttm, "partial"); close(x.ttm.debtPart, 32 * B); assert.equal(verdict(x), LOCK); }
});
test("A: Ein positiver Fremdwährungskredit widerlegt den Nullbeleg, liefert aber keinen Betrag", () => {
  for (const [n, T] of Object.entries({ "alle Teile 0": { nc: 0, cur: 0, dc: 0, st: eur(3) }, "Gesamtbetrag 0": { all: 0, st: eur(3) }, "Einzelinstrument": { nc: 0, dc: 0, notes: eur(5) } })) {
    const r = run({ debt: T }); assert.equal(r.ttm.debtStatus, "unknown", n); assert.ok(!(r.ttm.debtPart > 0), n); assert.equal(verdict(r), LOCK, n);
  }
});
test("A: DebtCurrent 0 USD neben EUR-Krediten bleibt ein Widerspruch, ohne EUR im Mindestbetrag", () => {
  const t = debt({ nc: 30, dc: 0, st: eur(3) }); is(t, "partial"); close(t.debtPart, 30 * B); assert.match(t.debtConflict.join(), /DebtCurrent 0/);
});
test("A: Eine frühere Null in USD schätzt die Lücke nicht mehr mit 0, wenn heute ein EUR-Kredit gemeldet ist", () => {
  const E4 = ["2023-12-31", "2024-12-31", "2025-12-31", END], serie = (v, e = E4) => ({ USD: e.flatMap((x) => at(v, x)) }), T = { nc: serie(30), cur: serie(2), st: serie(0, E4.slice(0, 3)) };
  const ohne = run({ debt: T }); is(ohne.ttm, "approx", 32); assert.equal(ohne.val.assumptions.debtGap.P, 0); // Gegenprobe
  const mit = run({ debt: { ...T, other: eur(3) } }); is(mit.ttm, "partial"); assert.ok(mit.val.assumptions.debtGap.P > 20 * B); assert.equal(verdict(mit), LOCK);
});
test("A: Schulden nur in Fremdwährung sind unbekannt, nicht in Dollar umgedeutet", () => {
  const a = debt({ nc: eur(30), cur: 2, st: 3 }); is(a, "partial"); close(a.debtPart, 5 * B); const b = debt({ nc: eur(30), dc: eur(3) }); is(b, "unknown"); assert.equal(b.debtPart, 0);
  is(debt({ nc: 30, cur: 2, st: { JPY: 300 } }), "approx", 32);
  assert.match(issue(run({ debt: { nc: eur(30), dc: eur(3) } }), /Finanzschulden unbekannt/).join(), /nie in US-Dollar gemeldet/);
});
test("A: Ein EUR-Instrument über der USD-Schuld ist kein Widerspruch", () => is(debt({ nc: 30, dc: 3, brutto: eur(50) }), "reported", 33));
test("A: Obergrenze ohne Verbindlichkeiten in Fremdwährung", () => {
  const usdOnly = debt({ nc: 30, cur: 2 }), t = debt({ nc: 30, cur: 2 }, (g) => { g.LiabilitiesCurrent = { units: { EUR: g.LiabilitiesCurrent.units.USD.map((e) => ({ ...e, val: e.val * 10 })) } }; });
  assert.ok(t.debtGap.B < 60 * B, `${t.debtGap.B}`); assert.ok(t.debtGap.B >= usdOnly.debtGap.B, "alle übrigen Verbindlichkeiten statt der kurzfristigen");
});
test("A, Gegenprobe: USD hat Vorrang vor parallelen Fremdwährungsangaben, unabhängig von der Reihenfolge", () => {
  const r = run({ debt: { nc: { EUR: 27, USD: 30 }, cur: { USD: 2, EUR: 1.8 }, st: { EUR: 2.7, USD: 3 } } }); is(r.ttm, "reported", 35); assert.equal(issue(r, /Fremdwährung/).length, 0);
});
test("A, Gegenprobe: Umklassifizierung und echte USD-Null bleiben", () => {
  is(debt({ nc: 30, tot: 30, dc: 0, st: 3 }), "reported", 30); is(debt({ nc: 30, tot: 30, dc: 0, st: eur(3) }), "reported", 30); is(debt({ nc: 0, cur: 0, dc: 0, st: 0 }), "zero", 0);
});

// ======================================================================= A – Liquidität
const BASIS = { nc: 30, cur: 2, dc: 5 };
test("Liquidität: Cash nur in EUR zählt nicht als Dollar und ist kein Nullbestand", () => {
  const r = run({ debt: BASIS, liq: { cash: eur(3) } }), t = r.ttm;
  assert.ok(Number.isNaN(t.cash)); assert.equal(t.cashAll, 0); close(t.netDebt, 35 * B); assert.ok(t.liqForeign, "als offen gekennzeichnet");
  assert.ok(r.val.intrinsic.mid > 0, "keine Sperre"); assert.notEqual(verdict(r), LOCK);
  const c = r.val.assumptions.bridgeItems.find((x) => x.key === "cash"); assert.ok(Number.isNaN(c.value), "Überleitung zeigt keine 0"); assert.equal(c.status, "shown"); assert.match(c.note, /Fremdwährung/);
  const i = issue(r, /Liquidität .*Fremdwährung/).join(); assert.match(i, /3\.000 Mio\. EUR/); assert.ok(r.caveats.some((x) => x.kind === "data" && /Fremdwährung/.test(x.text)));
  assert.ok(pen(r, /Liquidität/) > 0, "bestehender Abzug nach Wesentlichkeit");
});
test("Liquidität: Betrag der Fremdwährung beeinflusst keinen Wert", () => {
  const a = run({ debt: BASIS, liq: { cash: eur(3), afs: 2.672 } }), b = run({ debt: BASIS, liq: { cash: eur(300), afs: 2.672 } });
  close(a.ttm.cashAll, 2.672 * B); close(b.val.intrinsic.mid, a.val.intrinsic.mid); assert.equal(a.confScore, b.confScore);
});
test("Liquidität: ein anderer Cash-Tag in USD belegt den Bestand (KO, nur der erste Tag in EUR)", () => {
  const r = run({ gaap: (g) => { g.CashAndCashEquivalentsAtCarryingValue = units(eur(3)); } });
  close(r.ttm.cash, 14.131 * B); close(r.ttm.cashAll, 16.803 * B); assert.equal(r.ttm.liqForeign, null); assert.equal(pen(r, /Liquidität/), 0);
});
test("Liquidität: kurzfristige Wertpapiere nur in EUR", () => {
  const r = run({ debt: BASIS, liq: { cash: 10, sti: eur(4) } }); assert.ok(Number.isNaN(r.ttm.stInv)); close(r.ttm.cashAll, 10 * B); close(r.ttm.netDebt, 25 * B); assert.equal(r.ttm.liqForeign.items[0].k, "stInv");
  const c = r.val.assumptions.bridgeItems.find((x) => x.key === "cash"); close(c.value, 10 * B); assert.equal(c.status, "applied"); assert.match(c.note, /Fremdwährung/);
});
test("Liquidität: langfristige Wertpapiere nur in EUR werden als offen gekennzeichnet", () => {
  const r = run({ debt: BASIS, liq: { cash: 10, sti: 1, lts: eur(4) } }); assert.equal(r.ttm.ltSecUsed, 0); close(r.ttm.cashAll, 11 * B); assert.equal(r.ttm.liqForeign.items[0].k, "ltSec");
  assert.ok(!run({ debt: BASIS, liq: { cash: 10, afs: 1, lts: eur(4) } }).ttm.liqForeign, "im USD-Gesamt-Tag schon enthalten");
});
test("Liquidität: frühere USD-Angaben begrenzen die Schätzung, Abzug nach bestehender Rampe", () => {
  const alt = run({ debt: BASIS, liq: { cash: { USD: at(1, "2025-12-31"), EUR: 3 }, sti: 1 } }), neu = run({ debt: BASIS, liq: { cash: eur(3), sti: 1 } });
  close(alt.ttm.liqForeign.gap, 1 * B); assert.equal(alt.ttm.liqForeign.kind, "history"); assert.equal(neu.ttm.liqForeign.kind, "bound"); assert.ok(neu.ttm.liqForeign.gap > alt.ttm.liqForeign.gap);
  assert.ok(pen(alt, /Liquidität/) < pen(neu, /Liquidität/)); close(pen(neu, /Liquidität/), Math.round(E.confRamp(neu.ttm.liqForeign.gap / neu.val.mcap, E.CONF.amount) * 100) / 100);
});
test("Liquidität: Vorjahr mit offenem Bestand fehlt in den EV-Multiples und im ROIC, wenn die Lücke wesentlich ist", () => {
  const J = ["2021-12-31", "2022-12-31", "2023-12-31", "2024-12-31", "2025-12-31"], usd = [...J.filter((e) => e !== "2023-12-31").flatMap((e) => at(10, e)), ...at(10)];
  const S = (v) => ({ USD: [...J, END].flatMap((e) => at(v, e)) }), D = { nc: S(30), dc: S(5) };
  const r = run({ debt: D, liq: { cash: { USD: usd, EUR: at(9, "2023-12-31") } } }), y = r.years.find((x) => x.end === "2023-12-31"), i = r.years.indexOf(y);
  assert.ok(y.liqForeign); assert.equal(y.cashAll, 0);
  const m = y.priceFY * y.sharesDil; assert.equal(!!y.liqOpen, !(y.liqForeign.gap / m <= E.DEBT_GAP.max));
  const eng = run({ debt: D, liq: { cash: { USD: usd.filter((e) => e.end > "2023-12-31"), EUR: at(9, "2023-12-31") } }, gaap: (g) => { g.AssetsCurrent.units.USD = g.AssetsCurrent.units.USD.map((e) => (e.end === "2023-12-31" ? { ...e, val: 90 * B } : e)); } });
  const z = eng.years[i]; assert.equal(z.liqOpen, true); assert.ok(Number.isNaN(z.roic)); assert.ok(Number.isNaN(eng.val.hist[i].evEbit)); assert.ok(eng.val.hist[i].pe > 0, "KGV bleibt");
});
// ----------------------------------------------------------------------- Urteil bei offener Liquidität
// Bestand x in Mrd. $ statt des EUR-Betrags: so rechnet die Engine, wenn der Betrag bekannt ist
const kurs = (p) => (r) => { r.meta.regularMarketPrice = p; };
const setAt = (g, tag, v) => { g[tag].units.USD = g[tag].units.USD.map((e) => (e.end === END ? { ...e, val: v * B } : e)); };
const richtung = (r) => { const v = r.val.verdict; return v.unreliable ? "gesperrt" : v.conflict ? "Widerspruch" : Math.sign(v.code); };
const liqFall = ({ cash = eur(3), sti, ac, p, gaap, debt: d = BASIS, args }) => run({ debt: d, liq: { cash, ...(sti === undefined ? {} : { sti }) }, gaap: (g) => { if (ac !== undefined) setAt(g, "AssetsCurrent", ac); if (gaap) gaap(g); }, yahoo: kurs(p), args });
// Kurs relativ zu einer Größe des Modells: Der Wert hängt über die Kapitalgewichte selbst leicht vom Kurs ab, deshalb iteriert
const kursZu = (f, p = 40) => { for (let i = 0; i < 25; i++) p = f(p); return p; };
const ohneB = (g) => { for (const k of ["Assets", "AssetsCurrent"]) g[k].units.USD = g[k].units.USD.map((e) => (e.end === END ? { ...e, end: "2026-09-30" } : e)); };
const gesperrt = (r, re) => { const v = r.val.verdict; assert.equal(v.label, LOCK); assert.equal(v.liqLock, true); assert.equal(v.basis, "none"); assert.equal(r.confScore, 0); assert.match(v.sub, re || /Fremdwährung/); assert.ok(r.caveats.some((x) => x.kind === "liqLock")); assert.ok(!r.rc.chances.concat(r.rc.risks).some((x) => /Kurs (unter|über) fairer Spanne|Erwartungen eingepreist/.test(x.title))); };

test("Liquiditätslücke, unwesentlich: Selbst die Obergrenze ändert den Wert um höchstens 5 %, das Urteil bleibt", () => {
  const r = liqFall({ ac: 5, p: 95 }), g = r.val.assumptions.liqGap; assert.equal(richtung(r), -1); assert.equal(g.accept, true); assert.ok(g.effect > 0 && g.effect <= E.DEBT_GAP.ok); close(g.B, 5 * B); assert.ok(r.confScore > 0);
});
test("Liquiditätslücke bis 5 %, die das Urteil dennoch dreht: Die Richtung hat Vorrang vor der Wesentlichkeit", () => {
  const p = kursZu((k) => liqFall({ cash: 0, ac: 5, p: k }).val.intrinsic.high + 0.5); // knapp über der Spanne ohne den Bestand
  const r = liqFall({ ac: 5, p }), g = r.val.assumptions.liqGap; assert.ok(g.effect <= E.DEBT_GAP.ok, `Wirkung ${g.effect}`);
  assert.equal(liqFall({ cash: 0, ac: 5, p }).val.verdict.intrinsic.code, -1); assert.equal(liqFall({ cash: 5, ac: 5, p }).val.verdict.intrinsic.code, 0); gesperrt(r, /„(Teuer|Widersprüchlich)“.*„Fair bewertet“/);
});
test("Liquiditätslücke, wesentlich: Urteil nur bei gleicher Richtung ohne den Bestand und mit der Obergrenze", () => {
  const teuer = liqFall({ p: 95.7 }); assert.equal(richtung(teuer), -1); assert.ok(teuer.val.assumptions.liqGap.effect > E.DEBT_GAP.max); assert.ok(teuer.confScore > 0);
  const kipp = liqFall({ p: 67 }); gesperrt(kipp, /höchstens \$33,3 Mrd\.: Ohne diesen Bestand.*mit der Obergrenze „Fair bewertet“/); assert.ok(kipp.val.intrinsic.mid > 0, "Modellwert bleibt sichtbar"); assert.ok(kipp.val.relative, "Multiples nur als Kontext");
  assert.equal(richtung(liqFall({ p: 48 })), 0); gesperrt(liqFall({ p: 36.4 })); assert.equal(richtung(liqFall({ p: 31.6 })), 1);
});
test("Liquiditätslücke, nicht eingrenzbar: ohne Obergrenze nur ein günstiges Urteil, das kein Umschaltpunkt dreht", () => {
  for (const p of [95.7, 48]) gesperrt(liqFall({ p, gaap: ohneB }), /Obergrenze ist nicht bestimmbar/);
  const r = liqFall({ p: 30, gaap: ohneB }); assert.ok(Number.isNaN(r.ttm.liqForeign.B)); assert.equal(richtung(r), 1);
});
test("Schätzgröße und Obergrenze: Eine kleine frühere Angabe schließt einen höheren Bestand nicht aus", () => {
  const cash = { USD: at(1, "2025-12-31"), EUR: 3 }, r = liqFall({ cash, p: 67 }), q = r.ttm.liqForeign; close(q.P, B); assert.ok(q.B > 30 * B); assert.equal(q.kind, "history"); gesperrt(r, /keine Obergrenze/);
  const t = liqFall({ cash, p: 95.7 }); assert.equal(richtung(t), -1); assert.match(issue(t, /Liquidität nur/).join(), /geschätzt \$1,0 Mrd\. \(Höchstwert der letzten 3 Jahre, keine Obergrenze\), bilanziell höchstens/);
  gesperrt(liqFall({ cash, p: 95.7, gaap: ohneB }), /Obergrenze ist nicht bestimmbar/);
});

// Schwelle der Zinserträge (derive): Ab 10 % Rendite auf den Bestand werden sie vom Cashflow abgezogen, der Wert springt nach unten
const zins = (g) => { for (const e of g.InvestmentIncomeInterest.units.USD) e.val *= 2; };
test("Umschaltpunkt: Mehr Cash senkt an der Zinsschwelle den Wert (unveränderte Engine-Logik)", () => {
  const f = (c) => run({ args: { rf: 0.0507 }, yahoo: kurs(33.25), gaap: (g) => { zins(g); setAt(g, "CashAndCashEquivalentsAtCarryingValue", c); } });
  const soll = [[13, [33.39, 48.30, 58.95], 1], [14.866, [33.82, 48.73, 59.38], 1], [14.869, [32.93, 47.58, 58.04], 0], [18, [33.65, 48.30, 58.76], 1]];
  for (const [c, w, d] of soll) { const r = f(c), i = r.val.intrinsic; [i.low, i.mid, i.high].forEach((x, k) => assert.ok(Math.abs(x - w[k]) < 0.006, `${c}: ${x} statt ${w[k]}`)); assert.equal(richtung(r), d, String(c)); }
});
test("Umschaltpunkt: gleiche Endpunkte genügen nicht, wenn das Urteil dazwischen wechselt", () => {
  const o = { sti: 16, args: { rf: 0.0507 }, gaap: zins }, low = (cash, p = 30) => liqFall({ ...o, cash, p }).val.intrinsic.low;
  const r0 = liqFall({ ...o, p: 30 }), s = r0.ttm.intInc / 0.1 / B - 16, Bm = r0.ttm.liqForeign.B / B; assert.ok(s > 0 && s < Bm);
  const vor = low(s - 1e-6), nach = low(s + 1e-6), L0 = low(0); assert.ok(vor > L0 && nach < L0 && low(Bm) > L0, `${L0} ${vor} ${nach}`);
  const p = kursZu((k) => (low(0, k) + low(s + 1e-6, k)) / 2, 30), ur = (cash) => richtung(liqFall({ ...o, cash, p })); assert.deepEqual([0, s - 1e-6, s, s + 1e-6, Bm].map(ur), [1, 1, 0, 0, 1]);
  const r = liqFall({ ...o, p }); gesperrt(r, /„Günstig“.*„Fair bewertet“/);
  const x = r.val.assumptions.liqGap.probes.map((q) => q.x / B); for (const w of [s - 1e-9, s, s + 1e-9]) assert.ok(x.some((v) => Math.abs(v - w) < 1e-10), "unter, auf und über der Schwelle geprüft");
  // ohne Obergrenze dasselbe; unter dem Tiefpunkt nach dem Sprung ist „günstig“ belegt
  gesperrt(liqFall({ ...o, p, gaap: (g) => { zins(g); ohneB(g); } })); const tief = kursZu((k) => low(s + 1e-6, k) - 0.3, 30); assert.equal(richtung(liqFall({ ...o, p: tief, gaap: (g) => { zins(g); ohneB(g); } })), 1);
});
test("Umschaltpunkt: Ein freigegebenes Urteil gilt für jeden Bestand zwischen 0 und B", () => {
  let s = 11, frei = 0, zu = 0; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 24; i++) {
    const o = { sti: rnd() * 20, ac: 22 + rnd() * 25, p: 26 + rnd() * 50, args: { rf: 0.04 + rnd() * 0.012 }, gaap: rnd() < 0.7 ? zins : null }, r = liqFall(o);
    if (r.val.verdict.liqLock) { zu++; continue; }
    frei++; const Bm = r.ttm.liqForeign.B / B; for (let k = 0; k <= 12; k++) assert.equal(richtung(liqFall({ ...o, cash: (Bm * k) / 12 })), richtung(r), JSON.stringify([i, k]));
  }
  assert.ok(frei >= 5 && zu >= 3, `${frei} / ${zu}`);
});
test("Vorjahre ebenfalls nur in EUR: Ihre Zinsschwelle wird mitgeprüft", () => {
  const J = ["2021-12-31", "2022-12-31", "2023-12-31", "2024-12-31", "2025-12-31"], cash = { EUR: [...J.flatMap((e) => at(9, e)), ...at(9)] };
  const r = liqFall({ cash, p: 95.7 }), g = r.val.assumptions.liqGap; assert.ok(g.probes.some((x) => x.old) && g.probes.some((x) => !x.old)); assert.equal(richtung(r), -1);
});
test("Nur Multiples: kein Ersatzurteil, wenn sie dieselbe wesentliche Lücke enthalten; ein KGV allein ist nicht betroffen", () => {
  const ohneCapex = (g) => { for (const k of Object.keys(g)) if (/^PaymentsToAcquire(PropertyPlant|Productive|Other)|CapitalExpenditure/.test(k)) delete g[k]; };
  const J = ["2021-12-31", "2022-12-31", "2023-12-31", "2024-12-31", "2025-12-31"], alle = (v) => ({ USD: [...J, END].flatMap((e) => at(v, e)) }), D = { nc: alle(30), dc: alle(5) }, frueher = J.flatMap((e) => at(10, e));
  const ev = (jetzt, p = 60) => liqFall({ debt: D, cash: { USD: [...frueher, ...(jetzt === undefined ? [] : at(jetzt))], ...(jetzt === undefined ? { EUR: 3 } : {}) }, p, gaap: ohneCapex }), hat = (r) => r.val.methods.map((m) => m.key);
  const usd = ev(10); assert.equal(usd.val.intrinsic, null); assert.ok(hat(usd).includes("evebit")); assert.equal(usd.val.verdict.basis, "relative", "mit bekanntem Bestand gilt das Urteil aus Multiples");
  const r = ev(); assert.ok(hat(r).includes("evebit")); assert.equal(richtung(usd), 1); gesperrt(r, /Multiples enthalten dieselbe Lücke/);
  const kgv = liqFall({ p: 60, gaap: ohneCapex }); assert.deepEqual(hat(kgv), ["pe"]); assert.equal(kgv.val.assumptions.liqGap.accept, true); assert.equal(richtung(kgv), 1);
});
test("Geschäftsjahresbasis: Bestand zu beiden Stichtagen offen, wesentlich – eine gemeinsame Rechnung belegt nichts", () => {
  const f = (liq, ac) => run({ t: "MCD", args: { ticker: "MCD" }, liq: false, gaap: (g) => {
    const fy = "2025-12-31"; for (const k of Object.keys(g)) if (/^(ShareBasedCompensation|AllocatedShareBasedCompensationExpense)$/.test(k)) for (const u of Object.keys(g[k].units)) g[k].units[u] = g[k].units[u].filter((e) => !(e.start && e.end > fy));
    if (liq) for (const k of Object.keys(g)) if (LIQ.test(k)) for (const l of [g[k].units.USD || []]) g[k].units = { USD: l.filter((e) => e.end < fy), EUR: l.filter((e) => e.end >= fy) };
    if (ac) g.AssetsCurrent.units.USD = g.AssetsCurrent.units.USD.map((e) => (e.end >= fy ? { ...e, val: ac * B } : e));
  } });
  const usd = f(false); assert.ok(usd.val.bases.dcf.fy); assert.ok(!usd.val.verdict.unreliable);
  const klein = f(true, 5), g = klein.val.assumptions.liqGap; assert.ok(g.now && g.effect <= E.DEBT_GAP.ok, `${g && g.effect}`); assert.equal(richtung(klein), richtung(usd), "unwesentlich");
  const gross = f(true, 20); assert.ok(!gross.years.at(-1).liqOpen); gesperrt(gross, /Geschäftsjahresende und zum .* offen|Richtung ist nicht belastbar/);
});
test("Obergrenze B: nur derselbe Stichtag, keine Abzüge für überschneidende Posten", () => {
  const q = (liq, gaap) => run({ debt: BASIS, liq, gaap }).ttm.liqForeign, AC = 33.326, A = 107.95;
  close(q({ cash: eur(3) }).B, AC * B); close(q({ cash: eur(3), sti: 4 }).B, (AC - 4) * B);
  close(q({ cash: eur(3), afs: 4 }).B, AC * B, "Gesamt-Tag kann Zahlungsmitteläquivalente und langfristige Papiere enthalten");
  close(q({ cash: 10, sti: eur(4) }).B, (AC - 10) * B); close(q({ cashR: 10, sti: eur(4) }).B, AC * B, "verfügungsbeschränkte Mittel können langfristig sein");
  close(q({ cash: 10, sti: 1, lts: eur(4) }).B, (A - AC) * B, "nur langfristige Vermögenswerte"); close(q({ cash: 10, afs: eur(4) }).B, (A - 10) * B);
  assert.ok(Number.isNaN(q({ cash: eur(3) }, ohneB).B), "anderer Stichtag"); close(q({ cash: eur(3) }, (g) => { g.AssetsCurrent.units = { EUR: g.AssetsCurrent.units.USD }; }).B, A * B, "Umlaufvermögen nur in EUR: Bilanzsumme in USD");
});
test("Nettoverschuldung heißt nur „höchstens“, wenn die Schulden vollständig bekannt sind", () => {
  const nd = (r) => Object.values(r.metrics).flat().find((m) => /^Nettoverschuldung\/EBITDA/.test(m.label)).sub;
  const voll = liqFall({ p: 95.7 }); assert.equal(E.netDebtIsMax(voll.ttm), true); assert.equal(nd(voll), "höchstens"); assert.match(issue(voll, /Liquidität nur/).join(), /höchstens so hoch wie ausgewiesen/);
  for (const d of [{ ...BASIS, fl: eur(1) }, { nc: 30, cur: 0.1, st: { USD: at(0.05, "2025-12-31") } }]) {
    const r = liqFall({ p: 95.7, debt: d }), t = r.ttm; assert.ok(t.flPartial || t.debtStatus === "approx", t.debtStatus); assert.equal(E.netDebtIsMax(t), false); assert.notEqual(nd(r), "höchstens");
    assert.match(issue(r, /Liquidität nur/).join(), /auch die Finanzschulden nicht vollständig bekannt.*zu hoch oder zu niedrig/);
  }
});
test("Liquidität, Gegenprobe: USD und EUR parallel, USD gilt", () => {
  const r = run({ debt: BASIS, liq: { cash: { EUR: 2.7, USD: 3 }, sti: { EUR: 0.9, USD: 1 } } }); close(r.ttm.cashAll, 4 * B); close(r.ttm.netDebt, 31 * B); assert.ok(!r.ttm.liqForeign); assert.equal(issue(r, /Fremdwährung/).length, 0);
});
test("Liquidität, Gegenprobe: gemeldete USD-Null bleibt eine Null, auch neben EUR im selben Tag", () => {
  for (const liq of [{ cash: 0 }, { cash: { USD: 0, EUR: 3 } }]) { const r = run({ debt: BASIS, liq }); assert.equal(r.ttm.cash, 0); assert.ok(!r.ttm.liqForeign); const c = r.val.assumptions.bridgeItems.find((x) => x.key === "cash"); assert.equal(c.value, 0); assert.equal(c.status, "applied"); assert.equal(pen(r, /Liquidität/), 0); }
});

// ======================================================================= A – Finance Leasing
const debtItem = (r) => r.val.assumptions.bridgeItems.find((x) => x.key === "debt");
test("Finance Leasing nur in EUR: Existenz belegt, Höhe unbekannt, nicht „keine gemeldet“", () => {
  for (const T of [{ fl: eur(1) }, { flc: eur(0.2), fln: eur(0.8) }, { fln: eur(0.8) }]) {
    const r = run({ debt: { nc: 30, cur: 2, st: 3, ...T } }), t = r.ttm, m = JSON.stringify(T);
    is(t, "reported", 35, m); assert.equal(t.flAdded, 0, m); assert.equal(t.flPartial, true, m); assert.ok(t.flGap > 0, m); assert.match(t.flGapWhy, /nur in Fremdwährung gemeldet/, m);
    assert.ok(!/keine gemeldet/.test(debtItem(r).note), debtItem(r).note); assert.match(debtItem(r).note, /Finance Leases nur in Fremdwährung gemeldet/); assert.ok(issue(r, /Finance Leases unvollständig/).length === 1, m); assert.ok(pen(r, /Finance Leases/) > 0, m);
  }
});
test("Finance Leasing in EUR: nur die Seite ist offen, die kein Schulden-Tag enthält", () => {
  // DebtCurrent enthält das kurzfristige Leasing laut Definition
  const a = debt({ nc: 30, dc: 5, fl: eur(1) }), b = debt({ nc: 30, cur: 2, st: 3, fl: eur(1) }); assert.ok(a.flGapB < b.flGapB); is(a, "reported", 35);
  // USD-Null neben positivem EUR-Teil ist kein Nullbeleg
  const c = debt({ nc: 30, cur: 2, st: 3, flc: 0, fln: eur(1) }); assert.equal(c.flPartial, true); assert.ok(c.flGap > 0);
});
test("Finance Leasing, Gegenprobe: vollständige USD-Angaben, enthaltenes Leasing und echte Null bleiben ohne Kennzeichen", () => {
  const a = debt({ nc: 30, cur: 2, st: 3, fl: { EUR: 0.9, USD: 1 } }); is(a, "reported", 36); assert.equal(a.flPartial, false);
  const b = debt({ nc: 30, cur: 2, st: 3, flc: 0.2, fln: 0.8, fl: eur(1) }); is(b, "reported", 36); assert.equal(b.flPartial, false);
  const c = debt({ ncL: 30, dc: 5, fl: eur(1) }); is(c, "reported", 35); assert.equal(c.flPartial, false); assert.equal(c.debtInclFl, true); // beide Seiten enthalten Leasing: keine Doppelzählung, keine Lücke
  const n = run({ debt: { nc: 30, cur: 2, st: 3 } }); assert.match(debtItem(n).note, /keine gemeldet/); assert.equal(debt({ nc: 30, cur: 2, st: 3, fl: 0 }).flPartial, false);
});

// ======================================================================= B – risikofreier Zins
test("B: unzulässige Zinsen gelten überall als Standardwert, mit Warnung und Abzug 0,5", () => {
  const nan = run({ args: { rf: NaN } });
  for (const rf of [-0.01, 0, 0.15, 0.2]) {
    const r = run({ args: { rf } }); assert.equal(r.rf, 0.0425); assert.equal(r.rfFound, false, String(rf)); assert.equal(r.rfText, "Standardwert", String(rf));
    assert.equal(pen(r, /risikofreier Zins/), 0.5); assert.equal(issue(r, /risikofreier Zins: Standardwert/).length, 1); assert.equal(r.confScore, nan.confScore);
  }
});
test("B, Gegenprobe: NaN und nicht endliche Werte wie bisher, gültige Zinsen samt 4,25 % sind gemeldet", () => {
  for (const rf of [NaN, Infinity, -Infinity, undefined, null]) { const r = run({ args: { rf } }); assert.equal(r.rf, 0.0425); assert.equal(r.rfFound, false); assert.equal(r.rfText, "Standardwert"); assert.equal(pen(r, /risikofreier Zins/), 0.5); }
  for (const rf of [1e-6, 0.0425, 0.045, 0.1499999]) { const r = run({ args: { rf } }); assert.equal(r.rf, rf); assert.equal(r.rfFound, true); assert.equal(r.rfText, "FRED DGS10"); assert.equal(pen(r, /risikofreier Zins/), 0); assert.equal(issue(r, /risikofreier Zins: Standardwert/).length, 0); }
});
const getRf = (api) => new Function("Engine", "api", "isNum", appJs.match(/async function getRf\(\) \{[\s\S]*?\n  \}/)[0] + "; return getRf();")(E, api, (x) => typeof x === "number" && isFinite(x));
const quelle = (fred, tnx) => async (u) => { const v = /fred/.test(u) ? fred : tnx; if (v === undefined) throw new Error("aus"); return /fred/.test(u) ? `observation_date,DGS10\n2026-12-03,${v}\n` : { chart: { result: [{ meta: { regularMarketPrice: v } }] } }; };
test("B: Ein ungültiger FRED-Wert verhindert den Versuch mit Yahoo nicht", async () => {
  for (const f of ["0", "-1", "15", "42"]) { const x = await getRf(quelle(f, 4.2)); assert.equal(x.src, "Yahoo ^TNX", f); close(x.rf, 0.042); }
});
test("B: Beide Quellen ungültig ergibt keine Quelle", async () => {
  for (const [f, y] of [["0", 0], ["0", 42], [undefined, 16], ["15", undefined], [undefined, -1]]) { const x = await getRf(quelle(f, y)); assert.ok(Number.isNaN(x.rf), `${f}/${y}`); assert.equal(x.src, null); }
});
test("B, Gegenprobe: gültiges FRED hat Vorrang, auch mit 4,25 %; nicht verfügbar bleibt nicht verfügbar", async () => {
  const x = await getRf(quelle("4.25", 4.2)); assert.equal(x.src, "FRED DGS10"); assert.equal(x.rf, 0.0425); const n = await getRf(quelle()); assert.ok(Number.isNaN(n.rf)); assert.equal(n.src, null);
});

// ======================================================================= C – Kurswährung und Börse
const cur = (t, tickers, exchanges, p = { currency: null }) => E.priceCurrency(p, { tickers, exchanges }, t);
const list = (tickers, exchanges, currency) => (r, f) => { if (currency) r.meta.currency = currency; else delete r.meta.currency; f.submissions.tickers = tickers; f.submissions.exchanges = exchanges; };
test("C: Die Börse eines anderen Wertpapiers belegt keine Kurswährung (Yahoo)", () => {
  const r = run({ yahoo: list(["OTHER"], ["NYSE"]) }); assert.deepEqual(r.priceCurrency, { cur: null, src: "unknown" }); assert.equal(verdict(r), "Kein aktuelles Urteil"); assert.equal(r.val.verdict.basis, "none"); assert.equal(r.confScore, 0);
  assert.ok(r.val.intrinsic.mid > 0, "innerer Wert bleibt sichtbar"); assert.ok(r.caveats.some((x) => x.kind === "price"));
});
test("C: ebenso bei Stooq; die eigene Notierung genügt weiter", () => {
  const y = fx("KO").yahoo.chart.result[0], q = y.indicators.quote[0], last = Math.max(...y.timestamp) * 1000;
  const prices = E.parseStooq("Date,Open,High,Low,Close,Volume\n" + y.timestamp.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), 1, q.high[i], 1, q.close[i], 1].join()).join("\n")), args = { prices, now: last + DAY };
  const r = run({ yahoo: list(["OTHER"], ["NYSE"]), args }), ok = run({ yahoo: list(["KO"], ["NYSE"]), args });
  assert.equal(r.priceCurrency.src, "unknown"); assert.equal(verdict(r), "Kein aktuelles Urteil"); assert.equal(ok.priceCurrency.src, "exchange"); assert.notEqual(verdict(ok), "Kein aktuelles Urteil"); assert.equal(pen(ok, /Kurswährung abgeleitet/), 0.25);
});
test("C: andere Gattung, fehlende, ungleich lange und widersprüchliche Listen sind keine Zuordnung", () => {
  for (const [t, k, x] of [["BRK-B", ["BRK-A"], ["NYSE"]], ["BRK-B", ["BRKB"], ["NYSE"]], ["KO", undefined, ["NYSE"]], ["KO", ["KO", "KO-X"], ["NYSE"]], ["KO", ["KO"], ["NYSE", "OTC"]], ["KO", ["KO", "KO"], ["NYSE", "OTC"]], ["KO", ["KO", "KO"], ["NYSE", "Nasdaq"]], ["", [""], ["NYSE"]]])
    assert.equal(cur(t, k, x).cur, null, JSON.stringify([t, k, x]));
});
test("C, Gegenprobe: Schreibweisen, doppelte gleiche Einträge, OTC und Vorrang der gemeldeten Währung", () => {
  for (const [t, k, x] of [["BRK.B", ["BRK-B", "BRK-A"], ["NYSE", "NYSE"]], ["BRK-B", ["BRK.B"], ["NYSE"]], ["brk-b", ["BRK-B"], ["NYSE"]], ["KO", ["KO", "KO"], ["NYSE", "NYSE"]], ["KO", ["XX", "KO"], ["OTC", "Nasdaq"]]]) assert.equal(cur(t, k, x).cur, "USD", JSON.stringify([t, k, x]));
  for (const [t, k, x] of [["KO", ["KO"], ["OTC"]], ["KO", ["KO"], [null]], ["KO", [], []], ["KO", ["KO"], undefined], ["BABAF", ["BABA", "BABAF"], ["NYSE", "OTC"]]]) assert.equal(cur(t, k, x).cur, null, JSON.stringify([t, k, x]));
  assert.deepEqual(cur("KO", ["OTHER"], ["NYSE"], { currency: "USD" }), { cur: "USD", src: "source" }); assert.throws(() => run({ yahoo: list(["KO"], ["NYSE"], "EUR") }), /Kurs liegt in EUR vor/);
});
test("Kopfzeile: Börse des bewerteten Tickers, nie die eines anderen Wertpapiers", () => {
  const ex = (k, x) => run({ yahoo: list(k, x, "USD") }).exchange;
  assert.equal(ex(["KOF", "KO"], ["OTC", "NYSE"]), "NYSE"); assert.equal(ex(["OTHER"], ["Nasdaq"]), null); assert.equal(ex(["OTHER", "KO"], ["Nasdaq"]), null); assert.equal(ex(["OTHER", "KO"], ["NYSE", "OTC"]), "OTC");
});
test("Kopfzeile, Gegenprobe: eindeutige Notierung bleibt sichtbar", () => { assert.equal(run().exchange, "NYSE"); assert.match(appJs, /res\.exchange \? " · " \+ esc\(res\.exchange\)/); });
