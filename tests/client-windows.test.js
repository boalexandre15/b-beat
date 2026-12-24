// Runs the real Windows client. It schedules a real task, so it only runs in CI, on a disposable machine.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { join } from "node:path";
import { test } from "node:test";

const skip = process.platform === "win32" && process.env.CI ? false : "runs on Windows in CI only";
const script = join(import.meta.dirname, "..", "public", "b-beat.ps1");

test("install, scheduled signal, status and uninstall", { skip, timeout: 180000 }, async () => {
  const calls = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => calls.push({ url: req.url, body }));
    if (req.url.startsWith("/login")) return res.writeHead(302, { Location: "/" }).end();
    res.writeHead(req.headers.authorization === "Bearer good" ? 200 : 401).end();
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const run = (command, extra) => new Promise((done) => {
    const env = { ...process.env, ...extra };
    // Inherited from PowerShell 7, this variable keeps Windows PowerShell from finding its own modules.
    for (const k of Object.keys(env)) if (k.toLowerCase() === "psmodulepath") delete env[k];
    const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, command];
    execFile("powershell.exe", args, { env }, (e, stdout, stderr) => done({ code: e?.code ?? 0, out: stdout + stderr }));
  });
  const name = "Servidor de mídia";
  const vars = { B_BEAT_NAME: name, B_BEAT_URL: `http://127.0.0.1:${server.address().port}`, B_BEAT_TOKEN: "good" };
  try {
    assert.notEqual((await run("install", { ...vars, B_BEAT_TOKEN: "bad" })).code, 0);
    assert.notEqual((await run("send", { ...vars, B_BEAT_URL: vars.B_BEAT_URL + "/login" })).code, 0);
    assert.match((await run("status")).out, /schedule: missing/);
    const before = calls.length;
    const installed = await run("install", vars);
    assert.equal(installed.code, 0, installed.out);
    for (let i = 0; i < 60 && calls.length < before + 2; i++) await new Promise((ok) => setTimeout(ok, 1000));
    assert.ok(calls.length >= before + 2, "the scheduled task sent a signal as SYSTEM");
    assert.equal(decodeURIComponent(calls.at(-1).url), `/ping/${name}`);
    assert.ok(JSON.parse(calls.at(-1).body).uptime > 0, calls.at(-1).body);
    const status = await run("status");
    assert.match(status.out, /signal: accepted/);
  } finally {
    const removed = await run("uninstall");
    server.close();
    assert.equal(removed.code, 0, removed.out);
  }
  assert.match((await run("status")).out, /schedule: missing/);
});
