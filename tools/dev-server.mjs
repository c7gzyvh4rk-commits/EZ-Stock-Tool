// Lokaler Entwicklungs-/Offline-Server ohne Cloudflare.
// Nutzt exakt dieselbe Proxy-Logik wie der Worker (worker.js).
//
//   SEC_UA="EZ-Stock-Tool deinname@example.com" node tools/dev-server.mjs
//   -> http://localhost:8787
//
// Hinter einem Firmen-Proxy: NODE_USE_ENV_PROXY=1 setzen (Node >= 22.21).

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import worker, { RateGate, checkOrigin } from "../worker.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8787);
if (!process.env.SEC_UA) {
  console.warn('Hinweis: SEC_UA ist nicht gesetzt. Bitte starten mit SEC_UA="EZ-Stock-Tool deine@email.de" (Vorgabe der SEC).');
}
// Gleiche Regeln wie der Worker: SEC-Begrenzung (hier je Prozess) und Herkunftsprüfung (ALLOWED_ORIGINS)
const env = {
  SEC_UA: process.env.SEC_UA || "EZ-Stock-Tool kontakt@example.com",
  SEC_GATE: new RateGate(),
  ...(process.env.ALLOWED_ORIGINS ? { ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS } : {}),
};

// Mini-Cache im Speicher, damit wiederholte Abrufe die SEC schonen.
const memo = new Map();

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://localhost:${PORT}`);
      if (url.pathname === "/" || url.pathname === "/index.html") {
        const html = await readFile(path.join(root, "public", "index.html"));
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(html);
      }
      if (url.pathname === "/api") {
        // Herkunfts-Header weiterreichen, damit dieselbe Prüfung wie im Worker greift (auch vor dem Speicher-Cache)
        const headers = {};
        for (const h of ["origin", "sec-fetch-site"]) if (req.headers[h]) headers[h] = req.headers[h];
        const request = new Request(url.toString(), { method: req.method, headers });
        const oc = checkOrigin(request, env);
        const key = url.searchParams.get("u");
        let entry = oc.ok && req.method === "GET" ? memo.get(key) : null;
        if (!entry) {
          const r = await worker.fetch(request, env, null);
          entry = { status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) };
          if (r.ok && req.method === "GET") memo.set(key, { ...entry, headers: { "content-type": r.headers.get("Content-Type") || "application/octet-stream" } });
          res.writeHead(entry.status, entry.headers);
          return res.end(entry.body);
        }
        const cors = oc.origin ? { "Access-Control-Allow-Origin": oc.origin, Vary: "Origin" } : { Vary: "Origin" };
        res.writeHead(entry.status, { ...entry.headers, ...cors, "X-EZ-Cache": "HIT" });
        return res.end(entry.body);
      }
      res.writeHead(404);
      res.end("Not found");
    } catch (e) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(String(e && e.stack ? e.stack : e));
    }
  })
  .listen(PORT, () => console.log(`EZ Stock Tool läuft auf http://localhost:${PORT}`));
