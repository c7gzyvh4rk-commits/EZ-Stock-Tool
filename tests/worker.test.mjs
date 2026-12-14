// Tests des Cloudflare-Workers (worker.js): globale SEC-Begrenzung (gleitendes Fenster, fail-closed) und Herkunftsprüfung.
// Ausführen: npm test. Kein Netzwerk: fetch wird ersetzt, caches gibt es unter Node nicht.

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import worker, { SlidingWindowGate, SecGate, checkOrigin, createDevLocalFetch, SEC_LIMIT, SEC_WINDOW_MS, SEC_MAX_WAIT_MS } from "../worker.js";
import { createDevServer, devLocalGateRequested } from "../tools/dev-server.mjs";

const BASE = "https://ez.example.workers.dev";
const SEC_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json";
const YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/AAPL";
const apiReq = (u, headers = {}, method = "GET") => new Request(`${BASE}/api?u=${encodeURIComponent(u)}`, { method, headers });

// fetch-Attrappe: zählt Abrufe je Host und merkt sich den Zeitpunkt
function mockFetch() {
  const calls = [], times = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(new URL(url).hostname);
    times.push(performance.now());
    return new Response('{"ok":1}', { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { calls, times, restore: () => (globalThis.fetch = orig) };
}

// größte Zahl von Zeitpunkten in einem geschlossenen Fenster [t, t + w]
function maxInWindow(times, w = SEC_WINDOW_MS) {
  const s = [...times].sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; i < s.length; i++) {
    while (s[i] - s[j] > w) j++;
    best = Math.max(best, i - j + 1);
  }
  return best;
}

const SEC_UA = "EZ-Stock-Tool test@example.com";
// Durable-Object-Namespace-Attrappe um ein echtes SecGate-Objekt (oder eine eigene fetch-Funktion)
function doNamespace(fetchImpl) {
  const names = [];
  const gate = new SecGate({}, {});
  const ns = { idFromName: (n) => (names.push(n), n), get: () => ({ fetch: fetchImpl || ((u) => gate.fetch(new Request(u))) }) };
  return { ns, names };
}

test("Gleitendes Fenster: nach Ruhephase 30 gleichzeitige Anfragen -> 10 sofort, 10 nach einem Fenster, Rest 429", () => {
  let t = 1_000_000;
  const g = new SlidingWindowGate({ now: () => t });
  const res = Array.from({ length: 30 }, () => g.take());
  const ok = res.filter((x) => x.ok);
  assert.equal(ok.length, 20);
  assert.ok(res.slice(0, SEC_LIMIT).every((x) => x.ok && x.delayMs === 0), "erste 10 ohne Wartezeit");
  assert.ok(res.slice(10, 20).every((x) => x.ok && x.delayMs >= SEC_WINDOW_MS && x.delayMs <= SEC_MAX_WAIT_MS), "nächste 10 warten ein Fenster");
  assert.ok(res.slice(20).every((x) => !x.ok && x.retryAfterMs > 0), "danach Absage mit Wartedauer");
  // Freigabezeitpunkte: höchstens 10 je Fenster von 1.000 ms (geschlossenes Fenster)
  assert.ok(maxInWindow(ok.map((x) => t + x.delayMs)) <= SEC_LIMIT);
  // nach einer Pause ist das Fenster wieder frei
  t += 10_000;
  assert.deepEqual(g.take(), { ok: true, delayMs: 0 });
});

test("Gleitendes Fenster: unter Dauerlast nie mehr als 10 Freigaben je 1.000 ms, Durchsatz knapp 10/s", () => {
  let t = 0;
  const g = new SlidingWindowGate({ now: () => t });
  const releases = [];
  // 60 s lang alle 20 ms eine Anfrage (50/s), dazu alle 3 s ein Schub von 25 gleichzeitigen Anfragen
  for (; t < 60_000; t += 20) {
    const n = t % 3000 === 0 ? 25 : 1;
    for (let i = 0; i < n; i++) { const x = g.take(); if (x.ok) releases.push(t + x.delayMs); }
  }
  assert.ok(maxInWindow(releases) <= SEC_LIMIT, `max. ${maxInWindow(releases)} je Fenster`);
  assert.ok(releases.length >= 560 && releases.length <= 60 * SEC_LIMIT + SEC_LIMIT, `zugelassen: ${releases.length}`);
});

test("Durable Object SecGate antwortet mit dem Ergebnis des Fensters", async () => {
  const d = new SecGate({}, {});
  const r = await (await d.fetch(new Request("https://sec-gate/take"))).json();
  assert.deepEqual(r, { ok: true, delayMs: 0 });
});

test("Worker mit Durable Object: 30 gleichzeitige SEC-Anfragen -> höchstens 10 Abrufe je 1.000 ms, Rest 429", async () => {
  const m = mockFetch();
  try {
    const { ns, names } = doNamespace();
    const env = { SEC_UA, SEC_GATE: ns };
    const rs = await Promise.all(Array.from({ length: 30 }, () => worker.fetch(apiReq(SEC_URL), env, null)));
    const st = rs.map((r) => r.status);
    assert.equal(st.filter((s) => s === 200).length, 20);
    assert.equal(st.filter((s) => s === 429).length, 10);
    for (const r of rs.filter((r) => r.status === 429)) assert.ok(Number(r.headers.get("Retry-After")) >= 1);
    assert.equal(m.times.length, 20);
    assert.ok(maxInWindow(m.times) <= SEC_LIMIT, `max. ${maxInWindow(m.times)} Abrufe je Fenster`);
    assert.ok(names.every((n) => n === "sec"), "eine globale Instanz über idFromName(\"sec\")");
  } finally { m.restore(); }
});

test("SEC-Abrufe über dem Kontingent: 429 mit Retry-After, ohne Abruf bei der SEC", async () => {
  const m = mockFetch();
  try {
    const { ns } = doNamespace(async () => Response.json({ ok: false, retryAfterMs: 2300 }));
    const env = { SEC_UA, SEC_GATE: ns };
    const r = await worker.fetch(apiReq(SEC_URL), env, null);
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("Retry-After"), "3");
    assert.match((await r.json()).error, /10 pro Sekunde/);
    assert.equal(m.calls.length, 0);
    // andere Quellen sind nicht betroffen
    const y = await worker.fetch(apiReq(YAHOO_URL), env, null);
    assert.equal(y.status, 200);
    assert.deepEqual(m.calls, ["query1.finance.yahoo.com"]);
  } finally { m.restore(); }
});

