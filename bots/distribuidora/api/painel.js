// Painel simples dos pedidos do dia. Protegido por senha (variável PAINEL_SENHA).
import crypto from "node:crypto";
import { store, hojeISO } from "../lib/store.js";
import { brl } from "../lib/catalogo.js";
import { linhasItens } from "../lib/fluxo.js";

const ST = { novo: "Novo", saiu: "Saiu para entrega", entregue: "Entregue", cancelado: "Cancelado" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Quais mudanças de status o painel aceita (as mesmas dos botões)
const PROXIMOS = { novo: ["saiu", "cancelado"], saiu: ["entregue", "cancelado"], entregue: [], cancelado: [] };
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();

export function autorizado(request) {
  const senha = process.env.PAINEL_SENHA; if (!senha) return false;
  const h = request.headers.get("authorization") || ""; if (!h.startsWith("Basic ")) return false;
  const dec = Buffer.from(h.slice(6), "base64").toString("utf8");
  const i = dec.indexOf(":"); if (i < 0) return false;
  const pass = dec.slice(i + 1); // tudo após o primeiro ":" (a senha pode conter ":")
  return crypto.timingSafeEqual(hash(pass), hash(senha)); // tempo constante
}

// Token CSRF do formulário: HMAC derivado da senha do painel (sem a senha, outro site não consegue gerar)
export const tokenCsrf = () => crypto.createHmac("sha256", process.env.PAINEL_SENHA || "").update("painel-csrf-v1").digest("hex");
function csrfOk(request, f) {
  const hosts = [new URL(request.url).host, request.headers.get("x-forwarded-host"), request.headers.get("host")].filter(Boolean);
  if ((request.headers.get("sec-fetch-site") || "") === "cross-site") return false;
  const origem = request.headers.get("origin") || request.headers.get("referer");
  if (origem) { try { if (!hosts.includes(new URL(origem).host)) return false; } catch { return false; } }
  const a = Buffer.from(String(f.get("csrf") || "")), b = Buffer.from(tokenCsrf());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const pedeSenha = () => new Response("Senha necessária", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Painel de pedidos"' } });

export async function GET(request) {
  if (!autorizado(request)) return pedeSenha();
  const u = new URL(request.url); const dia = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get("dia") || "") ? u.searchParams.get("dia") : hojeISO();
  const lista = await store.pedidosDoDia(dia);
  const conta = (k) => lista.filter(p => p.status === k).length;
  const card = (p) => `<article class="p ${p.status}">
    <header><b>#${p.n}</b><span class="st">${ST[p.status] || p.status}</span><time>${new Date(p.criadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" })}</time></header>
    <pre>${esc(linhasItens(p))}</pre><div class="tot">${brl(p.total)} · ${esc(p.pagamento)}${p.pagamento === "dinheiro" && p.troco ? ` · troco p/ ${esc(p.troco)}` : ""}</div>
    <div>👤 ${esc(p.nomeCliente)} · <a href="https://wa.me/${esc(p.telefone)}" target="_blank" rel="noopener">WhatsApp</a></div>
    <div>📍 ${esc(p.endereco || "(localização)")}${p.referencia ? ` · Ref.: ${esc(p.referencia)}` : ""}${p.mapa ? ` · <a href="${esc(p.mapa)}" target="_blank" rel="noopener">mapa</a>` : ""}</div>
    <form method="post"><input type="hidden" name="n" value="${p.n}"><input type="hidden" name="dia" value="${dia}"><input type="hidden" name="csrf" value="${tokenCsrf()}">
      ${p.status === "novo" ? `<button name="status" value="saiu">Saiu para entrega</button>` : ""}
      ${p.status === "saiu" ? `<button name="status" value="entregue">Entregue</button>` : ""}
      ${p.status !== "cancelado" && p.status !== "entregue" ? `<button class="sec" name="status" value="cancelado">Cancelar</button>` : ""}
    </form></article>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60"><title>Pedidos</title>
<style>:root{color-scheme:light dark}body{margin:0;font:15px system-ui,sans-serif;background:#f4f3ef;color:#151515}@media(prefers-color-scheme:dark){body{background:#151515;color:#eee}.p{background:#222!important;border-color:#333!important}}
main{max-width:900px;margin:0 auto;padding:16px}h1{font-size:20px;margin:0 0 4px}.resumo{color:#777;margin-bottom:12px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.p{background:#fff;border:1px solid #ddd;border-left:5px solid #e0a200;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:5px}.p.saiu{border-left-color:#2f6fb5}.p.entregue{border-left-color:#2e7d4f;opacity:.75}.p.cancelado{border-left-color:#999;opacity:.5}
.p header{display:flex;gap:8px;align-items:center}.st{font-size:12px;padding:2px 8px;border-radius:99px;background:#0001}time{margin-left:auto;color:#888;font-size:13px}pre{margin:0;font:inherit;white-space:pre-wrap}.tot{font-weight:600}
form{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}button{font:inherit;border:0;border-radius:8px;padding:7px 12px;background:#151515;color:#fff;cursor:pointer}button.sec{background:#0002;color:inherit}a{color:#2f6fb5}nav a{margin-right:10px}</style></head>
<body><main><h1>Pedidos de ${dia.split("-").reverse().join("/")}</h1><div class="resumo">${lista.length} pedido(s) · novos ${conta("novo")} · saíram ${conta("saiu")} · entregues ${conta("entregue")} · atualiza sozinho a cada 60 s</div>
<div class="g">${lista.map(card).join("") || "<p>Nenhum pedido ainda hoje.</p>"}</div></main></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function POST(request) {
  if (!autorizado(request)) return pedeSenha();
  const f = new URLSearchParams(await request.text());
  if (!csrfOk(request, f)) return new Response("Pedido recusado (origem inválida). Recarregue o painel.", { status: 403 });
  const n = f.get("n") || "", novo = f.get("status") || "";
  if (!/^\d{1,9}$/.test(n) || !Object.hasOwn(ST, novo)) return new Response("Dados inválidos", { status: 400 });
  const p = await store.getPedido(n);
  if (!p) return new Response("Pedido não encontrado", { status: 404 });
  if (!(PROXIMOS[p.status] || []).includes(novo)) return new Response("Mudança de status não permitida", { status: 409 });
  p.status = novo; p.atualizadoEm = new Date().toISOString(); await store.salvarPedido(p);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(f.get("dia") || "") ? f.get("dia") : "";
  return new Response(null, { status: 303, headers: { Location: "/painel" + (dia ? `?dia=${dia}` : "") } });
}
