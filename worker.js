// EZ Stock Tool – Cloudflare Worker
// Aufgaben:
//  1. /api?u=<URL>  -> holt Daten von freigegebenen, kostenlosen Quellen (SEC, Yahoo, Stooq, FRED)
//                      und gibt sie mit CORS-Headern an den Browser zurück.
//  2. alles andere  -> liefert die statische Seite (public/index.html) über das ASSETS-Binding aus.
//
// Secret SEC_UA (Pflicht für SEC): z. B. "EZ-Stock-Tool deinname@example.com"
// Die SEC verlangt einen User-Agent mit Kontaktangabe: https://www.sec.gov/os/accessing-edgar-data
// Setzen: Cloudflare-Dashboard -> Settings -> Variables and Secrets, oder `npx wrangler secret put SEC_UA`.

const ALLOWED_HOSTS = new Set([
  "www.sec.gov",
  "data.sec.gov",
  "query1.finance.yahoo.com",
  "query2.finance.yahoo.com",
  "stooq.com",
  "fred.stlouisfed.org",
]);

// Cache-Dauer je Host (Sekunden)
function ttlFor(host) {
  if (host.endsWith("sec.gov")) return 12 * 3600;
  if (host === "fred.stlouisfed.org") return 24 * 3600;
  return 15 * 60; // Kurse
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

export async function handleApi(request, env, ctx) {
  const reqUrl = new URL(request.url);
  const target = reqUrl.searchParams.get("u");
  if (!target) return json(400, { error: "Parameter u fehlt" });

  let t;
  try {
    t = new URL(target);
  } catch {
    return json(400, { error: "Ungültige URL" });
  }
  if (t.protocol !== "https:" || !ALLOWED_HOSTS.has(t.hostname)) {
    return json(403, { error: "Host nicht erlaubt: " + t.hostname });
  }

  // User-Agent je Quelle: SEC verlangt Kontaktangabe, Yahoo erwartet einen Browser,
  // FRED weist Browser-ähnliche Agents ohne JavaScript ab.
  const isSec = t.hostname.endsWith("sec.gov");
  if (isSec && !(env && env.SEC_UA)) {
    return json(500, {
      error: "SEC_UA fehlt: Im Cloudflare-Dashboard unter Workers & Pages → ez-stock-tool → Settings → Variables and Secrets ein Secret „SEC_UA“ mit Name und E-Mail anlegen (z. B. „EZ-Stock-Tool max@example.com“). Die SEC verlangt diese Kontaktangabe.",
    });
  }
  const ua = isSec
    ? env.SEC_UA
    : t.hostname === "fred.stlouisfed.org"
      ? "EZ-Stock-Tool/1.0"
      : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(t.toString(), { method: "GET" });
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const h = new Headers(hit.headers);
      for (const [k, v] of Object.entries(CORS)) h.set(k, v);
      h.set("X-EZ-Cache", "HIT");
      return new Response(hit.body, { status: hit.status, headers: h });
    }
  }

  let upstream;
  try {
    upstream = await fetch(t.toString(), {
      headers: {
        "User-Agent": ua,
        Accept: "application/json,text/csv,text/plain,*/*",
      },
    });
  } catch (e) {
    return json(502, { error: "Upstream nicht erreichbar: " + t.hostname, detail: String(e) });
  }

  const body = await upstream.arrayBuffer();
  const headers = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") || "application/octet-stream",
    "Cache-Control": "public, max-age=" + ttlFor(t.hostname),
    ...CORS,
  });
  const resp = new Response(body, { status: upstream.status, headers });
  if (cache && upstream.ok && ctx && ctx.waitUntil) {
    ctx.waitUntil(cache.put(cacheKey, resp.clone()));
  }
  return resp;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/api") {
      if (request.method !== "GET") return json(405, { error: "Nur GET" });
      return handleApi(request, env, ctx);
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("EZ Stock Tool API läuft. Seite: public/index.html lokal öffnen und diese Worker-URL eintragen.", {
      headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS },
    });
  },
};
