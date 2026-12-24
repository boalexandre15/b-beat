export const texts = {
  en: {
    machineDown: (name, when) => `🔴 ${name} has sent no signal since ${when}: powered off, frozen, offline or without power.`,
    machineUp: (name, when, min) => `✅ ${name} is back (${when}). It was silent for about ${min} min.`,
    probeDown: (name, when) => `🔴 ${name} is down: three failures in a row (${when}).`,
    probeUp: (name, when) => `✅ ${name} is back (${when}).`,
    test: (name) => `b.beat test: alerts about ${name} will arrive here.`,
    noState: "⚠️ b.beat cannot save its state, so alerts may be missing. Cloudflare's daily KV write limit may be used up; it resets at 00:00 UTC.",
    dashboard: {
      title: "UPS", askToken: "Paste the read token (it stays in this browser).", signIn: "Sign in",
      battery: "Battery", batteryVoltage: "Battery voltage", load: "Load", input: "Input",
      chartBattery: "Battery (%) over the last hours", chartVoltage: "Battery voltage (V)",
      empty: "No data yet", stale: "No reading for {min} min", last: "Last reading:",
      onBattery: "On battery", onMains: "On mains", outage: "{min} min without mains power", normal: "Mains power is normal",
      updated: "Updated at", failed: "Update failed",
    },
  },
  pt: {
    machineDown: (name, when) => `🔴 ${name} sem sinal desde ${when}: máquina desligada, travada, sem internet ou sem luz.`,
    machineUp: (name, when, min) => `✅ ${name} voltou (${when}). Ficou sem sinal por cerca de ${min} min.`,
    probeDown: (name, when) => `🔴 ${name} fora do ar: três falhas seguidas (${when}).`,
    probeUp: (name, when) => `✅ ${name} voltou (${when}).`,
    test: (name) => `Teste do b.beat: os avisos sobre ${name} vão chegar aqui.`,
    noState: "⚠️ O b.beat não consegue salvar o estado, e avisos podem faltar. O limite diário de gravações do KV da Cloudflare pode ter acabado; ele zera às 00:00 UTC.",
    dashboard: {
      title: "Nobreak", askToken: "Cole o token de leitura (fica só neste navegador).", signIn: "Entrar",
      battery: "Bateria", batteryVoltage: "Tensão da bateria", load: "Carga", input: "Entrada",
      chartBattery: "Bateria (%) nas últimas horas", chartVoltage: "Tensão da bateria (V)",
      empty: "Sem dados ainda", stale: "Sem leitura há {min} min", last: "Última leitura:",
      onBattery: "Em bateria", onMains: "Na tomada", outage: "{min} min sem energia da rede", normal: "Energia da rede normal",
      updated: "Atualizado às", failed: "Falha ao atualizar",
    },
  },
};
