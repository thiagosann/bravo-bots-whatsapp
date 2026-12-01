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
  for (let i = 0; i < 8; i++) {
    const d = (dia + i) % 7;
    const f = faixas(d).find(([a]) => i > 0 || a > minutos);
    if (f) return { aberto: false, quando: i === 0 ? "hoje" : i === 1 ? "amanhã" : NOMES[d], hora: hhmm(f[0]) };
  }
  return { aberto: false, quando: "", hora: "" }; // nenhum horário cadastrado
}
export const aceitaAgendado = (cfg) => cfg.horario?.aceitarAgendado !== false; // padrão: aceitar
