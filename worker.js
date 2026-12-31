// EZ Stock Tool – Cloudflare Worker
// Aufgaben:
//  1. /api?u=<URL>  -> holt Daten von freigegebenen, kostenlosen Quellen (SEC, Yahoo, Stooq, FRED)
//                      und gibt sie mit CORS-Headern an den Browser zurück.
//  2. alles andere  -> liefert die statische Seite (public/index.html) über das ASSETS-Binding aus.
//
// Secret SEC_UA (Pflicht für SEC): z. B. "EZ-Stock-Tool deinname@example.com"
// Die SEC verlangt einen User-Agent mit Kontaktangabe: https://www.sec.gov/os/accessing-edgar-data
// Setzen: Cloudflare-Dashboard -> Settings -> Variables and Secrets, oder `npx wrangler secret put SEC_UA`.
//
// Schutz des öffentlichen Endpunkts:
//  - feste Host-Allowlist (nur die Datenquellen oben),
//  - globale Begrenzung der SEC-Abrufe (Cache-Fehlgriffe) über ein Durable Object „SecGate“:
//    gleitendes Fenster, höchstens 10 Freigaben je 1.000 ms. Die SEC erlaubt höchstens 10 Anfragen/s je
//    Absender – alle Nutzer dieses Workers teilen sich denselben User-Agent und damit dieses Kontingent.
//    Fail-closed: Fehlt das Binding SEC_GATE oder antwortet das Durable Object nicht bzw. fehlerhaft, ruft der
//    Worker die SEC nicht ab (503 mit Retry-After und Einrichtungshinweis). Eine Begrenzung je Prozess gibt es
//    nur im lokalen Dev-Server (tools/dev-server.mjs, ausdrücklicher Schalter), nie im produktiven Worker.
//  - Herkunftsprüfung: Browser-Anfragen fremder Websites werden abgewiesen (Variable ALLOWED_ORIGINS).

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

// ---------------------------------------------------------------- SEC-Begrenzung
export const SEC_LIMIT = 10; // höchstens 10 Freigaben …
export const SEC_WINDOW_MS = 1000; // … in jedem gleitenden Fenster von 1.000 ms
// Sicherheitsabstand: Zwischen Freigabe und Abruf vergehen einige Millisekunden (Laufzeit DO -> Worker). Die
// (n+10)-te Freigabe liegt deshalb mindestens 1.050 ms nach der n-ten, damit auch die Abrufe selbst das Fenster einhalten.
export const SEC_GUARD_MS = 50;
export const SEC_MAX_WAIT_MS = 1500; // so lange wartet eine Anfrage höchstens auf ihren Platz, sonst 429
export const SEC_UNAVAILABLE_RETRY_S = 30; // Retry-After bei nicht erreichbarer Begrenzung (503)

// Gleitendes Fenster: Liste der geplanten Freigabezeitpunkte (aufsteigend). Eine neue Freigabe erfolgt frühestens
// SEC_WINDOW_MS + SEC_GUARD_MS nach der zehntletzten -> in keinem Fenster von 1.000 ms liegen mehr als 10 Freigaben.
// take() liefert entweder eine Wartezeit (0 … maxWait ms; der Platz ist dann reserviert) oder eine Absage.
export class SlidingWindowGate {
  constructor({ limit = SEC_LIMIT, windowMs = SEC_WINDOW_MS, guardMs = SEC_GUARD_MS, maxWaitMs = SEC_MAX_WAIT_MS, now = () => Date.now() } = {}) {
    Object.assign(this, { limit, windowMs, guardMs, maxWait: maxWaitMs, now });
    this.q = [];
  }
  take() {
    const now = this.now();
    const span = this.windowMs + this.guardMs;
    while (this.q.length && this.q[0] <= now - span) this.q.shift();
    const t = this.q.length >= this.limit ? Math.max(now, this.q[this.q.length - this.limit] + span) : now;
    const delay = t - now;
    if (delay > this.maxWait) return { ok: false, retryAfterMs: Math.ceil(delay - this.maxWait) };
    this.q.push(t);
    return { ok: true, delayMs: Math.ceil(delay) };
  }
}

// Durable Object: genau eine Instanz („sec“) für alle Worker-Instanzen weltweit -> globale Grenze.
// Der Zustand liegt nur im Speicher: Wird das Objekt nach Leerlauf entladen, ist das Fenster ohnehin leer.
export class SecGate {
  constructor(state, env) {
    this.gate = new SlidingWindowGate();
  }
  async fetch() {
    return new Response(JSON.stringify(this.gate.take()), { headers: { "Content-Type": "application/json" } });
  }
}

