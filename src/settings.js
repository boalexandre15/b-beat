import { texts } from "./texts.js";

export function settings(env) {
  const lang = env.LANGUAGE === "pt" ? "pt" : "en";
  return { lang, t: texts[lang], timeZone: env.TIMEZONE || "UTC" };
}

export function time(ms, { lang, timeZone }) {
  const locale = lang === "pt" ? "pt-BR" : "en-GB";
  const format = (zone) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(new Date(ms));
  try {
    return format(timeZone);
  } catch {
    return `${format("UTC")} UTC`; // a mistyped TIMEZONE must not block the alert
  }
}

export function duration(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
