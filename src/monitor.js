// The monitor. One Durable Object keeps everything in its own SQLite database.
//
// Every problem is a row in "outages". Alerts are read from that same table: "told" says which messages were accepted by at
// least one channel (0 none, 1 the start, 2 the end). A refused message simply stays pending and is tried again later.

import { channels, deliver, telegramChats } from "./channels.js";
import { duration, settings, time } from "./settings.js";
import { onBattery, parseReading, pushReading } from "./ups.js";

const MIN = 60000;
const DAY = 1440 * MIN;
const DEFAULT_LIMIT = 15 * MIN; // the clients send a signal every 5 minutes
const FRESH = 7 * MIN; // one interval plus some slack
const TASK = 60 * MIN; // a longer limit than this means a scheduled task, not a machine
const FAILURES_TO_ALERT = 3;
const PROBES_AT_ONCE = 5; // six connections can wait at a time; a queued probe would time out without ever being sent
const MAX_BEATS = 100;
const MAX_SITES = 40; // the free plan allows 50 outside requests per run, and alerts need some
const KEEP = 90 * DAY;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS beats (name TEXT PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, limit_ms INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sites (url TEXT PRIMARY KEY, name TEXT NOT NULL, machine TEXT, max_status INTEGER NOT NULL,
    first INTEGER NOT NULL, failures INTEGER NOT NULL DEFAULT 0, failing_since INTEGER, ms INTEGER);
  CREATE TABLE IF NOT EXISTS outages (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, key TEXT NOT NULL, started INTEGER NOT NULL,
    ended INTEGER, cause TEXT, told INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS open_outages ON outages (kind, key) WHERE ended IS NULL;
  CREATE TABLE IF NOT EXISTS notes (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

const text = (body, status = 200) => new Response(body, { status });

// "30m", "24h" or "7d", plus slack: a nightly backup does not take the same time every night.
function parseEvery(value) {
  const m = /^(\d{1,4})(m|h|d)$/.exec(value);
  const ms = m ? m[1] * { m: MIN, h: 60 * MIN, d: DAY }[m[2]] : 0;
  return ms >= 5 * MIN && ms <= 60 * DAY ? ms + Math.max(10 * MIN, ms / 10) : null;
}

function parseName(path, root) {
  try {
    const name = path === root ? "Server" : decodeURIComponent(path.slice(root.length + 1)).trim();
    return name && name.length <= 60 && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
  } catch {
    return null;
  }
}

async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

export class Monitor {
  constructor(ctx, env) {
    this.sql = ctx.storage.sql;
    this.env = env;
    this.sql.exec(SCHEMA);
  }

  rows(query, ...args) {
    return this.sql.exec(query, ...args).toArray();
  }

  note(key) {
    const row = this.rows("SELECT value FROM notes WHERE key = ?", key)[0];
    return row ? JSON.parse(row.value) : null;
  }

  setNote(key, value) {
    this.sql.exec("INSERT INTO notes VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, JSON.stringify(value));
  }

  open(kind, key) {
    return this.rows("SELECT * FROM outages WHERE kind = ? AND key = ? AND ended IS NULL", kind, key)[0];
  }

  start(kind, key, started, cause = null) {
    if (!this.open(kind, key)) this.sql.exec("INSERT INTO outages (kind, key, started, cause) VALUES (?, ?, ?, ?)", kind, key, started, cause);
  }

  end(outage, ended, cause = outage.cause) {
    this.sql.exec("UPDATE outages SET ended = ?, cause = ? WHERE id = ?", ended, cause, outage.id);
  }

  // A monitor that cannot alert must complain, not stay quiet.
  problem() {
    if (channels(this.env, this.note("telegram")).length) return null;
    if (this.env.TELEGRAM_TOKEN) return "Telegram is not connected yet. Open the b.beat page to finish";
    return "no alert channel. Set up Telegram, email or ntfy";
  }

  async fetch(request) {
    const url = new URL(request.url);
    const root = "/" + url.pathname.split("/")[1];
    const now = Date.now();
    const route = `${request.method} ${root}`;

    if (["/ping", "/fail", "/ups"].includes(root)) {
      const name = parseName(url.pathname, root);
      if (!name) return text("invalid name", 400);
      if (route === "DELETE /ping") return this.forget(name);
      if (request.method !== "POST") return text("method not allowed", 405);
      if (this.problem()) return text(`b.beat is not configured: ${this.problem()}`, 503);
      if (root === "/ups") return this.receiveReading(name, await readBody(request), now);
      return this.receiveSignal(name, url.searchParams.get("every"), await readBody(request), now, root === "/fail");
    }
    if (root !== url.pathname) return text("not found", 404);
    switch (route) {
      case "POST /check": return this.check(now);
      case "GET /status": return this.status(now, !url.searchParams.has("reader"));
      case "POST /test": return this.test();
      case "POST /sites": return this.addSite(await readBody(request), now);
      case "DELETE /sites": return this.removeSite(url.searchParams.get("url"));
      case "GET /telegram": return this.findChats();
      case "POST /telegram": return this.saveChat(await readBody(request));
    }
    return text("not found", 404);
  }

  async receiveSignal(name, every, body, now, failed) {
    const limit = every ? parseEvery(every) : null;
    if (every && !limit) return text('invalid "every": use 5m to 60d, such as 30m, 24h or 7d', 400);

    const beat = this.rows("SELECT * FROM beats WHERE name = ?", name)[0];
    if (!beat && this.rows("SELECT count(*) AS n FROM beats")[0].n >= MAX_BEATS) return text(`more than ${MAX_BEATS} names`, 409);
    this.sql.exec(
      `INSERT INTO beats VALUES (?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET last = excluded.last, limit_ms = excluded.limit_ms`,
      name, now, now, limit ?? beat?.limit_ms ?? DEFAULT_LIMIT,
    );

    const outage = this.open("beat", name);
    if (failed && outage && outage.cause !== "failed") {
      this.sql.exec("UPDATE outages SET cause = 'failed', told = 0 WHERE id = ?", outage.id); // it was late, and now it failed
    } else if (failed) {
      this.start("beat", name, now, "failed");
    } else if (outage) {
      // The time since boot tells a machine that restarted from one that only lost its connection.
      const up = typeof body.uptime === "number" && body.uptime > 0 ? body.uptime * 1000 : null;
      const cause = outage.cause ?? (up === null ? null : now - up > outage.started ? "restarted" : "stayed_on");
      this.end(outage, now, cause);
    }
    await this.tell();
    return text("ok");
  }

  forget(name) {
    this.sql.exec("DELETE FROM beats WHERE name = ?", name);
    this.sql.exec("DELETE FROM outages WHERE key = ? AND kind IN ('beat', 'power')", name);
    this.sql.exec("DELETE FROM notes WHERE key = ?", `ups:${name}`);
    this.sql.exec("UPDATE sites SET machine = NULL WHERE machine = ?", name);
    return text("ok");
  }

  async receiveReading(name, body, now) {
    const reading = parseReading(body);
    if (!reading) return text("missing status", 400);
    const saved = pushReading(this.note(`ups:${name}`), reading, now);
    if (saved) this.setNote(`ups:${name}`, saved);
    const outage = this.open("power", name);
    if (onBattery(reading.status)) this.start("power", name, now);
    else if (outage) this.end(outage, now);
    await this.tell();
    return text("ok");
  }

  // Sends every pending message, one at a time. Only one run at once, or the same message would go out twice; the list is
  // read again on every turn, so whatever is added meanwhile goes too.
  tell() {
    this.telling ??= this.tellPending().finally(() => (this.telling = null));
    return this.telling;
  }

  async tellPending() {
    const tried = new Set();
    for (;;) {
      const outage = this.rows("SELECT * FROM outages WHERE told < CASE WHEN ended IS NULL THEN 1 ELSE 2 END ORDER BY id")
        .find((o) => !tried.has(`${o.id} ${o.ended} ${o.cause}`));
      if (!outage) return tried.size;
      tried.add(`${outage.id} ${outage.ended} ${outage.cause}`);
      const results = await deliver(this.env, this.message(outage), this.note("telegram"));
      if (results.some((r) => !r.error)) {
        // If the cause changed while the message was on its way, there is something new to tell.
        this.sql.exec("UPDATE outages SET told = ? WHERE id = ? AND cause IS ?", outage.ended ? 2 : 1, outage.id, outage.cause);
      }
    }
  }

  message({ kind, key, started, ended, cause }) {
    const cfg = settings(this.env);
    const { t } = cfg;
    const when = time(ended ?? started, cfg);
    const lasted = ended && duration(ended - started);
    if (kind === "site") {
      const name = this.rows("SELECT name FROM sites WHERE url = ?", key)[0]?.name ?? key;
      return ended ? t.siteUp(name, when, lasted) : t.siteDown(name, when);
    }
    const ups = this.note(`ups:${key}`)?.last;
    if (kind === "power") return ended ? t.powerBack(key, when, lasted) : t.powerOut(key, when, ups?.battery);
    if (ended) return `${t.beatUp(key, when, lasted)}${cause in t.causes ? ` ${t.causes[cause]}` : ""}`;
    const beat = this.rows("SELECT * FROM beats WHERE name = ?", key)[0];
    const last = time(beat?.last ?? started, cfg);
    if (cause === "failed") return t.beatFailed(key, last);
    if (beat?.limit_ms > TASK) return t.beatLate(key, last);
    // A machine that was on battery in its last signal most likely ran out of power.
    const drained = ups && onBattery(ups.status) && ups.t >= started - FRESH;
    return `${t.beatDown(key, last)}${drained ? ` ${t.drained(ups.battery)}` : ""}`;
  }

  // Runs every 5 minutes. Machines come first, and an error in one site must not stop the others.
  async check(now) {
    const problem = this.problem();
    if (problem) return text(`b.beat is not configured: ${problem}`, 503);
    // A silent machine was lost right after its last signal. A task is only lost once it is late.
    for (const { name, last, limit_ms } of this.rows("SELECT * FROM beats WHERE last + limit_ms < ?", now)) {
      this.start("beat", name, limit_ms > TASK ? last + limit_ms : last);
    }
    await this.tell();

    const fresh = new Map(this.rows("SELECT * FROM beats").map((b) =>
      [b.name, (b.limit_ms > DEFAULT_LIMIT || now - b.last <= FRESH) && !this.open("beat", b.name)]));
    const sites = this.rows("SELECT * FROM sites");
    let failed = 0;
    for (let i = 0; i < sites.length; i += PROBES_AT_ONCE) {
      const batch = sites.slice(i, i + PROBES_AT_ONCE).map((site) => this.checkSite(site, fresh.get(site.machine) ?? true, now));
      for (const r of await Promise.allSettled(batch)) if (r.status === "rejected") { failed++; console.error(String(r.reason)); }
    }
    await this.tell();
    this.sql.exec("DELETE FROM outages WHERE ended < ?", now - KEEP);
    const pending = this.rows("SELECT id FROM outages WHERE told < CASE WHEN ended IS NULL THEN 1 ELSE 2 END").length;
    return failed || pending ? text("check failed", 500) : text("ok");
  }

  async checkSite(site, fresh, now) {
    const save = (failures, since, ms) =>
      this.sql.exec("UPDATE sites SET failures = ?, failing_since = ?, ms = ? WHERE url = ?", failures, since, ms, site.url);
    const outage = this.open("site", site.url);
    // The machine's own silence has its own alert. Failures counted just before it must not add up with later ones.
    if (!fresh) return outage || !site.failures ? null : save(0, null, null);

    const ms = await respondsIn(site);
    if (!this.rows("SELECT url FROM sites WHERE url = ?", site.url).length) return; // removed meanwhile
    if (ms !== null) {
      if (outage) this.end(outage, now);
      return save(0, null, ms);
    }
    const since = site.failing_since ?? now;
    save(site.failures + 1, since, null);
    if (site.failures + 1 >= FAILURES_TO_ALERT) this.start("site", site.url, since);
  }

  addSite(body, now) {
    const url = typeof body.url === "string" && URL.canParse(body.url) ? new URL(body.url) : null;
    if (!url || !/^https?:$/.test(url.protocol) || url.username) return text("invalid address: use http:// or https://", 400);
    const max = body.max_status ?? 399;
    if (!Number.isInteger(max) || max < 200 || max > 599) return text("invalid max_status", 400);
    const known = this.rows("SELECT url FROM sites WHERE url = ?", url.href).length;
    if (!known && this.rows("SELECT count(*) AS n FROM sites")[0].n >= MAX_SITES) return text(`more than ${MAX_SITES} sites`, 409);
    const short = (v) => (typeof v === "string" ? v.trim().slice(0, 60) : "");
    this.sql.exec(
      `INSERT INTO sites (url, name, machine, max_status, first) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (url) DO UPDATE SET name = excluded.name, machine = excluded.machine, max_status = excluded.max_status`,
      url.href, short(body.name) || url.host, short(body.machine) || null, max, now,
    );
    return text("ok");
  }

  removeSite(url) {
    this.sql.exec("DELETE FROM sites WHERE url = ?", url ?? "");
    this.sql.exec("DELETE FROM outages WHERE kind = 'site' AND key = ?", url ?? "");
    return text("ok");
  }

  async test() {
    if (this.problem()) return text(`b.beat is not configured: ${this.problem()}`, 503);
    const results = await deliver(this.env, settings(this.env).t.test, this.note("telegram"));
    return text(results.map((r) => `${r.channel}: ${r.error ?? "accepted"}\n`).join(""), results.some((r) => r.error) ? 502 : 200);
  }

  async findChats() {
    if (!this.env.TELEGRAM_TOKEN) return text("missing secret TELEGRAM_TOKEN", 400);
    try {
      return Response.json(await telegramChats(this.env));
    } catch (e) {
      return text(String(e.message), 502);
    }
  }

  saveChat({ chat }) {
    if (!/^-?\d{1,20}$/.test(chat)) return text("invalid chat", 400);
    this.setNote("telegram", chat);
    return text("ok");
  }

  status(now, owner) {
    const ups = this.rows("SELECT key, value FROM notes WHERE key LIKE 'ups:%'")
      .map((r) => ({ name: r.key.slice(4), ...JSON.parse(r.value) }));
    return Response.json({
      now,
      problem: this.problem(),
      telegram: Boolean(this.env.TELEGRAM_TOKEN && !this.env.TELEGRAM_CHAT && !this.note("telegram")),
      chat: owner && !this.env.TELEGRAM_CHAT ? this.note("telegram") : null,
      beats: this.rows("SELECT * FROM beats ORDER BY limit_ms, name"),
      sites: this.rows("SELECT url, name, machine, first, failures, ms FROM sites ORDER BY name"),
      outages: this.rows("SELECT id, kind, key, started, ended, cause FROM outages WHERE ended IS NULL OR ended > ? ORDER BY started DESC", now - 30 * DAY),
      ups,
    }, { headers: { "Cache-Control": "no-store" } });
  }
}

// Milliseconds until the answer, or null when the site is down.
async function respondsIn({ url, max_status }) {
  const started = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "manual", headers: { "User-Agent": "b-beat/2.0" } });
    await r.body?.cancel(); // only the status matters
    return r.status >= 200 && r.status <= max_status ? Date.now() - started : null;
  } catch {
    return null;
  }
}
