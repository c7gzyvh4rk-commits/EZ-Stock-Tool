// Reine Hilfsfunktionen für die Damodaran-Daten (ohne Netzwerk, ohne Excel-Bibliothek) – getestet in tests/damodaran.test.mjs.
//
// Eingaben sind Tabellen als Zeilen-Arrays (wie SheetJS sheet_to_json(..., { header: 1 }) sie liefert).

export const SOURCES = {
  page: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datacurrent.html",
  betas: "https://pages.stern.nyu.edu/~adamodar/pc/datasets/betas.xls",
  erp: "https://pages.stern.nyu.edu/~adamodar/pc/implprem/ERPbymonth.xlsx",
  indname: "https://pages.stern.nyu.edu/~adamodar/pc/datasets/indname.xlsx",
  leases: "https://pages.stern.nyu.edu/~adamodar/pc/datasets/leaseeffect.xls",
};

// Spalten je Branche im Snapshot (kompakt als Arrays gespeichert)
export const IND_FIELDS = ["name", "n", "beta", "de", "tax", "bu", "cashFv", "buCash", "buCashAvg"];
const OPTIONAL = new Set(["buCashAvg"]); // 5-Jahres-Mittel des cash-bereinigten unverschuldeten Betas (kann "NA" sein)
const REQUIRED_INDUSTRIES = ["Total Market", "Total Market (without financials)"];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim();
const isoDate = (d) => (d instanceof Date && !isNaN(d) ? d.toISOString().slice(0, 10) : null);

// ---------------------------------------------------------------- Branchen-Betas (betas.xls, Blatt "Industry Averages")
export function parseBetas(rows) {
  const errors = [];
  let asOf = null, marginalTax = null;
  for (const r of rows.slice(0, 15)) {
    if (norm(r[0]).startsWith("date updated")) asOf = isoDate(r[1]);
    if (norm(r[0]).startsWith("if marginal tax rate")) marginalTax = r.find((x) => isNum(x) && x > 0 && x < 1) ?? null;
  }
  const hi = rows.findIndex((r) => norm(r[0]) === "industry name");
  if (hi < 0) return { errors: ["Kopfzeile „Industry Name“ nicht gefunden"] };
  const head = rows[hi].map(norm);
  const col = (label) => head.findIndex((h) => h === label);
  const C = {
    name: 0, n: col("number of firms"), beta: col("beta"), de: col("d/e ratio"), tax: col("effective tax rate"),
    bu: col("unlevered beta"), cashFv: col("cash/firm value"), buCash: col("unlevered beta corrected for cash"),
    buCashAvg: head.findIndex((h) => h.startsWith("average (")),
  };
  for (const [k, i] of Object.entries(C)) if (i < 0 && !OPTIONAL.has(k)) errors.push(`Spalte für „${k}“ fehlt`);
  if (!asOf) errors.push("Datenstand („Date updated“) nicht lesbar");
  if (errors.length) return { errors };
  const industries = [];
  for (const r of rows.slice(hi + 1)) {
    const name = String(r[0] == null ? "" : r[0]).trim();
    if (!name) continue;
    const rec = IND_FIELDS.map((k) => (k === "name" ? name : OPTIONAL.has(k) ? (C[k] >= 0 && isNum(r[C[k]]) ? r[C[k]] : null) : r[C[k]]));
    if (IND_FIELDS.some((k, i) => i > 0 && !OPTIONAL.has(k) && !isNum(rec[i]))) { errors.push(`Branche „${name}“: nicht-numerische Werte`); continue; }
    industries.push(rec);
  }
  // Grenzsteuersatz nur aus der Datei; fehlt die Zeile, bleibt er leer (Warnung in validateBetas). Der Rechenkern nutzt dann
  // seinen ausgewiesenen Rückfall (25 %) und kennzeichnet ihn als solchen, statt einen stillen Ersatzwert als Damodaran-Wert zu führen.
  return { asOf, marginalTax: isNum(marginalTax) ? marginalTax : null, industries, errors };
}