test("SEC-Abrufe im Kontingent: Platz wird je Abruf genommen, Wartezeit eingehalten", async () => {
  const m = mockFetch();
  try {
    let taken = 0;
    const { ns } = doNamespace(async () => (taken++, Response.json({ ok: true, delayMs: 30 })));
    const t0 = Date.now();
    const r = await worker.fetch(apiReq(SEC_URL), { SEC_UA, SEC_GATE: ns }, null);
    assert.equal(r.status, 200);
    assert.ok(Date.now() - t0 >= 25);
    assert.equal(taken, 1);
    assert.deepEqual(m.calls, ["data.sec.gov"]);
  } finally { m.restore(); }
});

test("Fail-closed: fehlendes Binding, DO-Fehler oder fehlerhafte Antwort -> 503 mit Retry-After, kein SEC-Abruf", async () => {
  const m = mockFetch();
  try {
    const bad = {
      "kein Binding": undefined,
      "Binding als Text-Variable": "SecGate",
      "lokaler Begrenzer im env (nur Dev)": { take: () => ({ ok: true, delayMs: 0 }) },
      "DO wirft": doNamespace(async () => { throw new Error("DO down"); }).ns,
      "DO Status 500": doNamespace(async () => new Response("oops", { status: 500 })).ns,
      "DO kein JSON": doNamespace(async () => new Response("<html>")).ns,
      "DO ok als Text": doNamespace(async () => Response.json({ ok: "yes", delayMs: 0 })).ns,
      "DO negative Wartezeit": doNamespace(async () => Response.json({ ok: true, delayMs: -5 })).ns,
      "DO Wartezeit zu lang": doNamespace(async () => Response.json({ ok: true, delayMs: 60_000 })).ns,
      "DO Absage ohne Wartedauer": doNamespace(async () => Response.json({ ok: false })).ns,
    };
    for (const [name, gate] of Object.entries(bad)) {
      const env = { SEC_UA, ...(gate === undefined ? {} : { SEC_GATE: gate }) };
      const r = await worker.fetch(apiReq(SEC_URL, { Origin: "null" }), env, null);
      assert.equal(r.status, 503, name);
      assert.equal(r.headers.get("Retry-After"), "30", name);
      assert.equal(r.headers.get("Access-Control-Allow-Origin"), "null", name);
      const j = await r.json();
      assert.equal(j.code, "sec_gate_unavailable", name);
      assert.match(j.error, /SEC_GATE/, name);
      assert.match(j.error, /Einrichtung/, name);
    }
    assert.equal(m.calls.length, 0, "kein SEC-Abruf ohne zentrale Begrenzung");
    // andere Quellen funktionieren weiter
    assert.equal((await worker.fetch(apiReq(YAHOO_URL), { SEC_UA }, null)).status, 200);
  } finally { m.restore(); }
});

