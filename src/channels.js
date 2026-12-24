// Where alerts go. Each channel throws when the message was not accepted.

const TIMEOUT_MS = 10000;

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

export function channels(env, savedChat) {
  const list = [];
  const chat = env.TELEGRAM_CHAT || savedChat;
  if (env.TELEGRAM_TOKEN && chat) {
    list.push(["telegram", (text) => post(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`,
      { "Content-Type": "application/json" }, JSON.stringify({ chat_id: chat, text }))]);
  }
  if (env.EMAIL_FROM && env.EMAIL_TO) list.push(["email", (text) => sendEmail(env, text)]);
  if (env.NTFY_URL) {
    const headers = env.NTFY_TOKEN ? { Authorization: `Bearer ${env.NTFY_TOKEN}` } : {};
    list.push(["ntfy", (text) => post(env.NTFY_URL, headers, text)]);
  }
  return list;
}

export async function deliver(env, text, savedChat) {
  const list = channels(env, savedChat);
  const results = await Promise.allSettled(list.map(([, send]) => send(text)));
  return results.map((r, i) => {
    const error = r.status === "rejected" ? String(r.reason?.message ?? r.reason) : null;
    if (error) console.error(`${list[i][0]} alert failed: ${error}`);
    return { channel: list[i][0], error };
  });
}

// The people and groups that wrote to the bot, so that nobody has to look up a chat number.
export async function telegramChats(env) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/getUpdates`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`Telegram answered HTTP ${r.status}`);
  const found = new Map();
  for (const update of (await r.json()).result ?? []) {
    const chat = (update.message ?? update.my_chat_member ?? update.channel_post)?.chat;
    if (chat) found.set(chat.id, { id: String(chat.id), name: chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(" ") || chat.username || String(chat.id) });
  }
  return [...found.values()];
}