// ---------------------------------------------------------------- Leasinganteil an den Schulden (leaseeffect.xls, Blatt "Industry Averages")
// Die D/E-Quote in betas.xls enthält Leasing. Für die WACC-Gewichte der Reifephase braucht das Tool die Quote ohne Leasing:
// D/E ohne = D/E mit × (1 − Leasinganteil). Der Anteil steht als „Lease Debt as % of Total Debt“ direkt in der Datei und wird gegen
// 1 − „Total Debt without leases“/„Total Debt with Leases“ geprüft. (Die Spalte „Market Debt to Capital without leases“ ist
// ungeeignet: Sie beruht auf der gemeldeten Gesamtverschuldung, die Leasingverbindlichkeiten teilweise schon enthält.)
export function parseLeases(rows) {
  const errors = [];
  let asOf = null;
  for (const r of rows.slice(0, 15)) if (norm(r[0]).startsWith("date updated")) asOf = isoDate(r[1]);
  const hi = rows.findIndex((r) => norm(r[0]) === "industry name");
  if (hi < 0) return { errors: ["Kopfzeile „Industry Name“ nicht gefunden"] };
  const head = rows[hi].map(norm);
  const C = { share: head.indexOf("lease debt as % of total debt"), wo: head.indexOf("total debt without leases"), w: head.indexOf("total debt with leases") };
  for (const [k, i] of Object.entries(C)) if (i < 0) errors.push(`Spalte für „${k}“ fehlt`);
  if (!asOf) errors.push("Datenstand („Date updated“) nicht lesbar");
  if (errors.length) return { errors };
  const share = {};
  for (const r of rows.slice(hi + 1)) {
    const name = String(r[0] == null ? "" : r[0]).trim();
    if (!name || !isNum(r[C.share])) continue;
    if (isNum(r[C.wo]) && r[C.w] > 0 && Math.abs(1 - r[C.wo] / r[C.w] - r[C.share]) > 0.005) { errors.push(`Branche „${name}“: Leasinganteil passt nicht zu den Schuldensummen`); continue; }
    share[name] = r[C.share];
  }
  return { asOf, share, errors };
}
export function validateLeases(l, betas, prev) {
  const errors = [...(l.errors || [])], warnings = [];
  if (!l.share) return { errors, warnings };
  for (const [n, x] of Object.entries(l.share)) if (!(x >= 0 && x <= 1)) errors.push(`${n}: Leasinganteil ${x} außerhalb [0, 1]`);
  const names = ((betas && betas.industries) || []).map((r) => r[0]), miss = names.filter((n) => !(n in l.share));
  if (Object.keys(l.share).length < 80) errors.push(`nur ${Object.keys(l.share).length} Branchen (erwartet ≥ 80)`);
  else if (miss.length) warnings.push(`Leasinganteil fehlt für ${miss.length} Branchen (${miss.slice(0, 3).join(", ")}${miss.length > 3 ? ", …" : ""}) – dort D/E mit Leasing`);
  if (betas && betas.asOf && l.asOf !== betas.asOf) warnings.push(`Datenstand der Leasinganteile (${l.asOf}) weicht von den Betas (${betas.asOf}) ab`);
  if (prev && prev.asOf && l.asOf < prev.asOf) errors.push(`Datenstand ${l.asOf} ist älter als der vorhandene (${prev.asOf})`);
  return { errors, warnings };
}

// ---------------------------------------------------------------- Implizite ERP (ERPbymonth.xlsx)
// Blatt "Historical ERP": Start of month | ... | T.Bond Rate | ... | ERP (T12m) ...  (Damodarans Monatswert)
export function parseErp(rows) {
  const errors = [];
  const hi = rows.findIndex((r) => norm(r[0]) === "start of month");
  if (hi < 0) return { errors: ["Kopfzeile „Start of month“ nicht gefunden"] };
  const head = rows[hi].map(norm);
  const cTb = head.findIndex((h) => h === "t.bond rate"), cErp = head.findIndex((h) => h === "erp (t12m)");
  if (cTb < 0) errors.push("Spalte „T.Bond Rate“ fehlt");
  if (cErp < 0) errors.push("Spalte „ERP (T12m)“ fehlt");
  if (errors.length) return { errors };
  const series = [];
  for (const r of rows.slice(hi + 1)) {
    const d = isoDate(r[0]);
    if (d && isNum(r[cErp])) series.push([d, r[cErp], isNum(r[cTb]) ? r[cTb] : null]);
  }
  if (!series.length) return { errors: ["keine Monatswerte gefunden"] };
  series.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const [asOf, value, tbond] = series[series.length - 1];
  return { asOf, value, tbond, series, errors };
}