// Antwort des Durable Objects prüfen: nur { ok: true, delayMs ∈ [0, maxWait] } oder { ok: false, retryAfterMs ≥ 0 }
function validSlot(j) {
  if (!j || typeof j !== "object" || typeof j.ok !== "boolean") return false;
  if (j.ok) return Number.isFinite(j.delayMs) && j.delayMs >= 0 && j.delayMs <= SEC_MAX_WAIT_MS;
  return Number.isFinite(j.retryAfterMs) && j.retryAfterMs >= 0;
}

// Produktiver Weg: ausschließlich das Durable Object. Kein Rückfall auf eine Begrenzung je Instanz.
// -> { ok, delayMs } | { ok: false, retryAfterMs } | { unavailable: Grund }
async function takeSecSlot(env) {
  const ns = env && env.SEC_GATE;
  if (!ns || typeof ns.idFromName !== "function" || typeof ns.get !== "function") return { unavailable: "binding" };
  try {
    const r = await ns.get(ns.idFromName("sec")).fetch("https://sec-gate/take");
    if (!r || !r.ok) return { unavailable: "status" };
    const j = await r.json();
    return validSlot(j) ? j : { unavailable: "malformed" };
  } catch (e) {
    return { unavailable: "error" };
  }
}

const UNAVAILABLE_TEXT = {
  binding: "Die zentrale SEC-Begrenzung ist nicht eingerichtet (Durable-Object-Binding „SEC_GATE“ fehlt).",
  status: "Die zentrale SEC-Begrenzung (Durable Object „SEC_GATE“) hat mit einem Fehler geantwortet.",
  malformed: "Die zentrale SEC-Begrenzung (Durable Object „SEC_GATE“) hat eine ungültige Antwort geliefert.",
  error: "Die zentrale SEC-Begrenzung (Durable Object „SEC_GATE“) ist nicht erreichbar.",
};
const SETUP_TEXT = "SEC-Daten werden ohne sie nicht abgerufen (alle Nutzer teilen sich das SEC-Kontingent von 10 Anfragen/s). "
  + "Einrichtung: den Worker mit der wrangler.toml aus dem Repository deployen (Variante A oder B im README); sie legt das Durable Object "
  + "„SEC_GATE“ (Klasse „SecGate“) an. Ein nur im Dashboard eingefügter Worker (Variante B2) hat es nicht. Kurse und Zinsen sind nicht betroffen.";

// ---------------------------------------------------------------- Herkunftsprüfung (CORS)
// ALLOWED_ORIGINS (Variable im Dashboard): kommagetrennte Liste erlaubter Herkünfte.
//   nicht gesetzt -> eigene Herkunft + "null" (lokal per file:// geöffnete Seite, Variante B2 im README)
//   "self"        -> nur die eigene Herkunft
//   z. B. "https://meine-seite.example,null"
// Anfragen ohne Origin- und Sec-Fetch-Site-Header (curl, Skripte) kann keine Header-Prüfung zuverlässig
// abweisen; sie werden durchgelassen und unterliegen wie alle anderen der SEC-Begrenzung.
const DEFAULT_ORIGINS = ["null"];

function allowedOrigins(env) {
  const raw = env && typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.trim() : "";
  if (raw === "") return DEFAULT_ORIGINS;
  if (raw.toLowerCase() === "self") return [];
  return raw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
}

// -> { ok, origin }; origin = Wert für Access-Control-Allow-Origin (null = Header weglassen)
export function checkOrigin(request, env) {
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  const self = new URL(request.url).origin;
  if (!origin) {
    // Gleiche Herkunft (Browser senden bei GET oft kein Origin) oder kein Browser.
    // Fremde Seiten (z. B. <img src=…/api?u=…>) senden Sec-Fetch-Site: cross-site bzw. same-site.
    if (site && site !== "same-origin" && site !== "none") return { ok: false, origin: null };
    return { ok: true, origin: null };
  }
  if (origin === self) return { ok: true, origin };
  if (allowedOrigins(env).includes(origin)) return { ok: true, origin };
  return { ok: false, origin: null };
}

function corsHeaders(origin) {
  const h = { Vary: "Origin" };
  if (origin) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Expose-Headers"] = "Retry-After, X-EZ-Cache";
  }
  return h;
}

function json(status, obj, origin, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin), ...extra },
  });
}

