// Relógio (os testes trocam `relogio.agora`) e datas no fuso de cada cliente.
export const relogio = { agora: () => new Date() };
export const FUSO_PADRAO = "America/Fortaleza";

// "AAAA-MM-DD" do dia no fuso informado
export function hojeISO(d = relogio.agora(), fuso = FUSO_PADRAO) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
// dia ISO ± n dias (aritmética de calendário, sem fuso)
export function somaDias(iso, n) {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
// dia da semana (0 = domingo) e minutos desde 00:00 no fuso
export function agoraNoFuso(d = relogio.agora(), fuso = FUSO_PADRAO) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: fuso, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map(x => [x.type, x.value]));
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { dia, minutos: Number(p.hour) * 60 + Number(p.minute) };
}
export const horaMin = (d, fuso = FUSO_PADRAO) => new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