// ---------------------------------------------------------------- Firmenliste (indname.xlsx) -> Ticker- und SIC-Zuordnung
// Spalten: Company Name | Exchange:Ticker | Industry Group | Primary Sector | SIC Code | Country | ...
const US_EXCHANGES = new Set(["NYSE", "NasdaqGS", "NasdaqGM", "NasdaqCM", "NYSEAM", "BATS", "OTCPK", "OTCQX", "OTCQB", "ARCA"]);
export function buildMapping(rows, industryNames) {
  const errors = [];
  const hi = rows.findIndex((r) => norm(r[1]) === "exchange:ticker");
  if (hi < 0) return { errors: ["Kopfzeile „Exchange:Ticker“ nicht gefunden"] };
  const head = rows[hi].map(norm);
  const cInd = head.indexOf("industry group"), cSic = head.indexOf("sic code"), cCty = head.indexOf("country");
  if (cInd < 0 || cSic < 0 || cCty < 0) return { errors: ["Spalten Industry Group / SIC Code / Country fehlen"] };
  const idx = new Map(industryNames.map((n, i) => [n, i]));
  const tickers = {};
  const bySic = new Map();
  let unknown = 0;
  for (const r of rows.slice(hi + 1)) {
    if (String(r[cCty]).trim() !== "United States") continue;
    const ind = String(r[cInd] || "").trim();
    if (!idx.has(ind)) { unknown++; continue; }
    const i = idx.get(ind);
    const [ex, tk] = String(r[1] || "").split(":");
    if (tk && US_EXCHANGES.has(ex) && !(tk in tickers && ex.startsWith("OTC"))) tickers[tk.toUpperCase()] = i;
    const sic = String(r[cSic] || "").trim();
    if (/^\d{4}$/.test(sic)) for (const key of [sic, sic.slice(0, 3), sic.slice(0, 2)]) {
      if (!bySic.has(key)) bySic.set(key, new Map());
      const m = bySic.get(key); m.set(i, (m.get(i) || 0) + 1);
    }
  }
  // je SIC (4-, 3-, 2-stellig) die häufigste Branche: [Index, Anteil, Anzahl Firmen]
  const sic = {};
  for (const [key, m] of bySic) {
    let best = -1, bc = 0, tot = 0;
    for (const [i, c] of m) { tot += c; if (c > bc) { bc = c; best = i; } }
    if (tot >= 3 || key.length === 4) sic[key] = [best, +(bc / tot).toFixed(3), tot];
  }
  if (Object.keys(tickers).length < 2000) errors.push(`nur ${Object.keys(tickers).length} US-Ticker zugeordnet`);
  return { tickers, sic, unknown, errors };
}

