// b.beat: tells you when your machine goes silent and when one of your sites goes down.
//
// The machine sends POST /ping every 5 minutes. Every 5 minutes this Worker's cron checks that the signal is recent and
// probes the addresses in PROBES. Each problem produces one alert when it starts and one when it ends.
//
// Settings live in wrangler.jsonc (vars). Tokens and alert addresses are secrets; see the README.

import { dashboard } from "./dashboard.js";
import { texts } from "./texts.js";
import { readUps, saveUps } from "./ups.js";

const FAILURES_TO_ALERT = 3;
const TIMEOUT_MS = 10000;
const SHORTEST_LIMIT_MIN = 10; // the signal comes every 5 minutes, so a lower limit would report a healthy machine
const FRESH_MS = 7 * 60000; // one ping interval plus some slack
const PROBES_AT_ONCE = 5; // a Worker can wait for 6 connections; a queued probe would time out without ever being sent

function settings(env) {
  const limit = Number(env.LIMIT_MIN);
  const lang = env.LANGUAGE === "pt" ? "pt" : "en";
  return {
    machine: env.MACHINE_NAME || "Server",
    limitMs: Math.max(limit > 0 ? limit : 15, SHORTEST_LIMIT_MIN) * 60000,
    timeZone: env.TIMEZONE || "UTC",
    lang,
    t: texts[lang],
  };
}

// A monitor that cannot alert must complain, not stay quiet.
function configError(env) {
  if (!env.TOKEN) return "missing secret TOKEN";
  if (!channels(env).length) return "no alert channel. Set up Telegram, email or ntfy";
  return null;
}

function time(ms, cfg) {
  const locale = cfg.lang === "pt" ? "pt-BR" : "en-GB";
  const format = (timeZone) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(ms));
  try {
    return format(cfg.timeZone);
  } catch {
    return `${format("UTC")} UTC`; // a mistyped TIMEZONE must not block the alert
  }
}

async function sendEmail(env, text) {
  await env.EMAIL.send({
    from: { email: env.EMAIL_FROM, name: "b.beat" },
    to: env.EMAIL_TO,
    subject: text.slice(0, 90),
    text,
  });
}

