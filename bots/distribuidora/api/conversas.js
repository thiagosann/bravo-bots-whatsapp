// Dashboard de conversas por cliente: /painel/<slug>/conversas (mesma senha, CSRF e limite de tentativas do painel).
// Endpoints JSON (mesma senha):
//   GET  /painel/<slug>/conversas/estado          {v}: versão das conversas (1 comando no Redis; o navegador só recarrega se mudou)
//   GET  /painel/<slug>/conversas/lista           conversas por última atividade (telefone mascarado)
//   GET  /painel/<slug>/conversas/ver?id=<id>     uma conversa (marca como lida); &tel=1 mostra o telefone completo
//   POST /painel/<slug>/conversas/acao            csrf, id, acao = assumir | responder (texto) | devolver
// Tudo o que vem do cliente final é desenhado com textContent no navegador (nunca innerHTML). HTML da tela: lib/telas.js.
import crypto from "node:crypto";
import { resolver, entrar, csrfOk, tokenCsrf, usuarioPainel, comSeg, erroPainel } from "./painel.js";
import { htmlConversas, rotasPainel, cspComScript } from "../lib/telas.js";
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
  const corpo = htmlConversas({ nome: cfg.nome, fuso: cfg.fuso, csrf: tokenCsrf(slug), nonce, rotas: rotasPainel(slug) });
  return new Response(corpo, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": cspComScript(nonce) } });
}