function withCors(resp, origin, extra = {}) {
  const h = new Headers(resp.headers);
  for (const [k, v] of Object.entries({ ...corsHeaders(origin), ...extra })) h.set(k, v);
  return new Response(resp.body, { status: resp.status, headers: h });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function handleApi(request, env, ctx, takeSlot = takeSecSlot) {
  const reqUrl = new URL(request.url);
  const oc = checkOrigin(request, env);
  if (!oc.ok) return json(403, { error: "Herkunft nicht erlaubt. Eigene Seiten über die Variable ALLOWED_ORIGINS freigeben." }, null);
  const origin = oc.origin;

  const target = reqUrl.searchParams.get("u");
  if (!target) return json(400, { error: "Parameter u fehlt" }, origin);

  let t;
  try {
    t = new URL(target);
  } catch {
    return json(400, { error: "Ungültige URL" }, origin);
  }
  if (t.protocol !== "https:" || !ALLOWED_HOSTS.has(t.hostname)) {
    return json(403, { error: "Host nicht erlaubt: " + t.hostname }, origin);
  }

  // User-Agent je Quelle: SEC verlangt Kontaktangabe, Yahoo erwartet einen Browser,
  // FRED weist Browser-ähnliche Agents ohne JavaScript ab.
  const isSec = t.hostname.endsWith("sec.gov");
  if (isSec && !(env && env.SEC_UA)) {
    return json(500, {
      error: "SEC_UA fehlt: Im Cloudflare-Dashboard unter Workers & Pages → ez-stock-tool → Settings → Variables and Secrets ein Secret „SEC_UA“ mit Name und E-Mail anlegen (z. B. „EZ-Stock-Tool max@example.com“). Die SEC verlangt diese Kontaktangabe.",
    }, origin);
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
    if (hit) return withCors(hit, origin, { "X-EZ-Cache": "HIT" });
  }

  // Nur echte SEC-Abrufe (Cache-Fehlgriffe) zählen gegen das globale Kontingent
  if (isSec) {
    const slot = await takeSlot(env);
    if (!slot || slot.unavailable || !validSlot(slot)) {
      const why = (slot && UNAVAILABLE_TEXT[slot.unavailable]) || UNAVAILABLE_TEXT.malformed;
      return json(503, { error: `${why} ${SETUP_TEXT}`, code: "sec_gate_unavailable" }, origin, { "Retry-After": String(SEC_UNAVAILABLE_RETRY_S) });
    }
    if (!slot.ok) {
      const sec = Math.max(1, Math.ceil(slot.retryAfterMs / 1000));
      return json(429, { error: `Zu viele SEC-Abrufe gleichzeitig (Grenze für alle Nutzer: ${SEC_LIMIT} pro Sekunde). Bitte in ${sec} s erneut versuchen.` }, origin, { "Retry-After": String(sec) });
    }
    if (slot.delayMs > 0) await sleep(slot.delayMs);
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
    return json(502, { error: "Upstream nicht erreichbar: " + t.hostname, detail: String(e) }, origin);
  }

  const body = await upstream.arrayBuffer();
  const headers = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") || "application/octet-stream",
    // Fehlerantworten nie zwischenspeichern: Sonst bliebe ein kurzer Ausfall der Quelle für die Dauer der TTL im Browser stehen (Audit 2H, Nr. 15)
    "Cache-Control": upstream.ok ? "public, max-age=" + ttlFor(t.hostname) : "no-store",
  });
  const ra = upstream.headers.get("Retry-After");
  if (ra) headers.set("Retry-After", ra);
  // Im Cache ohne herkunftsabhängige CORS-Header ablegen; die kommen je Anfrage dazu
  const resp = new Response(body, { status: upstream.status, headers });
  if (cache && upstream.ok && ctx && ctx.waitUntil) {
    ctx.waitUntil(cache.put(cacheKey, resp.clone()));
  }
  return withCors(resp, origin);
}

function route(request, env, ctx, takeSlot) {
  const url = new URL(request.url);
  if (url.pathname === "/api") {
    if (request.method === "OPTIONS") {
      const oc = checkOrigin(request, env);
      return new Response(null, { status: oc.ok ? 204 : 403, headers: corsHeaders(oc.origin) });
    }
    if (request.method !== "GET") return json(405, { error: "Nur GET" }, checkOrigin(request, env).origin);
    return handleApi(request, env, ctx, takeSlot);
  }
  return null;
}

// Nur für den lokalen Dev-Server (tools/dev-server.mjs, Schalter --dev-local-gate): Begrenzung je Prozess mit einer
// eigenen SlidingWindowGate statt des Durable Objects. Der produktive Worker (default export) ruft das nie auf; weder
// eine Variable noch ein Binding kann diesen Weg einschalten.
export function createDevLocalFetch(gate) {
  if (!gate || typeof gate.take !== "function") throw new Error("createDevLocalFetch: Begrenzer mit take() erwartet");
  return (request, env, ctx) => route(request, env, ctx, async () => gate.take()) || new Response("Not found", { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    const api = route(request, env, ctx, takeSecSlot);
    if (api) return api;
    if (env && env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("EZ Stock Tool API läuft. Seite: public/index.html lokal öffnen und diese Worker-URL eintragen.", {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  },
};
