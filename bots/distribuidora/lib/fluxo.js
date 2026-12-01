// Roteiro do atendimento. Função pura: recebe a sessão e a mensagem, devolve a nova sessão,
// as respostas ao cliente e, quando confirmado, o pedido pronto.
import { LOJA, PRODUTOS, PAGAMENTOS, brl } from "./catalogo.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const txt = (texto) => ({ tipo: "texto", texto });
const prod = (id) => PRODUTOS.find(p => p.id === id);

export function novaSessao() { return { etapa: "inicio", itens: [], atualizado: Date.now() }; }

function menuProdutos(saud) {
  return {
    tipo: "lista", botao: "Ver produtos", secao: "Produtos",
    texto: `${saud ? `Olá! 👋 Aqui é a ${LOJA.nome}.\n` : ""}O que você precisa hoje? Toque em *Ver produtos* e escolha.`,
    itens: [...PRODUTOS.map(p => ({ id: "prod:" + p.id, titulo: p.nome.slice(0, 24), desc: brl(p.preco) })), { id: "atend", titulo: "Falar com atendente", desc: "Uma pessoa responde você" }],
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

/**
 * @param s sessão atual (ou null)
 * @param e entrada {de, nome, texto, escolha, local}
 * @returns {sessao, respostas:[], pedido?, avisarAtendente?, encerrar?}
 */
export function passo(s, e) {
  const t = norm(e.texto), esc = e.escolha || "";
  const out = (sessao, respostas, extra = {}) => ({ sessao: { ...sessao, atualizado: Date.now() }, respostas, ...extra });

  // comandos que valem em qualquer etapa
  if (["menu", "inicio", "recomecar", "novo pedido"].includes(t) || !s) return out({ ...novaSessao(), etapa: "produto" }, [menuProdutos(true)]);
  if (t === "cancelar" || esc === "cancelar") return out({ ...novaSessao(), etapa: "fim" }, [txt("Pedido cancelado. Quando quiser, é só mandar *oi*. 👍")], { encerrar: true });
  if (esc === "atend" || ["atendente", "humano", "pessoa"].includes(t)) return out({ ...s, etapa: "humano" }, [txt("Certo! Já chamei uma pessoa da distribuidora. Ela vai falar com você pelo WhatsApp em instantes. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.")], { avisarAtendente: true });

  switch (s.etapa) {
    case "humano": return out(s, []); // o bot fica em silêncio; a equipe responde pelo celular
    case "fim": case "inicio": return out({ ...novaSessao(), etapa: "produto" }, [menuProdutos(true)]);

    case "produto": {
      const id = esc.startsWith("prod:") ? esc.slice(5) : (PRODUTOS.find(p => t && norm(p.nome).includes(t))?.id);
      if (!prod(id)) return out(s, [menuProdutos(false)]);
      return out({ ...s, etapa: "qtd", atual: id }, [perguntaQtd(prod(id))]);
    }
    case "qtd": {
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
    case "referencia":
      return out({ ...s, referencia: esc === "ref:pular" || t === "pular" ? "" : e.texto.trim(), etapa: "pagamento" }, [perguntaPag(s)]);
    case "pagamento": {
      const id = esc.startsWith("pag:") ? esc.slice(4) : PAGAMENTOS.find(p => norm(p.nome).startsWith(t) || p.id === t)?.id;
      if (!id) return out(s, [perguntaPag(s)]);
      if (id === "dinheiro") return out({ ...s, pagamento: id, etapa: "troco" }, [perguntaTroco()]);
      return out({ ...s, pagamento: id, troco: "", etapa: "nome" }, [perguntaNome(e.nome)]);
    }
    case "troco":
      return out({ ...s, troco: esc === "troco:nao" || /^n(ao)?$/.test(t) ? "" : e.texto.trim(), etapa: "nome" }, [perguntaNome(e.nome)]);
    case "nome": {
      const nome = esc === "nome:ok" ? e.nome : e.texto.trim();
      if (!nome || nome.length < 2) return out(s, [perguntaNome(e.nome)]);
      const ns = { ...s, nomeCliente: nome, etapa: "confirmar" };
      return out(ns, [perguntaConfirmar(ns)]);
    }
    case "confirmar":
      if (esc === "corrigir" || t === "corrigir") return out({ ...novaSessao(), etapa: "produto" }, [txt("Sem problema, vamos refazer. 👇"), menuProdutos(false)]);
      if (esc === "ok" || ["sim", "confirmar", "ok"].includes(t)) {
        const pedido = { telefone: e.de, nomeCliente: s.nomeCliente, itens: s.itens, total: total(s), endereco: s.endereco, referencia: s.referencia, local: s.local || null, mapa: mapa(s.local), pagamento: s.pagamento, troco: s.troco || "" };
        return out({ ...novaSessao(), etapa: "fim" }, [], { pedido });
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
