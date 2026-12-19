// Lógica do painel admin (sem HTTP): checklist de integração, alertas e gerador de config de cliente.
// Regra: variáveis de ambiente só são LIDAS para saber se existem (e o tamanho da senha); o valor nunca sai daqui.
import { CLIENTES, validarCliente, conflitosEnv, senhasRepetidas, erroDoBot } from "./clientes.js";
import { botPorId, ERROS_BOTS } from "./bots.js";
import { CHAVE_DA_ETAPA, CHAVES_MENSAGEM, VALIDACOES_PADRAO, textoEfetivo } from "./instrucoes.js";

export const MIN_SENHA = 20;
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const lista = (x) => [].concat(x || []);
const valorDe = (ns, env) => { for (const n of lista(ns)) { const v = env[n]; if (v != null && String(v).trim() !== "") return String(v).trim(); } return ""; };
export const temEnv = (ns, env = process.env) => valorDe(ns, env) !== "";
export const tamanhoEnv = (ns, env = process.env) => valorDe(ns, env).length; // só o tamanho, nunca o valor
export const redisEnv = (env = process.env) => !!((env.KV_REST_API_URL && env.KV_REST_API_TOKEN) || (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN));
export const envDoSlug = (slug) => String(slug).toUpperCase().replace(/-/g, "_");
export const situacao = (c) => (c?.ativo !== true ? "inativo" : c?.status === "producao" ? "producao" : "teste");
export const NOME_SITUACAO = { teste: "teste", producao: "produção", inativo: "inativo" };

const VERCEL = "Vercel › projeto › Settings › Environment Variables";
const PUBLICAR = "Depois publique de novo (variável nova só vale no próximo deploy).";
const umaDe = (ns) => lista(ns).length > 1 ? `uma destas: ${lista(ns).join(" ou ")}` : lista(ns)[0] || "(sem nome na config)";
// D2: qual nome está em uso (o 1º com valor). Nome que não é o 1º da lista = nome antigo, aceito (ex.: distribuidora-teste)
const usado = (ns, env) => lista(ns).find(n => env[n] != null && String(env[n]).trim() !== "") || "";
const detVar = (ns, env) => { const u = usado(ns, env); return !u ? `variável: ${umaDe(ns)}` : u === lista(ns)[0] ? `variável: ${u}` : `variável: ${u} (nome antigo, aceito; o novo é ${lista(ns)[0]})`; };

/** Variáveis globais do deploy (valem para todos os clientes). */
export function itensGlobais(env = process.env) {
  const it = (id, titulo, ok, faca, detalhe = "") => ({ id, titulo, estado: ok ? "ok" : "falta", detalhe, faca: ok ? "" : faca });
  const adm = tamanhoEnv("ADMIN_SENHA", env);
  return [
    it("g_token", "WHATSAPP_TOKEN (token geral da Cloud API)", temEnv("WHATSAPP_TOKEN", env), `${VERCEL}: criar WHATSAPP_TOKEN (token de usuário do sistema, Meta › Configurações do negócio › Usuários do sistema). ${PUBLICAR}`),
    it("g_app_secret", "APP_SECRET (assinatura do webhook)", temEnv("APP_SECRET", env), `${VERCEL}: criar APP_SECRET (Meta › app › Configurações do app › Básico › Chave secreta do app). Sem ela o webhook responde 503. ${PUBLICAR}`),
    it("g_verify", "VERIFY_TOKEN (verificação do webhook)", temEnv("VERIFY_TOKEN", env), `${VERCEL}: criar VERIFY_TOKEN (texto longo qualquer; o mesmo vai em Meta › WhatsApp › Configuration › Verify token). ${PUBLICAR}`),
    it("g_redis", "Banco (Upstash Redis)", redisEnv(env), `Vercel › projeto › Storage: ligar o Upstash Redis (cria KV_REST_API_URL e KV_REST_API_TOKEN). Sem banco o webhook e os painéis ficam desligados. ${PUBLICAR}`),
    it("g_admin", `ADMIN_SENHA com ${MIN_SENHA}+ caracteres`, adm >= MIN_SENHA, `${VERCEL}: ${adm ? "trocar" : "criar"} ADMIN_SENHA com ${MIN_SENHA} ou mais caracteres. ${PUBLICAR}`),
    senhasUnicas(env),
  ];
}
// N-19: senhas iguais (ADMIN_SENHA x painéis, painel x painel). Só os slugs aparecem, nunca o valor.
function senhasUnicas(env) {
  const r = senhasRepetidas(env);
  const grupos = [...new Set([...r.clientes].filter(([, o]) => o.length).map(([s, o]) => [s, ...o].sort().join(" = ")))];
  const ok = !r.admin.length && !grupos.length;
  const det = [r.admin.length ? `ADMIN_SENHA = painel de ${r.admin.join(", ")}` : "", ...grupos.map(g => `mesma senha: ${g}`)].filter(Boolean).join(" · ");
  return { id: "g_senhas", titulo: "Senhas diferentes (admin e cada painel)", estado: ok ? "ok" : "falta", detalhe: det,
    faca: ok ? "" : `${VERCEL}: troque as senhas repetidas por senhas diferentes (gerenciador de senhas, 32+ caracteres). Enquanto isso os painéis afetados${r.admin.length ? " e o admin" : ""} respondem 503 "senhas repetidas". ${PUBLICAR}` };
}

