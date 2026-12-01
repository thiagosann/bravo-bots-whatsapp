// Roteiro genérico do atendimento. Função pura: recebe a sessão, a mensagem e a config do cliente e devolve
// a nova sessão, as respostas e, quando confirmado, o pedido pronto. Nada aqui conhece um cliente específico.
import crypto from "node:crypto";
import { TEXTOS_PADRAO, preencher } from "./textos.js";
import { situacao, aceitaAgendado } from "./horario.js";
import { relogio } from "./tempo.js";

export const brl = (v) => "R$ " + Number(v || 0).toFixed(2).replace(".", ",");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const txt = (texto) => ({ tipo: "texto", texto });
const prod = (cfg, id) => cfg.produtos.find(p => p.id === id);
const T = (cfg, chave, vars = {}) => preencher(cfg.textos?.[chave] ?? TEXTOS_PADRAO[chave], { loja: cfg.nome, ...vars });

export function novaSessao() { return { etapa: "inicio", itens: [], atualizado: Date.now() }; }

// A lista da Meta aceita no máximo 10 linhas no total: até 9 produtos + "Falar com atendente" (sempre visível,
// em seção própria). Produtos além do 9º só são achados digitando o nome.
export const MAX_PRODUTOS_LISTA = 9;
export function menuProdutos(cfg, saud, aviso = "") {
  return {
    tipo: "lista", botao: "Ver produtos",
    texto: `${saud ? T(cfg, "saudacao") + "\n" : ""}${aviso ? aviso + "\n\n" : ""}${T(cfg, "perguntaProduto")}`,
    secoes: [
      { titulo: "Produtos", itens: cfg.produtos.slice(0, MAX_PRODUTOS_LISTA).map(p => ({ id: "prod:" + p.id, titulo: p.nome.slice(0, 24), desc: brl(p.preco) })) },
      { titulo: "Atendimento", itens: [{ id: "atend", titulo: "Falar com atendente", desc: "Uma pessoa responde você" }] },
    ],
  };
}
const perguntaQtd = (p) => ({ tipo: "botoes", texto: `*${p.nome}* (${brl(p.preco)} cada).\nQuantos? Toque abaixo ou digite o número.`, botoes: [{ id: "q:1", titulo: "1" }, { id: "q:2", titulo: "2" }, { id: "q:3", titulo: "3" }] });
const perguntaMais = (s, cfg) => ({ tipo: "botoes", texto: `Anotado:\n${linhasItens(s, cfg)}\n\nQuer mais algum produto?`, botoes: [{ id: "mais:sim", titulo: "Adicionar outro" }, { id: "mais:nao", titulo: "Não, continuar" }] });
const perguntaEndereco = (cfg) => txt(T(cfg, "perguntaEndereco") + (cfg.entrega?.area ? `\nAtendemos: ${cfg.entrega.area}.` : ""));
const perguntaRef = () => ({ tipo: "botoes", texto: "Tem um ponto de referência? (ex.: casa azul, perto da escola). Escreva ou toque em Pular.", botoes: [{ id: "ref:pular", titulo: "Pular" }] });
const perguntaPag = (s, cfg) => ({ tipo: "botoes", texto: `Total: *${brl(total(s, cfg))}*${taxa(cfg) ? ` (com entrega de ${brl(taxa(cfg))})` : ""}.\nComo vai pagar?`, botoes: cfg.pagamentos.map(p => ({ id: "pag:" + p.id, titulo: p.nome })) });
const perguntaTroco = () => ({ tipo: "botoes", texto: "Precisa de troco? Escreva para quanto (ex.: 200) ou toque em Não preciso.", botoes: [{ id: "troco:nao", titulo: "Não preciso" }] });
const perguntaNome = (nome) => nome
  ? { tipo: "botoes", texto: `Para quem é a entrega? Posso usar o nome *${nome}*? Ou escreva outro nome.`, botoes: [{ id: "nome:ok", titulo: "Pode usar" }] }
  : txt("Para quem é a entrega? Escreva o nome de quem vai receber.");

const taxa = (cfg) => Number(cfg.entrega?.taxa || 0);
export function linhasItens(s, cfg) { return s.itens.map(i => `• ${i.qtd}x ${prod(cfg, i.id)?.nome || i.id} — ${brl(i.qtd * (prod(cfg, i.id)?.preco || 0))}`).join("\n"); }
export function total(s, cfg) { return s.itens.reduce((t, i) => t + i.qtd * (prod(cfg, i.id)?.preco || 0), 0) + (s.itens.length ? taxa(cfg) : 0); }
export const pagNome = (cfg, id) => cfg.pagamentos.find(p => p.id === id)?.nome || id || "";
const pedeTroco = (cfg, id) => !!cfg.pagamentos.find(p => p.id === id)?.troco;
const mapa = (l) => l && l.lat != null ? `https://maps.google.com/?q=${l.lat},${l.lng}` : "";

