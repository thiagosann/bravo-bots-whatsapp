// Painel dos pedidos do dia, um por cliente: /painel/<slug> (senha do cliente). /painel redireciona para o padrão.
import crypto from "node:crypto";
import { clientePorSlug, clientePadrao, contexto } from "../lib/clientes.js";
import { linhasItens, brl, pagNome } from "../lib/fluxo.js";
import { enviar } from "../lib/wa.js";
import { TEXTOS_PADRAO, preencher } from "../lib/textos.js";
import { somaDias } from "../lib/tempo.js";
import { log } from "../lib/log.js";

const ST = { novo: "Novo", saiu: "Saiu para entrega", entregue: "Entregue", cancelado: "Cancelado" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DIA = /^\d{4}-\d{2}-\d{2}$/;

// Quais mudanças de status o painel aceita (as mesmas dos botões)
const PROXIMOS = { novo: ["saiu", "cancelado"], saiu: ["entregue", "cancelado"], entregue: [], cancelado: [] };
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();

// slug vem do caminho (/painel/<slug>) ou do parâmetro `c` (rewrite da Vercel)
function slugDe(request) {
  const u = new URL(request.url);
  const m = u.pathname.match(/^\/painel\/([a-z0-9-]+)\/?$/);
  return (m && m[1]) || u.searchParams.get("c") || "";
}

export function autorizado(request, ctx) {
  const senha = ctx.senha(); if (!senha) return false;
  const h = request.headers.get("authorization") || ""; if (!h.startsWith("Basic ")) return false;
  const dec = Buffer.from(h.slice(6), "base64").toString("utf8");
  const i = dec.indexOf(":"); if (i < 0) return false;
  const pass = dec.slice(i + 1); // tudo após o primeiro ":" (a senha pode conter ":")
  return crypto.timingSafeEqual(hash(pass), hash(senha)); // tempo constante
}

// Token CSRF do formulário: HMAC da senha do cliente + slug (sem a senha, outro site não consegue gerar)
export function tokenCsrf(slug = clientePadrao()?.slug) {
  const cfg = clientePorSlug(slug); const senha = cfg ? contexto(cfg).senha() : "";
  return crypto.createHmac("sha256", senha || crypto.randomBytes(32)).update("painel-csrf-v2:" + slug).digest("hex");
}
function csrfOk(request, f, slug) {
  const hosts = [new URL(request.url).host, request.headers.get("x-forwarded-host"), request.headers.get("host")].filter(Boolean);
  if ((request.headers.get("sec-fetch-site") || "") === "cross-site") return false;
  const origem = request.headers.get("origin") || request.headers.get("referer");
  if (origem) { try { if (!hosts.includes(new URL(origem).host)) return false; } catch { return false; } }
  const a = Buffer.from(String(f.get("csrf") || "")), b = Buffer.from(tokenCsrf(slug));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Limite de tentativas de senha: 10 erros em 15 min por IP (e por cliente) = bloqueio até o prazo acabar.
export const LIMITE_TENTATIVAS = 10, BLOQUEIO_SEG = 15 * 60;
const ipId = (request, slug) => {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
  return crypto.createHash("sha256").update(slug + "|" + ip).digest("hex").slice(0, 24); // não guarda o IP
};
async function entrar(request, ctx) {
  const id = ipId(request, ctx.slug);
  const falhas = await ctx.st.falhasSenha(id);
  if (falhas >= LIMITE_TENTATIVAS) return new Response("Muitas tentativas de senha. Tente de novo em 15 minutos.", { status: 429, headers: { "Retry-After": String(BLOQUEIO_SEG) } });
  if (autorizado(request, ctx)) { if (falhas) await ctx.st.limparFalhasSenha(id); return null; }
  if (request.headers.get("authorization")) { // o 1º acesso sem senha (o navegador ainda vai pedir) não conta
    const n = await ctx.st.registrarFalhaSenha(id, BLOQUEIO_SEG);
    if (n >= LIMITE_TENTATIVAS) log("painel_bloqueado", { cliente: ctx.slug }, "aviso");
  }
  return pedeSenha(ctx.cfg);
}
const pedeSenha = (cfg) => new Response("Senha necessária", { status: 401, headers: { "WWW-Authenticate": `Basic realm="Painel ${cfg.slug}"` } });
const html = (corpo, status = 200) => new Response(corpo, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

// Resolve o cliente; sem slug = redireciona para o padrão; slug desconhecido = 404
function resolver(request) {
  const slug = slugDe(request);
  if (!slug) {
    const p = clientePadrao(); if (!p) return { resp: new Response("Nenhum cliente configurado", { status: 404 }) };
    const dia = new URL(request.url).searchParams.get("dia");
    return { resp: new Response(null, { status: 302, headers: { Location: `/painel/${p.slug}` + (DIA.test(dia || "") ? `?dia=${dia}` : "") } }) };
  }
  const cfg = clientePorSlug(slug);
  if (!cfg) return { resp: new Response("Não encontrado", { status: 404 }) };
  return { ctx: contexto(cfg) };
}

export async function GET(request) {
  const { resp, ctx } = resolver(request); if (resp) return resp;
  const { cfg, st, slug } = ctx;
  const negado = await entrar(request, ctx); if (negado) return negado;
  const u = new URL(request.url); const dia = DIA.test(u.searchParams.get("dia") || "") ? u.searchParams.get("dia") : st.hoje();
  const [lista, avisosFalhos] = await Promise.all([st.pedidosDoDia(dia), st.contador("aviso_falhou", dia)]);
  const conta = (k) => lista.filter(p => p.status === k).length;
  const totalDia = lista.filter(p => p.status !== "cancelado").reduce((t, p) => t + Number(p.total || 0), 0);
  const hoje = st.hoje(), ant = somaDias(dia, -1), prox = somaDias(dia, 1);
  const nav = `<nav><a href="/painel/${slug}?dia=${ant}">← dia anterior</a><a href="/painel/${slug}">hoje</a>${dia < hoje ? `<a href="/painel/${slug}?dia=${prox}">próximo dia →</a>` : ""}</nav>`;
  const csrf = tokenCsrf(slug);
  const card = (p) => `<article class="p ${esc(p.status)}">
    <header><b>#${p.n}</b><span class="st">${ST[p.status] || esc(p.status)}</span>${p.agendado ? `<span class="st ag">⏰ a partir das ${esc(p.agendado)}</span>` : ""}<time>${new Date(p.criadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: cfg.fuso })}</time></header>
    <pre>${esc(linhasItens(p, cfg))}</pre><div class="tot">${brl(p.total)} · ${esc(pagNome(cfg, p.pagamento))}${p.troco ? ` · troco p/ ${esc(p.troco)}` : ""}</div>
    ${p.anonimizadoEm ? `<div class="anon">Dados pessoais apagados a pedido do cliente (LGPD)</div>` : `<div>👤 ${esc(p.nomeCliente)} · <a href="https://wa.me/${esc(p.telefone)}" target="_blank" rel="noopener">WhatsApp</a></div>
    <div>📍 ${esc(p.endereco || "(localização)")}${p.referencia ? ` · Ref.: ${esc(p.referencia)}` : ""}${p.mapa ? ` · <a href="${esc(p.mapa)}" target="_blank" rel="noopener">mapa</a>` : ""}</div>`}
    <form method="post" action="/painel/${slug}"><input type="hidden" name="n" value="${p.n}"><input type="hidden" name="dia" value="${dia}"><input type="hidden" name="csrf" value="${csrf}">
      ${p.status === "novo" ? `<button name="status" value="saiu">Saiu para entrega</button>` : ""}
      ${p.status === "saiu" ? `<button name="status" value="entregue">Entregue</button>` : ""}
      ${p.status !== "cancelado" && p.status !== "entregue" ? `<button class="sec" name="status" value="cancelado">Cancelar</button>` : ""}
    </form></article>`;
  return html(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60"><title>Pedidos · ${esc(cfg.nome)}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:15px system-ui,sans-serif;background:#f4f3ef;color:#151515}@media(prefers-color-scheme:dark){body{background:#151515;color:#eee}.p{background:#222!important;border-color:#333!important}}
main{max-width:900px;margin:0 auto;padding:16px}h1{font-size:20px;margin:0 0 4px}.resumo{color:#777;margin-bottom:12px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.p{background:#fff;border:1px solid #ddd;border-left:5px solid #e0a200;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:5px}.p.saiu{border-left-color:#2f6fb5}.p.entregue{border-left-color:#2e7d4f;opacity:.75}.p.cancelado{border-left-color:#999;opacity:.5}
.p header{display:flex;gap:8px;align-items:center}.st{font-size:12px;padding:2px 8px;border-radius:99px;background:#0001}time{margin-left:auto;color:#888;font-size:13px}pre{margin:0;font:inherit;white-space:pre-wrap}.tot{font-weight:600}
form{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}a{color:#2f6fb5}nav{margin:6px 0 10px}nav a{margin-right:14px}.totdia{color:inherit}.ag{background:#fff3cd;color:#7a5600}.anon{color:#888;font-style:italic}.alerta{background:#fde8e8;color:#8a1c1c;border-radius:8px;padding:8px 12px;margin-bottom:12px}</style></head>
<body><main><h1>${esc(cfg.nome)} · pedidos de ${dia.split("-").reverse().join("/")}</h1>${nav}<div class="resumo"><b class="totdia">Total do dia: ${brl(totalDia)}</b> (sem cancelados) · ${lista.length} pedido(s) · novos ${conta("novo")} · saíram ${conta("saiu")} · entregues ${conta("entregue")} · atualiza sozinho a cada 60 s</div>
${avisosFalhos ? `<div class="alerta">⚠️ Avisos à equipe que falharam neste dia: <b>${avisosFalhos}</b>. Confira os pedidos por aqui.</div>` : `<div class="resumo">Avisos à equipe que falharam neste dia: 0</div>`}
<div class="g">${lista.map(card).join("") || "<p>Nenhum pedido neste dia.</p>"}</div></main></body></html>`);
}

export async function POST(request) {
  const { resp, ctx } = resolver(request); if (resp) return resp.status === 302 ? new Response("Use /painel/<cliente>", { status: 404 }) : resp;
  const { cfg, st, slug } = ctx;
  const negado = await entrar(request, ctx); if (negado) return negado;
  const f = new URLSearchParams(await request.text());
  if (!csrfOk(request, f, slug)) return new Response("Pedido recusado (origem inválida). Recarregue o painel.", { status: 403 });
  const n = f.get("n") || "", novo = f.get("status") || "";
  if (!/^\d{1,9}$/.test(n) || !Object.hasOwn(ST, novo)) return new Response("Dados inválidos", { status: 400 });
  const p = await st.getPedido(n);
  if (!p) return new Response("Pedido não encontrado", { status: 404 });
  if (!(PROXIMOS[p.status] || []).includes(novo)) return new Response("Mudança de status não permitida", { status: 409 });
  p.status = novo; p.atualizadoEm = new Date().toISOString(); await st.salvarPedido(p);
  // avisa o cliente (só funciona dentro da janela de 24 h da Meta; falha só vai para o log)
  const chave = { saiu: "statusSaiu", entregue: "statusEntregue" }[novo];
  if (chave && p.telefone) {
    const texto = preencher(cfg.textos?.[chave] ?? TEXTOS_PADRAO[chave], { n: p.n, loja: cfg.nome });
    try { await enviar(ctx, p.telefone, { tipo: "texto", texto }); }
    catch (err) { log("aviso_status_cliente_falhou", { cliente: slug, pedido: p.n, codigo: err.code ?? null }, "aviso"); }
  }
  const dia = DIA.test(f.get("dia") || "") ? f.get("dia") : "";
  return new Response(null, { status: 303, headers: { Location: `/painel/${slug}` + (dia ? `?dia=${dia}` : "") } });
}