test("Dev-Weg: lokale Begrenzung nur über createDevLocalFetch bzw. den Dev-Schalter des Dev-Servers", async () => {
  assert.equal(devLocalGateRequested(["node", "dev-server.mjs"], {}), false);
  assert.equal(devLocalGateRequested(["node", "dev-server.mjs", "--dev-local-gate"], {}), true);
  assert.equal(devLocalGateRequested(["node", "dev-server.mjs"], { EZ_DEV_LOCAL_GATE: "1" }), true);
  assert.throws(() => createDevLocalFetch(null));
  const m = mockFetch();
  const get = (port, u) => new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: "/api?u=" + encodeURIComponent(u), headers: { Origin: "null" } }, (res) => {
      let body = ""; res.on("data", (c) => (body += c)); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on("error", reject);
  });
  const servers = [];
  try {
    // ohne Schalter: wie der produktive Worker ohne Binding -> 503
    const off = createDevServer({ localGate: false, env: { SEC_UA } });
    servers.push(off);
    await new Promise((r) => off.listen(0, "127.0.0.1", r));
    const a = await get(off.address().port, SEC_URL);
    assert.equal(a.status, 503);
    assert.equal(a.headers["retry-after"], "30");
    assert.equal(m.calls.length, 0);
    // mit Schalter: Begrenzung je Prozess mit demselben Fenster
    const on = createDevServer({ localGate: true, env: { SEC_UA } });
    servers.push(on);
    await new Promise((r) => on.listen(0, "127.0.0.1", r));
    const b = await get(on.address().port, SEC_URL);
    assert.equal(b.status, 200);
    assert.equal(b.headers["access-control-allow-origin"], "null");
    assert.deepEqual(m.calls, ["data.sec.gov"]);
    // direkt: createDevLocalFetch mit erschöpftem Fenster -> 429
    let t = 0;
    const g = new SlidingWindowGate({ now: () => t });
    for (let i = 0; i < 30; i++) g.take();
    const r = await createDevLocalFetch(g)(apiReq("https://data.sec.gov/x.json"), { SEC_UA }, null);
    assert.equal(r.status, 429);
  } finally {
    m.restore();
    for (const s of servers) await new Promise((r) => s.close(r));
  }
});

