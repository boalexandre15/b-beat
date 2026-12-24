// UPS readings, as reported by NUT. One is kept every 5 minutes on mains, every minute on battery, or when the status changes.

const MAX_POINTS = 600;
const MAINS_STEP_MS = 270000;
const BATTERY_STEP_MS = 55000;

export const onBattery = (status) => status.split(" ").includes("OB");

// Empty, null and wrong types mean "no reading". Number(null) would be 0 and show a flat battery.
function number(v, min, max) {
  if (typeof v !== "number" && !(typeof v === "string" && v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function parseReading(body) {
  const status = typeof body.status === "string" ? body.status.trim().slice(0, 40) : "";
  return status && {
    status,
    battery: number(body.battery, 0, 100),
    battery_voltage: number(body.battery_voltage, 0, 1000),
    load: number(body.load, 0, 200),
    input_voltage: number(body.input_voltage, 0, 500),
  };
}

// The record to save, or null when it is too soon for a new point.
export function pushReading(saved, reading, now) {
  const previous = saved?.last;
  const step = onBattery(reading.status) ? BATTERY_STEP_MS : MAINS_STEP_MS;
  if (previous?.status === reading.status && now - previous.t < step) return null;
  const { status, battery, battery_voltage } = reading;
  return {
    last: { t: now, ...reading },
    history: [...(saved?.history ?? []), { t: now, status, battery, battery_voltage }].slice(-MAX_POINTS),
  };
}
