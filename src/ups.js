// UPS readings. Everything lives in one KV record, written every 5 minutes on mains, every minute on battery, or as soon as
// the status changes. That keeps the feature inside the free plan, which allows 1,000 KV writes a day.

const MAX_POINTS = 600;
const MAINS_STEP_MS = 270000;
const BATTERY_STEP_MS = 55000;

// Empty, null and wrong types mean "no reading". Number(null) would be 0 and show a flat battery.
function number(v, min, max) {
  if (typeof v !== "number" && !(typeof v === "string" && v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export async function saveUps(request, env, saved, now) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response("invalid JSON", { status: 400 });
  }
  const status = typeof body?.status === "string" ? body.status.trim().slice(0, 40) : "";
  if (!status) return new Response("missing status", { status: 400 });

  const previous = saved?.last;
  const onBattery = status.split(" ").includes("OB"); // OB = on battery, as reported by NUT
  const step = onBattery ? BATTERY_STEP_MS : MAINS_STEP_MS;
  if (previous?.status === status && now - previous.t < step) return new Response("ok");

  const last = {
    t: now,
    status,
    battery: number(body.battery, 0, 100),
    battery_voltage: number(body.battery_voltage, 0, 1000),
    load: number(body.load, 0, 200),
    input_voltage: number(body.input_voltage, 0, 500),
    on_battery_since: onBattery ? (previous?.on_battery_since ?? now) : null,
  };
  const point = { t: now, status, battery: last.battery, battery_voltage: last.battery_voltage };
  const history = [...(saved?.history ?? []), point].slice(-MAX_POINTS);
  await env.STATE.put("ups", JSON.stringify({ last, history }));
  return new Response("ok");
}

export function readUps(saved, now) {
  return Response.json(
    { now, last: saved?.last ?? null, history: saved?.history ?? [] },
    { headers: { "Cache-Control": "no-store" } },
  );
}
