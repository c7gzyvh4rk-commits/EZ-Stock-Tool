// Tests der Damodaran-Snapshot-Pipeline (Parser, Prüfung, Schreiben des Blocks) – ohne Netz, mit synthetischen Tabellen.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { IND_FIELDS, parseBetas, parseErp, buildMapping, validateBetas, validateErp, validateMapping, parseLeases, validateLeases, readBlock, writeBlock } from "../tools/damodaran-lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, "..", "public", "index.html"), "utf8");

const HEAD = ["Industry Name", "Number of firms", "Beta", "D/E Ratio", "Effective Tax rate", "Unlevered beta", "Cash/Firm value", "Unlevered beta corrected for cash", "HiLo Risk", "Standard deviation of equity", "Standard deviation in operating income (last 10 years)", "Average (2021-25)"];
function betaRows({ n = 90, date = new Date(Date.UTC(2027, 0, 5)), mutate } = {}) {
  const rows = [["Date updated:", date], ["Created by:", "Aswath Damodaran"], ["If marginal tax rate =", null, 0.25], [], HEAD];
  const names = ["Total Market", "Total Market (without financials)", "Semiconductor", "Bank (Money Center)"];
  for (let i = 0; i < n; i++) {
    const name = names[i] || `Industry ${i}`;
    rows.push([name, 50 + i, 1.0, 0.3, 0.12, 0.8, 0.05, 0.84, 0.5, 0.4, 0.2, 0.83]);
  }
  if (mutate) mutate(rows);
  return rows;
}

test("Betas: Parser liest Datenstand, Grenzsteuersatz und alle Pflichtspalten", () => {
  const b = parseBetas(betaRows());
  assert.deepEqual(b.errors, []);
  assert.equal(b.asOf, "2027-01-05");
  assert.equal(b.marginalTax, 0.25);
  assert.equal(b.industries.length, 90);
  assert.equal(b.industries[0].length, IND_FIELDS.length);
  assert.equal(b.industries[2][IND_FIELDS.indexOf("buCash")], 0.84);
  assert.equal(b.industries[2][IND_FIELDS.indexOf("buCashAvg")], 0.83);
});

test("Betas: fehlt die Zeile zum Grenzsteuersatz, bleibt er leer und es gibt eine Warnung (kein stiller Ersatzwert, Audit 2B M1)", () => {
  const b = parseBetas(betaRows({ mutate: (r) => { r.splice(2, 1); } }));
  assert.deepEqual(b.errors, []);
  assert.equal(b.marginalTax, null);
  const v = validateBetas(b);
  assert.deepEqual(v.errors, []);
  assert.ok(v.warnings.some((w) => w.includes("Grenzsteuersatz")), v.warnings.join("; "));
  // vorhandener Wert wird übernommen, auch wenn er von 25 % abweicht
  const b30 = parseBetas(betaRows({ mutate: (r) => { r[2] = ["If marginal tax rate =", null, 0.3]; } }));
  assert.equal(b30.marginalTax, 0.3);
  assert.ok(!validateBetas(b30).warnings.some((w) => w.includes("Grenzsteuersatz")));
});

test("Betas: harte Fehler (Struktur, Vollständigkeit, älterer Stand) verhindern die Übernahme", () => {
  // fehlende Spalte
  const noCol = parseBetas(betaRows({ mutate: (r) => { r[4] = r[4].map((h) => (h === "Beta" ? "Betaa" : h)); } }));
  assert.ok(noCol.errors.some((e) => e.includes("beta")));
  // zu wenige Branchen
  assert.ok(validateBetas(parseBetas(betaRows({ n: 40 }))).errors.some((e) => e.includes("Branchen")));
  // Pflichtzeile fehlt
  const noTotal = parseBetas(betaRows({ mutate: (r) => { r[5][0] = "Something"; } }));
  assert.ok(validateBetas(noTotal).errors.some((e) => e.includes("Total Market")));
  // älterer Stand als vorhanden
  assert.ok(validateBetas(parseBetas(betaRows()), { asOf: "2027-06-01", industries: [] }).errors.length > 0);
  // nicht numerischer Wert
  const nn = parseBetas(betaRows({ mutate: (r) => { r[8][2] = "n/a"; } }));
  assert.ok(nn.errors.some((e) => e.includes("nicht-numerisch")));
  // Cash/Firm value außerhalb [0, 1)
  const cf = parseBetas(betaRows({ mutate: (r) => { r[8][6] = 1.4; } }));
  assert.ok(validateBetas(cf).errors.some((e) => e.includes("Cash/Firm")));
});

