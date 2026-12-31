// Erzeugt Test-Fixtures aus echten SEC- und Yahoo-Daten.
//
//   SEC_UA="EZ-Stock-Tool deine@email.de" node tools/make-fixture.mjs NVDA KO BRK-B ...
//
// Je Ticker entsteht tests/fixtures/<TICKER>.json mit
//   facts:       SEC Company Facts, gekürzt auf die Tags, die die Engine liest (plus KEEP_EXTRA)
//   submissions: Stammdaten + die letzten 150 Einreichungen (für die Aktualitätsprüfung)
//   yahoo:       15 Jahre Monatskurse inkl. Splits
// "SPY" erzeugt nur die Kursdatei des Vergleichsindex.
// TICKER=CIK erzwingt eine CIK (z. B. XOM=34088: die alte Exxon-CIK mit voller Historie,
// seit der Holding-Umgründung 2026 zeigt die SEC-Tickerliste auf eine neue CIK mit kurzer Historie).
//
//   node tools/make-fixture.mjs --add-tags [TICKER ...]
//   node tools/make-fixture.mjs --add-tags --from <ordner> [TICKER ...]
//
// ergänzt bestehende Fixtures nur um Tags, die ihnen noch fehlen (z. B. nach einer Erweiterung der Engine).
// Mit --from liest es vorher geladene, vollständige Company Facts aus <ordner>/<TICKER>.json (offline, kein SEC_UA nötig).
// Übernommen werden nur Einträge, die bis zum Abrufdatum der Fixture (Feld "fetched") eingereicht waren.
// Kurse, Einreichungen und vorhandene Fakten bleiben unverändert, damit Vorher/Nachher-Vergleiche
// allein die Methodik messen. Ohne Ticker werden alle Fixtures ergänzt.
//   --only TAG1,TAG2   nur diese Tags ergänzen
//   --out <datei>      Ergebnis in eine eigene Datei schreiben (genau ein Ticker); die ursprüngliche Fixture bleibt unverändert
// Der Abruf bei der SEC verlangt hier ein gesetztes SEC_UA. Beispiel (Realty Income, FFO-Bestandteile):
//   node tools/make-fixture.mjs --add-tags --only ImpairmentOfRealEstate,... --out tests/fixtures/O-ergaenzt.json O
//
//   node tools/make-fixture.mjs --reduce <ordner> [--since 2016-06-01] TICKER ...
//
// erzeugt reduzierte Regressionsfälle unter tests/fixtures/faelle/ aus vorher gespeicherten Rohdaten
// (<ordner>/<TICKER>.json mit facts, submissions, yahoo; <ordner>/_meta.json mit dem Abrufzeitpunkt now). Kein Abruf.
// Übernommen werden nur Tags, die die Engine liest, und nur Einträge ab --since.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "tests", "fixtures");
const UA = process.env.SEC_UA || "EZ-Stock-Tool fixture-builder contact@example.com";

// Tags, die die Engine liest: alle "CamelCase"-Strings im Engine-Skript, plus Tags für künftige Regeln.
const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const engine = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const KEEP_EXTRA = [
  // Banken / Versicherer / Broker
  "Deposits", "InterestBearingDepositLiabilities", "LoansAndLeasesReceivableNetReportedAmount",
  "FinancingReceivableExcludingAccruedInterestAfterAllowanceForCreditLoss", "LiabilityForFuturePolicyBenefits",
  "LiabilityForUnpaidClaimsAndClaimsAdjustmentExpense", "PremiumsEarnedNet", "PayablesToBrokerDealersAndClearingOrganizations",
  "ReceivablesFromBrokersDealersAndClearingOrganizations", "SecuritiesBorrowed", "PayablesToCustomers",
  // Beteiligungen und Wertpapiere
  "EquitySecuritiesFvNiGainLoss", "EquitySecuritiesFvNiUnrealizedGainLoss", "MarketableSecuritiesUnrealizedGainLoss",
  "EquitySecuritiesFvNi", "EquitySecuritiesFvNiCurrentAndNoncurrent", "LongTermInvestments", "EquityMethodInvestments",
  "MarketableSecuritiesNoncurrent", "AvailableForSaleSecuritiesDebtSecuritiesNoncurrent", "MarketableSecurities",
  "IncomeLossFromEquityMethodInvestments",
  // Leasing, Minderheiten, Finanzierung
  "OperatingLeaseLiability", "OperatingLeaseLiabilityNoncurrent", "OperatingLeaseLiabilityCurrent", "FinanceLeaseLiability",
  "FinanceLeaseLiabilityCurrent", "FinanceLeaseLiabilityNoncurrent",
  "MinorityInterest", "ProceedsFromIssuanceOfLongTermDebt", "RepaymentsOfLongTermDebt", "ProceedsFromRepaymentsOfShortTermDebt",
  "ProceedsFromIssuanceOfDebt", "RepaymentsOfDebt", "ProceedsFromRepaymentsOfCommercialPaper",
  // Überleitung zum Wert je Stammaktie: langfristige Wertpapiere, Minderheiten, Vorzugsaktien, Pensionen,
  // Zinserträge und Ausschüttungen von at-equity-Beteiligungen (bereits im Cashflow enthalten?)
  "HeldToMaturitySecuritiesNoncurrent", "RedeemableNoncontrollingInterestEquityCarryingAmount",
  "MinorityInterestIncludingPortionAttributableToRedeemableNoncontrollingInterest",
  "PreferredStockValue", "PreferredStockValueOutstanding", "PreferredStockIncludingAdditionalPaidInCapital",
  "PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount", "PreferredStockLiquidationPreferenceValue",
  "DividendsPreferredStock", "DividendsPreferredStockCash", "PreferredStockDividendsIncomeStatementImpact",
  "NetIncomeLossAvailableToCommonStockholdersBasic", "NetIncomeLossAttributableToNoncontrollingInterest",
  "DefinedBenefitPlanFundedStatusOfPlan", "DefinedBenefitPensionPlanLiabilitiesNoncurrent",
  "PensionAndOtherPostretirementDefinedBenefitPlansLiabilitiesNoncurrent", "LiabilityDefinedBenefitPlanNoncurrent",
  "InvestmentIncomeInterest", "InvestmentIncomeInterestAndDividend",
  "EquityMethodInvestmentDividendsOrDistributions", "ProceedsFromEquityMethodInvestmentDividendsOrDistributions",
  "AmortizationOfIntangibleAssets",
];
const TAGS = new Set([...(engine.match(/"[A-Z][A-Za-z0-9]{3,}"/g) || []).map((s) => s.slice(1, -1)), ...KEEP_EXTRA]);

