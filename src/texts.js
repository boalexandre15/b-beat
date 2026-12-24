const percent = (n) => (n == null ? "" : `${Math.round(n)}%`);

export const texts = {
  en: {
    beatDown: (name, when) => `🔴 ${name} has sent no signal since ${when}.`,
    beatLate: (name, when) => `🔴 ${name} did not run on time. Its last signal was at ${when}.`,
    beatFailed: (name, when) => `🔴 ${name} reported a failure (${when}).`,
    beatUp: (name, when, lasted) => `✅ ${name} is back (${when}), after ${lasted}.`,
    causes: {
      restarted: "It restarted in the meantime: power cut, shutdown or crash.",
      stayed_on: "It did not restart: most likely the connection was down or the machine was asleep.",
    },
    drained: (battery) => `It was running on battery${battery == null ? "" : ` (${percent(battery)})`} in the last signal, so this looks like a power cut.`,
    powerOut: (name, when, battery) => `🔋 ${name} is running on battery since ${when}${battery == null ? "" : `, with ${percent(battery)} left`}.`,
    powerBack: (name, when, lasted) => `🔌 ${name} is back on mains power (${when}), after ${lasted}.`,
    siteDown: (name, when) => `🔴 ${name} is down since ${when}: three failures in a row.`,
    siteUp: (name, when, lasted) => `✅ ${name} is back (${when}), after ${lasted}.`,
    test: "💓 b.beat test: alerts will arrive here.",
    broken: "⚠️ b.beat cannot run its checks, so alerts may be missing. Look at the Worker's logs in the Cloudflare dashboard. If a daily limit was reached, it resets at 00:00 UTC.",
  },
  pt: {
    beatDown: (name, when) => `🔴 ${name} está sem dar sinal desde ${when}.`,
    beatLate: (name, when) => `🔴 ${name} não rodou no prazo. O último sinal foi em ${when}.`,
    beatFailed: (name, when) => `🔴 ${name} avisou que falhou (${when}).`,
    beatUp: (name, when, lasted) => `✅ ${name} voltou (${when}), depois de ${lasted}.`,
    causes: {
      restarted: "A máquina reiniciou nesse intervalo: queda de energia, desligamento ou travamento.",
      stayed_on: "A máquina não reiniciou: o mais provável é que a conexão caiu ou ela estava dormindo.",
    },
    drained: (battery) => `No último sinal ela estava na bateria${battery == null ? "" : ` (${percent(battery)})`}, então parece falta de energia.`,
    powerOut: (name, when, battery) => `🔋 ${name} está na bateria desde ${when}${battery == null ? "" : `, com ${percent(battery)}`}.`,
    powerBack: (name, when, lasted) => `🔌 ${name} voltou para a tomada (${when}), depois de ${lasted}.`,
    siteDown: (name, when) => `🔴 ${name} está fora do ar desde ${when}: três falhas seguidas.`,
    siteUp: (name, when, lasted) => `✅ ${name} voltou (${when}), depois de ${lasted}.`,
    test: "💓 Teste do b.beat: os avisos vão chegar aqui.",
    broken: "⚠️ O b.beat não consegue fazer as checagens, e avisos podem faltar. Veja os registros do Worker no painel da Cloudflare. Se um limite diário acabou, ele zera às 00:00 UTC.",
  },
};
