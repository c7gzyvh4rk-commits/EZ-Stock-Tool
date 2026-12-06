// Installiert SheetJS (xlsx) für tools/update-damodaran.mjs – nur für das Update-Skript und die GitHub Action.
// Bewusst nicht in package.json: Die App und der Cloudflare-Build bleiben ohne Abhängigkeiten.
// Version fest, Prüfsumme (SHA-256 des Tarballs) wird vor der Installation geprüft.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const URL_ = "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz";
const SHA256 = "8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const r = await fetch(URL_);
if (!r.ok) { console.error(`HTTP ${r.status} für ${URL_}`); process.exit(1); }
const buf = Buffer.from(await r.arrayBuffer());
const sum = crypto.createHash("sha256").update(buf).digest("hex");
if (sum !== SHA256) { console.error(`Prüfsumme stimmt nicht: ${sum} (erwartet ${SHA256})`); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xlsx-"));
const file = path.join(dir, "xlsx-0.20.3.tgz");
fs.writeFileSync(file, buf);
execFileSync("npm", ["install", "--no-save", "--no-package-lock", "--ignore-scripts", file], { cwd: root, stdio: "inherit" });
console.log("SheetJS 0.20.3 installiert (Prüfsumme ok).");
