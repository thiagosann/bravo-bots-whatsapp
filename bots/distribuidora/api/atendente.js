// Tela do atendente por cliente: /painel/<slug>/atendente (mesma senha, CSRF e limite de tentativas do painel).
// Uma fila só, para a pessoa da equipe no celular, em ordem de urgência (lib/fila.js): conversas que pediram
// atendente, conversas assumidas, pedidos novos, pedidos que saíram. HTML em lib/telas.js (htmlAtendente).
// Endpoints JSON (mesma senha):
//   GET  /painel/<slug>/atendente/estado   {v}: versão das conversas + dos pedidos (1 MGET; o navegador só relê a fila se mudou)
//   GET  /painel/<slug>/atendente/fila     {v, fila, outrosDias}: 1 MGET + pedidos de hoje e dos 2 dias anteriores (3 LRANGE num
//        pipeline + 1 MGET) + conversas (4) = 9 comandos
//   POST /painel/<slug>/atendente/acao     csrf, n, status = saiu | entregue | cancelado (mesma regra e aviso ao cliente do painel)
// "Assumir" e "Responder" usam a tela e o endpoint de conversas que já existem (/painel/<slug>/conversas/acao e ?id=).
// Tudo o que vem do cliente final é desenhado com textContent no navegador (nunca innerHTML).
import crypto from "node:crypto";
import { resolver, entrar, csrfOk, tokenCsrf, comSeg, erroPainel, mudarStatus } from "./painel.js";
import { mascarar } from "./conversas.js";
import { idConversa } from "../lib/store.js";
import { montarFila, DIAS_ANTERIORES_FILA } from "../lib/fila.js";
import { somaDias } from "../lib/tempo.js";
import { htmlAtendente, rotasPainel, rotulosStatus, cspComScript } from "../lib/telas.js";
import { log } from "../lib/log.js";

const ACOES = new Set(["estado", "fila", "acao"]);
function rota(request) {
  const u = new URL(request.url);
  const m = u.pathname.match(/^\/painel\/([^/]+)\/atendente(?:\/([a-z]+))?\/?$/);
  return { slug: (m && decodeURIComponent(m[1])) || u.searchParams.get("c") || "", acao: (m ? m[2] : u.searchParams.get("a")) || "" };
}
const json = (dados, status = 200) => new Response(JSON.stringify(dados), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});

async function preparar(request) {
  const { slug, acao } = rota(request);
  const { resp, ctx } = resolver(request, slug);
  if (resp) return { resp };
  if (acao && !ACOES.has(acao)) return { resp: new Response("Não encontrado", { status: 404 }) };
  const negado = await entrar(request, ctx); if (negado) return { resp: negado };
  return { ctx, acao };
}

export async function GET(request) {
  try { return comSeg(await getAtendente(request)); } catch (err) { return comSeg(erroPainel(err, "atendente_get")); }
}
export async function POST(request) {
  try { return comSeg(await postAtendente(request)); } catch (err) { return comSeg(erroPainel(err, "atendente_post")); }
}

// Fila com dados reais. Exportada para os testes (a ordem é a de lib/fila.js).
export async function filaDe(ctx) {
  const { st, cfg } = ctx, dia = st.hoje();
  // pedidos de hoje e dos DIAS_ANTERIORES_FILA dias antes (ainda "novo"/"saiu": esquecidos não somem da fila na virada do dia)
  const dias = Array.from({ length: DIAS_ANTERIORES_FILA + 1 }, (_, i) => somaDias(dia, -i));
  const [v, pedidos, convs] = await Promise.all([st.versaoAtendente(), st.pedidosDosDias(dias), ctx.conversas ? st.listarConversas() : []]);
  const conversas = convs.map(x => {
    const ent = x.meta?.u, sai = x.saida;
    const ultima = !sai || (ent && ent.em >= sai.em) ? ent : sai;
    return { id: x.id, nome: x.meta.nome || "", tel: mascarar(x.meta.tel), em: x.em, ultima, sessao: x.sessao };
  });
  return { v, ...montarFila({ pedidos, conversas, dia, cfg, R: rotulosStatus(cfg), idConversaDe: idConversa, comConversas: !!ctx.conversas }) };
}

async function getAtendente(request) {
  const { resp, ctx, acao } = await preparar(request); if (resp) return resp;
  const { cfg, slug, st } = ctx;
  if (acao === "estado") return json({ v: await st.versaoAtendente() });
  if (acao === "fila") return json(await filaDe(ctx));
  if (acao) return new Response("Use POST", { status: 405 });
  const nonce = crypto.randomBytes(16).toString("base64");
  const corpo = htmlAtendente({ nome: cfg.nome, fuso: cfg.fuso, csrf: tokenCsrf(slug), nonce, rotas: rotasPainel(slug), conversas: !!ctx.conversas, R: rotulosStatus(cfg) });
  return new Response(corpo, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": cspComScript(nonce) } });
}

async function postAtendente(request) {
  const { resp, ctx, acao } = await preparar(request); if (resp) return resp;
  if (acao !== "acao") return new Response("Não encontrado", { status: 404 });
  const f = new URLSearchParams(await request.text());
  if (!csrfOk(request, f, ctx.slug)) return json({ erro: "Pedido recusado (origem inválida). Recarregue a página." }, 403);
  const r = await mudarStatus(ctx, f.get("n") || "", f.get("status") || "");
  if (r.erro) return json({ erro: r.erro }, r.status);
  log("status_pelo_atendente", { cliente: ctx.slug, pedido: r.p.n, status: r.p.status });
  return json({ ok: true });
}
