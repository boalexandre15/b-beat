// The b.beat page. It reads /status every 30 seconds and draws everything from that answer.

const pt = navigator.language.toLowerCase().startsWith("pt");
const lang = pt ? "pt-BR" : "en-GB";
const T = pt ? {
  signInTitle: "Entre com o token", token: "Token", signIn: "Entrar", tokenHelp: "É o TOKEN que você criou ao instalar. Ele fica guardado só neste navegador.",
  refused: "Token recusado.", offline: "Sem resposta do Worker. Tentando de novo.", signOut: "Sair",
  allUp: "Tudo batendo", nothing: "Nenhum batimento ainda", nothingDetail: "Adicione a primeira máquina abaixo.",
  silent: (n) => `${n} em silêncio`, failed: (n) => `${n} falhou`, siteDown: (n) => `${n} fora do ar`, battery: (n) => `${n} na bateria`,
  many: (n) => `${n} problemas agora`, since: (w) => `Desde ${w}`, counts: (b, s) => [b && `${b} ${b > 1 ? "máquinas e tarefas" : "máquina ou tarefa"}`, s && `${s} ${s > 1 ? "sites" : "site"}`].filter(Boolean).join(", "),
  machines: "Máquinas e tarefas", sites: "Sites", last: (w) => `último sinal ${w}`, noSince: (w) => `sem sinal desde ${w}`, failedAt: (w) => `falhou ${w}`, downSince: (w) => `fora do ar desde ${w}`,
  answered: (ms) => `respondeu em ${ms} ms`, waiting: "ainda não conferido", skipped: "aguardando a máquina", failing: (n) => `${n} falha${n > 1 ? "s" : ""} seguida${n > 1 ? "s" : ""}`,
  uptime: (p) => `${p} no ar em 30 dias`, remove: "Remover", sureRemove: "Remover mesmo?",
  power: "Energia", onBattery: "na bateria", onMains: "na tomada", noReading: (w) => `sem leitura desde ${w}`, charge: "bateria", load: "carga", input: "entrada",
  history: "O que aconteceu", quiet: "Nenhuma queda nos últimos 30 dias.", lasted: (d) => `durou ${d}`, ongoing: "ainda acontecendo",
  kinds: { beat: "sem sinal", failed: "falhou", power: "na bateria", site: "fora do ar" }, causes: { restarted: "a máquina reiniciou", stayed_on: "sem reinício: conexão ou máquina dormindo" },
  add: "Adicionar máquina ou tarefa", name: "Nome", machineTab: { sh: "Mac ou Linux", ps: "Windows", task: "Tarefa agendada" }, every: "Roda a cada", everyOptions: { "1h": "hora", "1d": "dia", "7d": "semana", "30d": "mês" },
  shHelp: "Rode na máquina, em um terminal. O instalador pede o token e testa antes de agendar.", psHelp: "Rode na máquina, no PowerShell aberto como administrador. O instalador pede o token e testa antes de agendar.",
  taskHelp: "Ponha no fim do script, depois que tudo deu certo, trocando TOKEN pelo seu token. Se o sinal não vier no prazo, você recebe um aviso.", copy: "Copiar", copied: "Copiado",
  addSite: "Adicionar site", url: "Endereço", onMachine: "Fica em qual máquina?", noMachine: "Nenhuma destas", onMachineHelp: "Se a máquina cair, o site não gera um segundo aviso.", save: "Salvar",
  telegram: "Conecte o Telegram", telegramHelp: "Mande qualquer mensagem para o seu bot no Telegram e clique em Procurar.", search: "Procurar", noChats: "Nenhuma mensagem encontrada. Escreva para o bot e procure de novo.", use: (n) => `Avisar ${n}`, connected: "Conectado. Mandei uma mensagem de teste.",
  problem: "Falta um canal de aviso", problemHelp: "Sem ele o b.beat não aceita sinais. Crie o segredo TELEGRAM_TOKEN no painel da Cloudflare, ou configure e-mail ou ntfy como explica o README.", test: "Enviar aviso de teste",
  backup: (chat) => `Para ser avisado até se o próprio b.beat falhar, crie na Cloudflare o segredo TELEGRAM_CHAT com o valor ${chat}.`,
} : {
  signInTitle: "Sign in with your token", token: "Token", signIn: "Sign in", tokenHelp: "It is the TOKEN you created when installing. It stays in this browser only.",
  refused: "Token refused.", offline: "No answer from the Worker. Trying again.", signOut: "Sign out",
  allUp: "Everything is beating", nothing: "No heartbeat yet", nothingDetail: "Add your first machine below.",
  silent: (n) => `${n} is silent`, failed: (n) => `${n} failed`, siteDown: (n) => `${n} is down`, battery: (n) => `${n} is on battery`,
  many: (n) => `${n} problems right now`, since: (w) => `Since ${w}`, counts: (b, s) => [b && `${b} ${b > 1 ? "machines and tasks" : "machine or task"}`, s && `${s} ${s > 1 ? "sites" : "site"}`].filter(Boolean).join(", "),
  machines: "Machines and tasks", sites: "Sites", last: (w) => `last signal ${w}`, noSince: (w) => `no signal since ${w}`, failedAt: (w) => `failed ${w}`, downSince: (w) => `down since ${w}`,
  answered: (ms) => `answered in ${ms} ms`, waiting: "not checked yet", skipped: "waiting for the machine", failing: (n) => `${n} failure${n > 1 ? "s" : ""} in a row`,
  uptime: (p) => `${p} up in 30 days`, remove: "Remove", sureRemove: "Really remove?",
  power: "Power", onBattery: "on battery", onMains: "on mains", noReading: (w) => `no reading since ${w}`, charge: "battery", load: "load", input: "input",
  history: "What happened", quiet: "No outages in the last 30 days.", lasted: (d) => `lasted ${d}`, ongoing: "still going on",
  kinds: { beat: "silent", failed: "failed", power: "on battery", site: "down" }, causes: { restarted: "the machine restarted", stayed_on: "no restart: connection or a sleeping machine" },
  add: "Add a machine or task", name: "Name", machineTab: { sh: "Mac or Linux", ps: "Windows", task: "Scheduled task" }, every: "Runs every", everyOptions: { "1h": "hour", "1d": "day", "7d": "week", "30d": "month" },
  shHelp: "Run it on the machine, in a terminal. The installer asks for the token and tests it before scheduling anything.", psHelp: "Run it on the machine, in PowerShell opened as administrator. The installer asks for the token and tests it before scheduling anything.",
  taskHelp: "Put it at the end of your script, after everything worked, with your token in place of TOKEN. If the signal does not come in time, you get an alert.", copy: "Copy", copied: "Copied",
  addSite: "Add a site", url: "Address", onMachine: "Which machine does it run on?", noMachine: "None of these", onMachineHelp: "If the machine goes down, the site does not send a second alert.", save: "Save",
  telegram: "Connect Telegram", telegramHelp: "Send any message to your bot in Telegram, then click Search.", search: "Search", noChats: "No messages found. Write to the bot and search again.", use: (n) => `Alert ${n}`, connected: "Connected. A test message is on its way.",
  problem: "An alert channel is missing", problemHelp: "Without one, b.beat accepts no signals. Create the secret TELEGRAM_TOKEN in the Cloudflare dashboard, or set up email or ntfy as the README explains.", test: "Send a test alert",
  backup: (chat) => `To be told even if b.beat itself fails, create the secret TELEGRAM_CHAT in Cloudflare with the value ${chat}.`,
};

