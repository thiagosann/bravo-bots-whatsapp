// Endereço que a Meta chama: GET para verificar, POST a cada mensagem recebida.
// Logs: nunca registrar telefone, nome, endereço ou texto do cliente.
import crypto from "node:crypto";
import { store } from "../lib/store.js";
import { enviar, lerEntrada } from "../lib/wa.js";
import { passo, textoDistribuidora, confirmacaoCliente } from "../lib/fluxo.js";

export function GET(request) {
  const u = new URL(request.url);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && process.env.VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.VERIFY_TOKEN;
  return ok ? new Response(u.searchParams.get("hub.challenge") || "", { status: 200 }) : new Response("forbidden", { status: 403 });
}

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(corpo bruto, APP_SECRET). Só chamada com APP_SECRET definido.
function assinaturaOk(raw, header, secret) {
  if (!header || !header.startsWith("sha256=")) return false;
  const esperado = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(esperado), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const destinos = () => String(process.env.DISTRIBUIDORA_WA || "").split(",").map(s => s.replace(/\D/g, "")).filter(Boolean);
async function avisarDistribuidora(texto) {
  for (const to of destinos()) { try { await enviar(to, { tipo: "texto", texto, preview: true }); } catch (err) { console.error("aviso à distribuidora falhou:", err.message); } }
}
async function enviarSemQuebrar(to, m, oque) {
  try { await enviar(to, m); return true; } catch (err) { console.error(`envio ao cliente falhou (${oque}):`, err.message); return false; }
}

const TRAVA_SEG = 30; // trava por contato durante a confirmação

export async function processar(value) {
  const e = lerEntrada(value);
  if (!e) return "sem mensagem";                       // status de entrega etc.
  if (!e.de) { console.warn("mensagem sem from/wa_id (só BSUID), ignorada"); return "sem remetente"; }
  if (!(await store.primeiraVez(e.id))) return "repetida"; // a Meta às vezes reenvia
  if (destinos().includes(e.de)) return "da distribuidora"; // o bot não atende o próprio dono
  const s = await store.getSessao(e.de);
  const r = passo(s, e);

  if (r.pedido) {
    // trava por contato + chave de idempotência: um segundo "Confirmar" não cria outro pedido
    const travou = await store.travar("conf:" + e.de, TRAVA_SEG);
    if (!travou) { console.warn("confirmação simultânea ignorada"); return "duplicado"; }
    try {
      if (!(await store.reservarPedido(r.chave))) { console.warn("confirmação repetida ignorada"); if (r.sessao) await store.setSessao(e.de, r.sessao); return "duplicado"; }
      let ped;
      try { ped = await store.novoPedido(r.pedido); } catch (err) { await store.liberarPedido(r.chave); throw err; } // nada gravado: pode tentar de novo
      await store.setSessao(e.de, r.sessao); // fecha a sessão ANTES de enviar: se o envio falhar, não dá para confirmar de novo
      await enviarSemQuebrar(e.de, confirmacaoCliente(ped), "confirmação");
      await avisarDistribuidora(textoDistribuidora(ped));
    } finally { await store.destravar("conf:" + e.de); }
    for (const m of r.respostas) await enviarSemQuebrar(e.de, m, "resposta");
    return "pedido";
  }

  if (r.sessao) await store.setSessao(e.de, r.sessao);
  if (r.avisarAtendente) await avisarDistribuidora(`🙋 *Cliente pediu atendente*\n${e.nome || "Cliente"} · wa.me/${e.de}\nChame o cliente pelo link acima. O robô fica em silêncio com ele até ele mandar *menu*.`);
  for (const m of r.respostas) await enviarSemQuebrar(e.de, m, "resposta");
  return "ok";
}

export async function POST(request) {
  const secret = process.env.APP_SECRET;
  if (!secret) { console.warn("APP_SECRET não configurado: POST do webhook recusado sem processar"); return new Response("webhook desativado: falta APP_SECRET", { status: 503 }); }
  const raw = await request.text();
  if (!assinaturaOk(raw, request.headers.get("x-hub-signature-256"), secret)) { console.warn("assinatura do webhook inválida ou ausente"); return new Response("bad signature", { status: 401 }); }
  let body; try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    try { await processar(ch.value); } catch (err) { console.error("erro ao processar:", err.message); }
  }
  return new Response("ok", { status: 200 }); // sempre 200 para a Meta não reenviar em loop
}
