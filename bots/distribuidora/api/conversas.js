// Dashboard de conversas por cliente: /painel/<slug>/conversas (mesma senha, CSRF e limite de tentativas do painel).
// Endpoints JSON (mesma senha):
//   GET  /painel/<slug>/conversas/estado          {v}: versão das conversas (1 comando no Redis; o navegador só recarrega se mudou)
//   GET  /painel/<slug>/conversas/lista           conversas por última atividade (telefone mascarado)
//   GET  /painel/<slug>/conversas/ver?id=<id>     uma conversa (marca como lida); &tel=1 mostra o telefone completo
//   POST /painel/<slug>/conversas/acao            csrf, id, acao = assumir | responder (texto) | devolver
// Tudo o que vem do cliente final é desenhado com textContent no navegador (nunca innerHTML).
import crypto from "node:crypto";
import { resolver, entrar, csrfOk, tokenCsrf, esc, usuarioPainel, comSeg, erroPainel } from "./painel.js";
import { enviarAoContato } from "./webhook.js";
import { ID_CONVERSA } from "../lib/store.js";
import { novaSessao, recomecar } from "../lib/fluxo.js";
import { mensagem } from "../lib/bots.js";
import { relogio } from "../lib/tempo.js";
import { log } from "../lib/log.js";

export const JANELA_MS = 24 * 60 * 60 * 1000; // janela de atendimento da Meta (mensagem livre até 24 h após a última do cliente)
const ACOES = new Set(["estado", "lista", "ver", "acao"]);

function rota(request) {
  const u = new URL(request.url);
  const m = u.pathname.match(/^\/painel\/([a-z0-9-]+)\/conversas(?:\/([a-z]+))?\/?$/);
  return { slug: (m && m[1]) || u.searchParams.get("c") || "", acao: (m ? m[2] : u.searchParams.get("a")) || "" };
}
const json = (dados, status = 200) => new Response(JSON.stringify(dados), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
export function mascarar(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) return `+55 (${d.slice(2, 4)}) •••••-${d.slice(-4)}`;
  return d.length > 4 ? `•••${d.slice(-4)}` : "•••";
}
const janela = (meta) => {
  const ate = (Number(meta?.entradaEm) || 0) + JANELA_MS;
  return { aberta: ate > relogio.agora().getTime(), ate: meta?.entradaEm ? ate : null };
};
const resumo = (s) => ({
  etapa: s?.etapa || null, humano: s?.etapa === "humano",
  assumidoPor: s?.etapa === "humano" ? s.assumidoPor || null : null, assumidoEm: s?.etapa === "humano" ? s.assumidoEm || null : null,
  precisa: s?.etapa === "humano" && !s.assumidoPor, // pediu atendente e ninguém assumiu
});

async function preparar(request) {
  const { slug, acao } = rota(request);
  const { resp, ctx } = resolver(request, slug);
  if (resp) return { resp };
  if (!ctx.conversas) return { resp: new Response("Dashboard de conversas desligado para este cliente", { status: 404 }) };
  if (acao && !ACOES.has(acao)) return { resp: new Response("Não encontrado", { status: 404 }) };
  const negado = await entrar(request, ctx); if (negado) return { resp: negado };
  return { ctx, acao };
}

