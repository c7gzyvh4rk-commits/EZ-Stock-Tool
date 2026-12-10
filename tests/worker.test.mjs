// Tests des Cloudflare-Workers (worker.js): globale SEC-Begrenzung und Herkunftsprüfung.
// Ausführen: npm test. Kein Netzwerk: fetch wird ersetzt, caches gibt es unter Node nicht.

import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { RateGate, SecGate, checkOrigin, SEC_RATE, SEC_BURST } from "../worker.js";

const BASE = "https://ez.example.workers.dev";
const SEC_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json";
const YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/AAPL";
const apiReq = (u, headers = {}, method = "GET") => new Request(`${BASE}/api?u=${encodeURIComponent(u)}`, { method, headers });

// fetch-Attrappe: zählt Abrufe je Host
function mockFetch() {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(new URL(url).hostname);
    return new Response('{"ok":1}', { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { calls, restore: () => (globalThis.fetch = orig) };
}

test("RateGate: Spitze bis 10 sofort, danach kurze Wartezeit, dann Absage mit Wartedauer", () => {
  let t = 1_000_000;
  const g = new RateGate({ now: () => t });
  const first = Array.from({ length: SEC_BURST }, () => g.take());
  assert.ok(first.every((x) => x.ok && x.delayMs === 0), "Spitze ohne Wartezeit");
  const next = g.take();
  assert.ok(next.ok && next.delayMs === 1000 / SEC_RATE, "11. Anfrage wartet ein Intervall (200 ms)");
  // weitere Anfragen im selben Moment: Wartezeit wächst um je 200 ms bis zur Obergrenze von 1,5 s
  let last;
  for (let i = 0; i < 20; i++) { last = g.take(); if (!last.ok) break; assert.ok(last.delayMs <= 1500); }
  assert.ok(!last.ok && last.retryAfterMs > 0, "danach Absage");
  // nach einer Pause ist der Eimer wieder voll
  t += 10_000;
  assert.deepEqual(g.take(), { ok: true, delayMs: 0 });
});

test("RateGate: Dauerlast wird auf 5 Anfragen pro Sekunde begrenzt", () => {
  let t = 0;
  const g = new RateGate({ now: () => t });
  let granted = 0;
  // 60 s lang alle 50 ms eine Anfrage (20/s), Wartezeiten werden eingehalten
  for (; t < 60_000; t += 50) if (g.take().ok) granted++;
  assert.ok(granted <= 60 * SEC_RATE + SEC_BURST + 8, `zugelassen: ${granted}`);
  assert.ok(granted >= 60 * SEC_RATE, `zugelassen: ${granted}`);
});

test("Durable Object SecGate antwortet mit dem Ergebnis des Limiters", async () => {
  const d = new SecGate({}, {});
  const r = await (await d.fetch(new Request("https://sec-gate/take"))).json();
  assert.equal(r.ok, true);
  assert.equal(r.delayMs, 0);
});

test("SEC-Abrufe über dem Kontingent: 429 mit Retry-After, ohne Abruf bei der SEC", async () => {
  const m = mockFetch();
  try {
    const env = { SEC_UA: "EZ-Stock-Tool test@example.com", SEC_GATE: { take: () => ({ ok: false, retryAfterMs: 2300 }) } };
    const r = await worker.fetch(apiReq(SEC_URL), env, null);
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("Retry-After"), "3");
    assert.match((await r.json()).error, /SEC-Abrufe/);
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
    const env = { SEC_UA: "EZ-Stock-Tool test@example.com", SEC_GATE: { take: () => (taken++, { ok: true, delayMs: 30 }) } };
    const t0 = Date.now();
    const r = await worker.fetch(apiReq(SEC_URL), env, null);
    assert.equal(r.status, 200);
    assert.ok(Date.now() - t0 >= 25);
    assert.equal(taken, 1);
    assert.deepEqual(m.calls, ["data.sec.gov"]);
  } finally { m.restore(); }
});

test("Durable-Object-Binding wird über idFromName(\"sec\") angesprochen (eine globale Instanz)", async () => {
  const m = mockFetch();
  try {
    const names = [];
    const gate = new SecGate({}, {});
    const ns = { idFromName: (n) => (names.push(n), n), get: () => ({ fetch: (u) => gate.fetch(new Request(u)) }) };
    const env = { SEC_UA: "EZ-Stock-Tool test@example.com", SEC_GATE: ns };
    for (let i = 0; i < 3; i++) assert.equal((await worker.fetch(apiReq(SEC_URL), env, null)).status, 200);
    assert.deepEqual(names, ["sec", "sec", "sec"]);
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
