// Runs the real Worker and the real SQL. Only the network, the clock and Cloudflare's wrapper around SQLite are replaced.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, mock, test } from "node:test";
import worker, { Monitor } from "../src/index.js";

const SITE = "https://site.example/";
const HOME = "https://home.example/";
const NTFY = "https://ntfy.example/topic";
const MIN = 60000;
let mails, notes, web, env, db, monitor;

function storage() {
  db = new DatabaseSync(":memory:");
  return { sql: { exec(query, ...args) {
    if (!args.length && query.includes("CREATE")) return db.exec(query);
    const rows = db.prepare(query).all(...args).map((r) => ({ ...r }));
    return { toArray: () => rows };
  } } };
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1, 12, 0) });
  mock.method(console, "error", () => {});
  mails = []; notes = []; web = {};
  env = {
    TOKEN: "secret-secret-secret", READ_TOKEN: "reader", EMAIL_FROM: "a@x.example", EMAIL_TO: "b@x.example",
    EMAIL: { send: async (m) => { if (web.email === "down") throw new Error("email"); mails.push(m.text); } },
    MONITOR: { getByName: () => ({ fetch: (r, init) => monitor.fetch(r instanceof Request ? r : new Request(r, init)) }) },
  };
  monitor = new Monitor({ storage: storage() }, env);
  globalThis.fetch = async (url, init) => {
    const answer = web[url] ?? 200;
    if (answer === "down") throw new Error("connection refused");
    if (init?.method === "POST") notes.push({ url, ...init });
    return typeof answer === "object" ? Response.json(answer) : new Response("", { status: answer });
  };
});

const wait = (min) => mock.timers.tick(min * MIN);
const call = (method, path, body, token = "secret-secret-secret") => worker.fetch(new Request("https://b-beat.example" + path, {
  method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body && JSON.stringify(body),
}), env);
const ping = (name = "Box", body = {}, query = "") => call("POST", `/ping/${name}${query}`, body);
const cron = () => worker.scheduled({ scheduledTime: Date.now() }, env);
const status = async () => (await call("GET", "/status")).json();
async function run(min) { for (let i = 0; i < min; i += 5) { wait(5); await cron(); } }

test("one alert when a machine goes silent and one when it is back", async () => {
  await ping();
  await run(15);
  assert.equal(mails.length, 0);
  await run(60);
  assert.equal(mails.length, 1);
  assert.match(mails[0], /Box has sent no signal since 01\/01\/2026, 12:00/);
  await ping();
  await ping();
  assert.equal(mails.length, 2);
  assert.match(mails[1], /Box is back .* after 1 h 15 min\.$/);
});

test("machines are independent, and names may have spaces and accents", async () => {
  await ping("Box"); await ping(encodeURIComponent("Servidor de mídia"));
  for (let i = 0; i < 6; i++) { wait(5); await ping("Box"); await cron(); }
  assert.equal(mails.length, 1);
  assert.match(mails[0], /Servidor de mídia/);
  assert.equal((await call("POST", "/ping/%E0%A4%A")).status, 400);
  assert.equal((await call("POST", "/ping/" + "x".repeat(61))).status, 400);
});

test("the time since boot explains the outage", async () => {
  for (const [uptime, expected] of [[600, /restarted in the meantime/], [90000, /did not restart/], ["600", /after 30 min\.$/]]) {
    await ping();
    await run(30);
    await ping("Box", { uptime });
    assert.match(mails.pop(), expected);
  }
});

test("a task has its own interval, with slack, and keeps it", async () => {
  await ping("backup", {}, "?every=1d");
  await run(26 * 60);
  assert.equal(mails.length, 0);
  await run(60);
  assert.match(mails[0], /backup did not run on time. Its last signal was at 01\/01\/2026, 12:00/);
  await ping("backup");
  assert.match(mails[1], /after 36 min/, "only the delay counts, not the whole day");
  await run(26 * 60);
  assert.equal(mails.length, 2);
  for (const every of ["1m", "61d", "x", "0h"]) assert.equal((await ping("backup", {}, `?every=${every}`)).status, 400, every);
});

test("a task can report that it failed", async () => {
  await call("POST", "/fail/backup?every=1d");
  await call("POST", "/fail/backup");
  assert.equal(mails.length, 1);
  assert.match(mails[0], /backup reported a failure/);
  await ping("backup");
  assert.match(mails[1], /backup is back/);
});

test("a late task that then fails says so", async () => {
  await ping("backup", {}, "?every=1d");
  await run(27 * 60);
  await call("POST", "/fail/backup");
  await call("POST", "/fail/backup");
  assert.equal(mails.length, 2);
  assert.match(mails[1], /backup reported a failure \(02\/01\/2026, 15:00\)/);
});