export async function GET(request) {
  try { return comSeg(await getConversas(request)); } catch (err) { return comSeg(erroPainel(err, "conversas_get")); }
}
export async function POST(request) {
  try { return comSeg(await postConversas(request)); } catch (err) { return comSeg(erroPainel(err, "conversas_post")); }
}
async function getConversas(request) {
  const { resp, ctx, acao } = await preparar(request); if (resp) return resp;
  const { st } = ctx;
  const u = new URL(request.url);
  if (!acao) return pagina(ctx);
  if (acao === "estado") return json({ v: await st.versaoConversas() });
  if (acao === "lista") {
    const v = await st.versaoConversas();
    const itens = (await st.listarConversas()).map(x => {
      const ent = x.meta?.u, sai = x.saida;
      const ultima = !sai || (ent && ent.em >= sai.em) ? ent : sai;
      return { id: x.id, nome: x.meta.nome || "", tel: mascarar(x.meta.tel), em: x.em, ultima: ultima || null, naoLidas: x.naoLidas, ...resumo(x.sessao) };
    });
    const f = u.searchParams.get("f");
    return json({ v, itens: f === "atendente" ? itens.filter(x => x.precisa) : itens });
  }
  if (acao === "ver") {
    const id = u.searchParams.get("id") || "";
    if (!ID_CONVERSA.test(id)) return json({ erro: "conversa inválida" }, 400);
    const v = await st.versaoConversas();
    const c = await st.lerConversa(id);
    if (!c) return json({ erro: "Conversa não encontrada (pode ter sido apagada ou passado do prazo de retenção)." }, 404);
    return json({
      v, id, nome: c.meta.nome || "", tel: mascarar(c.meta.tel), ...(u.searchParams.get("tel") === "1" ? { telCompleto: c.meta.tel } : {}),
      ...resumo(c.sessao), janela: janela(c.meta),
      msgs: c.msgs.map(m => ({ d: m.d, t: m.t, em: m.em, st: m.st || null, por: m.por || null })),
    });
  }
  return new Response("Use POST", { status: 405 });
}

async function postConversas(request) {
  const { resp, ctx, acao } = await preparar(request); if (resp) return resp;
  if (acao !== "acao") return new Response("Não encontrado", { status: 404 });
  const { st, cfg, slug } = ctx;
  const f = new URLSearchParams(await request.text());
  if (!csrfOk(request, f, slug)) return json({ erro: "Pedido recusado (origem inválida). Recarregue a página." }, 403);
  const id = f.get("id") || "", oque = f.get("acao") || "";
  if (!ID_CONVERSA.test(id) || !["assumir", "responder", "devolver"].includes(oque)) return json({ erro: "dados inválidos" }, 400);
  const meta = await st.metaConversa(id);
  if (!meta?.tel) return json({ erro: "Conversa não encontrada." }, 404);
  const tel = meta.tel, quem = usuarioPainel(request), agora = relogio.agora();
  const nota = (texto) => st.registrarSaida(tel, { d: "s", texto, por: quem });
  const assumir = async () => {
    const s = await st.getSessao(tel);
    if (s?.etapa === "humano" && s.assumidoPor) return s;
    const ns = { ...(s || novaSessao()), etapa: "humano", assumidoPor: quem, assumidoEm: agora.toISOString(), atualizado: Date.now() };
    await st.setSessao(tel, ns);
    await nota(`${quem} assumiu a conversa`);
    log("conversa_assumida", { cliente: slug });
    return ns;
  };

  if (oque === "assumir") { await assumir(); return json({ ok: true }); }

  if (oque === "responder") {
    const texto = String(f.get("texto") || "").trim();
    if (!texto) return json({ erro: "Escreva a mensagem." }, 400);
    if (texto.length > 4096) return json({ erro: "Mensagem longa demais (máximo 4096 caracteres)." }, 400);
    if (!janela(meta).aberta) return json({ erro: "Fora da janela de 24 h: a Meta só aceita mensagem livre até 24 h depois da última mensagem do cliente." }, 409);
    const s = await assumir(); // responder pela tela assume a conversa (o robô fica em silêncio)
    try { await enviarAoContato(ctx, tel, { tipo: "texto", texto }, { d: "a", por: quem }); }
    catch (err) { log("resposta_atendente_falhou", { cliente: slug, codigo: err.code ?? null }, "aviso"); return json({ erro: `A Meta recusou o envio (código ${String(err.code ?? "?")}).` }, 502); }
    await st.setSessao(tel, { ...s, atualizado: Date.now() }); // renova o silêncio do robô (24 h)
    return json({ ok: true });
  }

  // devolver ao robô: volta ao menu; dentro da janela, o cliente recebe o menu
  const volta = recomecar(cfg, janela(meta).aberta ? mensagem(cfg, "devolvido") : "");
  await st.setSessao(tel, volta.sessao);
  await nota(`${quem} devolveu a conversa ao robô`);
  log("conversa_devolvida", { cliente: slug });
  let avisado = false;
  if (janela(meta).aberta) {
    try { await enviarAoContato(ctx, tel, volta.mensagem); avisado = true; }
    catch (err) { log("devolver_aviso_falhou", { cliente: slug, codigo: err.code ?? null }, "aviso"); }
  }
  return json({ ok: true, avisado });
}

