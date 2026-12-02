// Registro de clientes: carrega clientes/index.js, valida, descobre o cliente pelo phone_number_id
// e monta o contexto (config + store prefixado + valores lidos das variáveis da Vercel pelo NOME).
import lista from "../clientes/index.js";
import { criarStore } from "./store.js";
import { log } from "./log.js";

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
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: c.fuso }); } catch { e.push("fuso inválido"); }
  for (const campo of ["phoneId", "equipe", "senhaPainel"]) if (![].concat(c.env?.[campo] || []).length) e.push(`falta env.${campo}`);
  for (const campo of ["phoneId", "token", "equipe", "pix", "senhaPainel"]) for (const n of [].concat(c.env?.[campo] || []))
    if (!/^[A-Z][A-Z0-9_]*$/.test(n)) e.push(`env.${campo}: "${n}" não é nome de variável`);
  if (!Array.isArray(c.produtos) || !c.produtos.length) e.push("sem produtos");
  const ids = new Set();
  for (const p of c.produtos || []) {
    if (!/^[a-z0-9_-]{1,40}$/.test(p.id || "")) e.push(`produto com id inválido: ${p.id}`);
    if (ids.has(p.id)) e.push(`produto repetido: ${p.id}`); ids.add(p.id);
    if (!p.nome || !(Number(p.preco) >= 0)) e.push(`produto ${p.id}: nome/preço`);
  }
  if (!Array.isArray(c.pagamentos) || !c.pagamentos.length || c.pagamentos.length > 3) e.push("pagamentos: de 1 a 3 (são botões)");
  for (const p of c.pagamentos || []) if (!/^[a-z0-9_-]{1,20}$/.test(p.id || "") || !p.nome) e.push(`pagamento inválido: ${p.id}`);
  if (!(Number(c.entrega?.taxa) >= 0)) e.push("entrega.taxa");
  if (c.horario) {
    for (const [d, faixas] of Object.entries(c.horario.semana || {})) {
      if (!DIAS.includes(d)) e.push(`horario.semana: dia "${d}"`);
      for (const f of faixas || []) if (!Array.isArray(f) || f.length !== 2 || !HORA.test(f[0]) || !HORA.test(f[1]) || f[0] >= f[1]) e.push(`horario ${d}: faixa inválida`);
    }
  }
  if (c.modeloAviso && (!/^[a-z0-9_]{1,512}$/.test(c.modeloAviso.nome || "") || !c.modeloAviso.idioma)) e.push("modeloAviso: nome/idioma");
  if (c.retencaoConversasDias != null && !(Number.isInteger(c.retencaoConversasDias) && c.retencaoConversasDias >= 1 && c.retencaoConversasDias <= 365)) e.push("retencaoConversasDias: 1 a 365");
  if (c.conversas != null && typeof c.conversas !== "boolean") e.push("conversas: true ou false");
  return e;
}

export const clientesValidos = () => CLIENTES.filter(c => validarCliente(c).length === 0);
export const clientePorSlug = (slug) => clientesValidos().find(c => c.slug === slug) || null;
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
