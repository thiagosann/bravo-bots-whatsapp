// IA opcional (DESLIGADA por padrão). Lê o texto livre do cliente e devolve intenção e itens no formato do roteiro;
// o roteiro (lib/fluxo.js) continua decidindo, perguntando o que falta e pedindo a confirmação.
// Liga só com as três coisas: IA_ATIVA=1 e ANTHROPIC_API_KEY na Vercel + `ia: { ativa: true }` na config do cliente.
// Qualquer falha (sem chave, timeout, erro HTTP, recusa, JSON inválido) = null, e o roteiro segue como sem IA.
// Vai para a API só o texto da mensagem (nada de telefone, nome do perfil ou endereço) + instruções do MD + catálogo.
// Custo: cada chamada é cobrada pela Anthropic (preço do modelo em docs/custos.md, [A CONFIRMAR]); ligar só com OK do Thiago.
import { botDe } from "./bots.js";
import { log } from "./log.js";

export const MODELO_IA = "claude-haiku-5-5";
export const URL_IA = "https://api.anthropic.com/v1/messages";
const VERSAO_API = "2026-10-21";
const TIMEOUT_PADRAO = 2500;

export const iaLigada = (cfg, env = process.env) =>
  env.IA_ATIVA === "1" && !!String(env.ANTHROPIC_API_KEY || "").trim() && cfg?.ia?.ativa === true && !!botDe(cfg).temPedido;

const ESQUEMA = {
  type: "object", additionalProperties: false, required: ["intencao", "itens"],
  properties: {
    intencao: { type: "string", enum: ["pedido", "atendente", "outro"] },
    itens: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "qtd"], properties: { id: { type: "string" }, qtd: { type: "integer" } } } },
  },
};

/** Corpo da chamada (exportado para o teste conferir o que sai). */
export function montarChamada(texto, cfg) {
  const b = botDe(cfg);
  const catalogo = (cfg.produtos || []).map(p => `- id "${p.id}": ${p.nome}${p.apelidos?.length ? ` (também chamado: ${p.apelidos.join(", ")})` : ""}`).join("\n");
  const system = [
    `Você interpreta mensagens de clientes de "${cfg.nome}" no WhatsApp. Ramo: ${b.ramo}.`,
    "Responda só com o JSON pedido: a intenção e os itens do catálogo (id e quantidade). Não escreva texto para o cliente.",
    "Use apenas ids do catálogo abaixo. Na dúvida sobre o produto, devolva itens vazio. Quantidade não dita = 1.",
    b.instrucoesIA ? `Instruções do bot:\n${b.instrucoesIA}` : "",
    b.tom ? `Tom do atendimento (contexto):\n${b.tom}` : "",
    b.proibido.length ? `O bot não pode:\n${b.proibido.map(x => "- " + x).join("\n")}` : "",
    `Catálogo:\n${catalogo}`,
  ].filter(Boolean).join("\n\n");
  return {
    model: MODELO_IA, max_tokens: 400,
    thinking: { type: "disabled" }, // extração simples: sem raciocínio estendido (mais rápido e barato)
    output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA } },
    system,
    messages: [{ role: "user", content: String(texto || "").slice(0, 500) }],
  };
}

/**
 * @returns {Promise<null | {intencao: "pedido"|"atendente"|"outro", itens: {id, qtd}[]}>}
 * Itens já filtrados pelo catálogo (id existente, quantidade inteira de 1 a 99). Nunca lança.
 */