function pagina(ctx) {
  const { cfg, slug } = ctx;
  const nonce = crypto.randomBytes(16).toString("base64");
  const base = `/painel/${slug}/conversas`;
  const corpo = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="csrf" content="${esc(tokenCsrf(slug))}"><title>Conversas · ${esc(cfg.nome)}</title>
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
.b.c{align-self:flex-start;background:var(--cli)}.b.b{align-self:flex-end;background:var(--bot)}.b.a{align-self:flex-end;background:var(--atd)}
.b .quem{font-size:11px;font-weight:600;color:var(--fraco);display:block}.b .meta{font-size:11px;color:var(--fraco);text-align:right;margin-top:2px}.st-lida{color:#53bdeb}.st-falhou{color:var(--alerta);font-weight:600}
.nota{align-self:center;font-size:12px;color:var(--fraco);background:var(--painel);border-radius:8px;padding:3px 10px}
#rodape{padding:8px 12px;background:var(--painel);border-top:1px solid var(--borda)}#form{display:flex;gap:8px}textarea{flex:1;font:inherit;padding:8px;border-radius:8px;border:1px solid var(--borda);background:var(--painel);color:inherit;resize:vertical;min-height:42px;max-height:160px}
button.acao,#form button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}button:disabled{opacity:.5;cursor:not-allowed}
.aviso{font-size:13px;color:var(--fraco);margin-bottom:6px}.erro{color:var(--alerta);font-size:13px}.vazio{margin:auto;color:var(--fraco);padding:16px;text-align:center}#voltar{display:none}
@media(max-width:760px){.app{grid-template-columns:1fr}#conversa{display:none}body.aberta #conversa{display:flex}body.aberta #lista{display:none}#voltar{display:inline-block}.b{max-width:90%}}
</style></head>
<body data-base="${esc(base)}" data-fuso="${esc(cfg.fuso)}">
<header class="topo"><h1>${esc(cfg.nome)}</h1><a href="/painel/${esc(slug)}">Pedidos</a><b>Conversas</b><span id="estado" class="erro" role="status"></span></header>
<div class="app">
<section id="lista" aria-label="Conversas"><label class="filtro"><input type="checkbox" id="f"> Só quem precisa de atendente</label><div id="itens"><p class="vazio">Carregando…</p></div></section>
<section id="conversa" aria-label="Conversa aberta"><div class="vazio">Escolha uma conversa à esquerda.</div></section>
</div>
<script nonce="${nonce}">
(() => {
  const B = document.body.dataset.base, FUSO = document.body.dataset.fuso, CSRF = document.querySelector('meta[name="csrf"]').content;
  // Custo no Upstash (docs/clientes.md §5): a cada 30 s só a versão (1 comando); lista e conversa só recarregam quando
  // algo mudou. Aba escondida = nada. 10 min sem mexer na tela = pausa até a próxima interação.
  const POLL_MS = 30000, INATIVO_MS = 600000;
  let ultimoUso = Date.now(), pausado = false, emAberta = null, cargaAberta = 0;
  let versao = null, aberta = new URLSearchParams(location.search).get("id"), itens = [], verTel = false, atual = null;
  const $ = (id) => document.getElementById(id);
  // cria elementos só com textContent: texto do cliente nunca vira HTML
  function el(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return e;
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
  async function j(url, opt) {
    const r = await fetch(url, { credentials: "same-origin", cache: "no-store", ...(opt || {}) });
    let d = {}; try { d = await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(d.erro || ("Erro " + r.status + (r.status === 401 ? ": recarregue a página e digite a senha" : ""))), { status: r.status });
    return d;
  }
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
    catch (e) { erro(e.message); }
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
  setInterval(tick, POLL_MS);
})();
</script></body></html>`;
  return new Response(corpo, { status: 200, headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  } });
}