async function get(url, type = "json") {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: type === "json" ? "application/json" : "*/*" } });
    if (r.ok) return type === "json" ? r.json() : r.text();
    if (r.status === 404) throw new Error(`404 ${url}`);
    await new Promise((res) => setTimeout(res, 1000 * (i + 1)));
  }
  throw new Error(`Abruf fehlgeschlagen: ${url}`);
}

const yahoo = (t) => get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t.replace(/\./g, "-"))}?range=15y&interval=1mo&events=div%2Csplits&includeAdjustedClose=true`);

function trimFacts(f) {
  const out = { cik: f.cik, entityName: f.entityName, facts: {} };
  for (const [ns, tags] of Object.entries(f.facts || {})) {
    if (ns !== "us-gaap" && ns !== "dei") continue;
    out.facts[ns] = {};
    for (const [tag, v] of Object.entries(tags)) {
      if (ns === "us-gaap" && !TAGS.has(tag)) continue;
      if (ns === "dei" && tag !== "EntityCommonStockSharesOutstanding") continue;
      const units = {};
      for (const [u, arr] of Object.entries(v.units || {})) units[u] = arr.map(({ start, end, val, filed, form }) => (start ? { start, end, val, filed, form } : { end, val, filed, form }));
      out.facts[ns][tag] = { units };
    }
  }
  return out;
}

function trimSubmissions(s) {
  const rc = (s.filings && s.filings.recent) || {};
  const N = 150, cut = (k) => (Array.isArray(rc[k]) ? rc[k].slice(0, N) : []);
  return {
    name: s.name, sic: s.sic, sicDescription: s.sicDescription, tickers: s.tickers, exchanges: s.exchanges, fiscalYearEnd: s.fiscalYearEnd,
    filings: { recent: { form: cut("form"), filingDate: cut("filingDate"), reportDate: cut("reportDate"), items: cut("items") } },
  };
}

let tickerMap = null;
async function cikFor(t) {
  if (!tickerMap) {
    tickerMap = new Map();
    for (const v of Object.values(await get("https://www.sec.gov/files/company_tickers.json"))) tickerMap.set(String(v.ticker).toUpperCase(), v);
  }
  return tickerMap.get(t) || tickerMap.get(t.replace(/-/g, ".")) || tickerMap.get(t.replace(/\./g, "-"));
}

const argv = process.argv.slice(2);
if (argv[0] === "--reduce") {
  const dir = argv[1], si = argv.indexOf("--since"), since = si > 0 ? argv[si + 1] : "2016-06-01", now = JSON.parse(fs.readFileSync(path.join(dir, "_meta.json"), "utf8")).now;
  const engineTags = new Set((engine.match(/"[A-Z][A-Za-z0-9]{3,}"/g) || []).map((s) => s.slice(1, -1)));
  fs.mkdirSync(path.join(outDir, "faelle"), { recursive: true });
  for (const t of argv.slice(2).filter((a, i) => !a.startsWith("--") && argv[i + 1] !== "--since")) {
    const src = JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), "utf8")), facts = trimFacts(src.facts);
    for (const ns of Object.values(facts.facts)) for (const [tag, v] of Object.entries(ns)) {
      if (ns === facts.facts["us-gaap"] && !engineTags.has(tag)) { delete ns[tag]; continue; }
      for (const [u, l] of Object.entries(v.units)) { const keep = l.filter((e) => e.end >= since); if (keep.length) v.units[u] = keep; else delete v.units[u]; }
      if (!Object.keys(v.units).length) delete ns[tag];
    }
    const p = path.join(outDir, "faelle", `${t}.json`);
    fs.writeFileSync(p, JSON.stringify({ ticker: t, now, facts, submissions: trimSubmissions(src.submissions), yahoo: src.yahoo }));
    console.log(`${t}: ${(fs.statSync(p).size / 1024).toFixed(0)} KB`);
  }
  process.exit();
}
if (argv[0] === "--add-tags") {
  const fi = argv.indexOf("--from"), fromDir = fi > 0 ? argv[fi + 1] : null;
  const optOf = (k) => { const i = argv.indexOf(k); return i > 0 ? argv[i + 1] : null; };
  const only = optOf("--only") ? new Set(optOf("--only").split(",")) : null, outFile = optOf("--out");
  const want = argv.slice(1).filter((a, i) => !a.startsWith("--") && !["--from", "--only", "--out"].includes(argv[i])).map((t) => t.toUpperCase());
  if (outFile && want.length !== 1) { console.error("--out verlangt genau einen Ticker"); process.exit(1); }
  if (!fromDir && !process.env.SEC_UA) { console.error("SEC_UA ist nicht gesetzt – kein Abruf mit einer Ersatzkennung"); process.exit(1); }
  const files = fs.readdirSync(outDir).filter((f) => f.endsWith(".json") && f !== "SPY.json" && !f.endsWith("-ergaenzt.json"))
    .filter((f) => !want.length || want.includes(f.replace(/\.json$/, "")));
  for (const file of files) {
    const p = path.join(outDir, file);
    const fx = JSON.parse(fs.readFileSync(p, "utf8"));
    const cutoff = fx.fetched;
    if (!cutoff || !fx.facts || !fx.facts.cik) { console.error(`${file}: kein Abrufdatum oder keine CIK – übersprungen`); process.exitCode = 1; continue; }
    const cik = String(fx.facts.cik).padStart(10, "0");
    let full;
    if (fromDir) {
      const src = path.resolve(fromDir, file);
      if (!fs.existsSync(src)) { console.error(`${file}: ${src} fehlt – übersprungen`); process.exitCode = 1; continue; }
      full = JSON.parse(fs.readFileSync(src, "utf8"));
      if (String(full.cik).padStart(10, "0") !== cik) { console.error(`${file}: CIK ${full.cik} passt nicht zu ${cik} – übersprungen`); process.exitCode = 1; continue; }
    } else full = await get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
    const have = fx.facts.facts["us-gaap"] || (fx.facts.facts["us-gaap"] = {});
    const added = [];
    for (const [tag, v] of Object.entries((full.facts && full.facts["us-gaap"]) || {})) {
      if (!(only ? only.has(tag) : TAGS.has(tag)) || have[tag]) continue;
      const units = {};
      for (const [u, arr] of Object.entries(v.units || {})) {
        const keep = arr.filter((e) => e.filed && e.filed <= cutoff)
          .map(({ start, end, val, filed, form }) => (start ? { start, end, val, filed, form } : { end, val, filed, form }));
        if (keep.length) units[u] = keep;
      }
      if (Object.keys(units).length) { have[tag] = { units }; added.push(tag); }
    }
    const target = outFile ? path.resolve(outFile) : p;
    if (outFile && target === p) { console.error("--out darf die ursprüngliche Fixture nicht überschreiben"); process.exit(1); }
    fs.writeFileSync(target, JSON.stringify(fx));
    console.log(`${path.basename(target)}: ${added.length ? added.join(", ") : "keine neuen Tags"} (Stand bis ${cutoff})`);
    if (!fromDir) await new Promise((res) => setTimeout(res, 250)); // SEC schonen
  }
  process.exit();
}

for (const raw of argv) {
  const [t, cikArg] = raw.toUpperCase().split("=");
  if (t === "SPY") {
    fs.writeFileSync(path.join(outDir, "SPY.json"), JSON.stringify(await yahoo("SPY")));
    console.log("SPY ok");
    continue;
  }
  const c = cikArg ? { cik_str: Number(cikArg) } : await cikFor(t);
  if (!c) { console.error(`${t}: keine CIK gefunden`); process.exitCode = 1; continue; }
  const cik = String(c.cik_str).padStart(10, "0");
  const [facts, subs, y] = await Promise.all([
    get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`),
    get(`https://data.sec.gov/submissions/CIK${cik}.json`),
    yahoo(t),
  ]);
  const fx = { ticker: t, fetched: new Date().toISOString().slice(0, 10), facts: trimFacts(facts), submissions: trimSubmissions(subs), yahoo: y };
  const file = path.join(outDir, `${t}.json`);
  fs.writeFileSync(file, JSON.stringify(fx));
  console.log(`${t} ok (${Object.keys(fx.facts.facts["us-gaap"] || {}).length} Tags, ${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
}
