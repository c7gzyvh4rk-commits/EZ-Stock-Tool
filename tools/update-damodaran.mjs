// Aktualisiert den Damodaran-Snapshot (Branchen-Betas, implizite ERP, Branchenzuordnung) in public/index.html
// und legt datierte Kopien in data/damodaran/history/ ab (für spätere Backtests).
//
//   node tools/update-damodaran.mjs                 -> Abruf von pages.stern.nyu.edu
//   node tools/update-damodaran.mjs --from <dir>    -> lokale Dateien betas.xls, ERPbymonth.xlsx, indname.xlsx, leaseeffect.xls
//   node tools/update-damodaran.mjs --force-betas   -> Betas/Zuordnung auch bei unverändertem Datenstand neu einlesen
//
// Ablauf: Abruf -> Einlesen -> Prüfen. Harte Fehler: Teil wird nicht übernommen, alter Stand bleibt, Exit-Code 1.
// Auffälligkeiten (ungewöhnliche, aber mögliche Werte): Übernahme mit Warnung (Log + Snapshot + Anzeige im Tool).
// Betas erscheinen einmal im Jahr (Januar), die ERP monatlich. Die GitHub Action ruft das Skript monatlich auf.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, IND_FIELDS, parseBetas, parseErp, buildMapping, validateBetas, validateErp, validateMapping, parseLeases, validateLeases, readBlock, writeBlock } from "./damodaran-lib.mjs";

// SheetJS ist bewusst keine Abhängigkeit in package.json: Die App und der Cloudflare-Build bleiben
// abhängigkeitsfrei. Installation (Version fest, Prüfsumme geprüft): npm run setup:xlsx
let XLSX;
try { XLSX = await import("xlsx"); } catch (e) {
  console.error("SheetJS (xlsx) fehlt. Bitte zuerst ausführen: npm run setup:xlsx");
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexPath = path.join(root, "public", "index.html");
const histDir = path.join(root, "data", "damodaran", "history");
const args = process.argv.slice(2);
const fromDir = args.includes("--from") ? args[args.indexOf("--from") + 1] : null;
const forceBetas = args.includes("--force-betas");
const today = new Date().toISOString().slice(0, 10);

async function load(url) {
  if (fromDir) return fs.readFileSync(path.join(fromDir, path.basename(new URL(url).pathname)));
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "EZ-Stock-Tool data update (GitHub Action)" } });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      last = new Error(`HTTP ${r.status} für ${url}`);
    } catch (e) { last = e; }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
  throw last;
}
const sheetRows = (buf, name) => {
  const wb = XLSX.read(buf, { cellDates: true });
  const sh = wb.Sheets[name];
  if (!sh) throw new Error(`Blatt „${name}“ fehlt (vorhanden: ${wb.SheetNames.join(", ")})`);
  return XLSX.utils.sheet_to_json(sh, { header: 1, raw: true });
};
const writeHist = (file, obj) => {
  fs.mkdirSync(histDir, { recursive: true });
  const p = path.join(histDir, file);
  fs.writeFileSync(p, JSON.stringify(obj, null, 1) + "\n");
  console.log("  Historie:", path.relative(root, p));
};

const html = fs.readFileSync(indexPath, "utf8");
const prev = readBlock(html) || {};
const snap = { ...prev, sources: SOURCES };
let failed = false;
const report = (label, v) => {
  for (const w of v.warnings) console.warn(`  Warnung (${label}): ${w}`);
  for (const e of v.errors) console.error(`  FEHLER (${label}): ${e}`);
};

// --- ERP (monatlich)
console.log("ERP …");
try {
  const e = parseErp(sheetRows(await load(SOURCES.erp), "Historical ERP"));
  const v = validateErp(e, prev.erp);
  report("ERP", v);
  if (v.errors.length) failed = true;
  else if (prev.erp && prev.erp.asOf === e.asOf && prev.erp.value === e.value) console.log(`  unverändert (Stand ${e.asOf})`);
  else {
    snap.erp = { asOf: e.asOf, fetched: today, value: e.value, tbond: e.tbond, method: "Implizite ERP (T12m), Damodaran", source: SOURCES.erp, warnings: v.warnings };
    writeHist(`erp-${e.asOf.slice(0, 7)}.json`, { ...snap.erp, series: e.series });
    console.log(`  übernommen: ${(e.value * 100).toFixed(2)} % (Stand ${e.asOf}, T-Bond ${(e.tbond * 100).toFixed(2)} %)`);
  }
} catch (err) { failed = true; console.error("  FEHLER (ERP):", err.message); }

// --- Branchen-Betas + Zuordnung (jährlich)
console.log("Betas …");
try {
  const b = parseBetas(sheetRows(await load(SOURCES.betas), "Industry Averages"));
  const v = validateBetas(b, forceBetas ? null : prev.betas);
  report("Betas", v);
  if (v.errors.length) failed = true;
  else if (!forceBetas && prev.betas && prev.betas.asOf === b.asOf && prev.map) console.log(`  unverändert (Stand ${b.asOf})`);
  else {
    console.log("Branchenzuordnung (indname.xlsx) …");
    const m = buildMapping(sheetRows(await load(SOURCES.indname), "By industry"), b.industries.map((r) => r[0]));
    const vm = validateMapping(m, prev.map);
    report("Zuordnung", vm);
    if (vm.errors.length) failed = true;
    else {
      snap.betas = { asOf: b.asOf, fetched: today, region: "US", marginalTax: b.marginalTax, fields: IND_FIELDS, industries: b.industries, source: SOURCES.betas, warnings: v.warnings };
      snap.map = { asOf: b.asOf, fetched: today, source: SOURCES.indname, tickers: m.tickers, sic: m.sic, warnings: vm.warnings };
      writeHist(`betas-${b.asOf.slice(0, 7)}.json`, { betas: snap.betas, map: snap.map });
      console.log(`  übernommen: ${b.industries.length} Branchen (Stand ${b.asOf}), ${Object.keys(m.tickers).length} US-Ticker`);
    }
  }
} catch (err) { failed = true; console.error("  FEHLER (Betas):", err.message); }

// --- Leasinganteil an den Branchenschulden (jährlich, zusammen mit den Betas)
console.log("Leasinganteile …");
try {
  const l = parseLeases(sheetRows(await load(SOURCES.leases), "Industry Averages"));
  const v = validateLeases(l, snap.betas, forceBetas ? null : prev.leases);
  report("Leasinganteile", v);
  if (v.errors.length) failed = true;
  else if (!forceBetas && prev.leases && prev.leases.asOf === l.asOf) console.log(`  unverändert (Stand ${l.asOf})`);
  else {
    snap.leases = { asOf: l.asOf, fetched: today, source: SOURCES.leases, share: l.share, warnings: v.warnings };
    writeHist(`leases-${l.asOf.slice(0, 7)}.json`, snap.leases);
    console.log(`  übernommen: ${Object.keys(l.share).length} Branchen (Stand ${l.asOf})`);
  }
} catch (err) { failed = true; console.error("  FEHLER (Leasinganteile):", err.message); }

if (JSON.stringify(snap) !== JSON.stringify(prev)) {
  fs.writeFileSync(indexPath, writeBlock(html, snap));
  console.log("public/index.html aktualisiert.");
} else console.log("Keine Änderungen.");
if (failed) {
  console.error("Mindestens ein Teil konnte nicht aktualisiert werden – der letzte gültige Stand bleibt erhalten.");
  process.exit(1);
}