test("Betas: ungewöhnliche, aber mögliche Werte werden übernommen und nur gewarnt", () => {
  const b = parseBetas(betaRows({ mutate: (r) => { r[8][2] = 3.4; r[9][3] = 7; r[10][7] = 0.05; r[11][11] = "NA"; } }));
  const v = validateBetas(b, { asOf: "2026-01-05", industries: new Array(96) });
  assert.deepEqual(v.errors, []);
  assert.ok(v.warnings.some((w) => w.includes("ungewöhnliches Beta")));
  assert.ok(v.warnings.some((w) => w.includes("D/E")));
  assert.ok(v.warnings.some((w) => w.includes("unverschuldetes Beta")));
  // 5-Jahres-Mittel ist optional
  assert.equal(b.industries[6][IND_FIELDS.indexOf("buCashAvg")], null);
});

function erpRows(last = 0.0431, tb = 0.045) {
  return [["Implied ERP by month"], ["Start of month", "S&P 500", "T.Bond Rate", "ERP (T12m)", "ERP (Normalized)"],
    [new Date(Date.UTC(2026, 10, 1)), 6800, 0.044, 0.042, 0.041],
    [new Date(Date.UTC(2026, 11, 1)), 6900, tb, last, 0.043]];
}

test("ERP: letzter Monatswert mit T-Bond-Satz; harte Fehler vs. Warnungen", () => {
  const e = parseErp(erpRows());
  assert.deepEqual(e.errors, []);
  assert.equal(e.asOf, "2026-12-01");
  assert.equal(e.value, 0.0431);
  assert.equal(e.tbond, 0.045);
  assert.equal(e.series.length, 2);
  assert.deepEqual(validateErp(e, { asOf: "2026-11-01", value: 0.042 }).errors, []);
  // Lesefehler: Prozent statt Dezimal
  assert.ok(validateErp(parseErp(erpRows(4.31))).errors.length > 0);
  assert.ok(validateErp(parseErp(erpRows(-0.01))).errors.length > 0);
  // ungewöhnlich (1,5 %), aber ökonomisch möglich -> Warnung, keine Ablehnung
  const low = validateErp(parseErp(erpRows(0.015)), { asOf: "2026-11-01", value: 0.042 });
  assert.deepEqual(low.errors, []);
  assert.ok(low.warnings.some((w) => w.includes("ungewöhnliche ERP")));
  assert.ok(low.warnings.some((w) => w.includes("ändert sich stark")));
  // älterer Stand
  assert.ok(validateErp(e, { asOf: "2027-01-01", value: 0.04 }).errors.length > 0);
  // Spalte fehlt
  assert.ok(parseErp([["Start of month", "S&P 500", "T.Bond Rate"]]).errors.length > 0);
});

test("Branchenzuordnung: Ticker nur für US-Firmen, SIC-Code -> häufigste Branche", () => {
  const names = ["Semiconductor", "Software", "Bank"];
  const rows = [["Company Name", "Exchange:Ticker", "Industry Group", "Primary Sector", "SIC Code", "Country"]];
  for (let i = 0; i < 2100; i++) rows.push([`Co ${i}`, `NYSE:T${i}`, i % 3 === 0 ? "Semiconductor" : "Software", "IT", i < 10 ? "3674" : "7372", "United States"]);
  rows.push(["Foreign", "LSE:FRN", "Bank", "Fin", "6021", "United Kingdom"]);
  rows.push(["Unknown", "NYSE:UNK", "Not An Industry", "x", "1111", "United States"]);
  const m = buildMapping(rows, names);
  assert.deepEqual(m.errors, []);
  assert.equal(m.tickers.T0, 0);
  assert.equal(m.tickers.T1, 1);
  assert.ok(!("FRN" in m.tickers), "nur US-Firmen");
  assert.equal(m.unknown, 1);
  // SIC 3674: 10 Firmen, davon T0, T3, T6, T9 Semiconductor (4) und 6 Software -> Mehrheit Software
  assert.equal(m.sic["3674"][0], 1);
  assert.equal(m.sic["3674"][2], 10);
  assert.ok(Math.abs(m.sic["3674"][1] - 0.6) < 1e-9);
  assert.deepEqual(validateMapping(m, null).errors, []);
  // zu wenige Ticker -> harter Fehler
  assert.ok(buildMapping(rows.slice(0, 100), names).errors.length > 0);
});

