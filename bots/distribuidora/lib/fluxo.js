// Roteiro do atendimento. Função pura: recebe a sessão e a mensagem, devolve a nova sessão,
// as respostas ao cliente e, quando confirmado, o pedido pronto.
import crypto from "node:crypto";
import { LOJA, PRODUTOS, PAGAMENTOS, brl } from "./catalogo.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const txt = (texto) => ({ tipo: "texto", texto });
const prod = (id) => PRODUTOS.find(p => p.id === id);

export function novaSessao() { return { etapa: "inicio", itens: [], atualizado: Date.now() }; }

// A lista da Meta aceita no máximo 10 linhas no total: até 9 produtos + "Falar com atendente" (sempre visível,
// em seção própria). Produtos além do 9º só são achados digitando o nome.
export const MAX_PRODUTOS_LISTA = 9;
export function menuProdutos(saud) {
  return {
    tipo: "lista", botao: "Ver produtos",
    texto: `${saud ? `Olá! 👋 Aqui é a ${LOJA.nome}.\n` : ""}O que você precisa hoje? Toque em *Ver produtos* e escolha.`,
    secoes: [
      { titulo: "Produtos", itens: PRODUTOS.slice(0, MAX_PRODUTOS_LISTA).map(p => ({ id: "prod:" + p.id, titulo: p.nome.slice(0, 24), desc: brl(p.preco) })) },
      { titulo: "Atendimento", itens: [{ id: "atend", titulo: "Falar com atendente", desc: "Uma pessoa responde você" }] },
    ],
  };
}
const perguntaQtd = (p) => ({ tipo: "botoes", texto: `*${p.nome}* (${brl(p.preco)} cada).\nQuantos? Toque abaixo ou digite o número.`, botoes: [{ id: "q:1", titulo: "1" }, { id: "q:2", titulo: "2" }, { id: "q:3", titulo: "3" }] });
const perguntaMais = (s) => ({ tipo: "botoes", texto: `Anotado:\n${linhasItens(s)}\n\nQuer mais algum produto?`, botoes: [{ id: "mais:sim", titulo: "Adicionar outro" }, { id: "mais:nao", titulo: "Não, continuar" }] });
const perguntaEndereco = () => txt("📍 Qual o endereço de entrega?\nEscreva *rua, número e bairro*, ou mande a sua *localização* pelo clipe 📎 → Localização.");
const perguntaRef = () => ({ tipo: "botoes", texto: "Tem um ponto de referência? (ex.: casa azul, perto da escola). Escreva ou toque em Pular.", botoes: [{ id: "ref:pular", titulo: "Pular" }] });
const perguntaPag = (s) => ({ tipo: "botoes", texto: `Total: *${brl(total(s))}*${LOJA.taxaEntrega ? ` (com entrega de ${brl(LOJA.taxaEntrega)})` : ""}.\nComo vai pagar?`, botoes: PAGAMENTOS.map(p => ({ id: "pag:" + p.id, titulo: p.nome })) });
const perguntaTroco = () => ({ tipo: "botoes", texto: "Precisa de troco? Escreva para quanto (ex.: 200) ou toque em Não preciso.", botoes: [{ id: "troco:nao", titulo: "Não preciso" }] });
const perguntaNome = (nome) => nome
  ? { tipo: "botoes", texto: `Para quem é a entrega? Posso usar o nome *${nome}*? Ou escreva outro nome.`, botoes: [{ id: "nome:ok", titulo: "Pode usar" }] }
  : txt("Para quem é a entrega? Escreva o nome de quem vai receber.");

export function linhasItens(s) { return s.itens.map(i => `• ${i.qtd}x ${prod(i.id)?.nome || i.id} — ${brl(i.qtd * (prod(i.id)?.preco || 0))}`).join("\n"); }
export function total(s) { return s.itens.reduce((t, i) => t + i.qtd * (prod(i.id)?.preco || 0), 0) + (s.itens.length ? LOJA.taxaEntrega : 0); }
const pagNome = (id) => PAGAMENTOS.find(p => p.id === id)?.nome || id;
const mapa = (l) => l && l.lat != null ? `https://maps.google.com/?q=${l.lat},${l.lng}` : "";

