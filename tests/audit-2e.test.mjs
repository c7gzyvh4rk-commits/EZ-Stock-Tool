// Regressionstests zu Audit 2E – die vier Auflagen des Abschlussaudits: N3 (kein Urteil bei wesentlicher Schuldenlücke), N4 (Datenverlust
// verbessert die Konfidenz nie), N2 (jede Berechnung nutzt nur Werte einer Periode) und die kleinen Fehler N1 (Finance Leases bei
// DebtCurrent) und N5 (Anzeige ohne Aktienzahl).
// Ausführen: npm test. Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/audit-2e.test.mjs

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
const cacheRaw = {}, raw = (n) => (cacheRaw[n] = cacheRaw[n] || fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const fx = (n) => JSON.parse(raw(n));
const bench = E.parseYahoo(fx("SPY"));
const rf = E.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const TICKERS = ["NVDA", "KO", "HLNE", "TDG", "BRK-B", "INTU", "DECK", "F", "JPM", "O", "INTC", "PLTR", "AAPL", "XOM", "MCD"];
const analyze = (t, o = {}) => {
  const f = fx(t);
  if (o.gaap) o.gaap(f.facts.facts["us-gaap"], f);
  const prices = E.parseYahoo(f.yahoo);
  if (o.price) prices.price = o.price;
  if (o.prices) o.prices(prices);
  return E.analyze({ ticker: t, facts: f.facts, submissions: f.submissions, prices, bench, rf, damo, settings: {} });
};
const memo = {}, R = new Proxy({}, { get: (_, t) => (memo[t] = memo[t] || analyze(t)) });
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg || ""} ${a} statt ${b}`);
const B = 1e9, M = 1e6;
const DEBT_RE = /^(LongTermDebt|DebtCurrent|ShortTermBorrow|CommercialPaper|NotesPayable|LongTermNotes|Senior|SecuredDebt|UnsecuredDebt|LineOfCredit|LongTermLine|DebtInstrumentCarrying|OtherShortTerm|DebtLongterm)/;
// Quartale einer Stromgröße nach dem letzten Geschäftsjahr entfernen; Bilanzwerte zu einem Stichtag entfernen
const units = (g, re, f) => { for (const k of Object.keys(g)) if (re.test(k)) for (const u of Object.keys(g[k].units)) g[k].units[u] = f(g[k].units[u]); };
const dropQ = (g, re, fy) => units(g, re, (l) => l.filter((e) => !(e.start && e.end > fy)));
const dropBal = (g, re, from) => units(g, re, (l) => l.filter((e) => !(e.end >= from)));
const fyOf = (t) => R[t].years.at(-1).end;
const FLOWS = {
  revenue: /^(Revenues?|RevenueFromContract.*|SalesRevenue.*|RevenuesNetOfInterestExpense)$/, ocf: /^NetCashProvidedByUsedInOperatingActivities/, capex: /^PaymentsToAcquire(Property|Productive|RealEstate|Other)/,
  sbc: /ShareBasedCompensation$|^AllocatedShareBased/, opIncome: /^OperatingIncomeLoss$/, pretax: /^IncomeLossFromContinuingOperationsBefore/, tax: /^IncomeTaxExpenseBenefit$/, interest: /^Interest(Expense|AndDebt|Paid)/,
  intInc: /InvestmentIncome|InterestIncome/, netIncome: /^NetIncomeLoss|^ProfitLoss$/, dividends: /^PaymentsOfDividends|^Dividends/, da: /^Depreciation|^Amortization/, buybacks: /^PaymentsForRepurchase/,
};
const LEVEL = { niedrig: 0, mittel: 1, hoch: 2 };

// ======================================================================= N3 – kein Urteil bei wesentlicher Schuldenlücke
const intuCur = (v) => analyze("INTU", { gaap: (g) => { for (const e of g.LiabilitiesCurrent.units.USD) if (e.end === "2026-10-31") e.val = v; } });
test("N3: wesentliche Schuldenlücke ergibt kein Urteil, auch wenn die Multiples günstig aussehen (INTU, MCD)", () => {
  const cases = { "INTU kurzfristige Verbindlichkeiten 13 Mrd.": intuCur(13 * B), "MCD ohne aktuelle Schulden": analyze("MCD", { gaap: (g) => dropBal(g, DEBT_RE, "2026-09-30") }) };
  for (const [n, r] of Object.entries(cases)) {
    const v = r.val, d = v.verdict; assert.equal(v.intrinsic, null, n); assert.ok(v.relative, n + ": Multiples bleiben als Kontext");
    assert.equal(d.label, "Nicht belastbar bewertbar", n); assert.equal(d.unreliable, true); assert.equal(d.basis, "none"); assert.equal(d.code, 0); assert.match(d.sub, /Finanzschulden/); assert.equal(d.dist, undefined);
    assert.ok(r.rc.risks.some((x) => x.title === "Wesentliche Schuldenlücke"), n); assert.ok(![...r.rc.chances, ...r.rc.risks].some((x) => /fairer Spanne/.test(x.title)), n);
    assert.equal(r.caveats[0].kind, "debtLock", n);
  }
  assert.equal(intuCur(9 * B).val.verdict.unreliable, undefined, "ohne wesentliche Lücke bleibt das Urteil");
});
test("N3: auch ohne jedes Multiple ein ausgewiesenes „nicht belastbar“ statt einer leeren Bewertung (PLTR, Bilanz 2025-06-30)", () => {
  const r = analyze("PLTR", { gaap: (g, f) => { for (const ns of Object.values(f.facts.facts)) units(ns, /./, (l) => l.filter((e) => e.end <= "2025-08-15")); }, price: 157 });
  assert.equal(r.val.intrinsic, null); assert.equal(r.val.relative, null); assert.equal(r.val.verdict.label, "Nicht belastbar bewertbar"); assert.equal(r.confidence, "niedrig"); assert.equal(r.confScore, 0);
});
test("N3: Rechnung ohne die fehlenden Schulden nur als hypothetisches Szenario im Rechenweg, nicht als Schranke", () => {
  const r = intuCur(13 * B), h = r.val.assumptions.hypo;
  assert.equal(h.text, "Hypothetisches Szenario ohne die fehlenden Schulden, übrige Modellannahmen unverändert – keine Ober- oder Untergrenze"); assert.ok(h.low < h.mid && h.mid < h.high);
  assert.ok(!r.val.methods.some((m) => m.kind === "intrinsic")); assert.equal(R.INTU.val.assumptions.hypo, undefined);
  const seen = JSON.stringify([r.val.verdict, r.rc, r.caveats, r.dataIssues]); assert.ok(!/Hypothetisch/i.test(seen)); assert.ok(!seen.includes(E.fmtUsd ? E.fmtUsd(h.mid) : "§"));
  assert.match(appJs, /"Hypothetisches Szenario"/);
});
test("N3: Gegenbeispiel – mehr Schulden können den Modellwert erhöhen, die Rechnung ohne sie ist deshalb keine Obergrenze (NVDA)", () => {
  const price = R.NVDA.price * 0.12, P = 0.2 * R.NVDA.shares * price, bal = R.NVDA.ttm.balanceDate;
  const a = analyze("NVDA", { price }), b = analyze("NVDA", { price, gaap: (g) => { for (const k of ["LongTermDebt", "LongTermDebtNoncurrent"]) for (const e of g[k].units.USD) if (e.end === bal) e.val += P; } });
  close(b.ttm.debt - a.ttm.debt, P, 1e-6); assert.ok(b.val.r < a.val.r, "WACC sinkt"); assert.ok(b.val.intrinsic.high > a.val.intrinsic.high, `${b.val.intrinsic.high} > ${a.val.intrinsic.high}`);
});

// ======================================================================= N4 – Konfidenz
const notBetter = (t, r, n) => {
  const b = R[t];
  assert.ok(r.confScore <= b.confScore + 1e-9, `${t} ${n}: ${b.confScore} → ${r.confScore} ${JSON.stringify(r.confParts)}`); assert.ok(LEVEL[r.confidence] <= LEVEL[b.confidence], `${t} ${n}: Stufe`);
  assert.ok(r.confScore >= 0 && r.confScore <= 3); assert.equal(new Set(r.confParts.map(([k]) => k)).size, r.confParts.length, `${t} ${n}: Posten doppelt`);
};
test("N4: fehlende Quartale je Stromgröße erhöhen weder Punkte noch Stufe (alle Fixtures)", () => {
  let n = 0;
  for (const t of TICKERS) for (const [k, re] of Object.entries(FLOWS)) { notBetter(t, analyze(t, { gaap: (g) => dropQ(g, re, fyOf(t)) }), "Quartale " + k); n++; }
  assert.equal(n, TICKERS.length * Object.keys(FLOWS).length);
});
test("N4: fehlende Schulden, fehlender Gewinn-Tag, fehlende SBC, Steuern, Zinsen und Kurshistorie erhöhen weder Punkte noch Stufe", () => {
  const del = (...ks) => (g) => { for (const k of ks) delete g[k]; };
  for (const t of TICKERS) {
    const bal = R[t].ttm.balanceDate;
    notBetter(t, analyze(t, { gaap: (g) => units(g, DEBT_RE, () => []) }), "ohne Schulden-Tags");
    notBetter(t, analyze(t, { gaap: (g) => dropBal(g, DEBT_RE, bal) }), "Schulden am letzten Stichtag");
    notBetter(t, analyze(t, { gaap: del("ShareBasedCompensation") }), "ohne SBC");
    notBetter(t, analyze(t, { gaap: del("IncomeTaxExpenseBenefit") }), "ohne Steuern"); notBetter(t, analyze(t, { gaap: del("InterestExpense") }), "ohne Zinsaufwand");
    notBetter(t, analyze(t, { gaap: del("NetIncomeLoss") }), "ohne NetIncomeLoss");
    notBetter(t, analyze(t, { prices: (p) => { p.monthly = p.monthly.slice(-14); } }), "kurze Kurshistorie");
  }
});
test("N4: Schuldensperre ist ein einziger Posten mit 0 Punkten und Stufe „niedrig“", () => {
  const r = intuCur(13 * B); assert.equal(r.confScore, 0); assert.equal(r.confidence, "niedrig"); assert.deepEqual(r.confParts, [["Wesentliche Schuldenlücke (kein innerer Wert)", 3]]); assert.ok(r.confInputs.debtLock);
});
test("N4: fehlender Vergleich und gemessene Abweichung sind getrennt; dieselbe Lücke zählt einmal", () => {
  const has = (r, k) => (r.confParts.find(([x]) => x.startsWith(k)) || [0, 0])[1];
  // PLTR und DECK: EV/Umsatz fehlt nur wegen der Schulden -> ein Posten mit dem größeren Abzug
  for (const t of ["PLTR", "DECK"]) { assert.equal(has(R[t], "Finanzschulden unbekannt"), E.CONF_NO_COMPARE, t); assert.equal(has(R[t], "Methodenvergleich"), 0, t); assert.equal(has(R[t], "Abweichung der Methoden"), 0, t); }
  // ganz ohne eigene Multiples (zu kurze Kurshistorie): „nicht möglich“ mit Höchstabzug, keine Abweichung
  const k = analyze("KO", { prices: (p) => { p.monthly = p.monthly.slice(-14); } }); assert.equal(k.val.relative, null); assert.equal(has(k, "Methodenvergleich nicht möglich"), 1); assert.equal(has(k, "Abweichung der Methoden"), 0);
  // eine von mehreren Vergleichsmethoden fehlt: „unvollständig“
  const m = analyze("MCD", { gaap: (g) => dropQ(g, FLOWS.netIncome, fyOf("MCD")) }); assert.equal(has(m, "Methodenvergleich unvollständig"), 1);
  // Messung möglich: wie bisher
  assert.equal(has(R.NVDA, "Abweichung der Methoden"), 0.5); assert.equal(has(R.NVDA, "Methodenvergleich"), 0);
});
test("N4: kein innerer Wert aus anderem Grund – ein Posten ersetzt Spannweite, Endwert, Vergleich und Capex-Abzug", () => {
  const r = analyze("KO", { gaap: (g) => { delete g.PaymentsToAcquirePropertyPlantAndEquipment; } }); assert.equal(r.val.intrinsic, null);
  const p = r.confParts.map(([k]) => k); assert.equal(r.confParts[0][0], "kein innerer Wert (Capex nicht ermittelbar)"); assert.equal(r.confParts[0][1], E.CONF_NO_VALUE + 0.5);
  for (const k of ["Spannweite der Szenarien", "Gewicht des Endwerts", "Abweichung der Methoden", "Capex-Angaben", "Methodenvergleich nicht möglich"]) assert.ok(!p.includes(k), k);
  assert.ok(!r.val.verdict.unreliable, "andere Gründe: Urteil aus den Multiples wie bisher");
});
test("N4: Höchstabzüge als konservative, empirisch nicht validierte Heuristik ausgewiesen, nicht als Trefferwahrscheinlichkeit", () => {
  assert.match(appJs, /konservative, empirisch nicht validierte Heuristik/); assert.match(appJs, /keine Trefferwahrscheinlichkeit/);
  if (!process.env.ENGINE_HTML) for (const f of ["README.md", "docs/vergleich-2026-12-korrektur-2e.md"]) assert.match(fs.readFileSync(path.join(root, f), "utf8").replace(/\s+/g, " "), /konservative, empirisch nicht validierte Heuristik/, f);
});

// ======================================================================= N2 – Überleitung des Konzerngewinns
test("N2: Konzerngewinn von O aus ProfitLoss − Minderheiten, Rohwerte in Tsd. $, KGV und Risikotext folgen", () => {
  const T = R.O.ttm, g = fx("O").facts.facts["us-gaap"], y = (k, s, e) => g[k].units.USD.filter((x) => x.start === s && x.end === e).pop().val, N = "NetIncomeLossAttributableToNoncontrollingInterest" in g ? "NetIncomeLossAttributableToNoncontrollingInterest" : T.niBridge.tag.split(" − ")[1];
  const part = (s, e) => y("ProfitLoss", s, e) - y(N, s, e), want = part("2025-01-01", "2025-12-31") + part("2026-01-01", "2026-09-30") - part("2025-01-01", "2025-09-30");
  close(T.netIncome, want, 1e-12); close(T.netIncome, 1355748 * 1e3, 1e-6); assert.equal(T.flowEnd.netIncome, "2026-09-30"); assert.equal(T.niParent, T.netIncome);
  assert.match(T.src.netIncome.tag, /ProfitLoss − /); assert.ok(R.O.dataIssues.some((x) => /übergeleitet/.test(x) && /ProfitLoss/.test(x)));
  close(R.O.metrics.valuation.find((m) => m.label === "KGV (TTM)").value, R.O.val.mcap / T.netIncome, 1e-12);
  assert.ok(R.O.rc.chances.some((x) => /unteren Rand der eigenen Historie/.test(x.title))); assert.ok(!R.O.rc.risks.some((x) => /oberen Rand der eigenen Historie/.test(x.title)));
});
test("N2: ohne belegte Überleitung kein Ersatz-Tag – Gewinn bleibt im TTM offen, KGV auf Geschäftsjahresbasis", () => {
  const NCI = R.O.ttm.niBridge.tag.split(" − ")[1], noPref = (g) => units(g, /^(Dividends.*Preferred|PaymentsOfDividendsPreferred|PreferredStockDividends)/, () => []);
  const cases = {
    "Minderheitenanteil fehlt": (g) => { delete g[NCI]; noPref(g); },
    "Minderheitenanteil im Vorjahreszeitraum fehlt (kein 0)": (g) => { units(g, new RegExp("^" + NCI + "$"), (l) => l.filter((e) => !(e.end === "2025-09-30"))); noPref(g); },
    "abweichende Periode": (g) => { units(g, new RegExp("^" + NCI + "$"), (l) => l.map((e) => (e.end === "2026-09-30" ? { ...e, end: "2026-08-31" } : e))); noPref(g); },
    // gleiche Zahl im letzten Geschäftsjahr, aber Gleichung geht in früheren Jahren nicht auf: andere Definition
    "Gleichung geht nur im letzten Jahr auf": (g) => { units(g, new RegExp("^" + NCI + "$"), (l) => l.map((e) => (e.end <= "2024-12-31" ? { ...e, val: e.val + 50 * M } : e))); noPref(g); },
  };
  for (const [n, f] of Object.entries(cases)) {
    const r = analyze("O", { gaap: f }), T = r.ttm, m = r.metrics.valuation.find((x) => /^KGV \(/.test(x.label));
    assert.equal(T.niBridge, undefined, n); assert.ok(Number.isNaN(T.netIncome), n); assert.equal(T.stale.netIncome.end, "2025-12-31", n);
    assert.equal(m.label, "KGV (GJ 2025)", n); assert.equal(m.basisEnd, "2025-12-31", n); const y = r.years.at(-1); close(m.value, r.price * y.sharesDil / y.netIncome, 1e-12, n);
  }
});
test("N2: gleicher Jahreswert bei anderer Definition genügt nicht (niCommon ohne Vorzugsdividenden)", () => {
  // Gewinn der Stammaktionäre bis zum TTM-Ende gemeldet und im Geschäftsjahr gleich dem Konzerngewinn, Vorzugsdividenden aber nicht gemeldet
  const r = analyze("O", { gaap: (g) => { delete g.ProfitLoss; units(g, /^(Dividends.*Preferred|PaymentsOfDividendsPreferred|PreferredStockDividends)/, () => []); } });
  assert.equal(r.ttm.flowEnd.niCommon, "2026-09-30"); assert.equal(r.ttm.niBridge, undefined); assert.ok(Number.isNaN(r.ttm.netIncome));
});
test("N2: Überleitung über den Gewinn der Stammaktionäre nur mit periodengleichen Vorzugsdividenden (synthetisch)", () => {
  const Y = ["2023-12-31", "2024-12-31", "2025-12-31"], q = (s, e, val) => ({ start: s, end: e, val }), mk = (v, c, p) => ({ fy: q("2025-01-01", "2025-12-31", v), cur: q("2026-01-01", "2026-09-30", c), prior: q("2025-01-01", "2025-09-30", p) });
  const t = (tag, parts) => ({ val: parts.fy.val + parts.cur.val - parts.prior.val, end: parts.cur.end, tag, parts }), map = (vals) => ({ map: new Map(Y.map((e, i) => [e, { val: vals[i], end: e }])) }), none = { map: new Map() };
  const F = { niParent: map([100, 110, 120]), niCommon: map([92, 101, 110]), prefDiv: map([8, 9, 10]), profitLoss: none, niNci: none };
  const tt = { niCommon: t("NiCommon", mk(110, 90, 80)), prefDiv: t("PrefDiv", mk(10, 9, 7)) }, r = E.netIncomeBridge(F, tt, "2026-09-30", Y);
  assert.equal(r.val, 120 + 12); assert.equal(r.years, 3); assert.equal(E.netIncomeBridge({ ...F, prefDiv: map([8, 9, 0]) }, tt, "2026-09-30", Y), null, "Zusatzprobe");
  const p2 = { ...tt.prefDiv, parts: { ...tt.prefDiv.parts, cur: q("2026-01-01", "2026-06-30", 6) } }; assert.equal(E.netIncomeBridge(F, { ...tt, prefDiv: p2 }, "2026-09-30", Y), null, "Periode");
  assert.equal(E.netIncomeBridge(F, { niCommon: tt.niCommon }, "2026-09-30", Y), null, "fehlende Vorzugsdividenden sind keine 0");
});

// ======================================================================= N2 – Periodenbasis je Berechnung
test("N2: jede Berechnung ist vollständig TTM oder vollständig Geschäftsjahr; unbeteiligte bleiben auf TTM (KO)", () => {
  const fy = fyOf("KO"), want = {
    ocf: ["dcf", "fcf", "fcfMargin", "sbcOcf"], capex: ["dcf", "fcf", "fcfMargin"], opIncome: ["cover", "dcf", "ebit", "ebitda", "margin"], tax: ["dcf"], netIncome: ["earn", "ffo", "pay"], dividends: ["div", "pay", "shy"], buybacks: ["shy"], da: ["ebitda", "ffo", "pay"],
  };
  for (const [k, w] of Object.entries(want)) {
    const r = analyze("KO", { gaap: (g) => dropQ(g, FLOWS[k], fy) }), b = r.val.bases;
    assert.deepEqual(Object.keys(b).filter((x) => b[x].fy).sort(), w, k); for (const x of Object.values(b)) assert.equal(x.r, x.fy ? r.years.at(-1) : r.ttm, k);
    if (!w.includes("dcf")) { close(r.val.intrinsic.mid, R.KO.val.intrinsic.mid, k === "netIncome" ? 0.002 : 1e-12, k); assert.equal(r.val.assumptions.valDate.date, R.KO.ttm.end, k); }
    assert.ok(r.dataIssues.some((x) => /^Neuere Quartale fehlen für/.test(x)), k); assert.ok(!/NaN|undefined/.test(JSON.stringify([r.dataIssues, r.caveats, r.rc, r.val.verdict, r.val.methods.map((m) => m.note), Object.values(r.metrics).flat().map((m) => [m.label, m.sub, m.tip])])), k);
  }
});
test("N2: DCF auf Geschäftsjahresbasis – Cashflow, Cash, Schulden, Ansprüche und Stichtag vom selben Tag, M8-Konvention unverändert (KO)", () => {
  const fy = fyOf("KO"), r = analyze("KO", { gaap: (g) => dropQ(g, FLOWS.ocf, fy) }), A = r.val.assumptions, y = r.years.at(-1), V = A.valDate;
  assert.equal(V.date, fy); assert.equal(V.balanceDate, fy); assert.equal(V.fy, true); assert.equal(V.convention, "endOfYear"); close(V.stubYears, (Date.parse(V.priceDate) - Date.parse(fy)) / 864e5 / 365.25, 1e-9);
  // derselbe Wert wie ohne jede Angabe nach dem Geschäftsjahresende (Ansprüche und Schulden der neuesten Bilanz fließen nicht ein)
  const g0 = analyze("KO", { gaap: (g) => units(g, /./, (l) => l.filter((e) => e.end <= fy)) }); assert.equal(g0.ttm.end, fy); close(r.val.intrinsic.mid, g0.val.intrinsic.mid, 0.01);
  for (const x of A.bridgeItems) if (x.end) assert.ok(x.end <= fy, `${x.key} ${x.end}`);
  assert.match(r.val.verdict.sub, /innerer Wert nur auf Basis GJ 2025/); assert.equal(r.caveats[0].kind, "fyBasis"); assert.match(A.fyBasis.text, /operativer Cashflow/); assert.match(A.fyBasis.text, /Nettoverschuldung .* → /); assert.match(A.fyBasis.text, /Aktienzahl/);
  assert.equal(r.confParts[0][0], "innerer Wert nur auf Geschäftsjahresbasis"); assert.equal(y.end, fy); assert.ok(r.confScore < R.KO.confScore);
});
test("N2: wesentliche neue Verschuldung seit dem Geschäftsjahr steht beim Urteil und als Vorbehalt, nicht nur im Rechenweg", () => {
  const fy = fyOf("KO"), bal = R.KO.ttm.balanceDate, f = (add) => analyze("KO", { gaap: (g) => { dropQ(g, FLOWS.ocf, fy); for (const k of ["LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities"]) for (const e of g[k].units.USD) if (e.end === bal) e.val += add; } });
  const a = f(0), b = f(60 * B); assert.equal(a.val.assumptions.fyBasis.change.material, false); const c = b.val.assumptions.fyBasis;
  assert.ok(c, "Schuldenstand bleibt bekannt"); assert.equal(c.change.material, true); close(c.change.netDebt1 - a.val.assumptions.fyBasis.change.netDebt1, 60 * B, 1e-9); assert.match(b.val.verdict.sub, /Finanzlage hat sich seither wesentlich verändert/); assert.match(b.caveats[0].label, /Finanzlage seither wesentlich verändert/);
});
test("N2: vollständige Jahresdaten heben eine Schuldensperre am neuesten Stichtag nicht auf (MCD, XOM)", () => {
  for (const [t, from, k] of [["MCD", "2026-09-30", "capex"], ["XOM", "2026-03-31", "tax"]]) {
    const locked = analyze(t, { gaap: (g) => dropBal(g, DEBT_RE, from) }), r = analyze(t, { gaap: (g) => { dropBal(g, DEBT_RE, from); dropQ(g, FLOWS[k], fyOf(t)); } });
    assert.ok(r.years.at(-1).debtKnown || r.years.at(-1).debtStatus === "approx" || r.years.at(-1).debtStatus === "partial", t); assert.equal(r.ttm.debtKnown, false, t); assert.equal(r.val.bases.dcf.fy, true, t);
    assert.equal(r.val.assumptions.useFcff, false, t + ": keine FCFF-Rechnung mit alten Schulden"); assert.ok(Number.isNaN(r.val.ev), t);
    if (locked.val.verdict.unreliable) { assert.equal(r.val.intrinsic, null, t); assert.equal(r.val.verdict.label, "Nicht belastbar bewertbar", t); }
  }
});
test("N2: Stromgrößen nach der letzten Bilanz bzw. Bilanz nach den Stromgrößen – DCF mit einheitlichem Stichtag", () => {
  // neueste Bilanz vorhanden, aber sämtliche Stromgrößen des letzten Quartals fehlen: TTM und Bilanz fielen sonst auseinander
  const end = R.KO.ttm.end, r = analyze("KO", { gaap: (g) => units(g, /./, (l) => l.filter((e) => !(e.start && e.end === end))) });
  assert.ok(r.ttm.end < r.ttm.balanceDate); assert.deepEqual(r.val.bases.dcf.stale, ["balance"]); assert.equal(r.val.assumptions.valDate.date, r.val.assumptions.valDate.balanceDate); assert.equal(r.val.assumptions.valDate.date, fyOf("KO"));
});
test("N2: PLTR und INTC zeigen die Shareholder Yield auf Geschäftsjahresbasis; keine periodenfremde Größe im TTM", () => {
  for (const t of ["PLTR", "INTC"]) { const r = R[t], m = Object.values(r.metrics).flat().find((x) => x.label === "Shareholder Yield"); assert.equal(m.basisEnd, fyOf(t), t); assert.match(m.sub, /GJ 2025/, t); }
  for (const t of TICKERS) for (const k of Object.keys(R[t].ttm.stale)) { assert.ok(!Number.isFinite(R[t].ttm[k]), `${t} ${k}`); }
});
test("N2: Unverändert, wenn alle Größen bis zum TTM-Ende reichen", () => {
  for (const t of ["NVDA", "KO", "INTU", "AAPL", "MCD", "TDG", "XOM"]) { assert.ok(Object.values(R[t].val.bases).every((b) => !b.fy), t); assert.equal(R[t].val.assumptions.fyBasis, undefined, t); assert.equal(R[t].val.assumptions.valDate.date, R[t].ttm.end, t); }
});

// ======================================================================= N1, N5
test("N1: LongTermDebt + DebtCurrent – nur das langfristige Finance Leasing wird addiert (42 statt 43 Mrd.)", () => {
  const BAL = "2026-10-31", inst = (val) => ({ units: { USD: [{ end: BAL, val, form: "10-Q", filed: "2026-11-20" }] } });
  const f = (t) => analyze("INTU", { gaap: (g) => { units(g, new RegExp(DEBT_RE.source + "|^FinanceLeaseLiability"), () => []); for (const [k, v] of Object.entries(t)) g[k] = inst(v * B); } }).ttm;
  // LongTermDebt 30 (davon fällig 5), DebtCurrent 15 laut Definition inkl. Finance Leasing, Finance Leasing 2 lang- und 1 kurzfristig
  const y = f({ LongTermDebt: 30, LongTermDebtCurrent: 5, DebtCurrent: 15, FinanceLeaseLiabilityNoncurrent: 2, FinanceLeaseLiabilityCurrent: 1 });
  assert.equal(y.debt / B, 42); assert.equal(y.flAdded / B, 2);
  // DebtCurrent nicht größer als der fällige Teil: wie bisher aus LongTermDebt, Finance Leasing vollständig addiert
  assert.equal(f({ LongTermDebt: 30, LongTermDebtCurrent: 5, FinanceLeaseLiabilityNoncurrent: 2, FinanceLeaseLiabilityCurrent: 1, ShortTermBorrowings: 0 }).debt / B, 33);
});
test("N5: ohne Aktienzahl kein „NaN Mio. Aktien“ (HLNE)", () => {
  assert.ok(!(R.HLNE.shares > 0)); assert.match(appJs, /res\.shares > 0 \? `÷ \$\{nf\(0\)\.format\(res\.shares \/ 1e6\)\} Mio\. Aktien = Wert je Aktie` : "Wert je Aktie: Aktienzahl nicht ermittelbar"/);
});
