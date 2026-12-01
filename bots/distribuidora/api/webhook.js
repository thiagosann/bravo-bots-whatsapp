// Endereço que a Meta chama: GET para verificar, POST a cada mensagem recebida.
import crypto from "node:crypto";
import { store } from "../lib/store.js";
import { enviar, lerEntrada } from "../lib/wa.js";
import { passo, novaSessao, textoDistribuidora, confirmacaoCliente } from "../lib/fluxo.js";

export function GET(request) {
  const u = new URL(request.url);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && process.env.VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.VERIFY_TOKEN;
  return ok ? new Response(u.searchParams.get("hub.challenge") || "", { status: 200 }) : new Response("forbidden", { status: 403 });
}

function assinaturaOk(raw, header) {
  const secret = process.env.APP_SECRET; if (!secret) return true; // opcional no teste
  if (!header || !header.startsWith("sha256=")) return false;
  const esperado = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(esperado), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const destinos = () => String(process.env.DISTRIBUIDORA_WA || "").split(",").map(s => s.replace(/\D/g, "")).filter(Boolean);
async function avisarDistribuidora(texto) {
  for (const to of destinos()) { try { await enviar(to, { tipo: "texto", texto, preview: true }); } catch (err) { console.error("aviso distribuidora falhou", to, err.message); } }
}

export async function processar(value) {
  const e = lerEntrada(value);
  if (!e) return "sem mensagem";                       // status de entrega etc.
  if (!(await store.primeiraVez(e.id))) return "repetida"; // a Meta às vezes reenvia
  if (destinos().includes(e.de)) return "da distribuidora"; // o bot não atende o próprio dono
  let s = await store.getSessao(e.de);
  const r = passo(s, e);
  if (r.pedido) {
    const ped = await store.novoPedido(r.pedido);
    await enviar(e.de, confirmacaoCliente(ped));
    await avisarDistribuidora(textoDistribuidora(ped));
  }
  if (r.avisarAtendente) await avisarDistribuidora(`🙋 *Cliente pediu atendente*\n${e.nome || "Cliente"} · wa.me/${e.de}\nChame o cliente pelo link acima. O robô fica em silêncio com ele até ele mandar *menu*.`);
  for (const m of r.respostas) await enviar(e.de, m);
  await store.setSessao(e.de, r.sessao);
  return "ok";
}

export async function POST(request) {
  const raw = await request.text();
  if (!assinaturaOk(raw, request.headers.get("x-hub-signature-256"))) return new Response("bad signature", { status: 401 });
  let body; try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    try { await processar(ch.value); } catch (err) { console.error("erro ao processar", err); }
  }
  return new Response("ok", { status: 200 }); // sempre 200 para a Meta não reenviar em loop
}