function leaseRows({ n = 90, mutate } = {}) {
  const rows = [["Date updated:", new Date(Date.UTC(2027, 0, 5))], [], ["Industry Name", "Number of firms", "Lease Expense/ Sales", "Total Debt without leases", "Total Debt with Leases", "Lease Debt as % of Total Debt"]];
  for (let i = 0; i < n; i++) rows.push([`Industry ${i}`, 20, 0.02, 80, 100, 0.2]);
  if (mutate) mutate(rows);
  return rows;
}
test("Leasinganteile (Audit 2C, M9): Parser prüft den Anteil gegen die Schuldensummen; Fehler und Warnungen getrennt", () => {
  const l = parseLeases(leaseRows()), betas = { asOf: "2027-01-05", industries: Array.from({ length: 90 }, (_, i) => [`Industry ${i}`]) };
  assert.deepEqual(l.errors, []);
  assert.equal(l.asOf, "2027-01-05");
  assert.equal(l.share["Industry 3"], 0.2);
  assert.deepEqual(validateLeases(l, betas, null), { errors: [], warnings: [] });
  assert.ok(parseLeases(leaseRows({ mutate: (r) => { r[5][5] = 0.4; } })).errors.some((e) => e.includes("passt nicht")));
  assert.ok(parseLeases(leaseRows({ mutate: (r) => { r[2][5] = "x"; } })).errors.length > 0);
  assert.ok(validateLeases(parseLeases(leaseRows({ n: 40 })), betas, null).errors.length > 0);
  assert.ok(validateLeases(l, { ...betas, asOf: "2027-02-01" }, null).warnings.some((w) => w.includes("weicht")));
  assert.ok(validateLeases(l, betas, { asOf: "2028-01-05" }).errors.length > 0);
  // Snapshot: jede Branche der Betas hat einen Leasinganteil desselben Datenstands
  const snap = readBlock(html);
  assert.equal(snap.leases.asOf, snap.betas.asOf);
  for (const r of snap.betas.industries) assert.ok(snap.leases.share[r[0]] >= 0 && snap.leases.share[r[0]] <= 1, r[0]);
});

test("Snapshot-Block: Lesen/Schreiben, '</' wird maskiert, fehlender Block ist ein Fehler", () => {
  const snap = readBlock(html);
  assert.ok(snap && snap.erp && snap.betas && snap.map);
  // Bezugsdatum und Abrufdatum sind gespeichert
  for (const k of ["erp", "betas", "map"]) { assert.match(snap[k].asOf, /^\d{4}-\d{2}-\d{2}$/); assert.match(snap[k].fetched, /^\d{4}-\d{2}-\d{2}$/); }
  assert.ok(snap.erp.source.startsWith("https://pages.stern.nyu.edu/"));
  const out = writeBlock(html, { ...snap, note: "</script><b>x" });
  assert.ok(!out.includes("</script><b>x"));
  assert.equal(readBlock(out).note, "</script><b>x");
  assert.equal(out.length - html.length, JSON.stringify({ ...snap, note: "</script><b>x" }).replace(/<\//g, "<\\/").length - html.match(/<script id="damodaran" type="application\/json">([\s\S]*?)<\/script>/)[1].length);
  assert.throws(() => writeBlock("<html></html>", snap));
});

test("Historische Snapshots liegen für Backtests im Repo", () => {
  const dir = path.join(here, "..", "data", "damodaran", "history");
  const files = fs.readdirSync(dir);
  assert.ok(files.some((f) => /^erp-\d{4}-\d{2}\.json$/.test(f)));
  assert.ok(files.some((f) => /^betas-\d{4}-\d{2}\.json$/.test(f)));
});
