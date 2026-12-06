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
  "MinorityInterest", "ProceedsFromIssuanceOfLongTermDebt", "RepaymentsOfLongTermDebt", "ProceedsFromRepaymentsOfShortTermDebt",
  "ProceedsFromIssuanceOfDebt", "RepaymentsOfDebt", "ProceedsFromRepaymentsOfCommercialPaper",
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

for (const raw of process.argv.slice(2)) {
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
