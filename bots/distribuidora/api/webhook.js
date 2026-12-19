// Endereço que a Meta chama: GET para verificar, POST a cada mensagem recebida ou status de envio.
// O cliente (tenant) é descoberto por value.metadata.phone_number_id e resolvido uma vez por `value`.
// Logs: nunca registrar telefone, nome, endereço ou texto do cliente.
import crypto from "node:crypto";
import { clientePorPhoneId, clienteInvalidoPorPhoneId, contexto, limites } from "../lib/clientes.js";
import { enviar, lerEntradas, textoRecebido, textoEnviado } from "../lib/wa.js";
import { bancoOk, idConversa } from "../lib/store.js";
import { passo, textoEquipe, confirmacaoCliente, brl, precisaIA } from "../lib/fluxo.js";
import { mensagem, botPorId } from "../lib/bots.js";
import { iaLigada, consultarIA } from "../lib/ia.js";
import { NOME_NOVO } from "../lib/textos.js";
import { log } from "../lib/log.js";

// P3: comparação em tempo constante (hash dos dois lados: mesmo tamanho sempre)
const igualSeguro = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(String(a)).digest(), crypto.createHash("sha256").update(String(b)).digest());
export function GET(request) {
  const u = new URL(request.url);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && !!process.env.VERIFY_TOKEN && igualSeguro(u.searchParams.get("hub.verify_token") ?? "", process.env.VERIFY_TOKEN);
  return ok ? new Response(u.searchParams.get("hub.challenge") || "", { status: 200 }) : new Response("forbidden", { status: 403 });
}

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(corpo bruto, APP_SECRET). Só chamada com APP_SECRET definido.
function assinaturaOk(raw, header, secret) {
  if (!header || !header.startsWith("sha256=")) return false;
  const esperado = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(esperado), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Registro de conversas (dashboard): nunca derruba o atendimento; erro só vira log sem dado pessoal.
async function registrar(ctx, fn) {
  if (!ctx.conversas) return;
  try { await fn(); } catch (err) { log("registro_conversa_falhou", { cliente: ctx.slug, codigo: String(err?.code || err?.name || "erro") }, "aviso"); }
}
// Envia ao contato (cliente final) e registra no histórico. d = "b" robô, "a" atendente. Devolve o wamid.
export async function enviarAoContato(ctx, to, m, { d = "b", por = "", garantirMeta = false } = {}) {
  const wamid = await enviar(ctx, to, m);
  await registrar(ctx, () => ctx.st.registrarSaida(to, { texto: textoEnviado(m), d, por, wamid, garantirMeta }));
  return wamid;
}
// Devolve o wamid ("" se a Meta não deu id) ou null se o envio falhou
async function enviarSemQuebrar(ctx, to, m, oque, { registrarMsg = true } = {}) {
  try { return registrarMsg ? await enviarAoContato(ctx, to, m) : await enviar(ctx, to, m); }
  catch (err) { log("envio_cliente_falhou", { cliente: ctx.slug, oque, codigo: err.code ?? null }, "erro"); return null; }
}

// Aviso à equipe: tenta texto livre (só funciona dentro da janela de 24 h, docs/integracoes.md §1.2).
// Se a Meta recusar (na hora ou depois, por status `failed`), envia o modelo aprovado `cfg.modeloAviso` quando
// for aviso de pedido. Sem modelo configurado ou se ele também falhar: log + contador "aviso_falhou" do dia.
// Devolve true se todos da equipe receberam (texto ou modelo aceito pela Meta).
// N-35: teto diário de avisos à equipe por cliente (`limites.avisosEquipeDia`, padrão 200; valor final é decisão do Thiago).
// Acima dele nada é enviado: só soma o contador "avisos_suprimidos" do dia (o /admin mostra alerta) e devolve false (o
// pedido fica marcado "aviso não entregue" no painel). Números descartáveis não enchem o WhatsApp da loja nem geram modelo pago.
async function avisarEquipe(ctx, texto, ped = null) {
  const equipe = ctx.equipe();
  if (equipe.length && (await ctx.st.somar("avisos_equipe")) > limites(ctx.cfg).avisosEquipeDia) {
    log("teto_avisos_equipe", { cliente: ctx.slug, pedido: ped?.n ?? null }, "aviso");
    await ctx.st.somar("avisos_suprimidos");
    return false;
  }
  if (!equipe.length) { // BUG-03: variável da equipe vazia: erro visível (log sem dado pessoal + contadores do painel)
    log("equipe_vazia", { cliente: ctx.slug, pedido: ped?.n ?? null }, "erro");
    await ctx.st.somar("aviso_falhou"); await ctx.st.somar("equipe_vazia");
    return false;
  }
  let ok = true;
  for (const to of equipe) {
    try {
      // N-8: sem prévia de link (o texto traz endereço/referência escritos pelo cliente)
      const id = await enviar(ctx, to, { tipo: "texto", texto, preview: false });
      await ctx.st.marcarEnvio(id, { tipo: "aviso", n: ped?.n ?? null });
      continue;
    } catch (err) { log("aviso_equipe_texto_falhou", { cliente: ctx.slug, codigo: err.code ?? null }, "aviso"); }
    if (!(await avisarPorModelo(ctx, to, ped))) { await ctx.st.somar("aviso_falhou"); ok = false; }
  }
  return ok;
}
export const linkPainel = (ctx) => `${(ctx.cfg.painelUrl || ctx.base || "").replace(/\/$/, "")}/painel/${ctx.slug}`;
export const linkConversa = (ctx, wa) => `${linkPainel(ctx)}/conversas?id=${idConversa(wa)}`;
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
// Pedido gravado cujo aviso (ao cliente ou à equipe) não chegou: marca para o painel mostrar "aviso não entregue".
async function marcarAvisoFalhou(ctx, n, quem) {
  const p = n ? await ctx.st.getPedido(n) : null;
  if (!p) return;
  const lista = [...new Set([...(p.avisoFalhou || []), ...[].concat(quem)])];
  if (lista.length === (p.avisoFalhou || []).length) return;
  await ctx.st.salvarPedido({ ...p, avisoFalhou: lista });
}

// Status de envio (value.statuses[]): atualiza o histórico (entregue/lida/falhou), registra `failed` com o
// código (sem telefone) e reage a aviso recusado.
const STATUS = { delivered: "entregue", read: "lida", failed: "falhou" }; // "sent" já fica registrado no envio
async function tratarStatus(ctx, stt) {
  const to = String(stt?.recipient_id || "").replace(/\D/g, "");
  if (STATUS[stt?.status] && stt.id && to && !ctx.equipe().includes(to)) await registrar(ctx, () => ctx.st.statusMensagem(to, stt.id, STATUS[stt.status]));
  if (stt?.status !== "failed" || !stt.id) return;
  if (!(await ctx.st.primeiraVez(`st:${stt.id}`))) return; // a Meta pode reenviar o mesmo status
  log("envio_falhou", { cliente: ctx.slug, codigo: stt.errors?.[0]?.code ?? null }, "aviso");
  await ctx.st.somar("envio_falhou");
  const env = await ctx.st.lerEnvio(stt.id);
  if (env?.tipo === "aviso") {
    const ped = env.n ? await ctx.st.getPedido(env.n) : null;
    if (!ctx.equipe().includes(to) || !(await avisarPorModelo(ctx, to, ped))) { await ctx.st.somar("aviso_falhou"); await marcarAvisoFalhou(ctx, env.n, "equipe"); }
  } else if (env?.tipo === "modelo") { await ctx.st.somar("aviso_falhou"); await marcarAvisoFalhou(ctx, env.n, "equipe"); }
  else if (env?.tipo === "confirmacao") await marcarAvisoFalhou(ctx, env.n, "cliente");
}

const TRAVA_SEG = 30; // trava por contato durante a confirmação
export const TENTATIVAS = 3; // falhas da mesma mensagem (reenvios da Meta) antes de ir para a fila de falhas
// BUG-44: trava por contato no processamento inteiro (ler sessão, passo, gravar). Duas mensagens do mesmo contato em
// chamadas paralelas são aplicadas uma depois da outra: a segunda espera até ESPERA_MS; se a trava não soltar, a mensagem
// é liberada (sem marca de processada) e o erro faz a Meta reenviar (mesmo caminho do N-2). O prazo da trava
// (seg) só vale se a função morrer no meio; o normal é soltar no fim. Objeto (e não constantes) para o teste encurtar a espera.
export const TRAVA_CONTATO = { seg: 20, esperaMs: 4000, passoMs: 40 };
const dormir = (ms) => new Promise(r => setTimeout(r, ms));
async function travarContato(ctx, de) {
  const fim = Date.now() + TRAVA_CONTATO.esperaMs;
  for (;;) {
    const dono = await ctx.st.travar("ct:" + de, TRAVA_CONTATO.seg);
    if (dono) return dono; // N-39: só quem pegou solta
    if (Date.now() >= fim) { const err = new Error("contato ocupado"); err.code = "contato_ocupado"; throw err; }
    await dormir(TRAVA_CONTATO.passoMs);
  }
}

// N-2: a marca de "já processada" só é gravada no fim, com sucesso. Erro = marca liberada e exceção sobe.
async function processarMensagem(ctx, e, { reprocessar = false } = {}) {
  if (!e.de) { log("mensagem_sem_telefone", { cliente: ctx.slug }, "aviso"); return "sem remetente"; } // só BSUID
  if (!reprocessar && !(await ctx.st.iniciarMensagem(e.id))) return "repetida"; // já feita, em andamento (60 s) ou na fila de falhas
  try {
    const dono = await travarContato(ctx, e.de);
    let r;
    try { r = await tratarMensagem(ctx, e, { reprocessar }); }
    finally { await ctx.st.destravar("ct:" + e.de, dono).catch(() => {}); }
    await ctx.st.concluirMensagem(e.id);
    return r;
  } catch (err) {
    if (!reprocessar) await ctx.st.liberarMensagem(e.id).catch(() => {});
    throw err;
  }
}

const T = mensagem; // config do cliente > MD do bot > padrão do motor
// BUG-24: nome do status em "cadê meu pedido" conforme o tipo de atendimento do bot (rótulos do painel)
const nomeStatus = (cfg, st) => ({ novo: NOME_NOVO[botPorId(cfg.bot)?.atendimento] || NOME_NOVO.entrega, saiu: T(cfg, "painelSaiu").toLowerCase(), entregue: T(cfg, "painelEntregue").toLowerCase(), cancelado: "cancelado" })[st] || st;

async function tratarMensagem(ctx, e, { reprocessar = false } = {}) {
  const { st, cfg } = ctx;
  if (ctx.equipe().includes(e.de)) return "da equipe";       // o bot não atende a própria equipe
  const lim = limites(cfg);
  if (!reprocessar) { // N-3: acima do limite, ignora (sem registrar) e avisa 1 vez por janela
    const uso = await st.contarMensagem(e.de);
    const passou = uso.dia > lim.msgsPorDia ? "dia" : uso.minuto > lim.msgsPorMinuto ? "minuto" : "";
    if (passou) {
      log("limite_contato", { cliente: ctx.slug, tipo: passou }, "aviso");
      if (await st.avisarLimite(e.de, passou === "dia" ? 86400 : 60)) await enviarSemQuebrar(ctx, e.de, { tipo: "texto", texto: T(cfg, "limiteMensagens") }, "limite", { registrarMsg: false });
      return "limite";
    }
  }
  await registrar(ctx, () => st.registrarEntrada(e.de, { nome: e.nome, texto: e.registro || e.texto, wamid: e.id }));
  const s = await st.getSessao(e.de);
  // histórico do admin: conversa nova = mensagem sem sessão aberta (sessão vence em 2 h). Só o número; nunca atrapalha.
  if (!s && !reprocessar) await st.somarHistorico("conversas").catch(err => log("historico_falhou", { cliente: ctx.slug, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "aviso"));
  e.novoContato = !s && await st.novoContato(e.de);         // 1ª mensagem do contato: aviso de privacidade
  e.expirou = !s && !e.novoContato && await st.sessaoExpirou(e.de); // tinha pedido em andamento e a sessão venceu
  // IA opcional (desligada por padrão): só texto livre que o roteiro não resolve sozinho; falha = roteiro normal.
  // N-20/N-22: tetos por cliente e por contato, disjuntor, e resultado guardado por id de mensagem (reenvio não chama de novo)
  if (iaLigada(cfg) && precisaIA(s, e, cfg)) e.ia = await consultarIA(ctx, e);
  const r = passo(s, e, cfg);

  if (r.apagarDados) { // LGPD: apaga sessão, marcas, histórico e falhas do contato; anonimiza os pedidos
    const { n, pendentes } = await st.apagarTitular(e.de);
    log("titular_apagou_dados", { cliente: ctx.slug, pedidos: n, pendentes: pendentes.length });
    const pend = pendentes.length ? "\n\n" + T(cfg, "apagarPendente", { pedidos: pendentes.map(x => "#" + x).join(", ") }) : "";
    await enviarSemQuebrar(ctx, e.de, { tipo: "texto", texto: T(cfg, "apagarFeito", { n }) + pend }, "apagar", { registrarMsg: false });
    return "apagado";
  }
  if (r.cancelarPedido) await cancelarPedidoGravado(ctx, e, r, s);
  if (r.fechado) await st.delSessao(e.de); // BUG-17: fechado sem pedido agendado: a sessão antiga não continua
  if (r.consultarStatus) { // "cadê meu pedido": situação do último pedido do contato
    const p = await st.ultimoPedido(e.de);
    const info = p ? T(cfg, "statusPedido", { n: p.n, status: nomeStatus(cfg, p.status) }) + (p.agendado && p.status === "novo" ? ` Entrega a partir das ${p.agendado}.` : "") : T(cfg, "semPedido");
    r.respostas = [{ tipo: "texto", texto: info }, ...r.respostas];
  }

  if (r.pedido) {
    // trava por contato + chave de idempotência: um segundo "Confirmar" (ou reprocessamento) não cria outro pedido
    const donoConf = await st.travar("conf:" + e.de, TRAVA_SEG);
    if (!donoConf) { log("confirmacao_simultanea", { cliente: ctx.slug }, "aviso"); return "duplicado"; }
    try {
      if (!(await st.reservarPedido(r.chave))) { log("confirmacao_repetida", { cliente: ctx.slug }, "aviso"); if (r.sessao) await st.setSessao(e.de, r.sessao); return "duplicado"; }
      if ((await st.pedidosHoje(e.de)) >= lim.pedidosPorDia) { // N-3: pedidos por contato por dia
        log("limite_pedidos", { cliente: ctx.slug }, "aviso");
        await st.setSessao(e.de, r.sessao);
        await enviarSemQuebrar(ctx, e.de, { tipo: "texto", texto: T(cfg, "limitePedidos", { n: lim.pedidosPorDia }) }, "limite");
        return "limite";
      }
      let ped;
      try { ped = await st.novoPedido(r.pedido, r.pedido.diaEntrega || undefined); } catch (err) { await st.liberarPedido(r.chave); throw err; } // nada gravado: pode tentar de novo
      await st.somarPedidoContato(e.de).catch(() => {});
      await st.setSessao(e.de, r.sessao); // fecha a sessão ANTES de enviar: se o envio falhar, não dá para confirmar de novo
      const naoEntregue = [];
      const wConf = await enviarSemQuebrar(ctx, e.de, confirmacaoCliente(ped, cfg, ctx.pixChave()), "confirmacao");
      if (wConf === null) naoEntregue.push("cliente"); else if (wConf) await st.marcarEnvio(wConf, { tipo: "confirmacao", n: ped.n });
      if (!(await avisarEquipe(ctx, textoEquipe(ped, cfg), ped))) naoEntregue.push("equipe");
      if (naoEntregue.length) await marcarAvisoFalhou(ctx, ped.n, naoEntregue);
    } finally { await st.destravar("conf:" + e.de, donoConf); }
    for (const m of r.respostas) await enviarSemQuebrar(ctx, e.de, m, "resposta");
    return "pedido";
  }

  if (r.sessao) await st.setSessao(e.de, r.sessao);
  if (r.avisarAtendente && (await st.atendenteRecente(e.de))) { // já avisou nos últimos 10 min: não repete o aviso
    log("atendente_repetido", { cliente: ctx.slug });
    r.respostas = [{ tipo: "texto", texto: T(cfg, "atendenteDeNovo") }];
  } else if (r.avisarAtendente) {
    const painel = ctx.conversas ? `\nAtender pelo painel (mesmo número do robô): ${linkConversa(ctx, e.de)}` : "";
    const avisou = await avisarEquipe(ctx, `🙋 *Cliente pediu atendente*\n${String(e.nome || "Cliente").slice(0, 60)} · wa.me/${e.de}${painel}\nOu chame o cliente pelo link wa.me. O robô fica em silêncio com ele até ele mandar *menu* ou a equipe devolver ao robô.`);
    if (!avisou) { // BUG-03: ninguém foi avisado: não prometer "avisei a equipe"
      const de = T(cfg, "atendente"), para = T(cfg, "atendenteSemAviso");
      r.respostas = r.respostas.map(m => (m.texto && m.texto.includes(de) ? { ...m, texto: m.texto.replace(de, para) } : m));
    }
  }
  for (const m of r.respostas) await enviarSemQuebrar(ctx, e.de, m, "resposta");
  return "ok";
}

// BUG-40: "cancelar" sem pedido em montagem = sobre o último pedido gravado do contato (até CANCELAR_HORAS depois de feito).
// "novo": cancela de fato (status cancelado, sai do histórico do dia, anonimiza se o cliente pediu para apagar os dados),
// avisa a equipe e responde `pedidoCancelado`. "saiu": NÃO cancela sozinho (a entrega já está na rua): marca o pedido com
// `pediuCancelar` (o painel mostra), avisa a equipe e responde `cancelarSaiu`. Outro caso: fica a resposta do roteiro.
// BUG-51: com atendente chamado/assumido (`r.manterAtendimento`) o mesmo vale, mas a sessão continua "humano" (o robô segue
// em silêncio e a equipe continua com o cliente); sem pedido para cancelar fica a resposta neutra do roteiro.
// N-34: o aviso "pediu para cancelar pedido que já saiu" vai à equipe no máximo 1 vez a cada 10 min por pedido (`cs:<n>`).
export const CANCELAR_HORAS = 24;
export const TRAVA_AVISO_SAIU_SEG = 600;
async function cancelarPedidoGravado(ctx, e, r, s = null) {
  const { st, cfg } = ctx;
  const p = await st.ultimoPedido(e.de);
  if (!p || !["novo", "saiu"].includes(p.status) || !(Date.now() - Date.parse(p.criadoEm) < CANCELAR_HORAS * 3600e3)) return;
  const agora = new Date().toISOString();
  const quem = `${String(p.nomeCliente || e.nome || "Cliente").slice(0, 60)} · wa.me/${e.de}`;
  const painel = `\nPainel: ${linkPainel(ctx)}`;
  if (p.status === "novo") {
    const c = { ...p, status: "cancelado", canceladoPor: "cliente", atualizadoEm: agora };
    await st.salvarPedido(c);
    await st.descontarCancelado(c).catch(err => log("historico_falhou", { cliente: ctx.slug, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "aviso"));
    if (c.apagarAposConcluir) await st.anonimizarPedido(c);
    log("pedido_cancelado_pelo_cliente", { cliente: ctx.slug, pedido: p.n });
    await avisarEquipe(ctx, `❌ *Cliente cancelou o pedido #${p.n}*\n${quem}\nO pedido já está como Cancelado no painel: não precisa entregar.${painel}`);
    r.respostas = [{ tipo: "texto", texto: T(cfg, "pedidoCancelado", { n: p.n }) }];
  } else if (!(await st.primeiraVezPorPrazo(`cs:${p.n}`, TRAVA_AVISO_SAIU_SEG))) { // N-34: já avisou há pouco
    log("cliente_pediu_cancelar_saiu_repetido", { cliente: ctx.slug, pedido: p.n });
    r.respostas = [{ tipo: "texto", texto: T(cfg, "cancelarSaiuDeNovo", { n: p.n }) }];
  } else {
    await st.salvarPedido({ ...p, pediuCancelar: true, atualizadoEm: agora });
    log("cliente_pediu_cancelar_saiu", { cliente: ctx.slug, pedido: p.n });
    await avisarEquipe(ctx, `⚠️ *Cliente pediu para cancelar o pedido #${p.n}*, que já está como "${T(cfg, "painelSaiu")}".\n${quem}\nO robô não cancelou: fale com o cliente e, se for o caso, cancele pelo painel.${painel}`);
    r.respostas = [{ tipo: "texto", texto: T(cfg, "cancelarSaiu", { n: p.n }) }];
  }
  r.sessao = r.manterAtendimento && s ? { ...s, atualizado: Date.now() } : { etapa: "fim", itens: [], atualizado: Date.now() };
  r.fechado = false;
}

// Falha numa mensagem: até TENTATIVAS vezes pede reenvio à Meta (true = responder não-200);
// depois guarda o `value` bruto na fila de falhas do cliente (painel: Reprocessar / Descartar) e para.
// N-40: "contato_ocupado" (trava do contato) não é falha da mensagem: não conta tentativa nem vai para a fila (que guarda
// dado pessoal); só pede o reenvio, e a Meta tenta de novo até a trava soltar. Na fila, no máximo MAX_FALHAS_CONTATO por contato.
async function falhaDeMensagem(ctx, value, m, e, err) {
  const motivo = String(err?.code || err?.name || "erro");
  if (motivo === "contato_ocupado") return true;
  try {
    const n = await ctx.st.contarTentativa(e.id);
    if (n < TENTATIVAS) return true;
    const { statuses, ...resto } = value;
    const guardou = await ctx.st.guardarFalha({ value: { ...resto, messages: [m] }, motivo, wa: e.de, msgId: e.id });
    if (!guardou) log("fila_de_falhas_cheia_contato", { cliente: ctx.slug, motivo });
    await ctx.st.concluirMensagem(e.id, "f");
    await ctx.st.somar("msg_falhou");
    log("mensagem_na_fila_de_falhas", { cliente: ctx.slug, motivo });
    return false;
  } catch { return true; } // banco fora: a Meta reenvia
}

// Carimbo "o webhook recebeu mensagem deste número" (painel admin, checklist de integração): só a hora, no máximo
// 1 gravação por minuto por instância (custo). Nunca atrapalha o atendimento.
const carimbos = new Map();
async function carimbar(ctx) {
  const agora = Date.now();
  if (carimbos.get(ctx.slug) > agora) return;
  try { await ctx.st.carimbarWebhook(); carimbos.set(ctx.slug, agora + 60e3); }
  catch (err) { log("carimbo_webhook_falhou", { cliente: ctx.slug, codigo: String(err?.code || err?.name || "erro") }, "aviso"); }
}

// Um `value` do webhook: descobre o cliente e processa todas as mensagens do lote, na ordem.
// { ultimo, reenviar }: reenviar = alguma mensagem falhou e deve ser reenviada pela Meta.
export async function processarValor(value, base = "", { reprocessar = false, ctx: ctxDado = null } = {}) {
  const cfg = ctxDado?.cfg || clientePorPhoneId(value?.metadata?.phone_number_id);
  if (!cfg) {
    // N-25 / BUG-26: número de um cliente cadastrado mas fora do ar por config/bot inválido: log com o slug e o bot (sem dado pessoal)
    const inv = clienteInvalidoPorPhoneId(value?.metadata?.phone_number_id);
    if (inv?.botInvalido) log("bot_invalido", { bot: inv.bot, cliente: inv.cliente }, "erro");
    else if (inv) log("cliente_invalido", { cliente: inv.cliente, erros: inv.erros }, "erro");
    else log("cliente_desconhecido", {}, "aviso");
    return { ultimo: inv ? "cliente inválido" : "cliente desconhecido", reenviar: false };
  }
  const ctx = ctxDado || contexto(cfg, base);
  if (!reprocessar && value.messages?.length) await carimbar(ctx);
  for (const stt of value.statuses || []) {
    try { await tratarStatus(ctx, stt); } catch (err) { log("erro_status", { cliente: ctx.slug, erro: String(err?.code || err?.name || "erro") }, "erro"); }
  }
  const brutas = value.messages || [];
  const entradas = lerEntradas(value);
  if (!entradas.length) return { ultimo: value.statuses?.length ? "status" : "sem mensagem", reenviar: false };
  let ultimo = "ok", reenviar = false;
  for (let i = 0; i < entradas.length; i++) {
    const e = entradas[i];
    e.registro = textoRecebido(brutas[i], e);
    try { ultimo = await processarMensagem(ctx, e, { reprocessar }); }
    catch (err) {
      log("erro_ao_processar", { cliente: ctx.slug, erro: String(err?.code || err?.name || "erro") }, "erro");
      ultimo = "erro";
      if (reprocessar) reenviar = true;
      else if (await falhaDeMensagem(ctx, value, brutas[i], e, err)) reenviar = true;
    }
  }
  return { ultimo, reenviar };
}
export async function processar(value, base = "") { return (await processarValor(value, base)).ultimo; }

export async function POST(request) {
  const secret = process.env.APP_SECRET;
  if (!secret) { log("app_secret_ausente", {}, "aviso"); return new Response("webhook desativado: falta APP_SECRET", { status: 503 }); }
  if (!bancoOk()) { log("redis_ausente", {}, "erro"); return new Response("webhook desativado: banco não configurado", { status: 503 }); } // N-1
  const raw = await request.text();
  if (!assinaturaOk(raw, request.headers.get("x-hub-signature-256"), secret)) { log("assinatura_invalida", {}, "aviso"); return new Response("bad signature", { status: 401 }); }
  let body; try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const base = new URL(request.url).origin;
  let reenviar = false;
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    try { reenviar = (await processarValor(ch.value, base)).reenviar || reenviar; }
    catch (err) { log("erro_ao_processar", { erro: String(err?.code || err?.name || "erro") }, "erro"); reenviar = true; }
  }
  // N-2: mensagem que falhou (até TENTATIVAS vezes) = 500 para a Meta reenviar o lote. As mensagens do lote que deram
  // certo já estão marcadas (não repetem) e o pedido tem chave de idempotência (não duplica). Depois disso a mensagem vai
  // para a fila de falhas e a resposta volta a ser 200 (sem loop).
  return reenviar ? new Response("erro ao processar; reenviar", { status: 500 }) : new Response("ok", { status: 200 });
}
