// Registro de clientes: carrega clientes/index.js, valida, descobre o cliente pelo phone_number_id
// e monta o contexto (config + store prefixado + valores lidos das variáveis da Vercel pelo NOME).
import lista from "../clientes/index.js";
import { criarStore } from "./store.js";
import { log } from "./log.js";
import { botPorId } from "./bots.js";
import { TEXTOS_PADRAO } from "./textos.js";

export const CLIENTES = lista; // os testes acrescentam clientes fictícios aqui
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const HORA = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

// Valor da primeira variável (da lista de nomes) que existir e não estiver vazia
export function lerEnv(nomes) {
  for (const n of [].concat(nomes || [])) { const v = process.env[n]; if (v != null && String(v).trim() !== "") return String(v).trim(); }
  return "";
}
const numeros = (v) => String(v || "").split(",").map(s => s.replace(/\D/g, "")).filter(Boolean);

export function validarCliente(c) {
  const e = [];
  if (!c || typeof c !== "object") return ["config vazia"];
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(c.slug || "")) e.push("slug inválido (só a-z, 0-9 e '-')");
  if (!c.nome) e.push("falta nome");
  // bot (ramo) treinado pelo MD: tem de existir e estar válido (ramos/<id>/instrucoes.md)
  const bot = c.bot ? botPorId(c.bot) : null;
  if (!c.bot) e.push('falta bot (id do ramo em ramos/<id>/instrucoes.md, ex.: "gas-agua")');
  else if (!bot) e.push(`bot "${c.bot}" não existe ou está inválido (ramos/${c.bot}/instrucoes.md)`);
  if (c.status != null && !["teste", "producao"].includes(c.status)) e.push('status: "teste" ou "producao"');
  if (c.status === "producao" && bot && bot.status !== "producao") e.push(`cliente em produção não pode usar o bot "${bot.id}" em teste`);
  if (c.textos != null) for (const k of Object.keys(c.textos)) if (!(k in TEXTOS_PADRAO)) e.push(`textos.${k}: chave de mensagem desconhecida`);
  if (c.ia != null && (typeof c.ia !== "object" || typeof c.ia.ativa !== "boolean")) e.push("ia: { ativa: true | false }");
  // produtos/pagamentos só são exigidos se o bot tem as etapas que os usam
  const usaProdutos = !bot || bot.sequencia.includes("produto");
  const usaPagamento = !bot || bot.sequencia.includes("pagamento");
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: c.fuso }); } catch { e.push("fuso inválido"); }
  for (const campo of ["phoneId", "equipe", "senhaPainel"]) if (![].concat(c.env?.[campo] || []).length) e.push(`falta env.${campo}`);
  for (const campo of ["phoneId", "token", "equipe", "pix", "senhaPainel"]) for (const n of [].concat(c.env?.[campo] || []))
    if (!/^[A-Z][A-Z0-9_]*$/.test(n)) e.push(`env.${campo}: "${n}" não é nome de variável`);
  if (usaProdutos && (!Array.isArray(c.produtos) || !c.produtos.length)) e.push("sem produtos");
  const ids = new Set();
  for (const p of c.produtos || []) {
    if (!/^[a-z0-9_-]{1,40}$/.test(p.id || "")) e.push(`produto com id inválido: ${p.id}`);
    if (ids.has(p.id)) e.push(`produto repetido: ${p.id}`); ids.add(p.id);
    if (!p.nome || !(Number(p.preco) >= 0)) e.push(`produto ${p.id}: nome/preço`);
  }
  if ((usaPagamento || c.pagamentos != null) && (!Array.isArray(c.pagamentos) || !c.pagamentos.length || c.pagamentos.length > 3)) e.push("pagamentos: de 1 a 3 (são botões)");
  for (const p of c.pagamentos || []) if (!/^[a-z0-9_-]{1,20}$/.test(p.id || "") || !p.nome) e.push(`pagamento inválido: ${p.id}`);
  if ((usaProdutos || c.entrega != null) && !(Number(c.entrega?.taxa) >= 0)) e.push("entrega.taxa");
  if (c.horario) {
    // BUG-15: horário sem nenhum dia/faixa deixaria o bot sempre fechado ("Abrimos  às .")
    const semana = c.horario.semana;
    if (!semana || typeof semana !== "object" || !Object.values(semana).some(f => Array.isArray(f) && f.length)) e.push("horario.semana: nenhum dia com horário");
    for (const [d, faixas] of Object.entries(c.horario.semana || {})) {
      if (!DIAS.includes(d)) e.push(`horario.semana: dia "${d}"`);
      for (const f of faixas || []) if (!Array.isArray(f) || f.length !== 2 || !HORA.test(f[0]) || !HORA.test(f[1]) || f[0] >= f[1]) e.push(`horario ${d}: faixa inválida`);
    }
  }
  if (c.modeloAviso && (!/^[a-z0-9_]{1,512}$/.test(c.modeloAviso.nome || "") || !c.modeloAviso.idioma)) e.push("modeloAviso: nome/idioma");
  if (c.retencaoConversasDias != null && !(Number.isInteger(c.retencaoConversasDias) && c.retencaoConversasDias >= 1 && c.retencaoConversasDias <= 365)) e.push("retencaoConversasDias: 1 a 365");
  if (c.conversas != null && typeof c.conversas !== "boolean") e.push("conversas: true ou false");
  if (c.limites != null) for (const [kk, v] of Object.entries(c.limites)) if (!(kk in LIMITES_PADRAO) || !(Number.isInteger(v) && v >= 1 && v <= 100000)) e.push(`limites.${kk}: número inteiro de 1 a 100000`);
  return e;
}