const DAY = 86400000;
const $ = (id) => document.getElementById(id);
let token = "";
try { token = localStorage.getItem("token") || ""; } catch {}

// Text always goes in as text, never as HTML: names come from outside.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

const keep = (v) => { token = v; try { v ? localStorage.setItem("token", v) : localStorage.removeItem("token"); } catch {} };
const api = (method, path, body) => fetch(path, { method, cache: "no-store", headers: { Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
const isBattery = (status) => status.split(" ").includes("OB");

function when(ms, now) {
  const d = new Date(ms);
  const today = d.toDateString() === new Date(now).toDateString();
  return d.toLocaleString(lang, today ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
function duration(ms) {
  const min = Math.max(1, Math.round(ms / 60000)), h = Math.floor(min / 60);
  return min < 60 ? `${min} min` : h < 48 ? `${h} h${min % 60 ? ` ${min % 60} min` : ""}` : `${Math.floor(h / 24)} d ${h % 24} h`;
}

// The tail of the "t" runs across the page. Its three stripes go around every corner with concentric arcs, like the letters
// do, and each beat travels along them. When something is down the line goes flat.
function stripe(offset, now) {
  const R = 32;
  const bump = (sign, height) => {
    const o = offset * sign, near = R - o, far = R + o, sweep = sign > 0 ? [0, 1] : [1, 0], h = height * sign;
    return `a${near} ${near} 0 0 ${sweep[0]} ${near} ${-near * sign}v${-h}a${far} ${far} 0 0 ${sweep[1]} ${2 * far} 0v${h}a${near} ${near} 0 0 ${sweep[0]} ${near} ${near * sign}`;
  };
  let d = `M1040 ${224 - offset}`;
  if (now === null) return `${d}h9000`;
  for (let i = 0; i < 12; i++) {
    const phase = (((now / 1600 - i * 0.22) % 1) + 1) % 1;
    const beat = Math.exp(-5 * phase) * Math.min(1, phase * 12);
    d += `h${i ? 380 : 210}${bump(1, 30 + 190 * beat)}${bump(-1, 34 * beat)}`;
  }
  return d;
}
const still = matchMedia("(prefers-reduced-motion: reduce)");
function draw(now) {
  [-24, 0, 24].forEach((offset, i) => $("pulse").children[i].setAttribute("d", stripe(offset, hero.flat ? null : still.matches ? 400 : now)));
  if (!hero.flat && !still.matches) requestAnimationFrame(draw);
}

function hero(headline, detail, flat) {
  if ($("headline").textContent !== headline) $("headline").textContent = headline;
  $("detail").textContent = detail;
  document.title = flat ? `${headline} · b.beat` : "b.beat";
  if (flat === hero.flat) return;
  hero.flat = flat;
  document.documentElement.classList.toggle("flat", flat);
  requestAnimationFrame(draw);
}

// Thirty days, oldest first. Each one fills up from the bottom with the share of the day that was lost.
function days(item, outages, now) {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const bars = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(start); d.setDate(d.getDate() - 29 + i);
    const next = new Date(d); next.setDate(next.getDate() + 1);
    const from = Math.max(+d, item.first), to = Math.min(+next, now);
    const bar = el("i", { title: d.toLocaleDateString(lang, { day: "numeric", month: "short" }) });
    if (to <= from) bar.className = "none";
    const lost = outages.reduce((sum, o) => sum + Math.max(0, Math.min(o.ended ?? now, to) - Math.max(o.started, from)), 0);
    if (lost > 0) { bar.style.setProperty("--lost", `${Math.max(18, (lost / (to - from)) * 100)}%`); bar.title += `: ${duration(lost)}`; }
    return bar;
  });
  return el("div", { className: "days", ariaHidden: "true" }, ...bars);
}
function uptime(item, outages, now) {
  const from = Math.max(item.first, now - 30 * DAY), total = now - from;
  if (total < 3600000) return "";
  const lost = outages.reduce((sum, o) => sum + Math.max(0, (o.ended ?? now) - Math.max(o.started, from)), 0);
  const share = Math.max(0, 1 - lost / total);
  // Rounded down, so that 100% really means that nothing was lost.
  return T.uptime((Math.floor(share * 1000) / 1000).toLocaleString(lang, { style: "percent", maximumFractionDigits: 1 }));
}

function removeButton(path) {
  const button = el("button", { className: "quiet", type: "button", textContent: T.remove });
  button.onclick = async () => {
    if (button.textContent === T.remove) { button.textContent = T.sureRemove; return; }
    await api("DELETE", path);
    button.textContent = T.remove; // load() waits while a removal is being confirmed
    load();
  };
  return button;
}

function card(name, note, item, outages, now, path) {
  const down = outages.some((o) => !o.ended);
  return el("article", { className: down ? "item down" : "item" },
    el("div", { className: "top" }, el("strong", {}, name), el("span", {}, note)),
    days(item, outages, now),
    el("div", { className: "bottom" }, el("span", { className: "soft" }, uptime(item, outages, now)), path && removeButton(path)));
}

function beatCard(s, beat, owner) {
  const outages = s.outages.filter((o) => o.kind === "beat" && o.key === beat.name);
  const open = outages.find((o) => !o.ended);
  const note = !open ? T.last(when(beat.last, s.now)) : open.cause === "failed" ? T.failedAt(when(beat.last, s.now)) : T.noSince(when(beat.last, s.now));
  return card(beat.name, note, beat, outages, s.now, owner && `/ping/${encodeURIComponent(beat.name)}`);
}

function siteCard(s, site, owner) {
  const outages = s.outages.filter((o) => o.kind === "site" && o.key === site.url);
  const open = outages.find((o) => !o.ended);
  const machineDown = s.outages.some((o) => o.kind === "beat" && o.key === site.machine && !o.ended);
  const note = open ? T.downSince(when(open.started, s.now)) : machineDown ? T.skipped : site.failures ? T.failing(site.failures) : site.ms === null ? T.waiting : T.answered(site.ms);
  return card(site.name, note, site, outages, s.now, owner && `/sites?url=${encodeURIComponent(site.url)}`);
}

function upsCard(s, ups) {
  const { last, history } = ups, old = s.now - last.t > 12 * 60000;
  const number = (v, unit, label) => v != null && `${label} ${v.toLocaleString(lang, { maximumFractionDigits: 1 })}${unit}`;
  const facts = [number(last.battery, "%", T.charge), number(last.load, "%", T.load), number(last.input_voltage, " V", T.input)].filter(Boolean).join(", ");
  const points = history.filter((p) => p.battery != null && s.now - p.t < DAY);
  const article = el("article", { className: isBattery(last.status) && !old ? "item down" : "item" },
    el("div", { className: "top" }, el("strong", {}, ups.name), el("span", {}, old ? T.noReading(when(last.t, s.now)) : isBattery(last.status) ? T.onBattery : T.onMains)));
  if (points.length > 1) {
    const t0 = points[0].t, dt = points.at(-1).t - t0 || 1;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
    for (const [k, v] of Object.entries({ viewBox: "0 0 600 70", preserveAspectRatio: "none", class: "chart", "aria-hidden": "true" })) svg.setAttribute(k, v);
    path.setAttribute("d", "M" + points.map((p) => `${(((p.t - t0) / dt) * 600).toFixed(1)} ${(67 - p.battery * 0.64).toFixed(1)}`).join("L"));
    svg.append(path);
    article.append(svg);
  }
  article.append(el("span", { className: "soft" }, facts));
  return article;
}

const section = (title, ...children) => el("section", {}, el("h2", {}, title), ...children);
const field = (label, input) => el("label", {}, label, input);

function events(s) {
  const siteName = (url) => s.sites.find((x) => x.url === url)?.name ?? url;
  const list = s.outages.slice(0, 20).map((o) => el("li", {},
    el("strong", {}, o.kind === "site" ? siteName(o.key) : o.key), ` ${T.kinds[o.cause === "failed" ? "failed" : o.kind]}, ${when(o.started, s.now)}`, el("br"),
    el("span", { className: "soft" }, [o.ended ? T.lasted(duration(o.ended - o.started)) : T.ongoing, T.causes[o.cause]].filter(Boolean).join(", "))));
  return section(T.history, list.length ? el("ul", { className: "events" }, ...list) : el("p", { className: "soft" }, T.quiet));
}

function message(node, text, bad) { node.textContent = text; node.className = bad ? "message bad" : "message"; }

function telegramPanel() {
  const out = el("p", { className: "message", role: "status" }), found = el("div", { className: "row" });
  const search = el("button", { type: "button", textContent: T.search });
  search.onclick = async () => {
    search.disabled = true;
    const r = await api("GET", "/telegram").catch(() => null);
    search.disabled = false;
    if (!r?.ok) return message(out, r ? await r.text() : T.offline, true);
    const chats = await r.json();
    message(out, chats.length ? "" : T.noChats, true);
    found.replaceChildren(...chats.map((chat) => el("button", { type: "button", textContent: T.use(chat.name), onclick: async () => {
      const saved = await api("POST", "/telegram", { chat: chat.id });
      const sent = saved.ok ? await api("POST", "/test") : saved;
      if (!sent.ok) return message(out, await sent.text(), true);
      message(out, T.connected);
      found.replaceChildren();
      setTimeout(load, 2500);
    } })));
  };
  return section(T.telegram, el("p", {}, T.telegramHelp), search, el("p"), found, out);
}

function addPanel() {
  const name = el("input", { maxLength: 60, value: pt ? "Servidor" : "Server", autocomplete: "off" });
  const every = el("select", {}, ...Object.entries(T.everyOptions).map(([value, label]) => el("option", { value }, label)));
  every.value = "1d";
  const everyField = field(T.every, every), help = el("p"), code = el("pre"), copy = el("button", { type: "button", textContent: T.copy });
  let kind = "sh";
  const tabs = Object.entries(T.machineTab).map(([value, label]) => el("button", { type: "button", className: "tab", textContent: label, onclick: () => { kind = value; refresh(); } }));
  function refresh() {
    const at = location.origin, n = name.value.trim() || "Server";
    // Quotes, curly ones too, are doubled for PowerShell and closed and reopened for sh, so a name can hold any character.
    code.textContent = {
      sh: `curl -fsSo b-beat.sh ${at}/b-beat.sh\nsudo sh b-beat.sh install ${at} '${n.replaceAll("'", "'\\''")}'`,
      ps: `Invoke-WebRequest ${at}/b-beat.ps1 -OutFile b-beat.ps1 -UseBasicParsing\npowershell -ExecutionPolicy Bypass -File .\\b-beat.ps1 install ${at} '${n.replace(/['‘’‚‛]/g, "$&$&")}'`,
      task: `curl -fsS -X POST -H "Authorization: Bearer TOKEN" "${at}/ping/${encodeURIComponent(n).replaceAll("'", "%27")}?every=${every.value}"`,
    }[kind];
    help.textContent = T[`${kind}Help`];
    everyField.hidden = kind !== "task";
    tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", Object.keys(T.machineTab)[i] === kind));
  }
  name.oninput = every.onchange = refresh;
  copy.onclick = async () => { await navigator.clipboard.writeText(code.textContent); copy.textContent = T.copied; setTimeout(() => (copy.textContent = T.copy), 1500); };
  refresh();
  const form = el("form", { onsubmit: (e) => e.preventDefault() }, field(T.name, name), everyField);
  return section(T.add, el("div", { className: "row" }, ...tabs), form, el("p"), help, code, copy);
}

function sitePanel(beats) {
  const url = el("input", { type: "url", required: true, placeholder: "https://" }), name = el("input", { maxLength: 60, autocomplete: "off" });
  const machine = el("select", {}, el("option", { value: "" }, T.noMachine), ...beats.filter((b) => b.limit_ms <= 15 * 60000).map((b) => el("option", { value: b.name }, b.name)));
  const out = el("p", { className: "message", role: "status" });
  const form = el("form", { onsubmit: async (e) => {
    e.preventDefault();
    const r = await api("POST", "/sites", { url: url.value, name: name.value, machine: machine.value }).catch(() => null);
    if (!r?.ok) return message(out, r ? await r.text() : T.offline, true);
    form.reset(); message(out, ""); load();
  } }, field(T.url, url), field(T.name, name), field(T.onMachine, machine), el("span", { className: "soft" }, T.onMachineHelp), el("button", {}, T.save));
  return section(T.addSite, form, out);
}

function footer(owner, chat) {
  const out = el("p", { className: "message", role: "status" });
  const test = el("button", { type: "button", textContent: T.test, onclick: async () => {
    const r = await api("POST", "/test").catch(() => null);
    message(out, r ? await r.text() : T.offline, !r?.ok);
  } });
  const out_ = el("button", { type: "button", className: "quiet", textContent: T.signOut, onclick: () => { keep(""); signIn(); } });
  return el("section", {}, el("div", { className: "row" }, owner && test, out_), out, chat && el("p", { className: "soft" }, T.backup(chat)));
}

function signIn(text = "") {
  hero(T.signInTitle, text, false);
  const input = el("input", { type: "password", autocomplete: "current-password", required: true });
  $("main").replaceChildren(el("form", { onsubmit: (e) => { e.preventDefault(); keep(input.value.trim()); load(); } }, field(T.token, input), el("span", { className: "soft" }, T.tokenHelp), el("button", {}, T.signIn)));
  drawn = null;
}

function headline(s) {
  const open = s.outages.filter((o) => !o.ended);
  if (open.length > 1) return hero(T.many(open.length), "", true);
  if (open.length) {
    const [o] = open, name = o.kind === "site" ? s.sites.find((x) => x.url === o.key)?.name ?? o.key : o.key;
    const title = { beat: o.cause === "failed" ? T.failed : T.silent, power: T.battery, site: T.siteDown }[o.kind](name);
    return hero(title, T.since(when(o.started, s.now)), true);
  }
  if (!s.beats.length && !s.sites.length) return hero(T.nothing, s.problem ? "" : T.nothingDetail, true);
  hero(T.allUp, T.counts(s.beats.length, s.sites.length), false);
}

// The forms are built once and stay in place, so that a refresh does not erase what is being typed.
let drawn = null;
async function load() {
  if (!token) return signIn();
  let s, owner;
  try {
    const r = await api("GET", "/status");
    if (r.status === 401) { keep(""); return signIn(T.refused); }
    if (!r.ok) throw new Error(await r.text());
    owner = r.headers.get("X-Token") === "owner";
    s = await r.json();
  } catch (e) {
    return hero($("headline").textContent || "b.beat", e instanceof TypeError ? T.offline : e.message, hero.flat ?? true);
  }
  headline(s);
  const shape = JSON.stringify([owner, s.telegram, s.problem, s.chat, s.beats.map((b) => b.name)]);
  if (drawn?.shape !== shape) {
    const live = el("div", { id: "live" });
    drawn = { shape, live };
    $("main").replaceChildren(...[
      owner && s.telegram ? telegramPanel() : s.problem && section(T.problem, el("p", {}, T.problemHelp)),
      live, owner && !s.problem && addPanel(), owner && !s.problem && sitePanel(s.beats), footer(owner && !s.problem, s.chat),
    ].filter(Boolean));
  }
  // Someone about to confirm a removal keeps the button under the pointer.
  if ([...drawn.live.querySelectorAll("button")].some((b) => b.textContent === T.sureRemove && b === document.activeElement)) return;
  drawn.live.hidden = !s.beats.length && !s.sites.length;
  drawn.live.replaceChildren(...[
    s.beats.length && section(T.machines, el("div", { className: "list" }, ...s.beats.map((b) => beatCard(s, b, owner)))),
    s.ups.length && section(T.power, el("div", { className: "list" }, ...s.ups.map((u) => upsCard(s, u)))),
    s.sites.length && section(T.sites, el("div", { className: "list" }, ...s.sites.map((x) => siteCard(s, x, owner)))),
    events(s),
  ].filter(Boolean));
}

document.documentElement.lang = lang;
load();
setInterval(() => token && load(), 30000);
