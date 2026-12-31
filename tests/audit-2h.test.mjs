// Regressionstests zu Audit 2H – Anzeige und Technik: Zinsquelle (Nr. 10), Grund ohne Urteil (Nr. 13), eingestellte Margen-Normalisierung
// (Nr. 14), Fehlerantworten des Workers (Nr. 15), Testlauf auf GitHub (Nr. 16).
// Gegen einen anderen Stand: ENGINE_HTML=alt.html node --test tests/audit-2h.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDevLocalFetch, SlidingWindowGate } from "../worker.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..");
const html = fs.readFileSync(process.env.ENGINE_HTML || path.join(root, "public", "index.html"), "utf8");
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + "; return Engine;")();
const appJs = html.match(/<script id="app">([\s\S]*?)<\/script>/)[1];
const damo = JSON.parse(html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const fx = (n) => JSON.parse(fs.readFileSync(path.join(here, "fixtures", n + ".json"), "utf8"));
const bench = E.parseYahoo(fx("SPY"));
const run = (n, o = {}) => { const f = fx(n); if (o.gaap) o.gaap(f.facts.facts["us-gaap"]); return E.analyze({ ticker: n, facts: f.facts, submissions: f.submissions, prices: E.parseYahoo(f.yahoo), bench, rf: 0.045, damo, settings: {}, ...o.args }); };

// getRf aus der App mit nachgebildetem Abruf
const getRf = (api) => new Function("Engine", "api", "isNum", appJs.match(/async function getRf\(\) \{[\s\S]*?\n  \}/)[0] + "; return getRf();")(E, api, (x) => typeof x === "number" && isFinite(x));
const fred = async (u) => { if (/fred/.test(u)) return "observation_date,DGS10\n2026-12-03,4.10\n"; throw new Error("aus"); };
const tnx = async (u) => { if (/fred/.test(u)) throw new Error("aus"); return { chart: { result: [{ meta: { regularMarketPrice: 4.2 } }] } }; };
test("Nr. 10: Die Anzeige nennt die tatsächliche Zinsquelle", async () => {
  const f = await getRf(fred); assert.equal(f.src, "FRED DGS10"); assert.ok(Math.abs(f.rf - 0.041) < 1e-12); const t = await getRf(tnx); assert.equal(t.src, "Yahoo ^TNX"); assert.ok(Math.abs(t.rf - 0.042) < 1e-12);
  const n = await getRf(async () => { throw new Error("aus"); }); assert.ok(Number.isNaN(n.rf)); assert.equal(n.src, null);
  assert.equal(run("KO", { args: { rf: t.rf, rfSource: t.src } }).rfText, "Yahoo ^TNX"); assert.equal(run("KO", { args: { rf: NaN, rfSource: "FRED DGS10" } }).rfText, "Standardwert");
  assert.ok(!/\(FRED\)/.test(appJs)); assert.match(appJs, /rf: rate\.rf, rfSource: rate\.src/);
});
test("Nr. 13: Ohne Urteil steht der wirkliche Grund da", () => {
  const t = (a) => E.noVerdictText({ assumptions: a });
  assert.match(t({ dcfDroppedWhy: "DCF ≤ 0: Der Barwert der erwarteten Cashflows ist negativ" }), /^Kein innerer Wert\. DCF ≤ 0: Der Barwert .* negativ\. Auch/); assert.match(t({ dcfInvalid: "Capex unbekannt." }), /Capex unbekannt\. Auch/); assert.equal(t({}), "Zu wenige anwendbare Methoden.");
  // echter Rechenweg: MCD mit zehnfachen Schulden – der Barwert ist positiv, die Ansprüche übersteigen ihn
  const r = run("MCD", { gaap: (g) => { for (const k of Object.keys(g)) if (/^(LongTermDebt|DebtCurrent|ShortTermBorrow|DebtInstrumentCarrying|Liabilities$)/.test(k)) for (const e of g[k].units.USD || []) e.val *= 10; } }), a = r.val.assumptions;
  assert.ok(a.dcfDropped <= 0, String(a.dcfDropped)); assert.match(a.dcfDroppedWhy, /^DCF ≤ 0: Nettoschulden und andere Ansprüche übersteigen/); assert.ok(a.dcfBase.pv > 0);
  assert.match(appJs, /Engine\.noVerdictText\(v\)/);
});
test("Nr. 14: Die Beschreibung folgt dem eingestellten λ", () => {
  assert.equal(E.marginText(0.5), "zu 50 % Richtung 5J-Median"); assert.equal(E.marginText(0.25), "zu 25 % Richtung 5J-Median"); assert.equal(E.marginText(0), "gleich der aktuellen Marge"); assert.equal(E.marginText(1), "gleich dem 5J-Median");
  assert.ok(!/zur Hälfte Richtung/.test(appJs)); assert.equal(run("NVDA", { args: { settings: { marginReversion: 0.25 } } }).val.assumptions.lambda, 0.25);
});
test("Nr. 15: Fehlerantworten der Quelle werden nicht zwischengespeichert", async () => {
  const orig = globalThis.fetch, ask = async (status) => { globalThis.fetch = async () => new Response("{}", { status, headers: { "Content-Type": "application/json" } });
    return createDevLocalFetch(new SlidingWindowGate())(new Request("https://ez.example.workers.dev/api?u=" + encodeURIComponent("https://query1.finance.yahoo.com/v8/finance/chart/AAPL")), {}, null); };
  try {
    for (const s of [404, 429, 500, 503]) { const r = await ask(s); assert.equal(r.status, s); assert.equal(r.headers.get("Cache-Control"), "no-store", String(s)); }
    assert.match((await ask(200)).headers.get("Cache-Control"), /^public, max-age=\d+$/);
  } finally { globalThis.fetch = orig; }
});
test("Nr. 16: Tests laufen bei Push und Pull Request nur mit Leserechten", () => {
  const y = fs.readFileSync(path.join(root, ".github", "workflows", "test.yml"), "utf8"); assert.match(y, /^ {2}push:/m); assert.match(y, /^ {2}pull_request:/m); assert.match(y, /permissions:\n {2}contents: read/); assert.match(y, /run: npm test/); assert.ok(!/write|secrets\./.test(y));
});