export function resumo(s, cfg) {
  return [
    "*Confira o pedido:*", linhasItens(s, cfg), `*Total: ${brl(total(s, cfg))}*`, "",
    `📍 ${s.endereco || "(localização enviada)"}${s.referencia ? `\nReferência: ${s.referencia}` : ""}`,
    `💳 ${pagNome(cfg, s.pagamento)}${pedeTroco(cfg, s.pagamento) ? (s.troco ? ` · troco para ${s.troco}` : " · sem troco") : ""}`,
    `👤 ${s.nomeCliente}`,
  ].join("\n");
}
const perguntaConfirmar = (s, cfg) => ({ tipo: "botoes", texto: resumo(s, cfg), botoes: [{ id: "ok", titulo: "Confirmar" }, { id: "corrigir", titulo: "Corrigir" }, { id: "cancelar", titulo: "Cancelar" }] });

// Texto que vai para a equipe do cliente (WhatsApp)
export function textoEquipe(p, cfg) {
  return [
    `🛵 *NOVO PEDIDO #${p.n}*`, p.agendado ? `⏰ *AGENDADO*: entregar a partir das ${p.agendado}` : "", linhasItens(p, cfg), `*Total: ${brl(p.total)}*`, "",
    `👤 ${p.nomeCliente} · wa.me/${p.telefone}`,
    `📍 ${p.endereco || "(localização)"}${p.referencia ? ` · Ref.: ${p.referencia}` : ""}`,
    p.mapa ? `🗺️ ${p.mapa}` : "",
    `💳 ${pagNome(cfg, p.pagamento)}${pedeTroco(cfg, p.pagamento) ? (p.troco ? ` · levar troco para ${p.troco}` : " · sem troco") : ""}`,
  ].filter(Boolean).join("\n");
}

export const NAO_ENTENDI = TEXTOS_PADRAO.naoEntendi;
const varsHorario = (h) => ({ quando: h.quando, hora: h.hora, sufixo: h.quando && h.quando !== "hoje" ? ` (${h.quando})` : "" });
export const textoAgendado = (h) => `${h.hora}${varsHorario(h).sufixo}`;

// Pergunta atual de cada etapa (para repetir quando a mensagem não é entendida)
function perguntaDaEtapa(s, e, cfg) {
  switch (s.etapa) {
    case "produto": return menuProdutos(cfg, false);
    case "qtd": return prod(cfg, s.atual) ? perguntaQtd(prod(cfg, s.atual)) : menuProdutos(cfg, false);
    case "mais": return perguntaMais(s, cfg);
    case "endereco": return perguntaEndereco(cfg);
    case "referencia": return perguntaRef();
    case "pagamento": return perguntaPag(s, cfg);
    case "troco": return perguntaTroco();
    case "nome": return perguntaNome(e.nome);
    case "confirmar": return perguntaConfirmar(s, cfg);
    default: return null;
  }
}

const RE_APAGAR = /^(eu )?(quero |gostaria de |pode |por favor )?(apagar|apague|apaga|excluir|exclua|exclui|deletar|delete|remover|remova|eliminar) (todos )?(os )?(meus )?dados( pessoais)?( por favor)?$/;
const SIM = new Set(["sim", "s", "ss", "isso", "pode", "pode ser", "confirmo", "claro", "ok"]);
const NAO = new Set(["nao", "n", "nn", "nao quero", "negativo"]);
export function avisoPrivacidade(cfg) {
  const p = cfg.privacidade || {};
  return T(cfg, "avisoPrivacidade", { dias: cfg.retencaoDias || 90, contato: p.contato ? ` ou fale com ${p.contato}` : "", link: p.link ? ` Política: ${p.link}` : "" });
}
// Primeira mensagem do contato: o aviso vai no corpo da primeira lista/botões (cabe em 1024) ou numa mensagem antes.
function comAviso(respostas, aviso) {
  const i = respostas.findIndex(m => m.tipo === "lista" || m.tipo === "botoes");
  if (i >= 0 && respostas[i].texto.length + aviso.length + 4 <= 1024) return respostas.map((m, j) => {
    if (j !== i) return m;
    const k = m.texto.indexOf("\n"); // depois da 1ª linha (saudação)
    return { ...m, texto: k < 0 ? m.texto + "\n\n" + aviso : m.texto.slice(0, k) + "\n\n" + aviso + "\n\n" + m.texto.slice(k + 1) };
  });
  const t = respostas.findIndex(m => m.tipo === "texto");
  if (t >= 0) return respostas.map((m, j) => j === t ? { ...m, texto: m.texto + "\n\n" + aviso } : m);
  return [{ tipo: "texto", texto: aviso }, ...respostas];
}