test("a task that fails while the late alert is on its way still gets both messages", async () => {
  await ping("backup", {}, "?every=1d");
  wait(27 * 60);
  const send = env.EMAIL.send;
  let failing;
  env.EMAIL.send = async (m) => { failing ??= call("POST", "/fail/backup"); await new Promise((ok) => setTimeout(ok, 20)); return send(m); };
  await cron();
  await failing;
  assert.equal(mails.length, 2);
  assert.match(mails[1], /reported a failure/);
});

test("a site linked to something that signals rarely is still checked", async () => {
  await ping("backup", {}, "?every=1d");
  await call("POST", "/sites", { url: SITE, machine: "backup" });
  web[SITE] = "down";
  await run(60);
  assert.equal(mails.length, 1);
});

test("a forgotten machine alerts no more", async () => {
  await ping();
  await call("DELETE", "/ping/Box");
  await run(60);
  assert.equal(mails.length, 0);
  assert.deepEqual((await status()).beats, []);
});

test("a refused alert is sent again until one channel accepts it", async () => {
  await ping();
  wait(20);
  web.email = "down";
  await assert.rejects(cron(), /check failed/);
  delete web.email;
  await cron();
  await cron();
  assert.equal(mails.length, 1);
});

test("an outage that ended before anyone could be told gives one message", async () => {
  await ping();
  wait(20);
  web.email = "down";
  await assert.rejects(cron());
  await ping();
  delete web.email;
  await cron();
  assert.equal(mails.length, 1);
  assert.match(mails[0], /is back .* after 20 min/);
});

test("a signal that arrives while the alert is on its way does not repeat it", async () => {
  await ping();
  wait(20);
  const send = env.EMAIL.send;
  env.EMAIL.send = async (m) => { await new Promise((ok) => setImmediate(ok)); return send(m); };
  await Promise.all([cron(), ping(), ping()]);
  await cron();
  assert.deepEqual(mails.map((m) => m[0] + m[1]), [..."🔴"].map((c) => c).concat("✅ "));
});

test("sites: three failures in a row, then back", async () => {
  await call("POST", "/sites", { url: SITE, name: "Site" });
  web[SITE] = 500;
  await run(10);
  web[SITE] = 200;
  await run(5);
  web[SITE] = "down";
  await run(10);
  assert.equal(mails.length, 0);
  await run(30);
  assert.equal(mails.length, 1);
  assert.match(mails[0], /Site is down since 01\/01\/2026, 12:20/);
  web[SITE] = 302;
  await run(5);
  assert.match(mails[1], /Site is back/);
  await call("DELETE", `/sites?url=${encodeURIComponent(SITE)}`);
  assert.deepEqual((await status()).sites, []);
});

test("sites: max_status and bad input", async () => {
  await call("POST", "/sites", { url: SITE, max_status: 499 });
  web[SITE] = 401;
  await run(20);
  assert.equal(mails.length, 0);
  for (const body of [{}, { url: "x" }, { url: "file:///etc/passwd" }, { url: "https://u:p@x.example/" }, { url: SITE, max_status: 999 }]) {
    assert.equal((await call("POST", "/sites", body)).status, 400);
  }
});

test("a site that lives on a machine says nothing when the machine is what died", async () => {
  for (const phase of [1, 2, 3, 4]) {
    await ping();
    await call("POST", "/sites", { url: HOME, name: "Home", machine: "Box" });
    wait(phase);
    web[HOME] = "down";
    for (let i = 0; i < 12; i++) { await cron(); wait(5); }
    assert.equal(mails.length, 1, `died ${phase} min after a signal`);
    await ping();
    await cron();
    assert.equal(mails.length, 2, "one failure while it starts again is not three in a row");
    web[HOME] = 200;
    await cron();
    mails = [];
  }
});

test("sites are checked at most five at a time, and an error in one does not stop the others", async () => {
  let open = 0, most = 0, total = 0;
  for (let i = 0; i < 12; i++) await call("POST", "/sites", { url: `${SITE}${i}` });
  globalThis.fetch = async () => {
    total++; most = Math.max(most, ++open);
    await new Promise((ok) => setImmediate(ok));
    open--;
    return new Response();
  };
  await cron();
  assert.deepEqual([most, total], [5, 12]);
});

