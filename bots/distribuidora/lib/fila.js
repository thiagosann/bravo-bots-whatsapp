// Fila da tela do atendente (/painel/<slug>/atendente), função pura: recebe pedidos do dia e conversas já lidas
// e devolve os cartões em ordem de urgência. Usada com dados reais (api/atendente.js) e fictícios (api/demo.js).
//   1. conversas que pediram atendente e ninguém assumiu ("atendente")
//   2. conversas assumidas por alguém da equipe ("assumida")
//   3. pedidos "novo"
//   4. pedidos "saiu" (saiu para entrega)
// Dentro de cada grupo, quem espera há mais tempo vem primeiro. Pedido agendado para outro dia não entra (só a contagem).
// Pedido de dia anterior (até DIAS_ANTERIORES_FILA) ainda "novo"/"saiu" entra, marcado com `deDia` (esquecido não some).
// Só o essencial vai para o navegador: nada de telefone completo (conversa usa o telefone mascarado; pedido, só o id da conversa).
import { brl, pagNome } from "./fluxo.js";
import { somaDias } from "./tempo.js";

export const ORDEM_GRUPOS = ["atendente", "assumida", "novo", "saiu"];
// Pedidos de dias anteriores ainda "novo"/"saiu" entram na fila (até 2 dias antes), com a data no cartão.
export const DIAS_ANTERIORES_FILA = 2;
const corta = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const ms = (v) => (typeof v === "number" ? v : Date.parse(v || "")) || 0;

// "2x Gás P13 (13 kg), 1x Água 20 L (galão)"; sem itens (solicitação): as primeiras respostas
export function resumoItens(p) {
  if (p.itens?.length) return corta(p.itens.map(i => `${i.qtd}x ${i.nome || i.id}`).join(", "), 140);
  if (Array.isArray(p.respostas) && p.respostas.length) return corta(p.respostas.slice(0, 2).map(r => `${r.rotulo}: ${r.valor}`).join(" · "), 140);
  return "";
}
// endereço curto para o cartão (o completo continua na tela de Pedidos)
export const enderecoCurto = (p) => ("endereco" in p || p.local ? corta(p.endereco || "(localização)", 60) : "");

/**
 * @param {object} a
 * @param {Array} a.pedidos   pedidos do dia (formato do store: pedidosDoDia)
 * @param {Array} a.conversas [{id, nome, tel (mascarado), em, ultima: {t}, sessao}] (null/[] = conversas desligadas)
 * @param {string} a.dia      dia da fila (AAAA-MM-DD)
 * @param {object} a.cfg      config do cliente (nome das formas de pagamento)
 * @param {object} a.R        rótulos dos status (rotulosStatus)
 * @param {(tel:string)=>string} a.idConversaDe id da conversa de um telefone (link "Conversa")
 */
export function montarFila({ pedidos = [], conversas = [], dia, cfg, R, idConversaDe = () => null, comConversas = true }) {
  const cs = (conversas || []).filter(x => x.sessao?.etapa === "humano").map(x => {
    const s = x.sessao, precisa = !s.assumidoPor;
    return {
      tipo: "conversa", grupo: precisa ? "atendente" : "assumida", id: x.id, nome: corta(x.nome, 40), tel: x.tel,
      assumidoPor: precisa ? null : corta(s.assumidoPor, 30), ultima: x.ultima?.t ? corta(x.ultima.t, 120) : "",
      desde: precisa ? ms(x.em) : ms(s.assumidoEm) || ms(x.em),
    };
  });
  const desde = somaDias(dia, -DIAS_ANTERIORES_FILA);
  const doDia = pedidos.filter(p => !p.dia || (p.dia <= dia && p.dia >= desde));
  const ps = doDia.filter(p => p.status === "novo" || p.status === "saiu").map(p => ({
    tipo: "pedido", grupo: p.status, n: p.n, status: p.status, rotulo: R[p.status] || p.status,
    itens: resumoItens(p), total: p.itens?.length || "pagamento" in p ? brl(p.total) : "", pagamento: "pagamento" in p ? pagNome(cfg, p.pagamento) : "",
    endereco: enderecoCurto(p), nome: corta(p.nomeCliente, 40), agendado: p.agendado || "", deDia: p.dia && p.dia < dia ? p.dia : "", pediuCancelar: !!(p.pediuCancelar && p.status === "saiu"),
    conversa: comConversas && p.telefone && !p.anonimizadoEm ? idConversaDe(p.telefone) : null,
    // "saiu" conta desde que saiu (última mudança de status); "novo", desde que foi feito
    desde: p.status === "saiu" ? ms(p.atualizadoEm) || ms(p.criadoEm) : ms(p.criadoEm),
  }));
  const fila = [...cs, ...ps].sort((a, b) => ORDEM_GRUPOS.indexOf(a.grupo) - ORDEM_GRUPOS.indexOf(b.grupo) || a.desde - b.desde || Number(a.n || 0) - Number(b.n || 0));
  return { fila, outrosDias: pedidos.filter(p => p.dia && p.dia > dia).length };
}
