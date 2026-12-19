// Registro de clientes: carrega clientes/index.js, valida, descobre o cliente pelo phone_number_id
// e monta o contexto (config + store prefixado + valores lidos das variáveis da Vercel pelo NOME).
import lista from "../clientes/index.js";
import { criarStore } from "./store.js";
import { log } from "./log.js";
import crypto from "node:crypto";
import { botPorId, ERROS_BOTS } from "./bots.js";
import { TEXTOS_PADRAO, problemasTexto, MAX_TITULO_RESUMO } from "./textos.js";
import { problemasComposicao } from "./instrucoes.js";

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
  else if (SLUGS_RESERVADOS.includes(c.slug)) e.push(`slug "${c.slug}" é reservado (rotas do sistema: ${SLUGS_RESERVADOS.join(", ")})`);
  // N-37: `ativo` explícito. Sem a linha, o cliente NÃO entra (antes valia como ativo: um template sem `ativo: false` nascia vivo)
  if (typeof c.ativo !== "boolean") e.push("falta ativo: true ou false (obrigatório; cliente novo nasce ativo: false)");
  if (!c.nome) e.push("falta nome");
  else if (String(c.nome).length > 60) e.push("nome: até 60 caracteres (vai na saudação)");
  // bot (ramo) treinado pelo MD: tem de existir e estar válido (ramos/<id>/instrucoes.md)
  const bot = c.bot ? botPorId(c.bot) : null;
  if (!c.bot) e.push('falta bot (id do ramo em ramos/<id>/instrucoes.md, ex.: "gas-agua")');
  else if (!bot) e.push(`${ERRO_BOT}"${c.bot}" não existe ou está inválido (ramos/${c.bot}/instrucoes.md)`);
  if (c.status != null && !["teste", "producao"].includes(c.status)) e.push('status: "teste" ou "producao"');
  if (c.status === "producao" && bot && bot.status !== "producao") e.push(`${ERRO_BOT}"${bot.id}" em teste: cliente em produção não pode usar o bot "${bot.id}" em teste (mude o status de um dos dois)`);
  // N-18 / BUG-22 / BUG-29: textos próprios do cliente passam pelas mesmas regras do MD (marcadores, LGPD, limite do WhatsApp)
  if (c.textos != null) {
    if (typeof c.textos !== "object" || Array.isArray(c.textos)) e.push("textos: objeto { chave: texto }");
    else {
      let ok = true;
      for (const [k, v] of Object.entries(c.textos)) {
        if (!Object.hasOwn(TEXTOS_PADRAO, k)) { e.push(`textos.${k}: chave de mensagem desconhecida`); ok = false; continue; }
        if (typeof v !== "string" || !v.trim()) { e.push(`textos.${k}: texto vazio`); ok = false; continue; }
        for (const p of problemasTexto(k, v, k === "tituloResumo" ? { limite: MAX_TITULO_RESUMO } : undefined)) { e.push(`textos.${k}: ${p}`); ok = false; }
      }
      if (ok && bot) for (const p of problemasComposicao(bot, c.textos)) e.push(`textos: ${p}`);
    }
  }
  if (c.ia != null) {
    if (typeof c.ia !== "object" || typeof c.ia.ativa !== "boolean") e.push("ia: { ativa: true | false }");
    else for (const [k, v] of Object.entries(c.ia)) if (k !== "ativa" && (!Object.hasOwn(IA_FAIXAS, k) || !(Number.isInteger(v) && v >= IA_FAIXAS[k][0] && v <= IA_FAIXAS[k][1]))) e.push(`ia.${k}: ${Object.hasOwn(IA_FAIXAS, k) ? `inteiro de ${IA_FAIXAS[k][0]} a ${IA_FAIXAS[k][1]}` : `desconhecido (aceitos: ativa, ${Object.keys(IA_FAIXAS).join(", ")})`}`);
  }
  // tamanhos que entram nas mensagens (BUG-29: o parser conta com estes máximos)
  if (c.privacidade?.contato && String(c.privacidade.contato).length > 200) e.push("privacidade.contato: até 200 caracteres");
  if (c.privacidade?.link && String(c.privacidade.link).length > 300) e.push("privacidade.link: até 300 caracteres");
  if (c.entrega?.previsao && String(c.entrega.previsao).length > 60) e.push("entrega.previsao: até 60 caracteres");
  if (c.entrega?.area && String(c.entrega.area).length > 120) e.push("entrega.area: até 120 caracteres");
  // produtos/pagamentos só são exigidos se o bot tem as etapas que os usam
  // (bot inexistente ou com MD inválido: não dá para saber; o erro é só o do bot, e o checklist aponta o MD, BUG-26)
  const usaProdutos = !!bot && bot.sequencia.includes("produto");
  const usaPagamento = !!bot && bot.sequencia.includes("pagamento");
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
    else if (String(p.nome).length > 60) e.push(`produto ${p.id}: nome com até 60 caracteres`);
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
  if (c.limites != null) for (const [kk, v] of Object.entries(c.limites)) if (!Object.hasOwn(LIMITES_PADRAO, kk) || !(Number.isInteger(v) && v >= 1 && v <= 100000)) e.push(`limites.${kk}: número inteiro de 1 a 100000`);
  return e;
}