// N-3: limites por contato (cada cliente pode mudar em `limites` da config)
export const LIMITES_PADRAO = { msgsPorMinuto: 30, msgsPorDia: 300, pedidosPorDia: 5 };
export const limites = (cfg) => ({ ...LIMITES_PADRAO, ...(cfg.limites || {}) });

// N-12: a mesma variável de senha/equipe/Pix em dois clientes = os dois ficam fora (falha fechada, como o phoneId).
const CAMPOS_EXCLUSIVOS = ["senhaPainel", "equipe", "pix"];
const avisados = new Set();
export function conflitosEnv(lista) {
  const dono = new Map(), ruins = new Map();
  for (const c of lista) for (const campo of CAMPOS_EXCLUSIVOS) for (const n of [].concat(c.env?.[campo] || [])) {
    const outro = dono.get(n);
    if (outro && outro !== c.slug) { ruins.set(c.slug, n); ruins.set(outro, n); } else dono.set(n, c.slug);
  }
  return ruins; // slug -> nome da variável repetida
}
export const clientesValidos = () => {
  const ok = CLIENTES.filter(c => validarCliente(c).length === 0);
  const ruins = conflitosEnv(ok);
  for (const [slug, n] of ruins) if (!avisados.has(slug + n)) { avisados.add(slug + n); log("variavel_em_mais_de_um_cliente", { cliente: slug, variavel: n }, "erro"); }
  return ruins.size ? ok.filter(c => !ruins.has(c.slug)) : ok;
};
// N-11: o painel só abre cliente ativo (inativo responde igual a inexistente)
export const clientePorSlug = (slug) => clientesValidos().find(c => c.slug === slug && c.ativo !== false) || null;
export const clientePadrao = () => clientesValidos()[0] || null;

// Cliente dono do número que recebeu a mensagem. Desconhecido, inativo ou ambíguo = null.
export function clientePorPhoneId(phoneId) {
  if (!phoneId) return null;
  const achados = clientesValidos().filter(c => lerEnv(c.env.phoneId) === String(phoneId));
  if (achados.length > 1) { log("phone_id_em_mais_de_um_cliente", { clientes: achados.map(c => c.slug) }, "erro"); return null; }
  const c = achados[0];
  return c && c.ativo !== false ? c : null;
}

const stores = new Map();
export function contexto(cfg, base = "") {
  if (!stores.has(cfg.slug)) stores.set(cfg.slug, criarStore(cfg.slug, { retencaoDias: cfg.retencaoDias, fuso: cfg.fuso, retencaoConversasDias: cfg.retencaoConversasDias }));
  return {
    cfg, slug: cfg.slug, st: stores.get(cfg.slug), base,
    conversas: cfg.conversas !== false, // registro de conversas para o dashboard (padrão: ligado)
    token: () => lerEnv(cfg.env.token) || lerEnv("WHATSAPP_TOKEN"),
    phoneId: () => lerEnv(cfg.env.phoneId),
    equipe: () => numeros(lerEnv(cfg.env.equipe)),
    pixChave: () => lerEnv(cfg.env.pix),
    senha: () => lerEnv(cfg.env.senhaPainel),
  };
}
