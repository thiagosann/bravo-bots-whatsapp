// Telas do painel do cliente em HTML, como funções puras: recebem os dados prontos e devolvem a página.
// Nada aqui lê o banco (store/Redis), variáveis de ambiente ou a config do cliente por conta própria: quem chama
// (api/painel.js, api/conversas.js, api/atendente.js com dados reais; api/demo.js com dados fictícios) entrega tudo.
// Assim a demonstração (/demo/...) desenha exatamente as mesmas telas sem tocar em nada real.
import { linhasPedido, brl, pagNome, textoTroco } from "./fluxo.js";
import { mensagem } from "./bots.js";
import { somaDias } from "./tempo.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// N-6 / P3: cabeçalhos de segurança em toda resposta do painel, das conversas, do atendente e da demo (o vercel.json repete).
export const CABECALHOS_SEG = {
  "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
};
export const CSP_PAINEL = "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
// Demonstração (docs/seguranca.md 7-F, F9): dados embutidos, então nenhuma conexão, imagem ou formulário
export const cspDemo = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
export const cspComScript = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
export function comSeg(resp) {
  for (const [k, v] of Object.entries(CABECALHOS_SEG)) resp.headers.set(k, v);
  if (!resp.headers.has("Content-Security-Policy")) resp.headers.set("Content-Security-Policy", CSP_PAINEL);
  if (!resp.headers.has("Cache-Control")) resp.headers.set("Cache-Control", "no-store");
  return resp;
}
// JSON dentro de <script type="application/json">: "<" vira \u003c (nunca fecha a tag), lido no navegador com JSON.parse
export const jsonNaPagina = (dados) => JSON.stringify(dados).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

// Endereços das telas. Painel real: /painel/<slug>/...; demonstração: /demo/...
export const rotasPainel = (slug) => ({ pedidos: `/painel/${slug}`, conversas: `/painel/${slug}/conversas`, atendente: `/painel/${slug}/atendente`, falhas: `/painel/${slug}/falhas` });
export const ROTAS_DEMO = { pedidos: "/demo/pedidos", conversas: "/demo/conversas", atendente: "/demo/atendente", falhas: "" };
// Faixa fixa no topo de toda tela da demo, vinda do servidor (não depende de script; F5)
export const FAIXA_DEMO = `<div class="faixa-demo" role="note" style="position:sticky;top:0;z-index:9;background:#5b1780;color:#fff;font:600 15px system-ui,sans-serif;padding:10px 16px;text-align:center">DEMONSTRAÇÃO — dados fictícios. Isto não é um painel real nem um atendimento real: é uma simulação, nada é salvo e nada envia mensagem.</div>`;
export const AVISO_DEMO = "Na demonstração nada é salvo.";