/**
 * Checklist de integração de um cliente. `ultimoWebhook`: hora (ms) do último webhook com mensagem, null = nunca,
 * undefined = banco indisponível. `hora(ms)` formata a hora. Devolve itens {id, titulo, estado, detalhe, faca}.
 * estado: "ok" (✅), "falta" (❌), "opcional" (opcional ausente) ou "info".
 */
export function checklist(cfg, { env = process.env, origem = "", ultimoWebhook, hora = (ms) => new Date(ms).toISOString() } = {}) {
  const itens = [], add = (id, titulo, ok, faca, detalhe = "", seFalta = "falta") => itens.push({ id, titulo, estado: ok ? "ok" : seFalta, detalhe, faca: ok ? "" : faca });
  const slug = cfg?.slug || "", ENV = envDoSlug(slug), arq = `clientes/${slug}/config.js`, e = cfg?.env || {};
  const erros = validarCliente(cfg);
  // BUG-26: erro que vem do MD do bot aponta o MD, não a config do cliente
  const doCliente = erros.filter(x => !erroDoBot(x)), mdBot = `ramos/${cfg?.bot || "<id>"}/instrucoes.md`;
  add("config", "Configuração válida", !erros.length,
    doCliente.length ? `Corrija ${arq} (o npm test aponta o erro) e publique.`
      : ERROS_BOTS.some(b => b.id === cfg?.bot) ? `A config do cliente está certa; o erro está no MD do bot: corrija ${mdBot} (veja /admin/bots e rode npm test) e publique.`
      : `O bot "${cfg?.bot || ""}" não existe: confira o campo bot em ${arq} ou crie o bot (npm run novo-bot) e publique.`,
    doCliente.length ? doCliente.join(" · ") : `bot: ${mdBot}`);
  const conflito = conflitosEnv(CLIENTES.filter(c => validarCliente(c).length === 0)).get(slug);
  if (conflito) add("conflito", "Variáveis exclusivas deste cliente", false, `A variável ${conflito} está em mais de um cliente (os dois ficam fora do ar). Use um nome só deste cliente em ${arq}.`);
  const bot = botPorId(cfg?.bot);
  const compat = !!bot && (cfg?.status !== "producao" || bot.status === "producao");
  add("bot", "Bot válido e com status compatível", compat,
    !bot ? `O bot "${cfg?.bot || ""}" não existe ou o MD está inválido: veja /admin/bots e corrija ramos/${cfg?.bot || "<id>"}/instrucoes.md (npm test).`
      : `Cliente em produção com bot em teste: mude o status do bot para producao no MD (com o OK do Thiago) ou o cliente para "teste".`,
    bot ? `${bot.nome} (${bot.id} v${bot.versao}, ${bot.status === "producao" ? "produção" : "teste"})` : "");

  add("phoneId", "Número (Phone number ID) configurado", temEnv(e.phoneId, env),
    `${VERCEL}: criar ${lista(e.phoneId)[0] || "WA_PHONE_ID__" + ENV} com o "Phone number ID" (Meta › app › WhatsApp › API Setup). ${PUBLICAR}`, detVar(e.phoneId, env));
  add("equipe", "Celular(es) da equipe", temEnv(e.equipe, env),
    `${VERCEL}: criar ${lista(e.equipe)[0] || "EQUIPE_WA__" + ENV} com os celulares no formato 55DDNNNNNNNNN, separados por vírgula. ${PUBLICAR}`, detVar(e.equipe, env));
  const tamSenha = tamanhoEnv(e.senhaPainel, env);
  add("senhaPainel", "Senha do painel do cliente", tamSenha > 0,
    `${VERCEL}: criar ${lista(e.senhaPainel)[0] || "PAINEL_SENHA__" + ENV} (senha que a equipe do cliente usa em /painel/${slug}). ${PUBLICAR}`, detVar(e.senhaPainel, env));
  const repetida = senhasRepetidas(env).clientes.get(slug);
  add("senhaUnica", "Senha do painel diferente das outras (N-19)", !repetida,
    `${VERCEL}: troque ${lista(e.senhaPainel)[0] || "PAINEL_SENHA__" + ENV} por uma senha só deste cliente (diferente da ADMIN_SENHA e das dos outros painéis). Enquanto for igual, o painel responde 503 "senhas repetidas". ${PUBLICAR}`,
    repetida ? `igual a: ${repetida.length ? repetida.join(", ") : "ADMIN_SENHA"}` : "");
  add("senhaForte", `Senha do painel com ${MIN_SENHA}+ caracteres`, tamSenha >= MIN_SENHA,
    `${VERCEL}: trocar ${lista(e.senhaPainel)[0] || "PAINEL_SENHA__" + ENV} por uma senha de ${MIN_SENHA} ou mais caracteres (em produção o painel fica desligado com senha curta). ${PUBLICAR}`);
  const usaPix = (cfg?.pagamentos || []).some(p => p.id === "pix");
  add("pix", "Chave Pix (opcional)", temEnv(e.pix, env),
    `Opcional${usaPix ? " (o cliente aceita Pix: sem a chave, a confirmação não mostra a chave)" : ""}: ${VERCEL}: criar ${lista(e.pix)[0] || "PIX_CHAVE__" + ENV}.`, lista(e.pix).length ? detVar(e.pix, env) : "", "opcional");
  const proprio = lista(e.token).filter(n => n !== "WHATSAPP_TOKEN");
  add("tokenProprio", "Token próprio do número (opcional)", temEnv(proprio, env),
    `Opcional: sem ele vale o WHATSAPP_TOKEN geral. Para um token só deste cliente: ${VERCEL}: criar ${proprio[0] || "WA_TOKEN__" + ENV}.`, "", "opcional");
  if (!temEnv(e.token, env) && !temEnv("WHATSAPP_TOKEN", env)) add("token", "Algum token da Cloud API", false, `${VERCEL}: criar WHATSAPP_TOKEN (geral) ou ${proprio[0] || "WA_TOKEN__" + ENV}. ${PUBLICAR}`);

  const link = `${origem}/api/webhook`;
  if (ultimoWebhook === undefined) itens.push({ id: "webhook", titulo: "Webhook já recebeu mensagem deste número", estado: "info", detalhe: "banco não configurado: não dá para saber", faca: "" });
  else add("webhook", "Webhook já recebeu mensagem deste número", !!ultimoWebhook,
    `Meta › app › WhatsApp › Configuration: Callback URL = ${link} · Verify token = o valor de VERIFY_TOKEN · em Webhook fields, assinar "messages". Depois mande "oi" de um celular cadastrado para o número de teste.`,
    ultimoWebhook ? `última mensagem: ${hora(ultimoWebhook)}` : "nenhuma mensagem recebida ainda");
  add("modeloAviso", "Modelo de aviso à equipe configurado", !!cfg?.modeloAviso?.nome,
    `Meta › WhatsApp Manager › Modelos de mensagem: criar um modelo (categoria utilidade) com 4 parâmetros (nº do pedido, nome, total, link) e pôr o nome em modeloAviso de ${arq}.`,
    cfg?.modeloAviso?.nome ? `modelo: ${cfg.modeloAviso.nome} (${cfg.modeloAviso.idioma || "pt_BR"}); a aprovação é conferida na Meta` : "");
  const dias = Object.entries(cfg?.horario?.semana || {}).filter(([, f]) => Array.isArray(f) && f.length).map(([d]) => d);
  add("horario", "Horário de funcionamento configurado", !!cfg?.horario && dias.length > 0,
    `Preencha horario.semana em ${arq} (sem horário o bot atende 24 h; se for de propósito, ignore este item).`, dias.length ? `dias: ${dias.join(", ")}` : "");
  add("privacidade", "Aviso de privacidade com contato ou link (N-7)", !!(cfg?.privacidade?.contato || cfg?.privacidade?.link),
    `Preencha privacidade.contato (ex.: "a gerência pelo (88) ...") e/ou privacidade.link (política do cliente) em ${arq}.`);
  add("ativo", "Cliente ativo", cfg?.ativo === true, `O bot fica em silêncio e o painel não abre. Com o OK do Thiago, mude ativo: true em ${arq} e publique.`);
  itens.push({ id: "status", titulo: "Status", estado: "info", detalhe: cfg?.status === "producao" ? "produção" : "teste (só o número de teste da Meta e celulares cadastrados)", faca: "" });
  for (const g of itensGlobais(env)) itens.push(g);
  return itens;
}

