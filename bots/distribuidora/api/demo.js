// Demonstração com dados FICTÍCIOS, para mostrar a clientes: /demo (= /demo/atendente), /demo/pedidos, /demo/conversas.
// As mesmas telas do painel (lib/telas.js), com os dados inventados de lib/demo.js e a faixa "DEMONSTRAÇÃO — dados fictícios".
// Critérios: docs/seguranca.md 7-F (F1 a F12). Resumo:
// - sem senha; NÃO importa lib/store.js, lib/clientes.js, lib/wa.js, lib/ia.js nem api/painel|conversas|atendente; não lê
//   variáveis de ambiente; não chama rede; não grava log (nem IP)
// - só o caminho decide: /demo/<qualquer outra coisa> = 404 igual (não confirma slug); ?c= e afins são ignorados
// - só GET e HEAD; POST, PUT, PATCH, DELETE = 405; nenhum <form>; os botões só mostram "Na demonstração nada é salvo"
// - CSP com connect-src/form-action/img-src 'none'; X-Robots-Tag noindex, nofollow, noarchive
// Desligar: remover as linhas /demo do vercel.json (e este arquivo).
import crypto from "node:crypto";
import { comSeg, cspDemo, htmlAtendente, htmlConversas, htmlPedidos, rotulosStatus, ROTAS_DEMO } from "../lib/telas.js";
import { montarFila } from "../lib/fila.js";
import { dadosDemo, paraRelativo } from "../lib/demo.js";

export const PAGINAS_DEMO = ["atendente", "pedidos", "conversas"];
const ROBOTS = "noindex, nofollow, noarchive";
// /demo e /demo/<página> pelo caminho; /api/demo?p=<página> só quando chega pelo rewrite do vercel.json
function paginaDe(request) {
  const u = new URL(request.url);
  let p;
  if (u.pathname === "/api/demo") p = u.searchParams.get("p") || "";
  else { const m = u.pathname.match(/^\/demo(?:\/([^/]*))?\/?$/); if (!m) return null; p = m[1] || ""; }
  p = p || "atendente";
  return PAGINAS_DEMO.includes(p) ? p : null;
}
const resposta = (corpo, { status = 200, csp = cspDemo("x"), headers = {} } = {}) => comSeg(new Response(corpo, {
  status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Robots-Tag": ROBOTS, "Content-Security-Policy": csp, ...headers },
}));
const texto = (t, status, extra = {}) => resposta(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...extra } });
const naoEncontrado = () => texto("Não encontrado.", 404);

export function paginaDemo(pagina, agora = Date.now()) {
  const d = dadosDemo(agora), cfg = d.cfg, R = rotulosStatus(cfg), nonce = crypto.randomBytes(16).toString("base64");
  const comum = { nome: cfg.nome, fuso: cfg.fuso, csrf: "", nonce, rotas: ROTAS_DEMO };
  let html;
  if (pagina === "pedidos") html = htmlPedidos({ cfg, dia: d.dia, hoje: d.dia, lista: d.pedidos, R, csrf: "", rotas: ROTAS_DEMO, conversas: true, idConversaDe: d.idConversaDe, demo: true, nonce });
  else if (pagina === "conversas") html = htmlConversas({ ...comum, demo: paraRelativo({ v: "demo", itens: d.lista, conversas: d.ver }, agora) });
  else {
    const fila = montarFila({ pedidos: d.pedidos, conversas: d.conversas, dia: d.dia, cfg, R, idConversaDe: d.idConversaDe });
    html = htmlAtendente({ ...comum, conversas: true, R, demo: paraRelativo({ v: "demo", ...fila }, agora) });
  }
  return resposta(html, { csp: cspDemo(nonce) });
}

export function GET(request) {
  const pagina = paginaDe(request);
  return pagina ? paginaDemo(pagina) : naoEncontrado();
}
export function HEAD(request) {
  const r = GET(request);
  return new Response(null, { status: r.status, headers: r.headers });
}
// Nada é gravado: qualquer método de escrita = 405
const soLeitura = () => texto("Demonstração: só leitura. Nada é salvo.", 405, { Allow: "GET, HEAD" });
export const POST = soLeitura, PUT = soLeitura, PATCH = soLeitura, DELETE = soLeitura;