const RE_ATENDENTE = /^(quero )?(falar com )?(o |a |um |uma )?(atendente|humano|pessoa)$/;

/**
 * @param s sessão atual (ou null)
 * @param e entrada {de, nome, tipo, texto, escolha, local}
 * @param cfg config do cliente (clientes/<slug>/config.js)
 * @returns {sessao, respostas:[], pedido?, chave?, avisarAtendente?, encerrar?}
 */
export function passo(s, e, cfg) {
  const r = passoBase(s, e, cfg);
  if (e.novoContato && !r.apagarDados) r.respostas = comAviso(r.respostas, avisoPrivacidade(cfg));
  return r;
}
function passoBase(s, e, cfg) {
  const t = norm(e.texto), esc = e.escolha || "";
  const out = (sessao, respostas, extra = {}) => ({ sessao: { ...sessao, atualizado: Date.now() }, respostas, ...extra });
  const menu = (saud) => menuProdutos(cfg, saud);
  const agora = e.agora || relogio.agora();
  // começo de conversa (saudação + produtos). Fechado: avisa quando abre; sem pedido agendado, não abre sessão.
  const comeco = (antes = []) => {
    const h = situacao(cfg, agora);
    if (h.aberto) return out({ ...novaSessao(), etapa: "produto" }, [...antes, menu(true)]);
    if (!aceitaAgendado(cfg)) return { sessao: null, respostas: [...antes, txt(T(cfg, "fechadoSemPedido", varsHorario(h)))], fechado: true };
    return out({ ...novaSessao(), etapa: "produto" }, [...antes, menuProdutos(cfg, true, T(cfg, "fechadoAgendado", varsHorario(h)))]);
  };

  // Mensagem sem conteúdo útil: áudio, imagem, vídeo, documento, figurinha, contato, reação, emoji solto,
  // tipo não suportado. Localização só vale na etapa de endereço.
  const temConteudo = !!esc || /[\p{L}\p{N}]/u.test(e.texto || "") || (!!e.local && s?.etapa === "endereco");
  if (!temConteudo) {
    if (s?.etapa === "humano") return { sessao: s, respostas: [] };       // silêncio com o atendente
    const pergunta = s && perguntaDaEtapa(s, e, cfg);
    if (pergunta) return { sessao: s, respostas: [txt(NAO_ENTENDI), pergunta] }; // sessão não muda
    if (e.tipo === "reaction") return { sessao: s, respostas: [] };       // 👍 depois do pedido: ignora
    return comeco([txt(NAO_ENTENDI)]);
  }

  // comandos que valem em qualquer etapa
  if (RE_APAGAR.test(t)) return out({ ...novaSessao(), etapa: "apagar" }, [{ tipo: "botoes", texto: T(cfg, "apagarPergunta"), botoes: [{ id: "apagar:sim", titulo: "Sim, apagar" }, { id: "apagar:nao", titulo: "Não" }] }]);
  if (s?.etapa === "apagar") {
    if (esc === "apagar:sim" || SIM.has(t) || t === "sim, apagar" || t === "apagar") return { sessao: null, respostas: [], apagarDados: true };
    if (esc === "apagar:nao" || NAO.has(t)) return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "apagarDesistiu"))]);
  }
  if (esc === "atend" || RE_ATENDENTE.test(t)) return out({ ...(s || novaSessao()), etapa: "humano" }, [txt(T(cfg, "atendente"))], { avisarAtendente: true });
  if (["menu", "inicio", "recomecar", "novo pedido"].includes(t) || !s) return comeco();
  if (t === "cancelar" || esc === "cancelar") return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "cancelado"))], { encerrar: true });

  switch (s.etapa) {
    case "humano": return out(s, []); // o bot fica em silêncio; a equipe responde pelo celular
    case "fim": case "inicio": return comeco();

    case "produto": {
      const id = esc.startsWith("prod:") ? esc.slice(5) : (cfg.produtos.find(p => t && norm(p.nome).includes(t))?.id);
      if (!prod(cfg, id)) return out(s, [menu(false)]);
      return out({ ...s, etapa: "qtd", atual: id }, [perguntaQtd(prod(cfg, id))]);
    }
    case "qtd": {
      if (!prod(cfg, s.atual)) return out({ ...s, etapa: "produto" }, [menu(false)]);
      const n = esc.startsWith("q:") ? Number(esc.slice(2)) : parseInt(t, 10);
      if (!(n >= 1 && n <= 20)) return out(s, [txt("Me diga a quantidade em número, de 1 a 20."), perguntaQtd(prod(cfg, s.atual))]);
      const itens = [...s.itens.filter(i => i.id !== s.atual), { id: s.atual, qtd: n }];
      const ns = { ...s, itens, atual: null, etapa: "mais" };
      return out(ns, [perguntaMais(ns, cfg)]);
    }
    case "mais":
      if (esc === "mais:sim" || t === "sim") return out({ ...s, etapa: "produto" }, [menu(false)]);
      if (esc === "mais:nao" || t === "nao") return out({ ...s, etapa: "endereco" }, [perguntaEndereco(cfg)]);
      return out(s, [perguntaMais(s, cfg)]);
    case "endereco":
      if (e.local) return out({ ...s, local: e.local, endereco: e.local.endereco || "", etapa: "referencia" }, [perguntaRef()]);
      if (t.length < 8) return out(s, [txt("Preciso do endereço completo: *rua, número e bairro*. Ou mande a localização 📍.")]);
      return out({ ...s, endereco: e.texto.trim(), etapa: "referencia" }, [perguntaRef()]);
    case "referencia": {
      const pular = esc === "ref:pular" || t === "pular";
      const ref = pular ? "" : String(e.texto || "").trim();
      if (!pular && !ref) return out(s, [perguntaRef()]); // entrada vazia não pula sozinha
      return out({ ...s, referencia: ref, etapa: "pagamento" }, [perguntaPag(s, cfg)]);
    }
    case "pagamento": {
      const id = esc.startsWith("pag:") ? esc.slice(4) : (t ? cfg.pagamentos.find(p => norm(p.nome).startsWith(t) || p.id === t)?.id : undefined);
      if (!cfg.pagamentos.some(p => p.id === id)) return out(s, [perguntaPag(s, cfg)]);
      if (pedeTroco(cfg, id)) return out({ ...s, pagamento: id, etapa: "troco" }, [perguntaTroco()]);
      return out({ ...s, pagamento: id, troco: "", etapa: "nome" }, [perguntaNome(e.nome)]);
    }
    case "troco": {
      const sem = esc === "troco:nao" || /^n(ao)?$/.test(t);
      const troco = sem ? "" : String(e.texto || "").trim();
      if (!sem && !troco) return out(s, [perguntaTroco()]); // entrada vazia não vira "sem troco"
      return out({ ...s, troco, etapa: "nome" }, [perguntaNome(e.nome)]);
    }
    case "nome": {
      const nome = esc === "nome:ok" ? e.nome : String(e.texto || "").trim();
      if (!nome || nome.length < 2) return out(s, [perguntaNome(e.nome)]);
      // chave de idempotência: o mesmo resumo confirmado duas vezes gera um pedido só
      const ns = { ...s, nomeCliente: nome, etapa: "confirmar", chave: crypto.randomUUID() };
      return out(ns, [perguntaConfirmar(ns, cfg)]);
    }
    case "confirmar":
      if (esc === "corrigir" || t === "corrigir") return out({ ...novaSessao(), etapa: "produto" }, [txt("Sem problema, vamos refazer. 👇"), menu(false)]);
      if (esc === "ok" || ["sim", "confirmar", "ok"].includes(t)) {
        const h = situacao(cfg, agora);
        if (!h.aberto && !aceitaAgendado(cfg)) return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "fechouNoMeio", varsHorario(h)))]);
        const pedido = { telefone: e.de, nomeCliente: s.nomeCliente, itens: s.itens, total: total(s, cfg), endereco: s.endereco, referencia: s.referencia, local: s.local || null, mapa: mapa(s.local), pagamento: s.pagamento, troco: s.troco || "" };
        if (!h.aberto) pedido.agendado = textoAgendado(h); // fora do horário: entrega a partir da abertura
        const chave = s.chave || `${e.de}:${s.atualizado || ""}`;
        return out({ ...novaSessao(), etapa: "fim" }, [], { pedido, chave });
      }
      return out(s, [perguntaConfirmar(s, cfg)]);
    default:
      return comeco();
  }
}

export function confirmacaoCliente(p, cfg, pixChave = "") {
  return txt([`✅ Pedido *#${p.n}* recebido! ${p.agendado ? `Estamos fechados agora: ele será entregue a partir das ${p.agendado}.` : `Previsão de entrega: ${cfg.entrega?.previsao || "em breve"}.`}`,
    p.pagamento === "pix" && pixChave ? `\nChave Pix: *${pixChave}* (${brl(p.total)}). Se preferir, pague na entrega.` : "",
    "\nPara um novo pedido, é só mandar *oi*."].join(""));
}
