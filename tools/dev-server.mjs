// Lokaler Entwicklungs-/Offline-Server ohne Cloudflare.
// Nutzt exakt dieselbe Proxy-Logik wie der Worker (worker.js).
//
//   SEC_UA="EZ-Stock-Tool deinname@example.com" node tools/dev-server.mjs --dev-local-gate
//   -> http://localhost:8787
//
// SEC-Begrenzung: Lokal gibt es kein Durable Object. Der ausdrückliche Dev-Schalter --dev-local-gate (oder
// EZ_DEV_LOCAL_GATE=1) begrenzt die SEC-Abrufe dieses Prozesses mit demselben gleitenden Fenster (10 je 1.000 ms).
// Ohne Schalter verhält sich der Server wie der produktive Worker ohne Binding: SEC-Abrufe -> 503 (fail-closed).
// Der Weg ist nur hier erreichbar (createDevLocalFetch), nie im produktiven Worker.
//
// Hinter einem Firmen-Proxy: NODE_USE_ENV_PROXY=1 setzen (Node >= 22.21).

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import worker, { SlidingWindowGate, checkOrigin, createDevLocalFetch } from "../worker.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DEV_LOCAL_GATE_FLAG = "--dev-local-gate";
export const devLocalGateRequested = (argv = process.argv, envVars = process.env) => argv.includes(DEV_LOCAL_GATE_FLAG) || envVars.EZ_DEV_LOCAL_GATE === "1";

// localGate: true -> Begrenzung je Prozess (Dev-Schalter); false -> produktiver Weg (ohne Binding: 503 für SEC)
export function createDevServer({ localGate = false, env: envIn = {} } = {}) {
  // Gleiche Regeln wie der Worker: SEC-Begrenzung und Herkunftsprüfung (ALLOWED_ORIGINS)
  const env = { ...envIn };
  const handle = localGate ? createDevLocalFetch(new SlidingWindowGate()) : (req, e, ctx) => worker.fetch(req, e, ctx);
  // Mini-Cache im Speicher, damit wiederholte Abrufe die SEC schonen.
  const memo = new Map();
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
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
          const r = await handle(request, env, null);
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
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const PORT = Number(process.env.PORT || 8787);
  if (!process.env.SEC_UA) {
    console.warn('Hinweis: SEC_UA ist nicht gesetzt. Bitte starten mit SEC_UA="EZ-Stock-Tool deine@email.de" (Vorgabe der SEC).');
  }
  const localGate = devLocalGateRequested();
  if (!localGate) {
    console.warn(`Hinweis: ohne ${DEV_LOCAL_GATE_FLAG} gibt es lokal keine SEC-Begrenzung – SEC-Abrufe werden mit 503 abgewiesen (wie der Worker ohne Durable Object).`);
  }
  const env = {
    SEC_UA: process.env.SEC_UA || "EZ-Stock-Tool kontakt@example.com",
    ...(process.env.ALLOWED_ORIGINS ? { ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS } : {}),
  };
  createDevServer({ localGate, env }).listen(PORT, () => console.log(`EZ Stock Tool läuft auf http://localhost:${PORT}${localGate ? " (SEC-Begrenzung je Prozess: Dev-Schalter aktiv)" : ""}`));
}
