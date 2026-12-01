// Endereço que a Meta chama: GET para verificar, POST a cada mensagem recebida ou status de envio.
// O cliente (tenant) é descoberto por value.metadata.phone_number_id e resolvido uma vez por `value`.
// Logs: nunca registrar telefone, nome, endereço ou texto do cliente.
import crypto from "node:crypto";
import { clientePorPhoneId, contexto } from "../lib/clientes.js";
import { enviar, lerEntradas } from "../lib/wa.js";
import { passo, textoEquipe, confirmacaoCliente } from "../lib/fluxo.js";
import { TEXTOS_PADRAO, preencher } from "../lib/textos.js";
import { log } from "../lib/log.js";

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

async function avisarEquipe(ctx, texto) {
  for (const to of ctx.equipe()) {
    try { await enviar(ctx, to, { tipo: "texto", texto, preview: true }); }
    catch (err) { log("aviso_equipe_falhou", { cliente: ctx.slug, codigo: err.code ?? null }, "erro"); }
  }
}
async function enviarSemQuebrar(ctx, to, m, oque) {
  try { await enviar(ctx, to, m); return true; } catch (err) { log("envio_cliente_falhou", { cliente: ctx.slug, oque, codigo: err.code ?? null }, "erro"); return false; }
}

const TRAVA_SEG = 30; // trava por contato durante a confirmação

async function processarMensagem(ctx, e) {
  const { st, cfg } = ctx;
  if (!e.de) { log("mensagem_sem_telefone", { cliente: ctx.slug }, "aviso"); return "sem remetente"; } // só BSUID
  if (!(await st.primeiraVez(e.id))) return "repetida";     // a Meta às vezes reenvia
  if (ctx.equipe().includes(e.de)) return "da equipe";       // o bot não atende a própria equipe
  const s = await st.getSessao(e.de);
  e.novoContato = !s && await st.novoContato(e.de);         // 1ª mensagem do contato: aviso de privacidade
  const r = passo(s, e, cfg);

  if (r.apagarDados) { // LGPD: apaga sessão e marcas, anonimiza os pedidos do contato
    const n = await st.apagarTitular(e.de);
    log("titular_apagou_dados", { cliente: ctx.slug, pedidos: n });
    await enviarSemQuebrar(ctx, e.de, { tipo: "texto", texto: preencher(cfg.textos?.apagarFeito ?? TEXTOS_PADRAO.apagarFeito, { n, loja: cfg.nome }) }, "apagar");
    return "apagado";
  }

  if (r.pedido) {
    // trava por contato + chave de idempotência: um segundo "Confirmar" não cria outro pedido
    if (!(await st.travar("conf:" + e.de, TRAVA_SEG))) { log("confirmacao_simultanea", { cliente: ctx.slug }, "aviso"); return "duplicado"; }
    try {
      if (!(await st.reservarPedido(r.chave))) { log("confirmacao_repetida", { cliente: ctx.slug }, "aviso"); if (r.sessao) await st.setSessao(e.de, r.sessao); return "duplicado"; }
      let ped;
      try { ped = await st.novoPedido(r.pedido); } catch (err) { await st.liberarPedido(r.chave); throw err; } // nada gravado: pode tentar de novo
      await st.setSessao(e.de, r.sessao); // fecha a sessão ANTES de enviar: se o envio falhar, não dá para confirmar de novo
      await enviarSemQuebrar(ctx, e.de, confirmacaoCliente(ped, cfg, ctx.pixChave()), "confirmacao");
      await avisarEquipe(ctx, textoEquipe(ped, cfg));
    } finally { await st.destravar("conf:" + e.de); }
    for (const m of r.respostas) await enviarSemQuebrar(ctx, e.de, m, "resposta");
    return "pedido";
  }

  if (r.sessao) await st.setSessao(e.de, r.sessao);
  if (r.avisarAtendente) await avisarEquipe(ctx, `🙋 *Cliente pediu atendente*\n${e.nome || "Cliente"} · wa.me/${e.de}\nChame o cliente pelo link acima. O robô fica em silêncio com ele até ele mandar *menu*.`);
  for (const m of r.respostas) await enviarSemQuebrar(ctx, e.de, m, "resposta");
  return "ok";
}

// Um `value` do webhook: descobre o cliente e processa todas as mensagens do lote, na ordem.
export async function processar(value, base = "") {
  const cfg = clientePorPhoneId(value?.metadata?.phone_number_id);
  if (!cfg) { log("cliente_desconhecido", {}, "aviso"); return "cliente desconhecido"; }
  const ctx = contexto(cfg, base);
  const entradas = lerEntradas(value);
  if (!entradas.length) return "sem mensagem";
  let ultimo = "ok";
  for (const e of entradas) {
    try { ultimo = await processarMensagem(ctx, e); } catch (err) { log("erro_ao_processar", { cliente: ctx.slug, erro: String(err?.code || err?.name || "erro") }, "erro"); ultimo = "erro"; }
  }
  return ultimo;
}

export async function POST(request) {
  const secret = process.env.APP_SECRET;
  if (!secret) { log("app_secret_ausente", {}, "aviso"); return new Response("webhook desativado: falta APP_SECRET", { status: 503 }); }
  const raw = await request.text();
  if (!assinaturaOk(raw, request.headers.get("x-hub-signature-256"), secret)) { log("assinatura_invalida", {}, "aviso"); return new Response("bad signature", { status: 401 }); }
  let body; try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const base = new URL(request.url).origin;
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    try { await processar(ch.value, base); } catch (err) { log("erro_ao_processar", { erro: String(err?.name || "erro") }, "erro"); }
  }
  return new Response("ok", { status: 200 }); // sempre 200 para a Meta não reenviar em loop
}
