// Endereço que a Meta chama: GET para verificar, POST a cada mensagem recebida ou status de envio.
// O cliente (tenant) é descoberto por value.metadata.phone_number_id e resolvido uma vez por `value`.
// Logs: nunca registrar telefone, nome, endereço ou texto do cliente.
import crypto from "node:crypto";
import { clientePorPhoneId, contexto } from "../lib/clientes.js";
import { enviar, lerEntradas } from "../lib/wa.js";
import { passo, textoEquipe, confirmacaoCliente, brl } from "../lib/fluxo.js";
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

// Aviso à equipe: tenta texto livre (só funciona dentro da janela de 24 h, docs/integracoes.md §1.2).
// Se a Meta recusar (na hora ou depois, por status `failed`), envia o modelo aprovado `cfg.modeloAviso` quando
// for aviso de pedido. Sem modelo configurado ou se ele também falhar: log + contador "aviso_falhou" do dia.
async function avisarEquipe(ctx, texto, ped = null) {
  for (const to of ctx.equipe()) {
    try {
      const id = await enviar(ctx, to, { tipo: "texto", texto, preview: true });
      await ctx.st.marcarEnvio(id, { tipo: "aviso", n: ped?.n ?? null });
      continue;
    } catch (err) { log("aviso_equipe_texto_falhou", { cliente: ctx.slug, codigo: err.code ?? null }, "aviso"); }
    if (!(await avisarPorModelo(ctx, to, ped))) await ctx.st.somar("aviso_falhou");
  }
}
export const linkPainel = (ctx) => `${(ctx.cfg.painelUrl || ctx.base || "").replace(/\/$/, "")}/painel/${ctx.slug}`;
async function avisarPorModelo(ctx, to, ped) {
  const m = ctx.cfg.modeloAviso;
  if (!ped || !m?.nome) { log("aviso_equipe_sem_modelo", { cliente: ctx.slug, pedido: ped?.n ?? null }, "erro"); return false; }
  try {
    const params = [String(ped.n), ped.nomeCliente || "cliente", brl(ped.total), linkPainel(ctx)];
    const id = await enviar(ctx, to, { tipo: "modelo", nome: m.nome, idioma: m.idioma || "pt_BR", params });
    await ctx.st.marcarEnvio(id, { tipo: "modelo", n: ped.n });
    log("aviso_equipe_por_modelo", { cliente: ctx.slug, pedido: ped.n });
    return true;
  } catch (err) { log("aviso_equipe_modelo_falhou", { cliente: ctx.slug, codigo: err.code ?? null }, "erro"); return false; }
}

// Status de envio (value.statuses[]): registra `failed` com o código (sem telefone) e reage a aviso recusado.
async function tratarStatus(ctx, stt) {
  if (stt?.status !== "failed" || !stt.id) return;
  if (!(await ctx.st.primeiraVez(`st:${stt.id}`))) return; // a Meta pode reenviar o mesmo status
  log("envio_falhou", { cliente: ctx.slug, codigo: stt.errors?.[0]?.code ?? null }, "aviso");
  await ctx.st.somar("envio_falhou");
  const env = await ctx.st.lerEnvio(stt.id);
  if (env?.tipo === "aviso") {
    const to = String(stt.recipient_id || "").replace(/\D/g, "");
    const ped = env.n ? await ctx.st.getPedido(env.n) : null;
    if (!ctx.equipe().includes(to) || !(await avisarPorModelo(ctx, to, ped))) await ctx.st.somar("aviso_falhou");
  } else if (env?.tipo === "modelo") await ctx.st.somar("aviso_falhou");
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
  e.expirou = !s && !e.novoContato && await st.sessaoExpirou(e.de); // tinha pedido em andamento e a sessão venceu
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
      await avisarEquipe(ctx, textoEquipe(ped, cfg), ped);
    } finally { await st.destravar("conf:" + e.de); }
    for (const m of r.respostas) await enviarSemQuebrar(ctx, e.de, m, "resposta");
    return "pedido";
  }

  if (r.sessao) await st.setSessao(e.de, r.sessao);
  if (r.avisarAtendente && (await st.atendenteRecente(e.de))) { // já avisou nos últimos 10 min: não repete o aviso
    log("atendente_repetido", { cliente: ctx.slug });
    r.respostas = [{ tipo: "texto", texto: preencher(cfg.textos?.atendenteDeNovo ?? TEXTOS_PADRAO.atendenteDeNovo, { loja: cfg.nome }) }];
  } else if (r.avisarAtendente) await avisarEquipe(ctx, `🙋 *Cliente pediu atendente*\n${e.nome || "Cliente"} · wa.me/${e.de}\nChame o cliente pelo link acima. O robô fica em silêncio com ele até ele mandar *menu*.`);
  for (const m of r.respostas) await enviarSemQuebrar(ctx, e.de, m, "resposta");
  return "ok";
}

// Um `value` do webhook: descobre o cliente e processa todas as mensagens do lote, na ordem.
export async function processar(value, base = "") {
  const cfg = clientePorPhoneId(value?.metadata?.phone_number_id);
  if (!cfg) { log("cliente_desconhecido", {}, "aviso"); return "cliente desconhecido"; }
  const ctx = contexto(cfg, base);
  for (const stt of value.statuses || []) {
    try { await tratarStatus(ctx, stt); } catch (err) { log("erro_status", { cliente: ctx.slug, erro: String(err?.name || "erro") }, "erro"); }
  }
  const entradas = lerEntradas(value);
  if (!entradas.length) return value.statuses?.length ? "status" : "sem mensagem";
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