/** Alertas curtos de um cliente para a visão geral. `resumo` = st.resumoAdmin() ou null (sem banco). */
export function alertasCliente(cfg, resumo, env = process.env) {
  const a = [], e = cfg?.env || {};
  const erros = validarCliente(cfg);
  if (erros.length) a.push(`configuração inválida (${erros.length} erro${erros.length > 1 ? "s" : ""})`);
  const faltam = [["phoneId", e.phoneId], ["equipe", e.equipe], ["senhaPainel", e.senhaPainel]].filter(([, ns]) => !temEnv(ns, env)).map(([, ns]) => lista(ns)[0] || "?");
  if (!temEnv(e.token, env) && !temEnv("WHATSAPP_TOKEN", env)) faltam.push("WHATSAPP_TOKEN");
  if (faltam.length) a.push(`variável faltando: ${faltam.join(", ")}`);
  const tam = tamanhoEnv(e.senhaPainel, env);
  if (tam > 0 && tam < MIN_SENHA) a.push(`senha do painel fraca (menos de ${MIN_SENHA} caracteres)`);
  if (senhasRepetidas(env).clientes.has(cfg?.slug)) a.push("senha do painel repetida (igual à de outro painel ou à do admin): painel desligado");
  if (!temEnv(e.equipe, env) || resumo?.contadores?.equipe_vazia) a.push("equipe vazia: avisos de pedido não saem");
  if (resumo?.contadores?.aviso_falhou) a.push(`avisos que falharam hoje: ${resumo.contadores.aviso_falhou}`);
  // N-35: passou do teto diário de avisos à equipe (limites.avisosEquipeDia): os avisos acima dele não foram enviados
  if (resumo?.contadores?.avisos_suprimidos) a.push(`teto de avisos à equipe atingido hoje: ${resumo.contadores.avisos_suprimidos} aviso(s) não enviado(s) (confira o painel; limite em limites.avisosEquipeDia)`);
  if (resumo?.falhasNaFila) a.push(`mensagens com erro na fila: ${resumo.falhasNaFila}`);
  return a;
}