test("file:// (Origin: null) funktioniert weiter: CORS-Header auch bei 200, 429 und 503", async () => {
  const m = mockFetch();
  try {
    const cases = [
      [doNamespace().ns, 200],
      [doNamespace(async () => Response.json({ ok: false, retryAfterMs: 500 })).ns, 429],
      [undefined, 503],
    ];
    for (const [gate, status] of cases) {
      const env = { SEC_UA, ...(gate ? { SEC_GATE: gate } : {}) };
      const r = await worker.fetch(apiReq(SEC_URL, { Origin: "null", "Sec-Fetch-Site": "cross-site" }), env, null);
      assert.equal(r.status, status);
      assert.equal(r.headers.get("Access-Control-Allow-Origin"), "null");
      assert.match(r.headers.get("Access-Control-Expose-Headers"), /Retry-After/);
      assert.equal(r.headers.get("Vary"), "Origin");
    }
    const pre = await worker.fetch(apiReq(SEC_URL, { Origin: "null" }, "OPTIONS"), {}, null);
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("Access-Control-Allow-Origin"), "null");
  } finally { m.restore(); }
});

test("Herkunftsprüfung: fremde Websites abgewiesen, eigene Seite und lokale Datei erlaubt", async () => {
  const m = mockFetch();
  try {
    const env = { SEC_UA: "x" };
    const cases = [
      [{ Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" }, 403, null],
      [{ "Sec-Fetch-Site": "cross-site" }, 403, null], // z. B. <img src=…> auf fremder Seite
      [{ "Sec-Fetch-Site": "same-site" }, 403, null],
      [{ "Sec-Fetch-Site": "same-origin" }, 200, null],
      [{ Origin: BASE, "Sec-Fetch-Site": "same-origin" }, 200, BASE],
      [{ Origin: "null", "Sec-Fetch-Site": "cross-site" }, 200, "null"], // file:// (Variante B2)
      [{}, 200, null], // kein Browser (curl): nicht unterscheidbar, unterliegt der SEC-Begrenzung
    ];
    for (const [h, status, acao] of cases) {
      const r = await worker.fetch(apiReq(YAHOO_URL, h), env, null);
      assert.equal(r.status, status, JSON.stringify(h));
      assert.equal(r.headers.get("Access-Control-Allow-Origin"), acao, JSON.stringify(h));
      assert.equal(r.headers.get("Vary"), "Origin");
    }
    assert.equal(m.calls.length, 4, "abgewiesene Anfragen lösen keinen Abruf aus");
  } finally { m.restore(); }
});

test("ALLOWED_ORIGINS: Liste, „self“ und kein Platzhalter-Echo", () => {
  const req = (o) => new Request(`${BASE}/api?u=x`, { headers: { Origin: o } });
  const env = { ALLOWED_ORIGINS: "https://meine-seite.example/, null" };
  assert.deepEqual(checkOrigin(req("https://meine-seite.example"), env), { ok: true, origin: "https://meine-seite.example" });
  assert.deepEqual(checkOrigin(req("null"), env), { ok: true, origin: "null" });
  assert.equal(checkOrigin(req("https://andere.example"), env).ok, false);
  const self = { ALLOWED_ORIGINS: "self" };
  assert.equal(checkOrigin(req("null"), self).ok, false);
  assert.deepEqual(checkOrigin(req(BASE), self), { ok: true, origin: BASE });
});

test("Preflight und Methoden: OPTIONS nach Herkunft, nur GET, Host-Allowlist bleibt", async () => {
  const ok = await worker.fetch(apiReq(YAHOO_URL, { Origin: "null" }, "OPTIONS"), {}, null);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), "null");
  const bad = await worker.fetch(apiReq(YAHOO_URL, { Origin: "https://evil.example" }, "OPTIONS"), {}, null);
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal((await worker.fetch(apiReq(YAHOO_URL, {}, "POST"), {}, null)).status, 405);
  const host = await worker.fetch(apiReq("https://example.com/x"), {}, null);
  assert.equal(host.status, 403);
  assert.match((await host.json()).error, /Host nicht erlaubt/);
});