const ST = { novo: "Novo", saiu: "Saiu para entrega", entregue: "Entregue", cancelado: "Cancelado" };
// BUG-24: rótulos de "saiu"/"entregue" vêm do MD do bot (padrão coerente com o tipo de atendimento: entrega, retirada...)
export const rotulosStatus = (cfg) => ({ ...ST, saiu: mensagem(cfg, "painelSaiu"), entregue: mensagem(cfg, "painelEntregue") });
const dataBR = (d) => d.split("-").reverse().slice(0, 2).join("/");
const metaTopo = (demo) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${demo ? `<meta name="robots" content="noindex,nofollow,noarchive">` : ""}`;
const titulo = (demo, t) => (demo ? "Demonstração · " : "") + t;
// Na demo, tempos vêm como "minutos atrás" (nada de carimbo com 13 dígitos na página); o navegador converte para a hora de agora
const JS_TEMPOS_DEMO = `
  if (DEMO) (function rel(o) { for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === "object") rel(v); else if (typeof v === "number" && ["em", "desde", "ate"].includes(k)) o[k] = Date.now() - v * 60000; } })(DEMO);`;

// ---------- Pedidos do dia (/painel/<slug>) ----------
// lista: pedidos do dia (formato do store) · R: rotulosStatus(cfg) · idConversaDe(tel): id da conversa (link "Ver conversa")
// demo: sem link wa.me e sem <form> (botões só visuais, com aviso por script de nonce: F3/F6); nonce só na demo.
export function htmlPedidos({ cfg, dia, hoje, lista, R, csrf, rotas, conversas, idConversaDe, nFalhas = 0, cont = {}, semEquipe = false, demo = false, nonce = "" }) {
  const avisosFalhos = cont.aviso_falhou || 0;
  // BUG-04: pedido agendado aparece no dia da entrega e no dia em que foi feito; só conta no total do dia da entrega
  const doDia = lista.filter(p => !p.dia || p.dia === dia);
  const conta = (k) => doDia.filter(p => p.status === k).length;
  const totalDia = doDia.filter(p => p.status !== "cancelado").reduce((t, p) => t + Number(p.total || 0), 0);
  const outrosDias = lista.length - doDia.length;
  const ant = somaDias(dia, -1), prox = somaDias(dia, 1), P = esc(rotas.pedidos);
  const nav = `<nav class="abas"><b>Pedidos</b>${conversas ? `<a href="${esc(rotas.conversas)}">Conversas</a>` : ""}<a href="${esc(rotas.atendente)}">Atendente</a></nav><nav><a href="${P}?dia=${ant}">← dia anterior</a><a href="${P}">hoje</a>${dia < hoje ? `<a href="${P}?dia=${prox}">próximo dia →</a>` : ""}</nav>`;
  const card = (p) => `<article class="p ${esc(p.status)}">
    <header><b>#${esc(p.n)}</b><span class="st">${esc(R[p.status] || p.status)}</span>${p.agendado ? `<span class="st ag">⏰ a partir das ${esc(p.agendado)}</span>` : ""}${p.dia && p.dia !== dia ? `<span class="st ag">📅 agendado para ${esc(dataBR(p.dia))}</span>` : p.diaPedido && p.diaPedido !== dia ? `<span class="st ag">📅 feito em ${esc(dataBR(p.diaPedido))}</span>` : ""}${p.canceladoPor === "cliente" ? `<span class="st nao">❌ cancelado pelo cliente no WhatsApp</span>` : ""}${p.pediuCancelar && p.status === "saiu" ? `<span class="st nao">⚠️ cliente pediu para cancelar: fale com ele</span>` : ""}${p.apagarAposConcluir ? `<span class="st nao">🗑️ cliente pediu para apagar os dados: some ao concluir</span>` : ""}${p.avisoFalhou?.length ? `<span class="st nao">⚠️ aviso não entregue (${esc(p.avisoFalhou.map(q => q === "cliente" ? "cliente" : "equipe").join(" e "))})</span>` : ""}<time>${new Date(p.criadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: cfg.fuso })}</time></header>
    <pre>${esc(linhasPedido(p, cfg))}</pre>${p.itens?.length || "pagamento" in p ? `<div class="tot">${brl(p.total)} · ${esc(pagNome(cfg, p.pagamento))}${p.troco ? ` · troco p/ ${esc(textoTroco(p.troco))}` : ""}</div>` : ""}
    ${p.anonimizadoEm ? `<div class="anon">Dados pessoais apagados a pedido do cliente (LGPD)</div>` : `<div>👤 ${esc(p.nomeCliente)}${demo ? "" : ` · <a href="https://wa.me/${esc(p.telefone)}" target="_blank" rel="noopener">WhatsApp</a>`}${conversas && p.telefone && idConversaDe(p.telefone) ? ` · <a href="${esc(rotas.conversas)}?id=${esc(idConversaDe(p.telefone))}">Ver conversa</a>` : ""}</div>
    ${"endereco" in p || p.local ? `<div>📍 ${esc(p.endereco || "(localização)")}${p.referencia ? ` · Ref.: ${esc(p.referencia)}` : ""}${p.mapa ? ` · <a href="${esc(p.mapa)}" target="_blank" rel="noopener">mapa</a>` : ""}</div>` : ""}`}
    ${demo ? `<div class="form">${botoesPedido(p, R, true)}</div>` : `<form method="post" action="${P}"><input type="hidden" name="n" value="${esc(p.n)}"><input type="hidden" name="dia" value="${dia}"><input type="hidden" name="csrf" value="${esc(csrf)}">
      ${botoesPedido(p, R, false)}
    </form>`}</article>`;
  return `<!doctype html><html lang="pt-BR"><head>${metaTopo(demo)}${demo ? "" : `<meta http-equiv="refresh" content="60">`}<title>${esc(titulo(demo, `Pedidos · ${cfg.nome}`))}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:15px system-ui,sans-serif;background:#f4f3ef;color:#151515}@media(prefers-color-scheme:dark){body{background:#151515;color:#eee}.p{background:#222!important;border-color:#333!important}}