// ---------- página do bot (/admin/bots/<id>) ----------
const own = (o, k) => !!o && Object.hasOwn(o, k);
const NOME_ATRIBUTO = { rotulo: "rótulo", min: "mínimo", max: "máximo", formato: "formato", erro: "erro", opcoes: "opções" };
/**
 * Instruções de um bot já lido pelo parser, em seções simples para a tela (só texto: quem desenha escapa tudo).
 * Triagem na ordem do MD; etapa do motor sem texto no MD mostra o texto efetivo (padrão do tipo de atendimento ou do motor).
 */
export function secoesBot(bot) {
  const etapas = Array.isArray(bot?.etapas) ? bot.etapas : [];
  const triagem = etapas.map((e, i) => {
    if (e?.tipo) {
      const det = ["rotulo", "opcoes", "min", "max", "formato", "erro"].filter(a => e[a] != null && !(a === "rotulo" && e.rotulo === e.id))
        .map(a => [NOME_ATRIBUTO[a], Array.isArray(e[a]) ? e[a].join(" | ") : String(e[a])]);
      return { ordem: i + 1, id: String(e.id), tipo: e.tipo, texto: String(e.pergunta ?? ""), proprio: true, detalhes: det };
    }
    const chave = own(CHAVE_DA_ETAPA, e?.id) ? CHAVE_DA_ETAPA[e.id] : null;
    const det = e?.id === "nome" && own(bot.mensagens, "perguntaNomePerfil") ? [["com_perfil", bot.mensagens.perguntaNomePerfil]] : [];
    return { ordem: i + 1, id: String(e?.id ?? "?"), tipo: "motor", texto: chave ? String(textoEfetivo(bot, null, chave) ?? "") : "", proprio: !!chave && own(bot.mensagens, chave), detalhes: det };
  });
  const v = bot?.validacoes || {};
  return {
    tom: String(bot?.tom ?? ""),
    triagem,
    dados: (bot?.dados || []).map(d => ({ dado: String(d.dado), motivo: String(d.motivo ?? "") })),
    validacoes: Object.keys(VALIDACOES_PADRAO).map(k => ({ chave: k, valor: own(v, k) ? v[k] : VALIDACOES_PADRAO[k], padrao: VALIDACOES_PADRAO[k] })),
    repasse: { palavras: [...(bot?.repasse?.palavras || [])], frases: [...(bot?.repasse?.frases || [])],
      escolhas: (bot?.repasse?.escolhas || []).map(x => `${String(x.etapa).replace(/^g:/, "")} = ${x.opcao}`) },
    proibido: (bot?.proibido || []).map(String),
    mensagens: CHAVES_MENSAGEM.filter(k => own(bot?.mensagens, k)).map(k => [k, String(bot.mensagens[k])]),
    ia: String(bot?.instrucoesIA ?? ""),
  };
}