// Erro de validação causado pelo bot (MD), não pela config do cliente: o checklist aponta o MD (BUG-26)
export const ERRO_BOT = "bot ";
export const erroDoBot = (msg) => String(msg).startsWith(ERRO_BOT);
// N-20: tetos da IA (padrões em lib/ia.js) e a faixa aceita na config
export const IA_FAIXAS = { maxPorDia: [1, 10000], maxPorContatoDia: [1, 100], disjuntorFalhas: [1, 50], pausaMin: [1, 1440] };

// N-3: limites por contato (cada cliente pode mudar em `limites` da config)
// N-35: avisosEquipeDia = teto de avisos à equipe por dia e por cliente (padrão 200, proposta: o valor final é do Thiago)
export const LIMITES_PADRAO = { msgsPorMinuto: 30, msgsPorDia: 300, pedidosPorDia: 5, avisosEquipeDia: 200 };
export const limites = (cfg) => ({ ...LIMITES_PADRAO, ...(cfg.limites || {}) });

// N-12: a mesma variável de senha/equipe/Pix em dois clientes ATIVOS = os dois ficam fora (falha fechada, como o phoneId).
// N-37: cliente inativo que repete variável de um ativo é recusado SOZINHO (o ativo continua no ar).
// F2: slugs que são rotas do sistema (/demo, /admin, /api) nunca viram cliente.
export const SLUGS_RESERVADOS = ["demo", "admin", "api"];
const CAMPOS_EXCLUSIVOS = ["senhaPainel", "equipe", "pix"];
const avisados = new Set();
export function conflitosEnv(lista) {
  const dono = new Map(), ruins = new Map();
  const ativos = lista.filter(c => c.ativo === true), inativos = lista.filter(c => c.ativo !== true);
  for (const c of ativos) for (const campo of CAMPOS_EXCLUSIVOS) for (const n of [].concat(c.env?.[campo] || [])) {
    const outro = dono.get(n);
    if (outro && outro !== c.slug) { ruins.set(c.slug, n); ruins.set(outro, n); } else dono.set(n, c.slug);
  }
  const doInativo = new Map();
  for (const c of inativos) for (const campo of CAMPOS_EXCLUSIVOS) for (const n of [].concat(c.env?.[campo] || [])) {
    if (dono.has(n) && dono.get(n) !== c.slug) ruins.set(c.slug, n); // só o inativo sai
    else if (doInativo.has(n) && doInativo.get(n) !== c.slug) { ruins.set(c.slug, n); ruins.set(doInativo.get(n), n); }
    else doInativo.set(n, c.slug);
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
export const clientePorSlug = (slug) => clientesValidos().find(c => c.slug === slug && c.ativo === true) || null;
export const clientePadrao = () => clientesValidos().find(c => c.ativo === true) || null;

// N-25 / BUG-26: o número é de um cliente cadastrado, mas a config (ou o bot) está inválida: quem é e por quê (sem dado pessoal)
export function clienteInvalidoPorPhoneId(phoneId) {
  if (!phoneId) return null;
  const validos = new Set(clientesValidos().map(c => c.slug));
  const c = CLIENTES.find(x => x && !validos.has(x.slug) && lerEnv(x.env?.phoneId) === String(phoneId));
  if (!c) return null;
  const erros = validarCliente(c);
  return { cliente: String(c.slug || "?").slice(0, 41), bot: String(c.bot || "").slice(0, 41), botInvalido: erros.some(erroDoBot), erros: erros.length };
}
for (const c of CLIENTES) if (c && ERROS_BOTS.some(b => b.id === c.bot)) log("bot_invalido", { bot: c.bot, cliente: c.slug }, "erro");

// N-19: senhas repetidas (ADMIN_SENHA igual a alguma senha de painel, ou dois painéis com a mesma senha). Compara SÓ hashes,
// em memória; nada é exibido nem guardado. Devolve { admin: [slugs com a senha do admin], clientes: Map slug -> [outros slugs] }.
const hashSenha = (v) => crypto.createHash("sha256").update("senha|" + v).digest("hex");
export function senhasRepetidas(env = process.env, lista = CLIENTES) {
  const ler = (ns) => { for (const n of [].concat(ns || [])) { const v = env[n]; if (v != null && String(v).trim() !== "") return String(v).trim(); } return ""; };
  const por = new Map();
  for (const c of lista) {
    const v = ler(c?.env?.senhaPainel); if (!v || !c?.slug) continue;
    const h = hashSenha(v); por.set(h, [...(por.get(h) || []), c.slug]);
  }
  const adm = String(env.ADMIN_SENHA ?? "").trim();
  const admin = adm ? [...(por.get(hashSenha(adm)) || [])] : [];
  const clientes = new Map();
  for (const slugs of por.values()) if (new Set(slugs).size > 1) for (const s of slugs) clientes.set(s, slugs.filter(x => x !== s));
  for (const s of admin) if (!clientes.has(s)) clientes.set(s, []);
  return { admin, clientes };
}

// Cliente dono do número que recebeu a mensagem. Desconhecido, inativo ou ambíguo = null.
// N-37: só clientes ativos disputam o número; um inativo com o mesmo phoneId não derruba o ativo.
export function clientePorPhoneId(phoneId) {
  if (!phoneId) return null;
  const achados = clientesValidos().filter(c => c.ativo === true && lerEnv(c.env.phoneId) === String(phoneId));
  if (achados.length > 1) { log("phone_id_em_mais_de_um_cliente", { clientes: achados.map(c => c.slug) }, "erro"); return null; }
  return achados[0] || null;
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