test("power: battery and mains, and a machine that ran out of battery", async () => {
  const reading = (s, battery) => call("POST", "/ups/Box", { status: s, battery });
  await ping(); await reading("OL", 100);
  assert.equal(mails.length, 0);
  wait(5); await ping(); await reading("OB DISCHRG", "62");
  assert.match(mails[0], /Box is running on battery since .* with 62% left/);
  await run(20);
  assert.match(mails[1], /no signal since .* on battery \(62%\) in the last signal, so this looks like a power cut/);
  await ping("Box", { uptime: 60 }); await reading("OL CHRG", 5);
  assert.match(mails[2], /restarted/);
  assert.match(mails[3], /back on mains power .* after 20 min/);
  assert.equal((await call("POST", "/ups/Box", null)).status, 400);
  await reading("OL", null);
  assert.equal((await status()).ups[0].last.battery, null, "no reading is not a flat battery");
});

test("tokens: each one opens only what it should", async () => {
  assert.equal((await call("GET", "/status", null, null)).status, 401);
  assert.equal((await call("POST", "/ping", null, "wrong!")).status, 401);
  assert.equal((await call("GET", "/status", null, "reader")).status, 200);
  for (const [m, p] of [["POST", "/ping"], ["DELETE", "/ping/Box"], ["POST", "/sites"], ["POST", "/test"], ["GET", "/telegram"]]) {
    assert.equal((await call(m, p, null, "reader")).status, 403, p);
  }
  assert.equal((await call("POST", "/check")).status, 404);
  delete env.READ_TOKEN;
  assert.equal((await call("GET", "/status", null, "undefined")).status, 401);
  assert.equal((await call("GET", "/status")).headers.get("X-Token"), "owner");
  for (const bad of ["short", "a password with spaces!"]) {
    env.TOKEN = bad;
    assert.equal((await call("GET", "/status", null, bad)).status, 503);
  }
  delete env.TOKEN;
  assert.equal((await call("GET", "/status", null, "undefined")).status, 503);
  await assert.rejects(cron(), /missing secret TOKEN/);
});

test("without an alert channel nothing pretends to work", async () => {
  delete env.EMAIL_FROM;
  assert.equal((await ping()).status, 503);
  await assert.rejects(cron(), /no alert channel/);
  assert.match((await status()).problem, /no alert channel/);
});

test("Telegram connects from the page, without looking up a number", async () => {
  delete env.EMAIL_FROM;
  env.TELEGRAM_TOKEN = "1:x";
  assert.equal((await status()).telegram, true);
  web["https://api.telegram.org/bot1:x/getUpdates"] = { result: [{ message: { chat: { id: 42, first_name: "Ana" } } }, { message: { chat: { id: 42, first_name: "Ana" } } }, {}] };
  assert.deepEqual(await (await call("GET", "/telegram")).json(), [{ id: "42", name: "Ana" }]);
  assert.equal((await call("POST", "/telegram", { chat: "x" })).status, 400);
  await call("POST", "/telegram", { chat: "42" });
  assert.equal((await status()).telegram, false);
  assert.equal((await status()).chat, "42");
  assert.equal((await (await call("GET", "/status", null, "reader")).json()).chat, null);
  assert.equal(await (await call("POST", "/test")).text(), "telegram: accepted\n");
  assert.equal(JSON.parse(notes[0].body).chat_id, "42");
  assert.equal(notes[0].redirect, "manual", "a redirect would turn the message into a GET that delivers nothing");
});

test("/test reports each channel", async () => {
  env.NTFY_URL = NTFY;
  web[NTFY] = 429;
  const r = await call("POST", "/test");
  assert.equal(r.status, 502);
  assert.equal(await r.text(), "email: accepted\nntfy: HTTP 429\n");
});

test("when the monitor cannot run, one message an hour says so", async () => {
  env.MONITOR = { getByName: () => ({ fetch: async () => { throw new Error("limit"); } }) };
  for (let i = 0; i < 12; i++) { await assert.rejects(cron(), /limit/); wait(5); }
  assert.equal(mails.length, 1);
  assert.match(mails[0], /cannot run its checks/);
  Object.assign(env, { TELEGRAM_TOKEN: "1:x", TELEGRAM_CHAT: "42", EMAIL_FROM: "" });
  await assert.rejects(cron());
  assert.match(notes[0].body, /cannot run its checks/);
});

test("Portuguese, time zone, and a mistyped time zone", async () => {
  Object.assign(env, { LANGUAGE: "pt", TIMEZONE: "America/Sao_Paulo" });
  await ping(); await run(20);
  assert.match(mails[0], /Box está sem dar sinal desde 01\/01\/2026, 09:00/);
  env.TIMEZONE = "Sao_Paulo";
  await ping();
  assert.match(mails[1], /UTC/);
});

test("history older than 90 days is erased", async () => {
  await ping(); await run(20); await ping();
  wait(91 * 1440); await ping(); await cron();
  assert.equal(db.prepare("SELECT count(*) AS n FROM outages").get().n, 0);
});
