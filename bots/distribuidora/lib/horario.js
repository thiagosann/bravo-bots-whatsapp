// Horário de funcionamento no fuso do cliente. Sem `horario` na config = sempre aberto.
import { agoraNoFuso } from "./tempo.js";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const NOMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const min = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** @returns {{aberto:boolean, quando?:string, hora?:string}} quando = "hoje" | "amanhã" | nome do dia */
export function situacao(cfg, agora) {
  const semana = cfg.horario?.semana; if (!semana) return { aberto: true };
  const { dia, minutos } = agoraNoFuso(agora, cfg.fuso);
  const faixas = (d) => (semana[DIAS[d]] || []).map(([a, b]) => [min(a), min(b)]).sort((x, y) => x[0] - y[0]);
  if (faixas(dia).some(([a, b]) => minutos >= a && minutos < b)) return { aberto: true };
  const p = proxima(semana, dia, minutos, faixas);
  return p ? { aberto: false, quando: p.quando, hora: p.hora } : { aberto: false, quando: "", hora: "" }; // nenhum horário cadastrado
}
function proxima(semana, dia, minutos, faixas) {
  for (let i = 0; i < 8; i++) {
    const d = (dia + i) % 7;
    const f = faixas(d).find(([a]) => i > 0 || a > minutos);
    if (f) return { dias: i, quando: i === 0 ? "hoje" : i === 1 ? "amanhã" : NOMES[d], hora: hhmm(f[0]) };
  }
  return null;
}
// BUG-04: quantos dias faltam para a próxima abertura (0 = hoje). Aberto agora ou sem horário = 0.
export function diasAteAbrir(cfg, agora) {
  const semana = cfg.horario?.semana; if (!semana) return 0;
  const { dia, minutos } = agoraNoFuso(agora, cfg.fuso);
  const faixas = (d) => (semana[DIAS[d]] || []).map(([a, b]) => [min(a), min(b)]).sort((x, y) => x[0] - y[0]);
  if (faixas(dia).some(([a, b]) => minutos >= a && minutos < b)) return 0;
  return proxima(semana, dia, minutos, faixas)?.dias ?? 0;
}
// Texto do horário para o comando "horário" (BUG-13): dias seguidos com o mesmo horário ficam juntos.
const CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export function textoHorario(cfg, agora) {
  const semana = cfg.horario?.semana;
  if (!semana) return "🕒 Atendemos pelo robô a qualquer hora.";
  const desc = (i) => (semana[DIAS[i]] || []).map(([a, b]) => `${a}–${b}`).join(", ") || "fechado";
  const ordem = [1, 2, 3, 4, 5, 6, 0], linhas = [];
  for (let j = 0; j < ordem.length;) {
    let k = j; while (k + 1 < ordem.length && desc(ordem[k + 1]) === desc(ordem[j])) k++;
    linhas.push(`${k > j ? `${CURTO[ordem[j]]} a ${CURTO[ordem[k]]}` : CURTO[ordem[j]]}: ${desc(ordem[j])}`);
    j = k + 1;
  }
  const s = situacao(cfg, agora);
  return `🕒 Horário de atendimento:\n${linhas.join("\n")}\n${s.aberto ? "Agora estamos abertos." : s.hora ? `Agora estamos fechados. Abrimos ${s.quando} às ${s.hora}.` : "Agora estamos fechados."}`;
}
export const aceitaAgendado = (cfg) => cfg.horario?.aceitarAgendado !== false; // padrão: aceitar