// ---------- busca, filtro e ordenação de /admin/clientes (no servidor, pela query string) ----------
export const ORDENS = { nome: "nome", pedidos: "pedidos hoje", webhook: "último webhook" };
const normal = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** Lê os filtros da URL (valores inválidos viram "sem filtro"). */
export function lerFiltros(params) {
  const g = (k) => String(params?.get?.(k) ?? "").slice(0, 60).trim();
  const bot = g("bot"), sit = g("situacao"), ordem = g("ordem");
  return { busca: g("busca"), bot: SLUG_RE.test(bot) ? bot : "", situacao: own(NOME_SITUACAO, sit) ? sit : "", ordem: own(ORDENS, ordem) ? ordem : "nome" };
}
/**
 * Filtra e ordena clientes. `resumos` = Map slug -> resumoAdmin (ou {erro}); sem número = vai para o fim.
 * Ordem: nome (A-Z), pedidos hoje (maior primeiro), último webhook (mais recente primeiro); empate = nome.
 */
export function filtrarClientes(lista, f, resumos = new Map()) {
  const b = normal(f?.busca);
  const ult = (c) => { const r = resumos.get(c?.slug); return r && !r.erro ? Math.max(r.ultimoWebhook || 0, r.ultimaEntrada || 0) : -1; };
  const ped = (c) => { const r = resumos.get(c?.slug); return r && !r.erro ? Number(r.pedidosHoje?.n || 0) : -1; };
  const porNome = (x, y) => normal(x?.nome || x?.slug).localeCompare(normal(y?.nome || y?.slug)) || String(x?.slug).localeCompare(String(y?.slug));
  const ord = f?.ordem === "pedidos" ? (x, y) => ped(y) - ped(x) || porNome(x, y) : f?.ordem === "webhook" ? (x, y) => ult(y) - ult(x) || porNome(x, y) : porNome;
  return lista.filter(c => (!b || normal(c?.nome).includes(b) || normal(c?.slug).includes(b)) && (!f?.bot || c?.bot === f.bot) && (!f?.situacao || situacao(c) === f.situacao)).sort(ord);
}

