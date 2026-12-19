// Apoio da rodada 19/12 (v0.9): clientes FICTÍCIOS dos 3 ramos novos, criados só em memória (nada em clientes/),
// com equipe de duas pessoas, de uma e vazia, e com horário fechado. Só teste; nada de produção.
import { pn, clientes, enviados, post, texto, novoCliente } from "./ajuda.mjs";

const SEMANA = (h) => Object.fromEntries(["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map(d => [d, h]));
const ABERTO24 = { semana: SEMANA([["00:00", "23:59"]]), aceitarAgendado: true };
const base = (slug, nome, bot, extra = {}) => {
  const E = slug.toUpperCase().replace(/-/g, "_");
  return { slug, nome, ativo: true, status: "teste", bot, fuso: "America/Fortaleza", horario: ABERTO24, retencaoDias: 90,
    env: { phoneId: `WA_PHONE_ID__${E}`, equipe: `EQUIPE_WA__${E}`, senhaPainel: `PAINEL_SENHA__${E}` },
    privacidade: { contato: "", link: "" }, textos: {}, ...extra };
};
const CARDAPIO = [
  { id: "xburguer", nome: "X-burguer", preco: 25, apelidos: ["xis", "hamburguer"] },
  { id: "xsalada", nome: "X-salada", preco: 28 },
  { id: "batata", nome: "Batata frita (porção)", preco: 18 },
  { id: "refri", nome: "Refrigerante lata", preco: 6 },
];
const PAGAMENTOS = [{ id: "pix", nome: "Pix" }, { id: "dinheiro", nome: "Dinheiro", troco: true }, { id: "cartao", nome: "Cartão (maquininha)" }];
const SERVICOS = [
  { id: "corte", nome: "Corte masculino", preco: 35, apelidos: ["cabelo"] },
  { id: "barba", nome: "Barba", preco: 25 },
  { id: "corte_barba", nome: "Corte + barba", preco: 55 },
  { id: "sobrancelha", nome: "Sobrancelha", preco: 15 },
];
const LANCHE = { produtos: CARDAPIO, pagamentos: PAGAMENTOS, entrega: { taxa: 0, previsao: "40 a 60 min", area: "Centro" } };
const SALAO = { produtos: SERVICOS, entrega: { taxa: 0, previsao: "" } };
const FECHA_QUA = { semana: SEMANA([["18:00", "23:00"]]), aceitarAgendado: true };      // quarta 10:00 = fechado, abre 18:00
const FECHA_SEM = { semana: SEMANA([["18:00", "23:00"]]), aceitarAgendado: false };

// k: chave curta; phoneId e equipe (lista de números; vazia = variável sem valor)
export const FIC = {
  lanche: { cfg: base("lanche-r19", "Lanche Bom (fictício)", "lanchonete", LANCHE), phoneId: "9201", equipe: ["558896660011", "558896660012"] },
  salao: { cfg: base("salao-r19", "Barbearia do Zé (fictícia)", "salao-barbearia", SALAO), phoneId: "9202", equipe: ["558896660021"] },
  loja: { cfg: base("loja-r19", "Casa do Construtor (fictícia)", "loja"), phoneId: "9203", equipe: ["558896660031"] },
  lojaVazia: { cfg: base("loja-vazia-r19", "Loja sem equipe (fictícia)", "loja"), phoneId: "9204", equipe: [] },
  lancheFechado: { cfg: base("lanche-fechado-r19", "Lanche Fechado (fictício)", "lanchonete", { ...LANCHE, horario: FECHA_QUA }), phoneId: "9205", equipe: ["558896660051"] },
  salaoFechado: { cfg: base("salao-fechado-r19", "Salão Fechado (fictício)", "salao-barbearia", { ...SALAO, horario: FECHA_SEM }), phoneId: "9206", equipe: ["558896660061"] },
};
for (const [k, f] of Object.entries(FIC)) {
  f.k = k; f.senha = `senha-ficticia-${k}-00000000000`;
  Object.assign(process.env, { [f.cfg.env.phoneId]: f.phoneId, [f.cfg.env.senhaPainel]: f.senha });
  if (f.equipe.length) process.env[f.cfg.env.equipe] = f.equipe.join(",");
  clientes.CLIENTES.push(f.cfg);
}
export const ctxDe = (k) => clientes.contexto(FIC[k].cfg);
export const say = (k, de, m) => post(de, m, { phoneId: FIC[k].phoneId });
export async function ir(k, de, msgs) { let r; for (const m of msgs) r = await say(k, de, m); return r; }
export const sessaoDe = (k, de) => ctxDe(k).st.getSessao(de);
export const etapaDe = async (k, de) => (await sessaoDe(k, de))?.etapa;
export const pedidosDe = async (k, de) => (await ctxDe(k).st.pedidosDoDia(ctxDe(k).st.hoje())).filter(p => p.telefone === de);
export const todosPedidos = (k) => ctxDe(k).st.pedidosDoDia(ctxDe(k).st.hoje());
// Avisos à equipe do cliente k enviados desde `antes` (um por pessoa da equipe)
export const aviso = (k, antes) => enviados.slice(antes).filter(x => FIC[k].equipe.includes(x.body.to)).map(x => ({ para: x.body.to, t: texto(x.body) }));
export const paraAlguemDaEquipe = (k, antes) => aviso(k, antes).length;
export const tudo = (r) => r.cliente.map(texto).join("\n");
export const cliente = novoCliente;
export const painelHtml = async (k) => (await pn.GET(new Request(`https://bot.teste/painel/${FIC[k].cfg.slug}`, { headers: { authorization: "Basic " + Buffer.from("x:" + FIC[k].senha).toString("base64") } }))).text();

// Painel de conversas (atendente assumindo) do cliente k
const cv = await import("../api/conversas.js");
const { idConversa } = await import("../lib/store.js");
export { idConversa };
const HOST = "https://bot.teste";
export const acaoConversa = (k, campos, usuario = "Ana") => cv.POST(new Request(`${HOST}/painel/${FIC[k].cfg.slug}/conversas/acao`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST, authorization: "Basic " + Buffer.from(`${usuario}:${FIC[k].senha}`).toString("base64") },
  body: new URLSearchParams({ csrf: pn.tokenCsrf(FIC[k].cfg.slug), ...campos }).toString(),
}));
export const verConversa = async (k, de) => (await cv.GET(new Request(`${HOST}/painel/${FIC[k].cfg.slug}/conversas/ver?id=${idConversa(de)}`, { headers: { authorization: "Basic " + Buffer.from("Ana:" + FIC[k].senha).toString("base64") } }))).json();