export function resumo(s) {
  return [
    "*Confira o pedido:*", linhasItens(s), `*Total: ${brl(total(s))}*`, "",
    `📍 ${s.endereco || "(localização enviada)"}${s.referencia ? `\nReferência: ${s.referencia}` : ""}`,
    `💳 ${pagNome(s.pagamento)}${s.pagamento === "dinheiro" ? (s.troco ? ` · troco para ${s.troco}` : " · sem troco") : ""}`,
    `👤 ${s.nomeCliente}`,
  ].join("\n");
}
const perguntaConfirmar = (s) => ({ tipo: "botoes", texto: resumo(s), botoes: [{ id: "ok", titulo: "Confirmar" }, { id: "corrigir", titulo: "Corrigir" }, { id: "cancelar", titulo: "Cancelar" }] });

// Texto que vai para a distribuidora (WhatsApp e painel)
export function textoDistribuidora(p) {
  return [
    `🛵 *NOVO PEDIDO #${p.n}*`, linhasItens(p), `*Total: ${brl(p.total)}*`, "",
    `👤 ${p.nomeCliente} · wa.me/${p.telefone}`,
    `📍 ${p.endereco || "(localização)"}${p.referencia ? ` · Ref.: ${p.referencia}` : ""}`,
    p.mapa ? `🗺️ ${p.mapa}` : "",
    `💳 ${pagNome(p.pagamento)}${p.pagamento === "dinheiro" ? (p.troco ? ` · levar troco para ${p.troco}` : " · sem troco") : ""}`,
  ].filter(Boolean).join("\n");
}

export const NAO_ENTENDI = "Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.";

// Pergunta atual de cada etapa (para repetir quando a mensagem não é entendida)
function perguntaDaEtapa(s, e) {
  switch (s.etapa) {
    case "produto": return menuProdutos(false);
    case "qtd": return prod(s.atual) ? perguntaQtd(prod(s.atual)) : menuProdutos(false);
    case "mais": return perguntaMais(s);
    case "endereco": return perguntaEndereco();
    case "referencia": return perguntaRef();
    case "pagamento": return perguntaPag(s);
    case "troco": return perguntaTroco();
    case "nome": return perguntaNome(e.nome);
    case "confirmar": return perguntaConfirmar(s);
    default: return null;
  }
}

const RE_ATENDENTE = /^(quero )?(falar com )?(o |a |um |uma )?(atendente|humano|pessoa)$/;

/**
 * @param s sessão atual (ou null)
 * @param e entrada {de, nome, tipo, texto, escolha, local}
 * @returns {sessao, respostas:[], pedido?, avisarAtendente?, encerrar?}
 */
