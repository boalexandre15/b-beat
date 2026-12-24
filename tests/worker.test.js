import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../src/index.js";

const MIN = 60000;
const SITE = "https://site.example/";
const HOME = "https://home.example/";
const NTFY = "https://ntfy.example/topic";
let kv, writes, mails, notes, web, env, minute;

beforeEach(() => {
  [kv, writes, mails, notes, web] = [new Map(), [], [], [], {}];
  minute = 30;
  env = {
    TOKEN: "secret", EMAIL_FROM: "a@site.example", EMAIL_TO: "b@site.example", MACHINE_NAME: "Box",
    STATE: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { writes.push(k); kv.set(k, v); } },
    EMAIL: { send: async (m) => void mails.push(m) },
  };
  globalThis.fetch = async (url, init) => {
    if (web[url] === "down") throw new Error("no answer");
    if (url === NTFY || url.startsWith("https://api.telegram.org/")) notes.push({ url, ...init });
    return new Response(null, { status: web[url] ?? 200 });
  };
  console.error = () => {};
});

const cron = async (n = 1) => { for (let i = 0; i < n; i++) await worker.scheduled({ scheduledTime: Date.UTC(2026, 0, 1, 12, minute) }, env); };
const call = (path, { method = "GET", token, body } = {}) =>
  worker.fetch(new Request("https://b.example" + path, { method, body, headers: token ? { Authorization: `Bearer ${token}` } : {} }), env);
const ping = () => call("/ping", { method: "POST", token: "secret" });
const silentFor = (min) => kv.set("last", String(Date.now() - min * MIN));

test("machine: one alert when it goes silent, one when it returns", async () => {
  silentFor(20);
  await cron(3);
  assert.equal(mails.length, 1);
  assert.match(mails[0].text, /Box has sent no signal/);
  assert.equal(mails[0].to, "b@site.example");
  await ping();
  await ping();
  assert.equal(mails.length, 2);
  assert.match(mails[1].text, /is back .* about 20 min/);
});

test("machine: no alert before the first signal or within the limit", async () => {
  await cron();
  silentFor(14);
  await cron();
  assert.equal(mails.length, 0);
  env.LIMIT_MIN = 10;
  await cron();
  assert.equal(mails.length, 1);
});

test("an alert that fails to send is tried again on the next run", async () => {
  silentFor(20);
  const send = env.EMAIL.send;
  env.EMAIL.send = async () => { throw new Error("refused"); };
  await cron();
  env.EMAIL.send = send;
  await cron(2);
  assert.equal(mails.length, 1);
});

test("ntfy works without email, and either channel is enough", async () => {
  env.NTFY_URL = NTFY;
  env.NTFY_TOKEN = "nt";
  silentFor(20);
  env.EMAIL.send = async () => { throw new Error("refused"); };
  await cron(2);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].headers.Authorization, "Bearer nt");
  delete env.EMAIL_FROM;
  await ping();
  assert.equal(notes.length, 2);
});

test("a refused ntfy message counts as not sent", async () => {
  delete env.EMAIL_FROM;
  env.NTFY_URL = NTFY;
  web[NTFY] = 403;
  silentFor(20);
  await cron(2);
  assert.equal(notes.length, 2);
  assert.equal(kv.has("outage"), false);
});

test("missing configuration fails loudly", async () => {
  delete env.EMAIL_TO;
  await assert.rejects(cron(), /not configured/);
  assert.equal((await ping()).status, 500);
});

for (const failure of [404, 503, "down"])
  test(`probe with ${failure}: alert on the third failure and on return`, async () => {
    env.PROBES = [{ name: "Site", url: SITE }];
    web[SITE] = failure;
    await cron(2);
    assert.equal(mails.length, 0);
    await cron(3);
    assert.equal(mails.length, 1);
    assert.match(mails[0].text, /Site is down/);
    assert.equal(writes.length, 4, "no KV writes while it stays down");
    web[SITE] = 200;
    await cron(2);
    assert.equal(mails.length, 2);
  });

test("probe: failures that are not in a row never alert", async () => {
  env.PROBES = [{ url: SITE }];
  for (const status of [500, 500, 200, 500, 500]) { web[SITE] = status; await cron(); }
  assert.equal(mails.length, 0);
});

test("probe: redirects are up, max_status and needs_machine are respected", async () => {
  env.PROBES = [{ url: SITE }, { name: "Home", url: HOME, needs_machine: true, max_status: 499 }];
  web[SITE] = 302;
  web[HOME] = 502;
  await cron(4);
  assert.equal(mails.length, 0, "Home is skipped while the machine is silent");
  kv.set("last", String(Date.now()));
  web[HOME] = 401;
  await cron(4);
  assert.equal(mails.length, 0);
  web[HOME] = 502;
  await cron(3);
  assert.match(mails[0].text, /Home is down/);
});

test("a KV failure or a bad probe does not silence the other checks", async () => {
  env.PROBES = [{ url: SITE }, { url: "not a url" }, null, { url: HOME }];
  web[HOME] = 500;
  const get = env.STATE.get;
  env.STATE.get = async (k) => { if (k === `probe:${SITE}`) throw new Error("KV"); return get(k); };
  silentFor(20);
  for (let i = 0; i < 3; i++) await assert.rejects(cron(), /3 check\(s\) failed/);
  assert.equal(mails.length, 2);
});