// Caminhos prontos até cada etapa (resposta de cada etapa na ordem do roteiro do ramo)
export const CAMINHO = {
  lanche: [["produto", "oi"], ["qtd", { l: "prod:xburguer" }], ["mais", { b: "q:2" }], ["g:observacao", { b: "mais:nao" }], ["g:modo", "sem cebola"],
    ["endereco", { b: "esc:modo:0" }], ["pagamento", "Rua das Flores, 123, Centro"], ["troco", { b: "pag:dinheiro" }], ["nome", "100"], ["confirmar", { b: "nome:ok" }]],
  salao: [["produto", "oi"], ["mais", "cabelo"], ["g:preferencia", { b: "mais:nao" }], ["g:profissional", "sábado de manhã"], ["nome", "tanto faz"], ["confirmar", { b: "nome:ok" }]],
  loja: [["g:categoria", "oi"], ["g:procura", { l: "esc:categoria:3" }], ["g:quantidade_aprox", "Tinta acrílica branca fosca 18 L"], ["g:recebimento", "2 latas"],
    ["nome", { b: "esc:recebimento:1" }], ["confirmar", { b: "nome:ok" }]],
};
import { T, BT, L } from "./ajuda.mjs";
const msg = (x) => typeof x === "string" ? T(x) : x.b ? BT(x.b) : L(x.l);
export async function irAte(k, de, etapa) {
  const caminho = k === "lancheFechado" ? CAMINHO.lanche : k === "salaoFechado" ? CAMINHO.salao : k === "lojaVazia" ? CAMINHO.loja : CAMINHO[k];
  for (const [e, m] of caminho) { await say(k, de, msg(m)); if (e === etapa) break; }
  const s = await sessaoDe(k, de);
  if (s?.etapa !== etapa) throw new Error(`${k}: não chegou em ${etapa} (está em ${s?.etapa})`);
  return s;
}
export async function fazerPedido(k, de) { await irAte(k, de, "confirmar"); return say(k, de, BT("ok")); }
export const cleanup = () => { for (const f of Object.values(FIC)) { const i = clientes.CLIENTES.indexOf(f.cfg); if (i >= 0) clientes.CLIENTES.splice(i, 1); } };