// ---------------------------------------------------------------- Prüfung vor der Übernahme
// Harte Fehler (Abbruch, alter Snapshot bleibt) vs. Auffälligkeiten (Übernahme mit Warnung).
export function validateBetas(b, prev) {
  const errors = [...(b.errors || [])], warnings = [];
  if (!b.industries) return { errors, warnings };
  if (!isNum(b.marginalTax)) warnings.push("Grenzsteuersatz („If marginal tax rate…“) nicht gefunden – das Tool nutzt den Rückfall 25 % und weist ihn aus");
  if (b.industries.length < 80) errors.push(`nur ${b.industries.length} Branchen (erwartet ≥ 80)`);
  const names = new Set(b.industries.map((r) => r[0]));
  for (const n of REQUIRED_INDUSTRIES) if (!names.has(n)) errors.push(`Pflichtzeile „${n}“ fehlt`);
  if (prev && prev.asOf && b.asOf < prev.asOf) errors.push(`Datenstand ${b.asOf} ist älter als der vorhandene (${prev.asOf})`);
  for (const r of b.industries) {
    const o = Object.fromEntries(IND_FIELDS.map((k, i) => [k, r[i]]));
    if (o.n < 1) errors.push(`${o.name}: keine Firmen`);
    if (o.beta < 0.2 || o.beta > 3) warnings.push(`${o.name}: ungewöhnliches Beta ${o.beta.toFixed(2)}`);
    if (o.buCash < 0.1 || o.buCash > 3) warnings.push(`${o.name}: ungewöhnliches unverschuldetes Beta ${o.buCash.toFixed(2)}`);
    if (o.de < 0 || o.de > 5) warnings.push(`${o.name}: ungewöhnliche D/E-Quote ${o.de.toFixed(2)}`);
    if (o.cashFv < 0 || o.cashFv >= 1) errors.push(`${o.name}: Cash/Firm value ${o.cashFv} außerhalb [0, 1)`);
    if (isNum(o.buCashAvg) && (o.buCashAvg < 0.1 || o.buCashAvg > 3)) warnings.push(`${o.name}: ungewöhnliches 5-Jahres-Beta ${o.buCashAvg.toFixed(2)}`);
  }
  if (prev && prev.industries && Math.abs(b.industries.length - prev.industries.length) > 0.1 * prev.industries.length)
    warnings.push(`Branchenzahl ändert sich deutlich: ${prev.industries.length} → ${b.industries.length}`);
  const tm = b.industries.find((r) => r[0] === "Total Market");
  if (tm && (tm[2] < 0.7 || tm[2] > 1.3)) warnings.push(`Markt-Beta ${tm[2].toFixed(2)} weicht deutlich von 1 ab`);
  return { errors, warnings };
}

export function validateErp(e, prev) {
  const errors = [...(e.errors || [])], warnings = [];
  if (!isNum(e.value)) return { errors: errors.length ? errors : ["kein ERP-Wert"], warnings };
  if (e.value <= 0 || e.value >= 0.2) errors.push(`ERP ${e.value} außerhalb (0 %, 20 %) – vermutlich Lesefehler`);
  else if (e.value < 0.02 || e.value > 0.09) warnings.push(`ungewöhnliche ERP ${(e.value * 100).toFixed(2)} % (historisch meist 2–9 %)`);
  if (!isNum(e.tbond)) warnings.push("T-Bond-Satz zum ERP-Datum fehlt");
  else if (e.tbond < 0 || e.tbond > 0.15) errors.push(`T-Bond-Satz ${e.tbond} unplausibel`);
  if (prev && prev.asOf && e.asOf < prev.asOf) errors.push(`Datenstand ${e.asOf} ist älter als der vorhandene (${prev.asOf})`);
  if (prev && isNum(prev.value) && Math.abs(e.value - prev.value) > 0.015) warnings.push(`ERP ändert sich stark: ${(prev.value * 100).toFixed(2)} % → ${(e.value * 100).toFixed(2)} %`);
  return { errors, warnings };
}

export function validateMapping(m, prev) {
  const errors = [...(m.errors || [])], warnings = [];
  if (m.unknown > 50) warnings.push(`${m.unknown} US-Firmen mit Branchennamen, die in betas.xls fehlen`);
  if (prev && prev.tickers) {
    const a = Object.keys(prev.tickers).length, b = Object.keys(m.tickers || {}).length;
    if (Math.abs(a - b) > 0.2 * a) warnings.push(`Zahl der zugeordneten Ticker ändert sich deutlich: ${a} → ${b}`);
  }
  return { errors, warnings };
}

// Snapshot-Block in index.html ersetzen
export const BLOCK_RE = /(<script id="damodaran" type="application\/json">)([\s\S]*?)(<\/script>)/;
export function readBlock(html) {
  const m = html.match(BLOCK_RE);
  return m ? JSON.parse(m[2]) : null;
}
export function writeBlock(html, snap) {
  if (!BLOCK_RE.test(html)) throw new Error('Block <script id="damodaran" type="application/json"> fehlt in index.html');
  // "</" im JSON maskieren, damit der Block das Script-Tag nicht vorzeitig beendet
  const json = JSON.stringify(snap).replace(/<\//g, "<\\/");
  return html.replace(BLOCK_RE, (_, a, __, c) => a + json + c);
}