export function passo(s, e) {
  const t = norm(e.texto), esc = e.escolha || "";
  const out = (sessao, respostas, extra = {}) => ({ sessao: { ...sessao, atualizado: Date.now() }, respostas, ...extra });

  // Mensagem sem conteúdo útil: áudio, imagem, vídeo, documento, figurinha, contato, reação, emoji solto,
  // tipo não suportado. Localização só vale na etapa de endereço.
  const temConteudo = !!esc || /[\p{L}\p{N}]/u.test(e.texto || "") || (!!e.local && s?.etapa === "endereco");
  if (!temConteudo) {
    if (s?.etapa === "humano") return { sessao: s, respostas: [] };       // silêncio com o atendente
    const pergunta = s && perguntaDaEtapa(s, e);
    if (pergunta) return { sessao: s, respostas: [txt(NAO_ENTENDI), pergunta] }; // sessão não muda
    if (e.tipo === "reaction") return { sessao: s, respostas: [] };       // 👍 depois do pedido: ignora
    return out({ ...novaSessao(), etapa: "produto" }, [txt(NAO_ENTENDI), menuProdutos(true)]);
  }

  // comandos que valem em qualquer etapa
  if (esc === "atend" || RE_ATENDENTE.test(t)) return out({ ...(s || novaSessao()), etapa: "humano" }, [txt("Certo! Já chamei uma pessoa da distribuidora. Ela vai falar com você pelo WhatsApp em instantes. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.")], { avisarAtendente: true });
  if (["menu", "inicio", "recomecar", "novo pedido"].includes(t) || !s) return out({ ...novaSessao(), etapa: "produto" }, [menuProdutos(true)]);
  if (t === "cancelar" || esc === "cancelar") return out({ ...novaSessao(), etapa: "fim" }, [txt("Pedido cancelado. Quando quiser, é só mandar *oi*. 👍")], { encerrar: true });

  switch (s.etapa) {
    case "humano": return out(s, []); // o bot fica em silêncio; a equipe responde pelo celular
    case "fim": case "inicio": return out({ ...novaSessao(), etapa: "produto" }, [menuProdutos(true)]);

    case "produto": {
      const id = esc.startsWith("prod:") ? esc.slice(5) : (PRODUTOS.find(p => t && norm(p.nome).includes(t))?.id);
      if (!prod(id)) return out(s, [menuProdutos(false)]);
      return out({ ...s, etapa: "qtd", atual: id }, [perguntaQtd(prod(id))]);
    }
    case "qtd": {
      if (!prod(s.atual)) return out({ ...s, etapa: "produto" }, [menuProdutos(false)]);
      const n = esc.startsWith("q:") ? Number(esc.slice(2)) : parseInt(t, 10);
      if (!(n >= 1 && n <= 20)) return out(s, [txt("Me diga a quantidade em número, de 1 a 20."), perguntaQtd(prod(s.atual))]);
      const itens = [...s.itens.filter(i => i.id !== s.atual), { id: s.atual, qtd: n }];
      const ns = { ...s, itens, atual: null, etapa: "mais" };
      return out(ns, [perguntaMais(ns)]);
    }
    case "mais":
      if (esc === "mais:sim" || t === "sim") return out({ ...s, etapa: "produto" }, [menuProdutos(false)]);
      if (esc === "mais:nao" || t === "nao") return out({ ...s, etapa: "endereco" }, [perguntaEndereco()]);
      return out(s, [perguntaMais(s)]);
    case "endereco":
      if (e.local) return out({ ...s, local: e.local, endereco: e.local.endereco || "", etapa: "referencia" }, [perguntaRef()]);
      if (t.length < 8) return out(s, [txt("Preciso do endereço completo: *rua, número e bairro*. Ou mande a localização 📍.")]);
      return out({ ...s, endereco: e.texto.trim(), etapa: "referencia" }, [perguntaRef()]);
    case "referencia": {
      const pular = esc === "ref:pular" || t === "pular";
      const ref = pular ? "" : String(e.texto || "").trim();
      if (!pular && !ref) return out(s, [perguntaRef()]); // entrada vazia não pula sozinha
      return out({ ...s, referencia: ref, etapa: "pagamento" }, [perguntaPag(s)]);
    }
    case "pagamento": {
      const id = esc.startsWith("pag:") ? esc.slice(4) : (t ? PAGAMENTOS.find(p => norm(p.nome).startsWith(t) || p.id === t)?.id : undefined);
      if (!PAGAMENTOS.some(p => p.id === id)) return out(s, [perguntaPag(s)]);
      if (id === "dinheiro") return out({ ...s, pagamento: id, etapa: "troco" }, [perguntaTroco()]);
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
      return out(ns, [perguntaConfirmar(ns)]);
    }
    case "confirmar":
      if (esc === "corrigir" || t === "corrigir") return out({ ...novaSessao(), etapa: "produto" }, [txt("Sem problema, vamos refazer. 👇"), menuProdutos(false)]);
      if (esc === "ok" || ["sim", "confirmar", "ok"].includes(t)) {
        const pedido = { telefone: e.de, nomeCliente: s.nomeCliente, itens: s.itens, total: total(s), endereco: s.endereco, referencia: s.referencia, local: s.local || null, mapa: mapa(s.local), pagamento: s.pagamento, troco: s.troco || "" };
        const chave = s.chave || `${e.de}:${s.atualizado || ""}`;
        return out({ ...novaSessao(), etapa: "fim" }, [], { pedido, chave });
      }
      return out(s, [perguntaConfirmar(s)]);
    default:
      return out({ ...novaSessao(), etapa: "produto" }, [menuProdutos(true)]);
  }
}

export function confirmacaoCliente(p) {
  return txt([`✅ Pedido *#${p.n}* recebido! Previsão de entrega: ${LOJA.previsao}.`,
    p.pagamento === "pix" && LOJA.pixChave ? `\nChave Pix: *${LOJA.pixChave}* (${brl(p.total)}). Se preferir, pague na entrega.` : "",
    "\nPara um novo pedido, é só mandar *oi*."].join(""));
}