test("a damaged record does not silence the alert", async () => {
  kv.set("outage", "{broken");
  silentFor(20);
  await cron();
  assert.equal(mails.length, 1);
});

test("a wrong TIMEZONE does not block the alert, and Portuguese works", async () => {
  Object.assign(env, { TIMEZONE: "Mars/Base", LANGUAGE: "pt" });
  silentFor(20);
  await cron();
  assert.match(mails[0].text, /sem sinal desde .* UTC/);
});

test("access: tokens, methods and unknown paths", async () => {
  assert.equal((await call("/ping", { method: "POST" })).status, 401);
  assert.equal((await call("/ping", { method: "POST", token: "wrong!" })).status, 401);
  assert.equal((await call("/ping")).status, 405);
  assert.equal((await call("/other")).status, 404);
  assert.equal((await call("/ups")).status, 404, "UPS is off by default");
  delete env.TOKEN;
  assert.equal((await call("/ping", { method: "POST", token: "undefined" })).status, 401);
});

test("UPS: reading, read token and empty values", async () => {
  Object.assign(env, { UPS: true, READ_TOKEN: "read" });
  const post = (body, token = "secret") => call("/ups", { method: "POST", token, body });
  assert.equal((await post("{}", "read")).status, 401, "the read token cannot write");
  for (const bad of ["null", "[]", "{}", "x"]) assert.equal((await post(bad)).status, 400);
  assert.equal((await post(JSON.stringify({ status: "OL", battery: null, battery_voltage: "", load: "12.5" }))).status, 200);
  assert.equal((await call("/ups.json")).status, 401);
  const { last, history } = await (await call("/ups.json", { token: "read" })).json();
  assert.deepEqual([last.battery, last.battery_voltage, last.load, last.on_battery_since], [null, null, 12.5, null]);
  assert.equal(history.length, 1);
});

test("UPS: repeated readings do not spend KV writes, a status change does", async () => {
  env.UPS = true;
  const post = (status) => call("/ups", { method: "POST", token: "secret", body: JSON.stringify({ status }) });
  await post("OL"); await post("OL"); await post("OB DISCHRG");
  assert.equal(writes.length, 2);
  assert.ok(JSON.parse(kv.get("ups")).last.on_battery_since);
});

test("dashboard: it has a policy and does not show the machine name before sign-in", async () => {
  Object.assign(env, { UPS: true, MACHINE_NAME: "Family home" });
  const r = await call("/ups");
  assert.match(r.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.doesNotMatch(await r.text(), /Family home/);
});

test("needs_machine: nothing about the service when the machine is what died", async () => {
  env.PROBES = [{ name: "Home", url: HOME, needs_machine: true }];
  web[HOME] = "down";
  for (const age of [3, 6.5, 13, 18, 200]) { silentFor(age); await cron(); }
  assert.deepEqual(mails.map((m) => /Box has sent no signal/.test(m.text)), [true]);
  await ping();
  await cron();
  assert.equal(mails.length, 2, "one failure while it starts again is not three in a row");
});

test("probes run at most five at a time", async () => {
  let open = 0, most = 0;
  env.PROBES = Array.from({ length: 12 }, (_, i) => ({ url: `${SITE}${i}` }));
  globalThis.fetch = async () => {
    most = Math.max(most, ++open);
    await new Promise((ok) => setTimeout(ok, 5));
    open--;
    return new Response();
  };
  await cron();
  assert.equal(most, 5);
});

test("when KV refuses writes, one message an hour replaces the false alerts", async () => {
  env.PROBES = [{ url: SITE }];
  web[SITE] = 500;
  silentFor(20);
  env.STATE.put = async () => { throw new Error("limit"); };
  for (minute = 0; minute < 60; minute += 5) await assert.rejects(cron());
  assert.equal(mails.length, 1);
  assert.match(mails[0].text, /cannot save its state/);
});

test("LIMIT_MIN below 10 is raised to 10", async () => {
  env.LIMIT_MIN = 3;
  silentFor(9);
  await cron();
  assert.equal(mails.length, 0);
});

test("Telegram works alone, and redirects are never followed", async () => {
  delete env.EMAIL_FROM;
  Object.assign(env, { TELEGRAM_TOKEN: "1:x", TELEGRAM_CHAT: "42" });
  silentFor(20);
  await cron();
  assert.equal(notes[0].url, "https://api.telegram.org/bot1:x/sendMessage");
  assert.equal(notes[0].redirect, "manual");
  assert.equal(JSON.parse(notes[0].body).chat_id, "42");
});

test("/test reports each channel and needs the token", async () => {
  assert.equal((await call("/test", { method: "POST" })).status, 401);
  env.NTFY_URL = NTFY;
  web[NTFY] = 429;
  const r = await call("/test", { method: "POST", token: "secret" });
  assert.equal(r.status, 502);
  assert.equal(await r.text(), "email: accepted\nntfy: HTTP 429\n");
  assert.equal(mails.length, 1);
});
