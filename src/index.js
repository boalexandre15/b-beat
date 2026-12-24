// b.beat: tells you when a machine goes silent, a task does not run or a site goes down.
//
// This file is the entrance: it checks the token and passes the request on. The monitor itself is in monitor.js, a Durable
// Object that holds all the state. The page and the clients are static files in public/, served without running this code.

import { deliver } from "./channels.js";
import { settings } from "./settings.js";

export { Monitor } from "./monitor.js";

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The address of the Worker is easy to find, so a short token could be guessed.
function tokenProblem(env) {
  if (!env.TOKEN) return "missing secret TOKEN";
  // The clients accept the same characters, so a token that works here works everywhere.
  return /^[A-Za-z0-9._~+/=-]{16,}$/.test(env.TOKEN) ? null : "TOKEN needs at least 16 characters, only letters, digits and . _ ~ + / = -";
}

const monitor = (env) => env.MONITOR.getByName("main");

export default {
  async fetch(request, env) {
    const problem = tokenProblem(env);
    if (problem) return new Response(`b.beat is not configured: ${problem}`, { status: 503 });
    const has = (token) => token && same(request.headers.get("Authorization") || "", `Bearer ${token}`);
    const owner = has(env.TOKEN);
    if (!owner && !has(env.READ_TOKEN)) return new Response("unauthorized", { status: 401 });

    const path = new URL(request.url).pathname;
    if (!owner && !(request.method === "GET" && path === "/status")) {
      return new Response("the read token can only read", { status: 403 });
    }
    if (path === "/check") return new Response("not found", { status: 404 }); // reserved for the schedule
    if (path !== "/status") return monitor(env).fetch(request);
    const { body, headers } = await monitor(env).fetch(owner ? request : "https://b-beat/status?reader");
    return new Response(body, { headers: { ...Object.fromEntries(headers), "X-Token": owner ? "owner" : "reader" } });
  },

  async scheduled(event, env) {
    const problem = tokenProblem(env);
    if (problem) throw new Error(`b.beat is not configured: ${problem}`);
    try {
      const r = await monitor(env).fetch("https://b-beat/check", { method: "POST" });
      if (r.ok) return;
      throw new Error(await r.text());
    } catch (e) {
      // Without the monitor nothing is remembered, so the clock limits this message to one an hour.
      if (e.message !== "check failed" && new Date(event.scheduledTime).getUTCMinutes() < 5) {
        await deliver(env, settings(env).t.broken);
      }
      throw e; // shows up as a failed cron run
    }
  },
};
