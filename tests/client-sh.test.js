// Runs the real macOS/Linux client against a local server. crontab and launchctl are replaced, so nothing is scheduled here.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";

const skip = process.platform === "win32" || process.getuid() === 0 ? "needs a regular user on macOS or Linux" : false;
const mac = process.platform === "darwin";
const script = join(import.meta.dirname, "..", "clients", "b-beat.sh");
let server, url, calls, home, bin;

before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => {
      calls.push({ path: req.url, method: req.method, auth: req.headers.authorization, body });
      if (req.url.startsWith("/login")) return res.writeHead(302, { Location: "/" }).end();
      res.writeHead(req.headers.authorization === "Bearer good" ? 200 : 401).end();
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

beforeEach((t) => {
  calls = [];
  home = mkdtempSync(join(tmpdir(), "b beat "));
  bin = mkdtempSync(join(tmpdir(), "bin-"));
  t.after?.(() => [home, bin].forEach((d) => rmSync(d, { recursive: true, force: true })));
  const fake = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  fake("crontab", `if [ "$1" = -l ]; then cat "${home}/cron" 2>/dev/null; else cat > "${home}/cron.new"; mv "${home}/cron.new" "${home}/cron"; fi`);
  fake("launchctl", `echo "$@" >> "${home}/launchctl"`);
  fake("upsc", `printf 'ups.status: OL CHRG\\nbattery.charge: 98\\nbattery.voltage: 13.5\\nups.load: 20\\ninput.voltage: 127\\n'`);
});

const run = (command, extra = {}) => new Promise((done) => {
  const env = { PATH: `${bin}:${process.env.PATH}`, HOME: home, ...extra };
  execFile("sh", [script, command], { env }, (e, stdout, stderr) => done({ code: e?.code ?? 0, stdout, stderr }));
});

test("install, send, status and uninstall", { skip }, async () => {
  writeFileSync(join(home, "cron"), "0 1 * * * other-job\n");
  const vars = { B_BEAT_URL: url + "/", B_BEAT_TOKEN: "good" };
  for (let i = 0; i < 2; i++) assert.equal((await run("install", vars)).code, 0);
  assert.deepEqual(calls[0], { path: "/ping", method: "POST", auth: "Bearer good", body: "{}" });

  const dir = join(home, ".config", "b-beat");
  assert.equal(statSync(join(dir, "token")).mode & 0o777, 0o600);
  if (mac) assert.match(readFileSync(join(home, "Library/LaunchAgents/b-beat.plist"), "utf8"), /<integer>300</);
  else assert.equal(readFileSync(join(home, "cron"), "utf8").match(/# b-beat/g).length, 1, "installing twice keeps one entry");

  assert.equal((await run("send")).code, 0);
  assert.match((await run("status")).stdout, /schedule: (active|in crontab)[\s\S]*signal: accepted/);
  assert.equal((await run("uninstall")).code, 0);
  assert.equal(existsSync(dir), false);
  assert.equal(readFileSync(join(home, "cron"), "utf8"), "0 1 * * * other-job\n");
});

test("uninstall and status say so when nothing is installed", { skip }, async () => {
  for (const command of ["uninstall", "status"]) {
    const r = await run(command);
    assert.notEqual(r.code, 0);
    assert.match(r.stderr, /not installed|whole system/);
  }
});

test("a redirect to a login page is not an accepted signal", { skip }, async () => {
  assert.match((await run("send", { B_BEAT_URL: url + "/login", B_BEAT_TOKEN: "good" })).stderr, /HTTP 302/);
});

test("a refused token installs nothing", { skip }, async () => {
  const r = await run("install", { B_BEAT_URL: url, B_BEAT_TOKEN: "bad" });
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /not accepted/);
  assert.equal(existsSync(join(home, ".config")), false);
});

test("plain http and odd tokens are refused before anything is sent", { skip }, async () => {
  assert.match((await run("send", { B_BEAT_URL: "http://site.example", B_BEAT_TOKEN: "good" })).stderr, /https/);
  assert.match((await run("send", { B_BEAT_URL: url, B_BEAT_TOKEN: 'a"\nurl = "x' })).stderr, /invalid characters/);
  assert.equal(calls.length, 0);
});

test("UPS readings come from upsc", { skip }, async () => {
  assert.equal((await run("send", { B_BEAT_URL: url, B_BEAT_TOKEN: "good", B_BEAT_UPS: "ups@localhost" })).code, 0);
  assert.equal(calls[1].path, "/ups");
  assert.deepEqual(JSON.parse(calls[1].body), { status: "OL CHRG", battery: "98", battery_voltage: "13.5", load: "20", input_voltage: "127" });
});