// ---------- gerador de config (/admin/novo-cliente) ----------
export const DIAS_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
export const PAGAMENTOS_BASE = { pix: { id: "pix", nome: "Pix" }, dinheiro: { id: "dinheiro", nome: "Dinheiro", troco: true }, cartao: { id: "cartao", nome: "Cartão na entrega" } };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const limpo = (s, max) => String(s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function sugerirSlug(nome) {
  const s = String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 41).replace(/-+$/, "");
  return s.length >= 2 ? s : "";
}

/** Nomes das variáveis da Vercel de um cliente novo. */
export function variaveisNovoCliente(slug, { pix = true } = {}) {
  const E = envDoSlug(slug);
  return { obrigatorias: [`WA_PHONE_ID__${E}`, `EQUIPE_WA__${E}`, `PAINEL_SENHA__${E}`], opcionais: [...(pix ? [`PIX_CHAVE__${E}`] : []), `WA_TOKEN__${E}`] };
}

/**
 * Gera o texto de clientes/<slug>/config.js a partir do formulário. Não grava nada.
 * d: { nome, slug, bot, dias[], abre, fecha, h24, taxa, pagamentos[], area }. Devolve { erros, texto, ... }.
 */
export function gerarConfig(d, { slugsExistentes = CLIENTES.map(c => c?.slug) } = {}) {
  const erros = [];
  const nome = limpo(d.nome, 60);
  if (nome.length < 2) erros.push("Nome: de 2 a 60 caracteres.");
  const slug = String(d.slug || "").trim() || sugerirSlug(nome);
  if (!SLUG_RE.test(slug)) erros.push("Slug: de 2 a 41 caracteres, só letras minúsculas, números e '-' (ex.: pizzaria-centro).");
  else if (slugsExistentes.includes(slug)) erros.push(`Slug: já existe um cliente "${slug}".`);
  const bot = botPorId(String(d.bot || ""));
  if (!bot) erros.push("Bot: escolha um bot válido da lista.");
  const h24 = !!d.h24;
  const dias = lista(d.dias).filter(x => DIAS_SEMANA.includes(x));
  const abre = String(d.abre || ""), fecha = String(d.fecha || "");
  if (!h24) {
    if (!dias.length) erros.push("Horário: marque ao menos um dia (ou 'atende 24 h').");
    if (!HHMM.test(abre) || !HHMM.test(fecha) || abre >= fecha) erros.push("Horário: abre e fecha no formato HH:MM, com abre antes de fecha.");
  }
  const taxa = Number(String(d.taxa ?? "0").replace(",", ".") || 0);
  if (!(taxa >= 0 && taxa <= 1000) || !/^\d{0,4}([.,]\d{1,2})?$/.test(String(d.taxa ?? "0").trim())) erros.push("Taxa de entrega: valor em reais de 0 a 1000 (ex.: 5 ou 5,50).");
  const pags = [...new Set(lista(d.pagamentos))].filter(p => p in PAGAMENTOS_BASE);
  const usaProdutos = bot ? bot.sequencia.includes("produto") : true;
  const usaPagamento = bot ? bot.sequencia.includes("pagamento") : true;
  if (usaPagamento && !pags.length) erros.push("Pagamentos: escolha de 1 a 3.");
  const area = limpo(d.area, 120);
  if (erros.length) return { erros, slug, nome };

  const E = envDoSlug(slug), J = (v) => JSON.stringify(v);
  const faixa = J([[abre, fecha]]);
  const semana = DIAS_SEMANA.map(x => `${x}: ${dias.includes(x) ? faixa : "[]"}`).join(", ");
  const L = [];
  L.push(`// Cliente ${slug}. Gerado pelo /admin/novo-cliente (equivale a \`npm run novo-cliente\`). Campos: clientes/_modelo/config.js e docs/clientes.md.`);
  L.push(`// REGRAS: só DADOS aqui (nada de token, senha, chave Pix ou telefone: esses ficam nas variáveis da Vercel).`);
  L.push(`export default {`);
  L.push(`  slug: ${J(slug)},`);
  L.push(`  nome: ${J(nome)},`);
  L.push(`  // Nasce desligado: só mude para true depois de conferir tudo (checklist em /admin/clientes/${slug}) e com o OK do Thiago.`);
  L.push(`  ativo: false,`);
  L.push(`  status: "teste",`);
  L.push(`  bot: ${J(bot.id)}, // ramos/${bot.id}/instrucoes.md`);
  L.push(`  fuso: "America/Fortaleza",`);
  L.push(``);
  L.push(`  // Nomes das variáveis da Vercel (os valores quem cola é o Thiago; nunca neste arquivo).`);
  L.push(`  env: {`);
  L.push(`    phoneId: "WA_PHONE_ID__${E}",`);
  L.push(`    token: ["WA_TOKEN__${E}", "WHATSAPP_TOKEN"],`);
  L.push(`    equipe: "EQUIPE_WA__${E}",`);
  L.push(`    pix: "PIX_CHAVE__${E}",`);
  L.push(`    senhaPainel: "PAINEL_SENHA__${E}",`);
  L.push(`  },`);
  if (usaProdutos) {
    L.push(``);
    L.push(`  // TROQUE pelos produtos reais (id curto, nome até 24 letras, preço em reais).`);
    L.push(`  produtos: [`);
    L.push(`    { id: "produto1", nome: "Produto exemplo 1", preco: 10.0, apelidos: [] },`);
    L.push(`    { id: "produto2", nome: "Produto exemplo 2", preco: 20.0 },`);
    L.push(`  ],`);
  }
  if (pags.length) L.push(`  pagamentos: ${J(pags.map(p => PAGAMENTOS_BASE[p])).replace(/"(\w+)":/g, "$1: ")},`);
  if (usaProdutos || (bot && bot.sequencia.includes("endereco"))) L.push(`  entrega: { taxa: ${taxa}, previsao: "30 a 50 minutos", area: ${J(area)} },`);
  if (!h24) {
    L.push(``);
    L.push(`  horario: {`);
    L.push(`    semana: { ${semana} },`);
    L.push(`    aceitarAgendado: true,`);
    L.push(`  },`);
  } else L.push(`  // sem horario: atende 24 h`);
  L.push(``);
  L.push(`  // Modelo aprovado na Meta para avisar a equipe fora da janela de 24 h (4 parâmetros). null = não usa.`);
  L.push(`  modeloAviso: { nome: "aviso_novo_pedido", idioma: "pt_BR" },`);
  L.push(`  retencaoDias: 90,`);
  L.push(`  conversas: true,`);
  L.push(`  retencaoConversasDias: 30,`);
  L.push(`  // N-7: preencha antes de ativar (contato do responsável e/ou link da política de privacidade).`);
  L.push(`  privacidade: { contato: "", link: "" },`);
  L.push(`  textos: {},`);
  L.push(`  ia: { ativa: false },`);
  L.push(`};`);
  const ident = "c_" + slug.replace(/-/g, "_");
  return {
    erros: [], slug, nome, bot: bot.id, texto: L.join("\n") + "\n",
    variaveis: variaveisNovoCliente(slug, { pix: pags.includes("pix") }),
    comando: `npm run novo-cliente -- ${slug} --bot ${bot.id} "${nome.replace(/["\\$`]/g, "")}"`,
    indice: [`import ${ident} from "./${slug}/config.js";`, `  ${ident},`],
  };
}