main{max-width:900px;margin:0 auto;padding:16px}h1{font-size:20px;margin:0 0 4px}.resumo{color:#777;margin-bottom:12px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.p{background:#fff;border:1px solid #ddd;border-left:5px solid #e0a200;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:5px}.p.saiu{border-left-color:#2f6fb5}.p.entregue{border-left-color:#2e7d4f;opacity:.75}.p.cancelado{border-left-color:#999;opacity:.5}
.p header{display:flex;gap:8px;align-items:center}.st{font-size:12px;padding:2px 8px;border-radius:99px;background:#0001}time{margin-left:auto;color:#888;font-size:13px}pre{margin:0;font:inherit;white-space:pre-wrap}.tot{font-weight:600}
form,.form{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}a{color:#2f6fb5}nav{margin:6px 0 10px}nav a{margin-right:14px}.totdia{color:inherit}.ag{background:#fff3cd;color:#7a5600}.anon{color:#888;font-style:italic}.alerta{background:#fde8e8;color:#8a1c1c;border-radius:8px;padding:8px 12px;margin-bottom:12px}.nao{background:#fde8e8;color:#8a1c1c}.abas{display:flex;gap:16px;font-size:16px;margin-bottom:6px}.ok{background:#e6f4ea;color:#1e4620;border-radius:8px;padding:8px 12px;margin-bottom:12px}</style></head>
<body>${demo ? FAIXA_DEMO : ""}<main><h1>${esc(cfg.nome)} · pedidos de ${dia.split("-").reverse().join("/")}</h1>${nav}${demo ? `<div class="ok" role="status" id="aviso" hidden></div>` : ""}<div class="resumo"><b class="totdia">Total do dia: ${brl(totalDia)}</b> (sem cancelados) · ${doDia.length} pedido(s)${outrosDias ? ` + ${outrosDias} agendado(s) para outro dia` : ""} · novos ${conta("novo")} · ${esc(R.saiu.toLowerCase())} ${conta("saiu")} · ${esc(R.entregue.toLowerCase())} ${conta("entregue")}${demo ? "" : " · atualiza sozinho a cada 60 s"}</div>
${nFalhas && rotas.falhas ? `<div class="alerta">⚠️ <b>${nFalhas} mensage${nFalhas > 1 ? "ns" : "m"} com erro</b> (o robô não conseguiu processar). <a href="${esc(rotas.falhas)}">Ver e reprocessar</a></div>` : ""}
${semEquipe || cont.equipe_vazia ? `<div class="alerta">⚠️ <b>Nenhum número da equipe configurado</b> na Vercel: avisos de pedido e de "pediu atendente" não estão sendo enviados${cont.equipe_vazia ? ` (${cont.equipe_vazia} neste dia)` : ""}. Acompanhe por este painel e peça à Bravo para preencher.</div>` : ""}
${avisosFalhos ? `<div class="alerta">⚠️ Avisos à equipe que falharam neste dia: <b>${avisosFalhos}</b>. Confira os pedidos por aqui.</div>` : `<div class="resumo">Avisos à equipe que falharam neste dia: 0</div>`}
<div class="g">${lista.map(card).join("") || "<p>Nenhum pedido neste dia.</p>"}</div></main>${demo ? `<script nonce="${esc(nonce)}">
document.addEventListener("click", (ev) => { if (!ev.target.closest("button")) return; const a = document.getElementById("aviso"); a.textContent = ${JSON.stringify(AVISO_DEMO)}; a.hidden = false; a.scrollIntoView({ block: "center" }); });
</script>` : ""}</body></html>`;
}
function botoesPedido(p, R, demo) {
  const b = (valor, rot, cls = "") => demo ? `<button type="button"${cls ? ` class="${cls}"` : ""}>${esc(rot)}</button>` : `<button${cls ? ` class="${cls}"` : ""} name="status" value="${valor}">${esc(rot)}</button>`;
  return `${p.status === "novo" ? b("saiu", R.saiu) : ""}
      ${p.status === "saiu" ? b("entregue", R.entregue) : ""}
      ${p.status !== "cancelado" && p.status !== "entregue" ? b("cancelado", "Cancelar", "sec") : ""}`;
}

// Parte comum do JavaScript das telas com atualização automática: cria elementos só com textContent (texto do cliente
// nunca vira HTML), lê a demonstração embutida (sem rede) e faz as chamadas JSON.
const JS_BASE = `
  const $ = (id) => document.getElementById(id);
  function el(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return e;
  }
  // demonstração: dados fictícios embutidos na página; nenhuma chamada ao servidor e nada é salvo
  const DEMO = (() => { const d = document.getElementById("dados-demo"); return d ? JSON.parse(d.textContent) : null; })();
  const AVISO_DEMO = ${JSON.stringify(AVISO_DEMO)};
  async function jReal(url, opt) {
    const r = await fetch(url, { credentials: "same-origin", cache: "no-store", ...(opt || {}) });
    let d = {}; try { d = await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(d.erro || ("Erro " + r.status + (r.status === 401 ? ": recarregue a página e digite a senha" : ""))), { status: r.status });
    return d;
  }`;

// ---------- Conversas (/painel/<slug>/conversas) ----------
// demo: { v, itens, conversas: {id: conversa} } no formato dos endpoints lista/ver (null = tela real, que busca no servidor)
export function htmlConversas({ nome, fuso, csrf, nonce, rotas, demo = null }) {
  const base = rotas.conversas;
  return `<!doctype html><html lang="pt-BR"><head>${metaTopo(demo)}
<meta name="csrf" content="${demo ? "" : esc(csrf)}"><title>${esc(titulo(demo, `Conversas · ${nome}`))}</title>
<style>
:root{color-scheme:light dark;--fundo:#efeae2;--painel:#fff;--borda:#ddd;--texto:#151515;--fraco:#777;--cli:#fff;--bot:#d9fdd3;--atd:#d6e9ff;--sel:#e9edef;--alerta:#c0392b}
@media(prefers-color-scheme:dark){:root{--fundo:#0b141a;--painel:#111b21;--borda:#2a3942;--texto:#e9edef;--fraco:#8696a0;--cli:#202c33;--bot:#005c4b;--atd:#1d3d5e;--sel:#2a3942}}
*{box-sizing:border-box}body{margin:0;font:15px system-ui,sans-serif;background:var(--painel);color:var(--texto);height:100vh;height:100dvh;display:flex;flex-direction:column}
header.topo{display:flex;gap:14px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--borda);flex-wrap:wrap}header.topo h1{font-size:17px;margin:0;margin-right:auto}a{color:#2f6fb5}
.app{flex:1;display:grid;grid-template-columns:minmax(260px,360px) 1fr;min-height:0}
#lista{border-right:1px solid var(--borda);overflow-y:auto;min-height:0}.filtro{padding:8px 16px;border-bottom:1px solid var(--borda);font-size:14px;display:flex;gap:6px;align-items:center}
.item{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;border-bottom:1px solid var(--borda);padding:10px 16px;cursor:pointer}
.item:hover,.item.ativo{background:var(--sel)}.linha{display:flex;gap:6px;align-items:center}.nome{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hora{margin-left:auto;color:var(--fraco);font-size:12px;white-space:nowrap}
.prev{color:var(--fraco);font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}.tel{color:var(--fraco);font-size:12px}
.tag{font-size:11px;padding:1px 7px;border-radius:99px;background:#0001;white-space:nowrap}.tag.pede{background:var(--alerta);color:#fff}.tag.hum{background:#2f6fb5;color:#fff}
.nl{background:#25d366;color:#fff;border-radius:99px;font-size:12px;min-width:20px;text-align:center;padding:1px 6px}
#conversa{display:flex;flex-direction:column;min-height:0;background:var(--fundo)}#cab{padding:10px 16px;background:var(--painel);border-bottom:1px solid var(--borda);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#msgs{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:6px}
.b{max-width:78%;padding:6px 9px 4px;border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 1px 1px #0002}
.b.b{align-self:flex-end;background:var(--bot)}.b.c{align-self:flex-start;background:var(--cli)}.b.a{align-self:flex-end;background:var(--atd)}
.b .quem{font-size:11px;font-weight:600;color:var(--fraco);display:block}.b .meta{font-size:11px;color:var(--fraco);text-align:right;margin-top:2px}.st-lida{color:#53bdeb}.st-falhou{color:var(--alerta);font-weight:600}
.nota{align-self:center;font-size:12px;color:var(--fraco);background:var(--painel);border-radius:8px;padding:3px 10px}
#rodape{padding:8px 12px;background:var(--painel);border-top:1px solid var(--borda)}#form{display:flex;gap:8px}textarea{flex:1;font:inherit;padding:8px;border-radius:8px;border:1px solid var(--borda);background:var(--painel);color:inherit;resize:vertical;min-height:42px;max-height:160px}
button.acao,#form button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}button:disabled{opacity:.5;cursor:not-allowed}
.aviso{font-size:13px;color:var(--fraco);margin-bottom:6px}.erro{color:var(--alerta);font-size:13px}.vazio{margin:auto;color:var(--fraco);padding:16px;text-align:center}#voltar{display:none}
@media(max-width:760px){.app{grid-template-columns:1fr}#conversa{display:none}body.aberta #conversa{display:flex}body.aberta #lista{display:none}#voltar{display:inline-block}.b{max-width:90%}}
${demo ? `/* demonstração: cores neutras, sem imitar o aplicativo do WhatsApp (F7) */
:root{--fundo:#f1eff6;--bot:#e6e0f3;--atd:#dbe8f7}@media(prefers-color-scheme:dark){:root{--fundo:#18151f;--bot:#3a2f52;--atd:#1d3d5e}}.nl{background:#5b1780!important}` : ""}
</style></head>
<body data-base="${esc(base)}" data-fuso="${esc(fuso)}">${demo ? FAIXA_DEMO : ""}
<header class="topo"><h1>${esc(nome)}</h1><a href="${esc(rotas.pedidos)}">Pedidos</a><b>Conversas</b><a href="${esc(rotas.atendente)}">Atendente</a><span id="estado" class="erro" role="status"></span></header>
<div class="app">
<section id="lista" aria-label="Conversas"><label class="filtro"><input type="checkbox" id="f"> Só quem precisa de atendente</label><div id="itens"><p class="vazio">Carregando…</p></div></section>
<section id="conversa" aria-label="Conversa aberta"><div class="vazio">Escolha uma conversa à esquerda.</div></section>
</div>
${demo ? `<script type="application/json" id="dados-demo">${jsonNaPagina(demo)}</script>` : ""}
<script nonce="${nonce}">
(() => {
  const B = document.body.dataset.base, FUSO = document.body.dataset.fuso, CSRF = document.querySelector('meta[name="csrf"]').content;
  // Custo no Upstash (docs/clientes.md §5): a cada 30 s só a versão (1 comando); lista e conversa só recarregam quando
  // algo mudou. Aba escondida = nada. 10 min sem mexer na tela = pausa até a próxima interação.
  const POLL_MS = 30000, INATIVO_MS = 600000;
  let ultimoUso = Date.now(), pausado = false, emAberta = null, cargaAberta = 0;
  let versao = null, aberta = new URLSearchParams(location.search).get("id"), itens = [], verTel = false, atual = null;
${JS_BASE}${JS_TEMPOS_DEMO}
  // demonstração: as mesmas respostas dos endpoints, tiradas dos dados embutidos; enviar/assumir/devolver só avisam
  async function j(url, opt) {
    if (!DEMO) return jReal(url, opt);
    if (opt && opt.method === "POST") throw new Error(AVISO_DEMO);
    const u = new URL(url, location.href);
    if (u.pathname.endsWith("/estado")) return { v: DEMO.v };
    if (u.pathname.endsWith("/lista")) return { v: DEMO.v, itens: DEMO.itens };
    const c = u.pathname.endsWith("/ver") && DEMO.conversas[u.searchParams.get("id")];
    if (!c) throw new Error("Conversa não encontrada.");
    return u.searchParams.get("tel") === "1" ? { ...c, telCompleto: c.telDemo } : c;
  }
  const hojeStr = (d) => new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" }).format(d);
  function hora(ms) {
    if (!ms) return "";
    const d = new Date(ms), h = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(d);
    return hojeStr(d) === hojeStr(new Date()) ? h : hojeStr(d) + " " + h;
  }
  const ETAPA = { humano: "Atendimento humano", produto: "Escolhendo produto", qtd: "Quantidade", mais: "Mais itens", endereco: "Endereço", referencia: "Referência", pagamento: "Pagamento", troco: "Troco", nome: "Nome", confirmar: "Confirmando", corrigir: "Corrigindo", fim: "Encerrada", apagar: "Apagar dados", inicio: "Início" };
  const nomeEtapa = (x) => ETAPA[x] || (String(x).startsWith("g:") ? "Pergunta: " + String(x).slice(2) : x);
  const ST = { enviada: "✓", entregue: "✓✓", lida: "✓✓ lida", falhou: "⚠ falhou" };
  const QUEM = { c: "", b: "Robô", a: "Atendente" };
  const erro = (m) => { $("estado").textContent = m || ""; };

  function desenharLista() {
    const so = $("f").checked, lista = so ? itens.filter(x => x.precisa) : itens;
    const alvo = $("itens"); alvo.replaceChildren();
    if (!lista.length) { alvo.append(el("p", { class: "vazio" }, so ? "Ninguém esperando atendente." : "Nenhuma conversa ainda.")); return; }
    for (const x of lista) {
      const prev = x.ultima ? (x.ultima.d === "c" ? "" : x.ultima.d === "a" ? "Você: " : x.ultima.d === "b" ? "Robô: " : "") + x.ultima.t : "";
      alvo.append(el("button", { class: "item" + (x.id === aberta ? " ativo" : ""), type: "button", onclick: () => abrir(x.id) },
        el("div", { class: "linha" }, el("span", { class: "nome" }, x.nome || "(sem nome)"), el("span", { class: "hora" }, hora(x.em))),
        el("div", { class: "linha" }, el("span", { class: "prev" }, prev), x.naoLidas ? el("span", { class: "nl", title: "não lidas" }, String(x.naoLidas)) : null),
        el("div", { class: "linha" }, el("span", { class: "tel" }, x.tel),
          x.precisa ? el("span", { class: "tag pede" }, "Pediu atendente") : x.humano ? el("span", { class: "tag hum" }, "Atendimento humano" + (x.assumidoPor ? " · " + x.assumidoPor : "")) : x.etapa ? el("span", { class: "tag" }, nomeEtapa(x.etapa)) : null)));
    }
  }
  function desenharConversa(c) {
    atual = c; emAberta = c.msgs.length ? c.msgs[c.msgs.length - 1].em : null; cargaAberta = Date.now();
    const cab = el("div", { id: "cab" },
      el("button", { id: "voltar", class: "acao sec", type: "button", onclick: fechar }, "← Conversas"),
      el("div", {}, el("b", {}, c.nome || "(sem nome)"), " ", el("span", { class: "tel" }, c.telCompleto || c.tel), " ",
        el("button", { class: "acao sec", type: "button", onclick: () => { verTel = !verTel; carregarConversa(); } }, verTel ? "ocultar" : "ver telefone"), " ",
        c.precisa ? el("span", { class: "tag pede" }, "Pediu atendente") : c.humano ? el("span", { class: "tag hum" }, "Atendimento humano" + (c.assumidoPor ? " · " + c.assumidoPor : "")) : el("span", { class: "tag" }, c.etapa ? "Robô · " + nomeEtapa(c.etapa) : "Robô")),
      el("span", { style: "margin-left:auto;display:flex;gap:6px" },
        !(c.humano && c.assumidoPor) ? el("button", { class: "acao", type: "button", onclick: () => acao("assumir") }, "Assumir conversa") : null,
        c.humano ? el("button", { class: "acao sec", type: "button", onclick: () => { if (confirm("Devolver ao robô? O cliente volta ao menu.")) acao("devolver"); } }, "Devolver ao robô") : null));
    const msgs = el("div", { id: "msgs" });
    for (const m of c.msgs) {
      if (m.d === "s") { msgs.append(el("div", { class: "nota" }, m.t + " · " + hora(m.em))); continue; }
      const quem = m.d === "a" ? "Atendente" + (m.por ? " · " + m.por : "") : QUEM[m.d];
      msgs.append(el("div", { class: "b " + m.d }, quem ? el("span", { class: "quem" }, quem) : null, m.t,
        el("div", { class: "meta" }, hora(m.em), m.st ? el("span", { class: "st-" + m.st }, " " + (ST[m.st] || m.st)) : null)));
    }
    if (!c.msgs.length) msgs.append(el("p", { class: "vazio" }, "Sem mensagens no prazo de retenção."));
    const ta = el("textarea", { id: "texto", rows: "2", maxlength: "4096", placeholder: c.janela.aberta ? "Escreva a resposta (sai pelo número do robô)" : "", disabled: !c.janela.aberta, "aria-label": "Resposta" });
    const rod = el("div", { id: "rodape" },
      c.janela.aberta
        ? el("div", { class: "aviso" }, (c.humano && c.assumidoPor ? "Você está atendendo: o robô fica em silêncio até devolver. " : "Responder assume a conversa (o robô fica em silêncio). ") + "Janela de 24 h aberta até " + hora(c.janela.ate) + ".")
        : el("div", { class: "aviso erro" }, "Fora da janela de 24 h: a Meta só aceita mensagem livre até 24 h depois da última mensagem do cliente. Peça para o cliente escrever de novo (ou ligue/chame pelo WhatsApp da equipe)."),
      el("form", { id: "form", onsubmit: (ev) => { ev.preventDefault(); const t = ta.value.trim(); if (t) acao("responder", t); } },
        ta, el("button", { type: "submit", disabled: !c.janela.aberta }, "Enviar")));
    $("conversa").replaceChildren(cab, msgs, rod);
    msgs.scrollTop = msgs.scrollHeight;
  }
  async function carregarLista() { const d = await j(B + "/lista"); itens = d.itens || []; versao = d.v; desenharLista(); }
  async function carregarConversa() {
    if (!aberta) return;
    try { desenharConversa(await j(B + "/ver?id=" + encodeURIComponent(aberta) + (verTel ? "&tel=1" : ""))); }
    catch (e) { $("conversa").replaceChildren(el("div", { class: "vazio" }, e.message)); }
  }
  async function abrir(id) {
    const rascunho = id === aberta ? $("texto")?.value : "";
    aberta = id; document.body.classList.add("aberta");
    history.replaceState(null, "", "?id=" + encodeURIComponent(id));
    await carregarConversa(); if (rascunho && $("texto")) $("texto").value = rascunho;
    desenharLista();
  }
  function fechar() { aberta = null; document.body.classList.remove("aberta"); history.replaceState(null, "", location.pathname); $("conversa").replaceChildren(el("div", { class: "vazio" }, "Escolha uma conversa.")); desenharLista(); }
  async function acao(oque, texto) {
    const corpo = new URLSearchParams({ csrf: CSRF, id: aberta, acao: oque, texto: texto || "" });
    try { await j(B + "/acao", { method: "POST", body: corpo }); erro(""); if (oque === "responder") $("texto").value = ""; }
    catch (e) { erro(e.message); if (DEMO) return; }
    await tick(true);
  }
  async function tick(forcar) {
    if (document.hidden && !forcar) return; // aba escondida: não gasta comandos
    if (!forcar && Date.now() - ultimoUso > INATIVO_MS) { if (!pausado) { pausado = true; erro("Atualização pausada (10 min sem uso). Toque na tela para retomar."); } return; }
    try {
      const d = await j(B + "/estado");
      if (forcar || d.v !== versao) {
        const rascunho = $("texto")?.value || "";
        await carregarLista();
        // a conversa aberta só recarrega se ela mudou (nova mensagem/não lidas) ou a cada 2 min (status ✓✓): economiza comandos
        const it = itens.find(x => x.id === aberta);
        if (forcar || !it || it.em !== emAberta || it.naoLidas || Date.now() - cargaAberta > 120000) await carregarConversa();
        if (rascunho && $("texto") && !$("texto").disabled) $("texto").value = rascunho;
      }
      if (!forcar) erro("");
    } catch (e) { erro(e.message); }
  }
  $("f").addEventListener("change", desenharLista);
  const usou = () => { ultimoUso = Date.now(); if (pausado) { pausado = false; erro(""); tick(true); } };
  for (const ev of ["pointerdown", "keydown", "scroll", "touchstart", "focus"]) window.addEventListener(ev, usou, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { const p = pausado; usou(); if (!p) tick(); } });
  if (aberta) document.body.classList.add("aberta");
  tick(true);
  if (!DEMO) setInterval(tick, POLL_MS);
})();
</script></body></html>`;
}

// ---------- Atendente (/painel/<slug>/atendente) ----------
// Tela única para a equipe no celular: a fila (lib/fila.js, montarFila) em ordem de urgência, com botões grandes.
// demo: { v, fila, outrosDias } no formato do endpoint /fila (null = tela real, que busca no servidor).
export function htmlAtendente({ nome, fuso, csrf, nonce, rotas, conversas, R, demo = null }) {
  return `<!doctype html><html lang="pt-BR"><head>${metaTopo(demo)}
<meta name="csrf" content="${demo ? "" : esc(csrf)}"><title>${esc(titulo(demo, `Atendente · ${nome}`))}</title>
<style>
:root{color-scheme:light dark;--fundo:#f4f3ef;--cartao:#fff;--borda:#ddd;--texto:#151515;--fraco:#6b6b6b;--alerta:#c0392b;--azul:#2f6fb5;--verde:#2e7d4f;--amarelo:#e0a200}
@media(prefers-color-scheme:dark){:root{--fundo:#151515;--cartao:#222;--borda:#333;--texto:#eee;--fraco:#9a9a9a}}
*{box-sizing:border-box}body{margin:0;font:16px system-ui,sans-serif;background:var(--fundo);color:var(--texto)}
main{max-width:640px;margin:0 auto;padding:12px 16px 40px}header.topo{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:8px}header.topo h1{font-size:18px;margin:0;margin-right:auto}a{color:var(--azul)}
#estado{font-size:14px;color:var(--fraco);min-height:20px;margin-bottom:6px}#estado.erro{color:var(--alerta)}#estado.aviso{color:#7a1fa2;font-weight:600}
.resumo{font-size:14px;color:var(--fraco);margin-bottom:10px}
.c{background:var(--cartao);border:1px solid var(--borda);border-left:6px solid var(--amarelo);border-radius:12px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:6px}
.c.atendente{border-left-color:var(--alerta)}.c.assumida{border-left-color:var(--azul)}.c.saiu{border-left-color:var(--azul)}
.topo-c{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.topo-c b{font-size:18px}.tag{font-size:12px;padding:2px 8px;border-radius:99px;background:#0001}.tag.pede{background:var(--alerta);color:#fff}.tag.hum{background:var(--azul);color:#fff}.tag.nao{background:#fde8e8;color:#8a1c1c}.tag.ag{background:#fff3cd;color:#7a5600}
.tempo{margin-left:auto;color:var(--fraco);font-size:14px;white-space:nowrap}.linha{overflow-wrap:anywhere}.fraco{color:var(--fraco);font-size:14px}.tot{font-weight:600}
.botoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}.botoes a,.botoes button{flex:1 1 140px;min-height:48px;font:600 16px system-ui,sans-serif;border:0;border-radius:10px;padding:10px 12px;background:#151515;color:#fff;cursor:pointer;text-align:center;text-decoration:none;display:flex;align-items:center;justify-content:center}
.botoes .verde{background:var(--verde)}.botoes .azul{background:var(--azul)}.botoes .sec{background:#0002;color:inherit}.botoes button:disabled{opacity:.5}
.vazio{color:var(--fraco);text-align:center;padding:24px}h2{font-size:15px;margin:16px 0 8px;color:var(--fraco);text-transform:uppercase;letter-spacing:.04em}
</style></head>
<body data-base="${esc(rotas.atendente)}" data-conversas="${conversas ? esc(rotas.conversas) : ""}" data-fuso="${esc(fuso)}">${demo ? FAIXA_DEMO : ""}
<main>
<header class="topo"><h1>${esc(nome)}</h1><a href="${esc(rotas.pedidos)}">Pedidos</a>${conversas ? `<a href="${esc(rotas.conversas)}">Conversas</a>` : ""}<b>Atendente</b></header>
<div id="estado" role="status"></div>
<div id="fila"><p class="vazio">Carregando…</p></div>
</main>
<script type="application/json" id="rotulos">${jsonNaPagina({ saiu: R.saiu, entregue: R.entregue })}</script>
${demo ? `<script type="application/json" id="dados-demo">${jsonNaPagina(demo)}</script>` : ""}
<script nonce="${nonce}">
(() => {
  const B = document.body.dataset.base, CV = document.body.dataset.conversas, CSRF = document.querySelector('meta[name="csrf"]').content;
  const R = JSON.parse(document.getElementById("rotulos").textContent);
  // Custo no Upstash (docs/clientes.md, "Tela do atendente"): a cada 30 s só /estado (1 MGET: versão das conversas e
  // dos pedidos); a fila (7 comandos) só recarrega quando algo mudou. Aba escondida = nada. 10 min sem uso = pausa.
  const POLL_MS = 30000, INATIVO_MS = 600000;
  let ultimoUso = Date.now(), pausado = false, versao = null, fila = [], outrosDias = 0, ocupado = false;
${JS_BASE}${JS_TEMPOS_DEMO}
  async function j(url, opt) {
    if (!DEMO) return jReal(url, opt);
    if (opt && opt.method === "POST") throw Object.assign(new Error(AVISO_DEMO), { demo: true });
    if (url.endsWith("/estado")) return { v: DEMO.v };
    return DEMO;
  }
  const estado = (m, tipo) => { const e = $("estado"); e.textContent = m || ""; e.className = tipo || ""; };
  function haQuanto(ms) {
    if (!ms) return "";
    const min = Math.max(0, Math.floor((Date.now() - ms) / 60000));
    if (min < 1) return "agora";
    if (min < 60) return "há " + min + " min";
    const h = Math.floor(min / 60), r = min % 60;
    return "há " + h + " h" + (r ? " " + r + " min" : "");
  }
  const TITULO = { atendente: "Pediram atendente", assumida: "Em atendimento", novo: "Pedidos novos", saiu: "Saíram para entrega" };
  function cartaoConversa(x) {
    return el("article", { class: "c " + x.grupo },
      el("div", { class: "topo-c" }, el("b", {}, x.nome || "(sem nome)"),
        x.grupo === "atendente" ? el("span", { class: "tag pede" }, "Pediu atendente") : el("span", { class: "tag hum" }, "Atendendo" + (x.assumidoPor ? ": " + x.assumidoPor : "")),
        el("span", { class: "tempo" }, haQuanto(x.desde))),
      el("div", { class: "fraco" }, x.tel),
      x.ultima ? el("div", { class: "linha" }, "“" + x.ultima + "”") : null,
      el("div", { class: "botoes" },
        x.grupo === "atendente" ? el("button", { type: "button", class: "azul", onclick: () => assumir(x.id) }, "Assumir") : null,
        el("a", { href: CV + "?id=" + encodeURIComponent(x.id), class: x.grupo === "atendente" ? "sec" : "azul" }, "Responder")));
  }
  function cartaoPedido(p) {
    return el("article", { class: "c " + p.grupo },
      el("div", { class: "topo-c" }, el("b", {}, "#" + p.n), el("span", { class: "tag" }, p.rotulo),
        p.agendado ? el("span", { class: "tag ag" }, "⏰ a partir das " + p.agendado) : null,
        p.deDia ? el("span", { class: "tag nao" }, "de " + p.deDia.split("-").reverse().slice(0, 2).join("/")) : null,
        p.pediuCancelar ? el("span", { class: "tag nao" }, "cliente pediu para cancelar") : null,
        el("span", { class: "tempo" }, haQuanto(p.desde))),
      p.itens ? el("div", { class: "linha" }, p.itens) : null,
      p.total ? el("div", { class: "tot" }, p.total + (p.pagamento ? " · " + p.pagamento : "")) : null,
      p.endereco ? el("div", { class: "linha" }, "📍 " + p.endereco) : null,
      p.nome ? el("div", { class: "fraco" }, "👤 " + p.nome) : null,
      el("div", { class: "botoes" },
        p.status === "novo" ? el("button", { type: "button", class: "azul", onclick: () => mudar(p, "saiu") }, R.saiu) : null,
        p.status === "saiu" ? el("button", { type: "button", class: "verde", onclick: () => mudar(p, "entregue") }, R.entregue) : null,
        CV && p.conversa ? el("a", { href: CV + "?id=" + encodeURIComponent(p.conversa), class: "sec" }, "Conversa") : null,
        el("button", { type: "button", class: "sec", onclick: () => { if (confirm("Cancelar o pedido #" + p.n + "?")) mudar(p, "cancelado"); } }, "Cancelar")));
  }
  function desenhar() {
    const alvo = $("fila"); alvo.replaceChildren();
    let grupo = null;
    for (const x of fila) {
      if (x.grupo !== grupo) { grupo = x.grupo; alvo.append(el("h2", {}, TITULO[grupo] || grupo)); }
      alvo.append(x.tipo === "conversa" ? cartaoConversa(x) : cartaoPedido(x));
    }
    if (!fila.length) alvo.append(el("p", { class: "vazio" }, "Nada esperando agora. 🎉"));
    if (outrosDias) alvo.append(el("p", { class: "fraco" }, outrosDias + " pedido(s) agendado(s) para outro dia: veja em Pedidos."));
  }
  async function carregar() { const d = await j(B + "/fila"); fila = d.fila || []; outrosDias = d.outrosDias || 0; versao = d.v; desenhar(); }
  async function enviar(url, campos) {
    if (ocupado) return false; ocupado = true;
    try { await j(url, { method: "POST", body: new URLSearchParams({ csrf: CSRF, ...campos }) }); estado(""); return true; }
    catch (e) { estado(e.message, e.demo ? "aviso" : "erro"); return false; }
    finally { ocupado = false; }
  }
  async function mudar(p, status) { if (await enviar(B + "/acao", { n: String(p.n), status })) await tick(true); }
  async function assumir(id) { if (await enviar(CV + "/acao", { id, acao: "assumir" })) location.href = CV + "?id=" + encodeURIComponent(id); }
  async function tick(forcar) {
    if (document.hidden && !forcar) return; // aba escondida: não gasta comandos
    if (!forcar && Date.now() - ultimoUso > INATIVO_MS) { if (!pausado) { pausado = true; estado("Atualização pausada (10 min sem uso). Toque na tela para retomar.", "erro"); } return; }
    try {
      const d = await j(B + "/estado");
      if (forcar || d.v !== versao) await carregar(); else desenhar(); // redesenha só para atualizar o "há quanto tempo"
      if (!forcar && $("estado").className === "erro") estado("");
    } catch (e) { estado(e.message, "erro"); }
  }
  const usou = () => { ultimoUso = Date.now(); if (pausado) { pausado = false; estado(""); tick(true); } };
  for (const ev of ["pointerdown", "keydown", "scroll", "touchstart", "focus"]) window.addEventListener(ev, usou, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { const p = pausado; usou(); if (!p) tick(); } });
  tick(true);
  if (!DEMO) setInterval(tick, POLL_MS);
})();
</script></body></html>`;
}
