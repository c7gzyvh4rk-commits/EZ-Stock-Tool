// Regressionstests zu Audit 2G – Bewertungslogik: begrenztes Residualgewinnmodell (Nr. 3), wesentliche Schuldenlücke ohne DCF (Nr. 8),
// KGV nach Vorzugsdividenden (Nr. 11), Aktienzahl p. a. mit ihrem Stichtag (Nr. 12).
// „Gegenprobe“ = Verhalten, das gleich bleiben muss. Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/audit-2g.test.mjs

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
const cache = {}, fx = (n) => JSON.parse(cache[n] = cache[n] || fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const bench = E.parseYahoo(fx("SPY")), rf = E.parseFred(fs.readFileSync(path.join(here, "fixtures", "DGS10.csv"), "utf8"));
const run = (n, gaap) => {
  const f = fx(n); if (gaap) gaap(f.facts.facts["us-gaap"], f);
  return E.analyze({ ticker: f.ticker, facts: f.facts, submissions: f.submissions, prices: E.parseYahoo(f.yahoo), bench, rf, damo, settings: {}, now: f.now });
};
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg || ""} ${a} statt ${b}`);

// ======================================================================= Nr. 3 – KBV-Grenzen
// JPM mit verändertem Gewinnniveau: s skaliert den Gewinn aller Perioden, damit ROE und Modell-KBV
const NI = /^(NetIncomeLoss|ProfitLoss|NetIncomeLossAvailableToCommonStockholders(Basic|Diluted))$/;
const jpm = (s, shift = 0) => run("JPM", (g) => { for (const k of Object.keys(g)) if (NI.test(k)) for (const e of g[k].units.USD) e.val = e.val * s + shift * (e.start ? (Date.parse(e.end) - Date.parse(e.start)) / 3.156e10 : 0); });
const post = (r, re) => (r.confParts.find((p) => re.test(p[0])) || [null, 0])[1];
const locked = (r, n) => {
  assert.equal(r.val.intrinsic, null, n + ": kein innerer Wert"); assert.equal(r.val.verdict.label, "Nicht belastbar bewertbar", n); assert.equal(r.val.verdict.basis, "none", n); assert.equal(r.val.verdict.pbLock, true, n);
  assert.match(r.val.verdict.sub, /Modellbereichs 0,3–4/, n); assert.ok(r.val.relative, n + ": Multiples bleiben als Kontext"); assert.equal(r.confidence, "niedrig", n); assert.ok(r.caveats.some((c) => c.kind === "pbLock"), n);
  assert.ok(![...r.rc.risks, ...r.rc.chances].some((x) => /fairer Spanne|Erwartungen/.test(x.title)), n);
};
test("Nr. 3: Mastercard – alle drei Szenarien an der Obergrenze ergeben kein Urteil", () => {
  const r = run("faelle/MA"); locked(r, "MA"); assert.deepEqual(r.val.assumptions.bank.cases.map((c) => c.cap), ["high", "high", "high"]);
});
test("Nr. 3: nur oben, nur unten – vollständig gekappt wird gleich behandelt", () => {
  const hi = jpm(5), lo = jpm(-3); locked(hi, "oben"); locked(lo, "unten");
  assert.ok(hi.val.assumptions.bank.cases.every((c) => c.cap === "high")); assert.ok(lo.val.assumptions.bank.cases.every((c) => c.cap === "low"), JSON.stringify(lo.val.assumptions.bank.cases.map((c) => c.pbRaw)));
});
test("Nr. 3: gemischt (teils oben, teils unten) zählt als vollständig gekappt", () => {
  // Die drei Szenarien liegen monoton zwischen verschwindender und bleibender Überrendite; oben und unten zugleich gibt es nur, wenn auch das
  // mittlere außerhalb liegt. Geprüft an der Klassifizierung selbst.
  const m = E.pbCaps([0.1, 5, 9]); assert.deepEqual(m.caps, ["low", "high", "high"]); assert.equal(m.all, true);
  assert.equal(E.pbCaps([0.1, 1, 5]).all, false); assert.equal(E.pbCaps([0.1, 1, 5]).any, true); assert.equal(E.pbCaps([0.3, 1, 4]).any, false, "auf der Grenze ist nicht gekappt");
  assert.deepEqual(E.pbCaps([NaN, Infinity, -Infinity]).caps, ["invalid", "high", "low"]); assert.equal(E.pbCaps([NaN, 5, 9]).all, true);
});
test("Nr. 3: teilweise gekappt – Hinweis, und die gekappte Spanne verbessert die Konfidenz nicht", () => {
  const r = [1.6, 1.8, 2, 2.2, 2.5].map((s) => jpm(s)).find((x) => x.val.assumptions.pbCapNote); assert.ok(r, "ein Fall mit teilweiser Kappung"); assert.ok(r.val.intrinsic);
  const raw = r.val.assumptions.bank.cases.map((c) => c.pbRaw); assert.match(r.val.assumptions.pbCapNote, /von 3 Szenarien/); assert.ok(r.caveats.some((c) => c.kind === "pbCap"));
  const wide = (Math.max(...raw) - Math.min(...raw)) / 2 / raw[1], shown = (r.val.intrinsic.high - r.val.intrinsic.low) / 2 / r.val.intrinsic.mid;
  assert.ok(wide > shown); close(r.confInputs.width, wide, 1e-9); assert.ok(post(r, /^Spannweite/) >= 0.01);
});
test("Nr. 3: Spannweite bei negativem, nahezu null und nicht endlichem Basiswert – Höchstabzug, nie NaN", () => {
  const W = E.pbWidth, max = 0.6;
  for (const [n, x] of Object.entries({ negativ: [-1, -0.2, 1], null: [0.1, 0, 1], "nahe null": [0.05, 0.2, 1], "Basis NaN": [1, NaN, 2], "Szenario NaN": [NaN, 1, 2], "Szenario unendlich": [1, 2, Infinity] }))
    for (const shown of [0, 0.1, NaN]) assert.equal(W(x, x[1], shown), max, n);
  assert.equal(W([-1, -0.2, 1], -0.2, 0.9), 0.9, "eine größere ausgewiesene Spanne zählt"); close(W([1, 2, 6], 2, 0.1), 1.25, 1e-12);
  for (const s of [-3, -0.5, 0, 0.05, 0.3, 5]) { const r = jpm(s); assert.ok(Number.isFinite(r.confScore), `Gewinn × ${s}`); assert.ok(r.confParts.every((p) => Number.isFinite(p[1])), `Gewinn × ${s}`); }
});
test("Nr. 3, Gegenprobe: ungekappte Banken bleiben unverändert (JPM)", () => { const r = run("JPM"); assert.ok(r.val.intrinsic); assert.equal(r.val.assumptions.pbLock, undefined); assert.equal(r.val.assumptions.pbCapNote, undefined); });

// ======================================================================= Nr. 8 – Schuldenlücke ohne DCF
test("Nr. 8: Oracle – wesentliche Schuldenlücke ohne DCF ergibt kein Urteil aus den Multiples", () => {
  const r = run("faelle/ORCL"), n = r.val.assumptions.nka; assert.equal(r.ttm.debtKnown, false); assert.equal(r.val.intrinsic, null); assert.ok(r.val.relative);
  assert.equal(r.val.verdict.label, "Nicht belastbar bewertbar"); assert.equal(r.val.verdict.basis, "none"); assert.match(r.val.verdict.sub, /des Börsenwerts/); assert.ok(!/Eigenkapitalwerts/.test(n.text)); close(n.share, r.ttm.debtBound / r.val.mcap, 1e-9); assert.equal(r.confScore, 0);
});
test("Nr. 8, Gegenprobe: Es entscheidet die Wesentlichkeit, nicht die Lücke allein", () => {
  const mk = (bound, x = {}) => E.assessNka({ years: [], ttm: { debtKnown: false, debtBound: bound, debtPart: 1, ...x } }, { assumptions: {}, mcap: 100 }, true);
  assert.equal(mk(4).accept, true); assert.equal(mk(7).accept, false); assert.equal(mk(7, { debtPart: 0, debtLast: { val: 0 } }).accept, true); assert.equal(mk(11).accept, false); assert.equal(mk(NaN).accept, false);
});
test("Nr. 8, Gegenprobe: DECK und PLTR bleiben bewertbar", () => { for (const t of ["DECK", "PLTR"]) { const r = run(t); assert.ok(r.val.intrinsic, t); assert.ok(!r.val.verdict.unreliable, t); assert.match(r.val.assumptions.nka.text, /Eigenkapitalwerts|Cashflows nach Zinsen/); } });

// ======================================================================= Nr. 11 – KGV
test("Nr. 11: KGV heute nach Vorzugsdividenden, wie die Historie (JPM)", () => {
  const r = run("JPM"), k = r.metrics.valuation ? r.metrics.valuation.find((m) => /^KGV \(TTM\)/.test(m.label)) : Object.values(r.metrics).flat().find((m) => /^KGV \(TTM\)/.test(m.label));
  assert.ok(r.ttm.prefDivUsed > 0); close(k.value, r.val.mcap / r.ttm.netIncomeCommon, 1e-9);
  assert.match(appJs, /tt2\.netIncomeCommon > 0 \? v\.mcap \/ tt2\.netIncomeCommon/);
});

// ======================================================================= Nr. 12 – Aktienzahl
test("Nr. 12: 100 → 90 Mio. über drei Jahre sind −3,45 % p. a., in Kennzahl und Risiken gleich", () => {
  const y = [["2022-12-31", 100], ["2023-12-31", 97], ["2024-12-31", 94], ["2025-12-31", 90]].map(([end, m]) => ({ end, sharesDil: m * 1e6 }));
  close(E.shareGrowth(y, { sharesDil: 90e6, sharesDilNew: false, end: "2026-09-30" }), -0.0345, 0.002, "Rückfall auf das Geschäftsjahr");
  close(E.shareGrowth(y, { sharesDil: 88e6, sharesDilNew: "2026-09-30", end: "2026-09-30" }), 0.88 ** (1 / 3.7481) - 1, 1e-3, "Quartalswert mit seinem Stichtag");
  assert.ok(Number.isNaN(E.shareGrowth(y.slice(1), { sharesDil: 90e6 })));
  const r = run("AAPL"), v = Object.values(r.metrics).flat().find((m) => /^Aktienanzahl p\.a\./.test(m.label)).value; close(v, E.shareGrowth(r.years, r.ttm), 1e-12);
  const c = r.rc.chances.find((x) => /Aktienrückkäufe/.test(x.title)); if (c) assert.ok(c.text.includes(new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(-v * 100)), c.text);
});