// Redirects are refused: following one can turn the message into a plain GET that answers 200 and delivers nothing.
async function post(url, headers, body) {
  const r = await fetch(url, { method: "POST", redirect: "manual", headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await r.body?.cancel();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

const sendNtfy = (env, text) =>
  post(env.NTFY_URL, env.NTFY_TOKEN ? { Authorization: `Bearer ${env.NTFY_TOKEN}` } : {}, text);

const sendTelegram = (env, text) =>
  post(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, { "Content-Type": "application/json" },
    JSON.stringify({ chat_id: env.TELEGRAM_CHAT, text }));

function channels(env) {
  const list = [];
  if (env.TELEGRAM_TOKEN && env.TELEGRAM_CHAT) list.push(["telegram", sendTelegram]);
  if (env.EMAIL_FROM && env.EMAIL_TO) list.push(["email", sendEmail]);
  if (env.NTFY_URL) list.push(["ntfy", sendNtfy]);
  return list;
}

async function deliver(env, text) {
  const list = channels(env);
  const results = await Promise.allSettled(list.map(([, send]) => send(env, text)));
  return results.map((r, i) => {
    const error = r.status === "rejected" ? String(r.reason?.message ?? r.reason) : null;
    if (error) console.error(`${list[i][0]} alert failed: ${error}`);
    return { channel: list[i][0], error };
  });
}

class StateError extends Error {}

async function save(env, key, value) {
  try {
    await env.STATE.put(key, value);
  } catch (e) {
    throw new StateError(`could not save ${key}: ${e}`);
  }
}

// True when at least one channel accepted the alert. Callers save the new state only then, so the next run tries again.
// The first write proves that KV accepts writes. Without it, an alert that cannot be recorded would repeat every run.
async function alert(env, subject, text) {
  await save(env, `pending:${subject}`, String(Date.now()));
  return (await deliver(env, text)).some((r) => !r.error);
}

// A damaged record falls back to the default. A failure of KV itself is still an error.
async function readJson(env, key, fallback) {
  const raw = await env.STATE.get(key);
  try {
    return JSON.parse(raw) ?? fallback;
  } catch {
    return fallback;
  }
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function authorized(request, ...tokens) {
  const header = request.headers.get("Authorization") || "";
  return tokens.some((token) => token && same(header, `Bearer ${token}`));
}

async function receivePing(env, cfg, now) {
  await save(env, "last", String(now));
  const outage = await readJson(env, "outage", null);
  if (outage) {
    const minutes = Math.round((now - outage.since) / 60000);
    const text = cfg.t.machineUp(cfg.machine, time(now, cfg), minutes);
    if (await alert(env, "machine", text)) await save(env, "outage", "null");
  }
  return new Response("ok");
}

async function checkMachine(env, cfg, last, now) {
  if (!last || now - last <= cfg.limitMs) return; // nothing to watch before the first signal
  if (await readJson(env, "outage", null)) return;
  if (await alert(env, "machine", cfg.t.machineDown(cfg.machine, time(last, cfg)))) {
    await save(env, "outage", JSON.stringify({ since: last }));
  }
}

async function isUp(probe) {
  try {
    const r = await fetch(probe.url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "manual",
      headers: { "User-Agent": "b-beat/1.0" },
    });
    await r.body?.cancel(); // only the status matters
    return r.status >= 200 && r.status <= (probe.max_status ?? 399);
  } catch {
    return false;
  }
}

async function checkProbe(env, cfg, probe, fresh) {
  if (!URL.canParse(probe?.url)) throw new Error(`invalid url in PROBES: ${JSON.stringify(probe)}`);
  const key = `probe:${probe.url}`;
  const name = probe.name || probe.url;
  const clear = { failures: 0, alerted: false };

  // The machine's own outage has its own alert. Failures counted just before it must not add up with later ones.
  if (probe.needs_machine && !fresh) {
    const state = await readJson(env, key, clear);
    if (state.failures && !state.alerted) await save(env, key, JSON.stringify(clear));
    return;
  }

  const up = await isUp(probe);
  const state = await readJson(env, key, clear);

  if (up) {
    if (!state.failures) return;
    if (state.alerted && !(await alert(env, key, cfg.t.probeUp(name, time(Date.now(), cfg))))) return;
    await save(env, key, JSON.stringify(clear));
    return;
  }
  if (state.alerted) return; // no KV writes while it stays down
  const failures = Math.min(state.failures + 1, FAILURES_TO_ALERT);
  const alerted = failures === FAILURES_TO_ALERT && (await alert(env, key, cfg.t.probeDown(name, time(Date.now(), cfg))));
  await save(env, key, JSON.stringify({ failures, alerted }));
}

async function upsRoute(request, env, cfg, path) {
  if (path === "/ups" && request.method === "GET") return dashboard(cfg);
  if (path === "/ups" && request.method === "POST") {
    if (!authorized(request, env.TOKEN)) return new Response("unauthorized", { status: 401 });
    return saveUps(request, env, await readJson(env, "ups", null), Date.now());
  }
  if (path === "/ups.json" && request.method === "GET") {
    if (!authorized(request, env.TOKEN, env.READ_TOKEN)) return new Response("unauthorized", { status: 401 });
    return readUps(await readJson(env, "ups", null), Date.now());
  }
  return new Response("method not allowed", { status: 405 });
}

export default {
  async fetch(request, env) {
    const cfg = settings(env);
    const path = new URL(request.url).pathname;

    if (path === "/ping" || path === "/test") {
      if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
      if (!authorized(request, env.TOKEN)) return new Response("unauthorized", { status: 401 });
      const problem = configError(env);
      if (problem) return new Response(`b.beat is not configured: ${problem}`, { status: 500 });
      if (path === "/ping") return receivePing(env, cfg, Date.now());
      const results = await deliver(env, cfg.t.test(cfg.machine));
      const report = results.map((r) => `${r.channel}: ${r.error ?? "accepted"}\n`).join("");
      return new Response(report, { status: results.some((r) => r.error) ? 502 : 200 });
    }
    if (env.UPS === true && (path === "/ups" || path === "/ups.json")) return upsRoute(request, env, cfg, path);
    if (path === "/") return new Response("ok");
    return new Response("not found", { status: 404 });
  },

  // The machine comes first and each check fails on its own: an error in one probe must not silence the others.
  async scheduled(event, env) {
    const problem = configError(env);
    if (problem) throw new Error(`b.beat is not configured: ${problem}`);

    const cfg = settings(env);
    const now = Date.now();
    const errors = [];
    let fresh = false;
    try {
      const last = Number(await env.STATE.get("last")) || 0;
      fresh = now - last <= FRESH_MS;
      await checkMachine(env, cfg, last, now);
    } catch (e) {
      errors.push(e);
    }

    const probes = Array.isArray(env.PROBES) ? env.PROBES : [];
    if (env.PROBES !== undefined && !Array.isArray(env.PROBES)) errors.push(new Error("PROBES must be a list"));
    for (let i = 0; i < probes.length; i += PROBES_AT_ONCE) {
      const batch = probes.slice(i, i + PROBES_AT_ONCE).map((probe) => checkProbe(env, cfg, probe, fresh));
      for (const r of await Promise.allSettled(batch)) if (r.status === "rejected") errors.push(r.reason);
    }

    // Without KV there is no memory of what was already sent, so the clock limits this message to one an hour.
    if (errors.some((e) => e instanceof StateError) && new Date(event.scheduledTime).getUTCMinutes() < 5) {
      await deliver(env, cfg.t.noState);
    }
    if (errors.length) {
      for (const e of errors) console.error(String(e));
      throw new Error(`${errors.length} check(s) failed`); // shows up as a failed cron run
    }
  },
};
