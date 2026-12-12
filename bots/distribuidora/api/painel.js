// Painel dos pedidos do dia, um por cliente: /painel/<slug> (senha do cliente). /painel sem cliente = 404 (N-10).
// /painel/<slug>/falhas: mensagens que falharam ao processar (Reprocessar / Descartar).
// Autenticação, CSRF e limite de tentativas daqui são usados também pelo dashboard de conversas (api/conversas.js).
import crypto from "node:crypto";
import { clientePorSlug, clientePadrao, contexto, senhasRepetidas } from "../lib/clientes.js";
import { gerarCsrf, csrfValido } from "../lib/csrf.js";
import { linhasPedido, brl, pagNome, textoTroco } from "../lib/fluxo.js";
import { lerEntradas, textoRecebido, enviar } from "../lib/wa.js";
import { bancoOk, idConversa, naVercel } from "../lib/store.js";
import { enviarAoContato, processarValor, TENTATIVAS } from "./webhook.js";
import { mensagem } from "../lib/bots.js";
import { somaDias } from "../lib/tempo.js";
import { log } from "../lib/log.js";

const ST = { novo: "Novo", saiu: "Saiu para entrega", entregue: "Entregue", cancelado: "Cancelado" };
// BUG-24: rótulos de "saiu"/"entregue" vêm do MD do bot (padrão coerente com o tipo de atendimento: entrega, retirada...)
const rotulos = (cfg) => ({ ...ST, saiu: mensagem(cfg, "painelSaiu"), entregue: mensagem(cfg, "painelEntregue") });
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DIA = /^\d{4}-\d{2}-\d{2}$/;
// BUG-10: só data de calendário real (2026-13-45 e 2026-02-30 = hoje)
export const diaValido = (d) => { if (!DIA.test(d || "")) return false; const x = new Date(d + "T12:00:00Z"); return !isNaN(x) && x.toISOString().slice(0, 10) === d; };
const dataBR = (d) => d.split("-").reverse().slice(0, 2).join("/");
// N-6 / P3: cabeçalhos de segurança em toda resposta do painel e das conversas (o vercel.json repete os mesmos).
export const CABECALHOS_SEG = {
  "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
};
const CSP_PAINEL = "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
export function comSeg(resp) {
  for (const [k, v] of Object.entries(CABECALHOS_SEG)) resp.headers.set(k, v);
  if (!resp.headers.has("Content-Security-Policy")) resp.headers.set("Content-Security-Policy", CSP_PAINEL);
  if (!resp.headers.has("Cache-Control")) resp.headers.set("Cache-Control", "no-store");
  return resp;
}
// N-14: erro inesperado (ex.: Redis fora) = página "tente de novo" e log só com o código (sem chave nem texto do Redis)
export function erroPainel(err, onde) {
  log("erro_painel", { onde, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "erro");
  return new Response(`<!doctype html><meta charset="utf-8"><title>Erro temporário</title><p style="font:16px system-ui;padding:16px">⚠️ Não foi possível abrir agora (erro temporário). Tente de novo em instantes.</p>`,
    { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// Quais mudanças de status o painel aceita (as mesmas dos botões)
const PROXIMOS = { novo: ["saiu", "cancelado"], saiu: ["entregue", "cancelado"], entregue: [], cancelado: [] };
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();

// slug vem do caminho (/painel/<slug>) ou do parâmetro `c` (rewrite da Vercel); página: "" (pedidos) ou "falhas".
// BUG-16: qualquer segmento conta como slug (maiúscula ou "_" = cliente inexistente, nunca o cliente padrão).
function slugDe(request) {
  const u = new URL(request.url);
  const m = u.pathname.match(/^\/painel\/([^/]+)/);
  return (m && decodeURIComponent(m[1])) || u.searchParams.get("c") || "";
}
function paginaDe(request) {
  const u = new URL(request.url);
  return /^\/painel\/[a-z0-9-]+\/falhas\/?$/.test(u.pathname) || u.searchParams.get("p") === "falhas" ? "falhas" : "";
}
// Nome de quem está usando o painel: o "usuário" digitado na senha (a senha é única por cliente). Vazio = "equipe".
export function usuarioPainel(request) {
  const h = request.headers.get("authorization") || "";
  if (!h.startsWith("Basic ")) return "equipe";
  const dec = Buffer.from(h.slice(6), "base64").toString("utf8");
  const u = dec.slice(0, Math.max(0, dec.indexOf(":"))).replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 30);
  return u || "equipe";
}
// N-1: sem banco na Vercel, o painel não abre (e não cai na memória)
export const semBanco = () => new Response(`<!doctype html><meta charset="utf-8"><title>Banco não configurado</title><p style="font:16px system-ui;padding:16px">⚠️ <b>Banco não configurado.</b> O painel está desligado até as variáveis do Redis (<code>KV_REST_API_URL</code> e <code>KV_REST_API_TOKEN</code>) serem cadastradas na Vercel e o projeto ser publicado de novo.</p>`,
  { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

export function autorizado(request, ctx) {
  const senha = ctx.senha(); if (!senha) return false;
  const h = request.headers.get("authorization") || ""; if (!h.startsWith("Basic ")) return false;
  const dec = Buffer.from(h.slice(6), "base64").toString("utf8");
  const i = dec.indexOf(":"); if (i < 0) return false;
  const pass = dec.slice(i + 1); // tudo após o primeiro ":" (a senha pode conter ":")
  return crypto.timingSafeEqual(hash(pass), hash(senha)); // tempo constante
}

// Token CSRF do formulário (N-27): carimbo de tempo + parte aleatória + HMAC com a senha do cliente e o slug (lib/csrf.js).
const senhaDe = (slug) => { const cfg = clientePorSlug(slug); return cfg ? contexto(cfg).senha() : ""; };
export function tokenCsrf(slug = clientePadrao()?.slug, agora = Date.now()) { return gerarCsrf(senhaDe(slug), "painel:" + slug, agora); }
// Pedido vindo do próprio site (Origin/Referer do mesmo host; nunca "cross-site"). Usado também pelo admin.
export function origemOk(request) {
  const hosts = [new URL(request.url).host, request.headers.get("x-forwarded-host"), request.headers.get("host")].filter(Boolean);
  if ((request.headers.get("sec-fetch-site") || "") === "cross-site") return false;
  const origem = request.headers.get("origin") || request.headers.get("referer");
  if (origem) { try { if (!hosts.includes(new URL(origem).host)) return false; } catch { return false; } }
  return true;
}
export function csrfOk(request, f, slug) {
  if (!origemOk(request)) return false;
  return csrfValido(String(f.get("csrf") || ""), senhaDe(slug), "painel:" + slug);
}
// Limite de tentativas de senha: 10 erros em 15 min por IP (e por cliente) = bloqueio até o prazo acabar.
export const LIMITE_TENTATIVAS = 10, BLOQUEIO_SEG = 15 * 60;
const ipId = (request, slug) => {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
  return crypto.createHash("sha256").update(slug + "|" + ip).digest("hex").slice(0, 24); // não guarda o IP
};
// Cache curto, por instância, de "este IP entrou com a senha certa e não tem erros": evita 1 GET no Redis a cada
// atualização automática do dashboard (custo: 1 comando por ciclo). Qualquer senha errada do IP apaga o cache (o bloqueio
// continua valendo). 10 min = cobre o polling de 30 s da tela de conversas na mesma instância.
const okRecente = new Map(), OK_CACHE_MS = 600e3;
// N-19: senha deste painel igual à de outro painel ou à ADMIN_SENHA = painel desligado (503) para quem acerta a senha
// (quem erra vê o 401 de sempre, sem pista). Comparação por hash em lib/clientes.js (senhasRepetidas).
export const senhasRepetidasResp = () => new Response(`<!doctype html><meta charset="utf-8"><title>Senhas repetidas</title><p style="font:16px system-ui;padding:16px">⚠️ <b>Senhas repetidas.</b> A senha deste painel é igual à de outro acesso. O painel fica desligado até a senha ser trocada na Vercel (uma senha diferente para cada painel e para o admin) e o projeto ser publicado de novo.</p>`,
  { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
export async function entrar(request, ctx) {
  const id = ipId(request, ctx.slug);
  const certa = autorizado(request, ctx);
  if (certa && senhasRepetidas().clientes.has(ctx.slug)) { log("senhas_repetidas", { cliente: ctx.slug }, "erro"); return senhasRepetidasResp(); }
  if (certa && okRecente.get(id) > Date.now()) return null;
  const falhas = await ctx.st.falhasSenha(id);
  if (falhas >= LIMITE_TENTATIVAS) return new Response("Muitas tentativas de senha. Tente de novo em 15 minutos.", { status: 429, headers: { "Retry-After": String(BLOQUEIO_SEG) } });
  if (certa) { if (falhas) await ctx.st.limparFalhasSenha(id); else okRecente.set(id, Date.now() + OK_CACHE_MS); if (okRecente.size > 500) okRecente.clear(); return null; }
  okRecente.delete(id);
  if (request.headers.get("authorization")) { // o 1º acesso sem senha (o navegador ainda vai pedir) não conta
    const n = await ctx.st.registrarFalhaSenha(id, BLOQUEIO_SEG);
    if (n >= LIMITE_TENTATIVAS) log("painel_bloqueado", { cliente: ctx.slug }, "aviso");
  }
  return pedeSenha(ctx.slug);
}
// N-10: a mesma resposta para cliente existente, inexistente ou inativo (o realm repete o slug pedido, se for um slug válido)
const pedeSenha = (slug) => new Response("Senha necessária", { status: 401, headers: { "WWW-Authenticate": `Basic realm="Painel${/^[a-z0-9-]{1,41}$/.test(slug || "") ? " " + slug : ""}"` } });
export const MIN_SENHA = 20;
const html = (corpo, status = 200) => new Response(corpo, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

// Resolve o cliente. Sem slug = 404 pedindo o endereço completo (não revela nenhum cliente, N-10).
// Slug desconhecido ou cliente inativo = 401 igual ao de um cliente existente sem senha (N-10/N-11).
export function resolver(request, slug = slugDe(request)) {
  if (!slug) return { resp: new Response("Use o endereço completo do painel: /painel/<nome-do-cliente> (peça o endereço à Bravo).", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }) };
  const cfg = clientePorSlug(slug);
  if (!cfg) return { resp: pedeSenha(slug) };
  const ctx = contexto(cfg, new URL(request.url).origin);
  // N-1: sem banco não há limite de tentativas; sem a senha certa = 401 (igual a cliente inexistente, N-10),
  // com a senha certa = aviso "banco não configurado"
  if (!bancoOk()) return { resp: autorizado(request, ctx) ? semBanco() : pedeSenha(slug) };
  // N-9: em produção, senha com menos de 20 caracteres desliga o painel (quem tentar entrar vê o motivo)
  if (naVercel() && ctx.senha().length < MIN_SENHA) {
    if (!autorizado(request, ctx)) return { resp: pedeSenha(slug) }; // senha errada = 401 igual a cliente inexistente (N-10)
    log("senha_fraca", { cliente: cfg.slug }, "erro");
    return { resp: new Response(`<!doctype html><meta charset="utf-8"><title>Senha fraca</title><p style="font:16px system-ui;padding:16px">⚠️ <b>Senha do painel fraca</b> (menos de ${MIN_SENHA} caracteres). O painel fica desligado até a senha ser trocada na Vercel (variável da senha do painel deste cliente) e o projeto ser publicado de novo.</p>`,
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }) };
  }
  return { ctx };
}

export async function GET(request) {
  try { return comSeg(await getPainel(request)); } catch (err) { return comSeg(erroPainel(err, "painel_get")); }
}
export async function POST(request) {
  try { return comSeg(await postPainel(request)); } catch (err) { return comSeg(erroPainel(err, "painel_post")); }
}
async function getPainel(request) {
  const { resp, ctx } = resolver(request); if (resp) return resp;
  const { cfg, st, slug } = ctx;
  const negado = await entrar(request, ctx); if (negado) return negado;
  if (paginaDe(request) === "falhas") return paginaFalhas(request, ctx);
  const R = rotulos(cfg);
  const u = new URL(request.url); const dia = diaValido(u.searchParams.get("dia")) ? u.searchParams.get("dia") : st.hoje();
  const [lista, cont, nFalhas] = await Promise.all([st.pedidosDoDia(dia), st.contadores(["aviso_falhou", "equipe_vazia"], dia), st.contarFalhas()]);
  const avisosFalhos = cont.aviso_falhou;
  // BUG-04: pedido agendado aparece no dia da entrega e no dia em que foi feito; só conta no total do dia da entrega
  const doDia = lista.filter(p => !p.dia || p.dia === dia);
  const conta = (k) => doDia.filter(p => p.status === k).length;
  const totalDia = doDia.filter(p => p.status !== "cancelado").reduce((t, p) => t + Number(p.total || 0), 0);
  const outrosDias = lista.length - doDia.length;
  const semEquipe = !ctx.equipe().length;
  const hoje = st.hoje(), ant = somaDias(dia, -1), prox = somaDias(dia, 1);
  const nav = `<nav class="abas"><b>Pedidos</b>${ctx.conversas ? `<a href="/painel/${slug}/conversas">Conversas</a>` : ""}</nav><nav><a href="/painel/${slug}?dia=${ant}">← dia anterior</a><a href="/painel/${slug}">hoje</a>${dia < hoje ? `<a href="/painel/${slug}?dia=${prox}">próximo dia →</a>` : ""}</nav>`;
  const csrf = tokenCsrf(slug);
  const card = (p) => `<article class="p ${esc(p.status)}">
    <header><b>#${p.n}</b><span class="st">${esc(R[p.status] || p.status)}</span>${p.agendado ? `<span class="st ag">⏰ a partir das ${esc(p.agendado)}</span>` : ""}${p.dia && p.dia !== dia ? `<span class="st ag">📅 agendado para ${esc(dataBR(p.dia))}</span>` : p.diaPedido && p.diaPedido !== dia ? `<span class="st ag">📅 feito em ${esc(dataBR(p.diaPedido))}</span>` : ""}${p.canceladoPor === "cliente" ? `<span class="st nao">❌ cancelado pelo cliente no WhatsApp</span>` : ""}${p.pediuCancelar && p.status === "saiu" ? `<span class="st nao">⚠️ cliente pediu para cancelar: fale com ele</span>` : ""}${p.apagarAposConcluir ? `<span class="st nao">🗑️ cliente pediu para apagar os dados: some ao concluir</span>` : ""}${p.avisoFalhou?.length ? `<span class="st nao">⚠️ aviso não entregue (${esc(p.avisoFalhou.map(q => q === "cliente" ? "cliente" : "equipe").join(" e "))})</span>` : ""}<time>${new Date(p.criadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: cfg.fuso })}</time></header>
    <pre>${esc(linhasPedido(p, cfg))}</pre>${p.itens?.length || "pagamento" in p ? `<div class="tot">${brl(p.total)} · ${esc(pagNome(cfg, p.pagamento))}${p.troco ? ` · troco p/ ${esc(textoTroco(p.troco))}` : ""}</div>` : ""}
    ${p.anonimizadoEm ? `<div class="anon">Dados pessoais apagados a pedido do cliente (LGPD)</div>` : `<div>👤 ${esc(p.nomeCliente)} · <a href="https://wa.me/${esc(p.telefone)}" target="_blank" rel="noopener">WhatsApp</a>${ctx.conversas && p.telefone ? ` · <a href="/painel/${slug}/conversas?id=${idConversa(p.telefone)}">Ver conversa</a>` : ""}</div>
    ${"endereco" in p || p.local ? `<div>📍 ${esc(p.endereco || "(localização)")}${p.referencia ? ` · Ref.: ${esc(p.referencia)}` : ""}${p.mapa ? ` · <a href="${esc(p.mapa)}" target="_blank" rel="noopener">mapa</a>` : ""}</div>` : ""}`}
    <form method="post" action="/painel/${slug}"><input type="hidden" name="n" value="${p.n}"><input type="hidden" name="dia" value="${dia}"><input type="hidden" name="csrf" value="${csrf}">
      ${p.status === "novo" ? `<button name="status" value="saiu">${esc(R.saiu)}</button>` : ""}
      ${p.status === "saiu" ? `<button name="status" value="entregue">${esc(R.entregue)}</button>` : ""}
      ${p.status !== "cancelado" && p.status !== "entregue" ? `<button class="sec" name="status" value="cancelado">Cancelar</button>` : ""}
    </form></article>`;
  return html(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60"><title>Pedidos · ${esc(cfg.nome)}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:15px system-ui,sans-serif;background:#f4f3ef;color:#151515}@media(prefers-color-scheme:dark){body{background:#151515;color:#eee}.p{background:#222!important;border-color:#333!important}}
main{max-width:900px;margin:0 auto;padding:16px}h1{font-size:20px;margin:0 0 4px}.resumo{color:#777;margin-bottom:12px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.p{background:#fff;border:1px solid #ddd;border-left:5px solid #e0a200;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:5px}.p.saiu{border-left-color:#2f6fb5}.p.entregue{border-left-color:#2e7d4f;opacity:.75}.p.cancelado{border-left-color:#999;opacity:.5}
.p header{display:flex;gap:8px;align-items:center}.st{font-size:12px;padding:2px 8px;border-radius:99px;background:#0001}time{margin-left:auto;color:#888;font-size:13px}pre{margin:0;font:inherit;white-space:pre-wrap}.tot{font-weight:600}
form{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}a{color:#2f6fb5}nav{margin:6px 0 10px}nav a{margin-right:14px}.totdia{color:inherit}.ag{background:#fff3cd;color:#7a5600}.anon{color:#888;font-style:italic}.alerta{background:#fde8e8;color:#8a1c1c;border-radius:8px;padding:8px 12px;margin-bottom:12px}.nao{background:#fde8e8;color:#8a1c1c}.abas{display:flex;gap:16px;font-size:16px;margin-bottom:6px}</style></head>
<body><main><h1>${esc(cfg.nome)} · pedidos de ${dia.split("-").reverse().join("/")}</h1>${nav}<div class="resumo"><b class="totdia">Total do dia: ${brl(totalDia)}</b> (sem cancelados) · ${doDia.length} pedido(s)${outrosDias ? ` + ${outrosDias} agendado(s) para outro dia` : ""} · novos ${conta("novo")} · ${esc(R.saiu.toLowerCase())} ${conta("saiu")} · ${esc(R.entregue.toLowerCase())} ${conta("entregue")} · atualiza sozinho a cada 60 s</div>
${nFalhas ? `<div class="alerta">⚠️ <b>${nFalhas} mensage${nFalhas > 1 ? "ns" : "m"} com erro</b> (o robô não conseguiu processar). <a href="/painel/${slug}/falhas">Ver e reprocessar</a></div>` : ""}
${semEquipe || cont.equipe_vazia ? `<div class="alerta">⚠️ <b>Nenhum número da equipe configurado</b> na Vercel: avisos de pedido e de "pediu atendente" não estão sendo enviados${cont.equipe_vazia ? ` (${cont.equipe_vazia} neste dia)` : ""}. Acompanhe por este painel e peça à Bravo para preencher.</div>` : ""}
${avisosFalhos ? `<div class="alerta">⚠️ Avisos à equipe que falharam neste dia: <b>${avisosFalhos}</b>. Confira os pedidos por aqui.</div>` : `<div class="resumo">Avisos à equipe que falharam neste dia: 0</div>`}
<div class="g">${lista.map(card).join("") || "<p>Nenhum pedido neste dia.</p>"}</div></main></body></html>`);
}

async function postPainel(request) {
  const { resp, ctx } = resolver(request); if (resp) return resp;
  const { cfg, st, slug } = ctx;
  const negado = await entrar(request, ctx); if (negado) return negado;
  const f = new URLSearchParams(await request.text());
  if (!csrfOk(request, f, slug)) return new Response("Pedido recusado (origem inválida). Recarregue o painel.", { status: 403 });
  if (paginaDe(request) === "falhas") return acaoFalha(request, ctx, f);
  const n = f.get("n") || "", novo = f.get("status") || "";
  if (!/^\d{1,9}$/.test(n) || !Object.hasOwn(ST, novo)) return new Response("Dados inválidos", { status: 400 });
  const p = await st.getPedido(n);
  if (!p) return new Response("Pedido não encontrado", { status: 404 });
  if (!(PROXIMOS[p.status] || []).includes(novo)) return new Response("Mudança de status não permitida", { status: 409 });
  p.status = novo; p.atualizadoEm = new Date().toISOString(); await st.salvarPedido(p);
  if (novo === "cancelado") await st.descontarCancelado(p).catch(err => log("historico_falhou", { cliente: slug, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "aviso"));
  // avisa o cliente (só funciona dentro da janela de 24 h da Meta; falha só vai para o log)
  const chave = { saiu: "statusSaiu", entregue: "statusEntregue" }[novo];
  if (chave && p.telefone) {
    const texto = mensagem(cfg, chave, { n: p.n });
    try { // quem pediu para apagar os dados não volta a ter histórico de conversa
      if (p.apagarAposConcluir) await enviar(ctx, p.telefone, { tipo: "texto", texto });
      else await enviarAoContato(ctx, p.telefone, { tipo: "texto", texto }, { garantirMeta: true });
    } catch (err) { log("aviso_status_cliente_falhou", { cliente: slug, pedido: p.n, codigo: err.code ?? null }, "aviso"); }
  }
  // BUG-06: o cliente pediu para apagar os dados com este pedido em aberto: concluído, anonimiza agora
  if (p.apagarAposConcluir && (novo === "entregue" || novo === "cancelado")) { await st.anonimizarPedido(p); log("pedido_anonimizado_apos_concluir", { cliente: slug, pedido: p.n }); }
  const dia = diaValido(f.get("dia")) ? f.get("dia") : "";
  return new Response(null, { status: 303, headers: { Location: `/painel/${slug}` + (dia ? `?dia=${dia}` : "") } });
}

// ---------- fila de falhas ----------
const mascarar = (tel) => { const d = String(tel || "").replace(/\D/g, ""); return d.length > 4 ? "•••" + d.slice(-4) : "•••"; };
async function paginaFalhas(request, ctx) {
  const { cfg, slug } = ctx;
  const lista = await ctx.st.falhas();
  const r = new URL(request.url).searchParams.get("r");
  const msg = { ok: "Mensagem reprocessada com sucesso.", erro: "Falhou de novo. A mensagem continua na lista.", desc: "Mensagem descartada.", sumiu: "Essa mensagem já não está na lista." }[r] || "";
  const csrf = tokenCsrf(slug);
  const hora = (ms) => new Date(ms).toLocaleString("pt-BR", { timeZone: cfg.fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const item = (f) => {
    const m = f.value?.messages?.[0] || {};
    const e = lerEntradas({ ...f.value, messages: [m] })[0] || {};
    return `<article class="p"><header><b>${esc(hora(f.em))}</b><span class="st">${esc(f.motivo)}</span><span class="st">${esc(m.type || "?")}</span></header>
      <div>👤 ${esc(e.nome || "")} · ${esc(mascarar(f.wa))}</div><pre>${esc(textoRecebido(m, e))}</pre>
      <form method="post" action="/painel/${slug}/falhas"><input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="id" value="${esc(f.id)}">
      <button name="acao" value="reprocessar">Reprocessar</button><button class="sec" name="acao" value="descartar">Descartar</button></form></article>`;
  };
  return html(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mensagens com erro · ${esc(cfg.nome)}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:15px system-ui,sans-serif;background:#f4f3ef;color:#151515}@media(prefers-color-scheme:dark){body{background:#151515;color:#eee}.p{background:#222!important;border-color:#333!important}}
main{max-width:900px;margin:0 auto;padding:16px}h1{font-size:20px}.p{background:#fff;border:1px solid #ddd;border-left:5px solid #c0392b;border-radius:10px;padding:10px 12px;margin-bottom:10px;display:flex;flex-direction:column;gap:5px}
header{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.st{font-size:12px;padding:2px 8px;border-radius:99px;background:#0001}pre{margin:0;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}form{display:flex;gap:6px}
button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}a{color:#2f6fb5}.ok{background:#e6f4ea;border-radius:8px;padding:8px 12px;margin-bottom:10px}</style></head>
<body><main><nav><a href="/painel/${slug}">← Pedidos</a></nav><h1>Mensagens com erro · ${esc(cfg.nome)}</h1>
<p>Mensagens que o robô não conseguiu processar depois de ${TENTATIVAS} tentativas. <b>Reprocessar</b> passa a mensagem pelo robô de novo (um pedido já gravado não é duplicado). <b>Descartar</b> tira da lista. Ficam aqui por até 7 dias.</p>
${msg ? `<div class="ok">${esc(msg)}</div>` : ""}${lista.map(item).join("") || "<p>Nenhuma mensagem com erro.</p>"}</main></body></html>`);
}
async function acaoFalha(request, ctx, f) {
  const id = f.get("id") || "", acao = f.get("acao") || "";
  const volta = (r) => new Response(null, { status: 303, headers: { Location: `/painel/${ctx.slug}/falhas?r=${r}` } });
  if (!/^[0-9a-f-]{36}$/.test(id) || !["reprocessar", "descartar"].includes(acao)) return new Response("Dados inválidos", { status: 400 });
  const item = (await ctx.st.falhas()).find(x => x.id === id);
  if (!item) return volta("sumiu");
  if (acao === "descartar") { await ctx.st.removerFalha(id); log("falha_descartada", { cliente: ctx.slug }); return volta("desc"); }
  const { reenviar } = await processarValor(item.value, ctx.base, { reprocessar: true, ctx });
  if (reenviar) return volta("erro");
  await ctx.st.removerFalha(id); log("falha_reprocessada", { cliente: ctx.slug });
  return volta("ok");
}