export async function interpretar(texto, cfg, { env = process.env, fetch: f = globalThis.fetch, timeoutMs, cliente = cfg?.slug } = {}) {
  if (!iaLigada(cfg, env)) return null;
  const limite = Math.min(8000, Math.max(500, Number(timeoutMs ?? env.IA_TIMEOUT_MS ?? TIMEOUT_PADRAO) || TIMEOUT_PADRAO));
  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), limite);
  const inicio = Date.now();
  try {
    const r = await f(URL_IA, {
      method: "POST", signal: ctrl.signal,
      headers: { "content-type": "application/json", "x-api-key": String(env.ANTHROPIC_API_KEY).trim(), "anthropic-version": VERSAO_API },
      body: JSON.stringify(montarChamada(texto, cfg)),
    });
    if (!r.ok) { log("ia_falhou", { cliente, motivo: "http_" + r.status }, "aviso"); return null; }
    const corpo = await r.json();
    if (corpo?.stop_reason === "refusal") { log("ia_falhou", { cliente, motivo: "recusa" }, "aviso"); return null; }
    const bloco = (corpo?.content || []).find(c => c.type === "text");
    const dados = JSON.parse(bloco?.text || "");
    const intencao = ["pedido", "atendente", "outro"].includes(dados?.intencao) ? dados.intencao : "outro";
    const ids = new Set((cfg.produtos || []).map(p => p.id));
    const itens = (Array.isArray(dados?.itens) ? dados.itens : [])
      .filter(i => ids.has(i?.id) && Number.isInteger(i?.qtd) && i.qtd >= 1 && i.qtd <= 99)
      .map(i => ({ id: i.id, qtd: i.qtd }));
    log("ia_ok", { cliente, intencao, itens: itens.length, ms: Date.now() - inicio });
    return { intencao, itens };
  } catch (err) {
    log("ia_falhou", { cliente, motivo: err?.name === "AbortError" ? "timeout" : "erro" }, "aviso");
    return null;
  } finally { clearTimeout(relogio); }
}

// ---------- tetos de custo (N-20) e cache por mensagem (N-22) ----------
// Padrões (cada cliente pode mudar em `ia` da config; faixas em lib/clientes.js IA_FAIXAS):
//   maxPorDia: chamadas por cliente por dia · maxPorContatoDia: por contato por dia
//   disjuntorFalhas: falhas seguidas que pausam a IA · pausaMin: minutos de pausa
export const TETOS_IA = { maxPorDia: 100, maxPorContatoDia: 5, disjuntorFalhas: 5, pausaMin: 10 };
export const tetosIA = (cfg) => ({ ...TETOS_IA, ...Object.fromEntries(Object.entries(cfg?.ia || {}).filter(([k]) => Object.hasOwn(TETOS_IA, k))) });

/**
 * O que o webhook chama. Mesma mensagem (mesmo id: reenvio da Meta ou "Reprocessar" do painel) = resultado guardado, sem
 * chamar a API de novo. Acima do teto do dia (cliente ou contato) ou com o disjuntor aberto = null sem chamar (o roteiro segue).
 * Nunca lança por causa da IA; erro do banco sobe (o webhook trata como qualquer falha de processamento).
 */
export async function consultarIA(ctx, e, { interpretarFn = interpretar } = {}) {
  const { st, cfg, slug } = ctx;
  const guardada = e.id ? await st.lerIA(e.id) : undefined;
  if (guardada !== undefined) { log("ia_repetida_sem_chamar", { cliente: slug }); return guardada; }
  const t = tetosIA(cfg);
  const uso = await st.usoIA(e.de);
  const motivo = uso.pausada ? "disjuntor" : uso.dia >= t.maxPorDia ? "teto_cliente_dia" : uso.contato >= t.maxPorContatoDia ? "teto_contato_dia" : "";
  if (motivo) { log("ia_bloqueada", { cliente: slug, motivo }, "aviso"); await st.somar("ia_bloqueada"); return null; }
  await st.contarIA(e.de);
  const r = await interpretarFn(e.texto, cfg, { cliente: slug });
  if (r) await st.iaOk();
  else if (await st.iaFalhou(t.disjuntorFalhas, t.pausaMin * 60)) log("ia_pausada", { cliente: slug, falhas: t.disjuntorFalhas, minutos: t.pausaMin }, "erro");
  if (e.id) await st.guardarIA(e.id, r);
  return r;
}
