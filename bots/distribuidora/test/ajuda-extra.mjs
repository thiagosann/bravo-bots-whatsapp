// Apoio das conversas extras (rodada da noite 12/12): relógio, lote, etapa atual e comandos. Só teste; nada de produção.
import { store, tempo, ABERTO, corpoMeta, assinar, postRaw, enviados, DISTRIB, texto, post, hojeISO } from "./ajuda.mjs";

export const etapa = async (de) => (await store.getSessao(de))?.etapa ?? null;
export const sessao = (de) => store.getSessao(de);
export async function comRelogio(d, fn) {
  tempo.relogio.agora = () => (d instanceof Date ? d : new Date(d));
  try { return await fn(); } finally { tempo.relogio.agora = () => ABERTO; }
}
export const mais = (ms) => new Date(ABERTO.getTime() + ms);
export const MIN = 60e3, HORA = 3600e3, DIA = 86400e3;

// Várias mensagens do mesmo contato num único envio da Meta (um `value` com messages[]). `ids` opcional (mesmo id = repetida).
export async function lote(de, msgs, { nome = "Maria Teste", ids = [] } = {}) {
  const corpo = corpoMeta(de, msgs[0], { nome, id: ids[0] });
  const v = corpo.entry[0].changes[0].value;
  v.messages = msgs.map((m, i) => ({ from: de, id: ids[i] || `wamid.lote${++seqLote}`, timestamp: "1", ...m }));
  const antes = enviados.length;
  const raw = JSON.stringify(corpo);
  const r = await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
  const novos = enviados.slice(antes).map(x => x.body);
  return { status: r.status, cliente: novos.filter(x => x.to === de), distrib: novos.filter(x => x.to === DISTRIB), todos: novos };
}
let seqLote = 0;

// Status de entrega (value.statuses[]) direto no webhook
export async function statusMeta(wh, id, status, recipient, extra = {}) {
  return wh.processar({ metadata: { phone_number_id: "123" }, statuses: [{ id, status, recipient_id: recipient, timestamp: "1", ...extra }] });
}
// Todos os textos enviados a um contato desde `antes`
export const textos = (r) => r.cliente.map(texto);
export const todosTextos = (r) => r.cliente.map(texto).join("\n");
export const pedidosDoDia = (dia = hojeISO()) => store.pedidosDoDia(dia);
export async function capturarLogs(fn) {
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try { return { r: await fn(), logs }; } finally { [console.log, console.warn, console.error] = orig; }
}
export { post };
