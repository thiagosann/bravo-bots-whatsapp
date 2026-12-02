// Roteiro genérico do atendimento. Função pura: recebe a sessão, a mensagem e a config do cliente e devolve
// a nova sessão, as respostas e, quando confirmado, o pedido pronto. Nada aqui conhece um cliente específico.
import crypto from "node:crypto";
import { TEXTOS_PADRAO, preencher } from "./textos.js";
import { situacao, aceitaAgendado, diasAteAbrir, textoHorario } from "./horario.js";
import { relogio, hojeISO, somaDias } from "./tempo.js";

export const brl = (v) => "R$ " + Number(v || 0).toFixed(2).replace(".", ",");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// sem pontuação (comandos: "Apagar meus dados!" = "apagar meus dados")
const semPont = (t) => t.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
// N-8 / BUG-11: tamanho máximo do texto livre do cliente
export const LIMITES_TEXTO = { endereco: 200, referencia: 120, nome: 60, troco: 20 };
// centavos: evita 30.300000000000004 (BUG-14)
const cent = (v) => Math.round(Number(v || 0) * 100) / 100;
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
const perguntaPag = (s, cfg) => ({ tipo: "botoes", texto: `Total: *${brl(total(s, cfg))}*${taxaDe(s, cfg) ? ` (com entrega de ${brl(taxaDe(s, cfg))})` : ""}.\nComo vai pagar?`, botoes: cfg.pagamentos.map(p => ({ id: "pag:" + p.id, titulo: p.nome })) });
const perguntaTroco = () => ({ tipo: "botoes", texto: "Precisa de troco? Escreva para quanto (ex.: 200) ou toque em Não preciso.", botoes: [{ id: "troco:nao", titulo: "Não preciso" }] });
const perguntaNome = (nome) => nome
  ? { tipo: "botoes", texto: `Para quem é a entrega? Posso usar o nome *${nome}*? Ou escreva outro nome.`, botoes: [{ id: "nome:ok", titulo: "Pode usar" }] }
  : txt("Para quem é a entrega? Escreva o nome de quem vai receber.");

const taxa = (cfg) => cent(cfg.entrega?.taxa || 0);
// BUG-08: o pedido gravado guarda nome e preço de cada item (e a taxa); a sessão usa a config atual.
const precoItem = (cfg, i) => (i.preco != null ? Number(i.preco) : prod(cfg, i.id)?.preco || 0);
const nomeItem = (cfg, i) => i.nome || prod(cfg, i.id)?.nome || i.id;
const taxaDe = (s, cfg) => (s.taxa != null ? Number(s.taxa) : s.itens?.length ? taxa(cfg) : 0);
export function linhasItens(s, cfg) { return s.itens.map(i => `• ${i.qtd}x ${nomeItem(cfg, i)} — ${brl(i.qtd * precoItem(cfg, i))}`).join("\n"); }
// BUG-09: linha da taxa de entrega (vazia quando não há taxa)
export const linhaTaxa = (s, cfg) => (taxaDe(s, cfg) > 0 ? `• Entrega — ${brl(taxaDe(s, cfg))}` : "");
export const linhasPedido = (s, cfg) => [linhasItens(s, cfg), linhaTaxa(s, cfg)].filter(Boolean).join("\n");
export const subtotal = (s, cfg) => cent(s.itens.reduce((t, i) => t + i.qtd * precoItem(cfg, i), 0));
export function total(s, cfg) { return cent(subtotal(s, cfg) + taxaDe(s, cfg)); }
// troco gravado como número (BUG-14); pedidos antigos têm texto
export const textoTroco = (t) => (typeof t === "number" ? brl(t) : String(t || ""));
export const pagNome = (cfg, id) => cfg.pagamentos.find(p => p.id === id)?.nome || id || "";
const pedeTroco = (cfg, id) => !!cfg.pagamentos.find(p => p.id === id)?.troco;
const mapa = (l) => l && l.lat != null ? `https://maps.google.com/?q=${l.lat},${l.lng}` : "";

export function resumo(s, cfg) {
  const montar = (itens) => [
    "*Confira o pedido:*", itens, `*Total: ${brl(total(s, cfg))}*`, "",
    `📍 ${s.endereco || "(localização enviada)"}${s.referencia ? `\nReferência: ${s.referencia}` : ""}`,
    `💳 ${pagNome(cfg, s.pagamento)}${pedeTroco(cfg, s.pagamento) ? (s.troco ? ` · troco para ${textoTroco(s.troco)}` : " · sem troco") : ""}`,
    `👤 ${s.nomeCliente}`,
  ].join("\n");
  const r = montar(linhasPedido(s, cfg));
  // BUG-11: o corpo dos botões tem 1024 caracteres; se passar, resume os itens (pagamento e nome sempre aparecem)
  if (r.length <= 1024) return r;
  const n = s.itens.reduce((t, i) => t + i.qtd, 0);
  return montar([`• ${n} itens de ${s.itens.length} produtos — ${brl(subtotal(s, cfg))}`, linhaTaxa(s, cfg)].filter(Boolean).join("\n"));
}
const perguntaConfirmar = (s, cfg) => ({ tipo: "botoes", texto: resumo(s, cfg), botoes: [{ id: "ok", titulo: "Confirmar" }, { id: "corrigir", titulo: "Corrigir" }, { id: "cancelar", titulo: "Cancelar" }] });

// Texto que vai para a equipe do cliente (WhatsApp)
export function textoEquipe(p, cfg) {
  return [
    `🛵 *NOVO PEDIDO #${p.n}*`, p.agendado ? `⏰ *AGENDADO*: entregar a partir das ${p.agendado}` : "", linhasPedido(p, cfg), `*Total: ${brl(p.total)}*`, "",
    `👤 ${p.nomeCliente} · wa.me/${p.telefone}`,
    `📍 ${p.endereco || "(localização)"}${p.referencia ? ` · Ref.: ${p.referencia}` : ""}`,
    p.mapa ? `🗺️ ${p.mapa}` : "",
    `💳 ${pagNome(cfg, p.pagamento)}${pedeTroco(cfg, p.pagamento) ? (p.troco ? ` · levar troco para ${textoTroco(p.troco)}` : " · sem troco") : ""}`,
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
    case "corrigir": return perguntaCorrigir();
    default: return null;
  }
}

// BUG-05: sem pontuação; verbo de apagar + "dados/conta/cadastro" (ou "LGPD") em frase curta
const RE_APAGAR = /\b(apagar|apague|apaga|apaguem|excluir|exclua|exclui|excluam|deletar|delete|deleta|remover|remova|remove|eliminar|elimine|esquecer|esqueca|esquece|esquecam)\b.*\b(dados|conta|cadastro|informacoes|registro|registros)\b/;
export const querApagar = (tp) => tp.length <= 80 && (RE_APAGAR.test(tp) || (/\blgpd\b/.test(tp) && /\b(apag|exclu|delet|remov|elimin)/.test(tp)));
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
const RE_CANCELAR = /^(eu )?(quero |pode |por favor |pfv )?(cancela|cancelar|cancele|cancelo|cancelamento)( (o |meu |esse |este |do )?pedido)?( por favor)?$/;
const RE_VOLTAR = /^(voltar|volta|volte|anterior|etapa anterior)$/;
const MAIS_SIM = new Set([...SIM, "adicionar outro", "adicionar", "mais", "outro", "quero mais"]);
const MAIS_NAO = new Set([...NAO, "nao, continuar", "continuar", "so isso", "e so isso", "nada", "nao quero mais", "finalizar"]);
const SEM_REF = new Set([...NAO, "nenhuma", "nenhum", "sem", "sem referencia", "nao tem", "nao ha", "pular", "-", "nada"]);
const SEM_TROCO = new Set([...NAO, "sem troco", "nao preciso", "nao precisa", "nao preciso de troco", "nao precisa de troco", "sem", "nenhum", "nada", "valor certo", "trocado"]);
const NAO_E_NOME = new Set([...SIM, ...NAO, "pode usar", "certo", "beleza", "blz", "esse", "este", "usar", "ajuda", "horario", "menu", "obrigado", "obrigada", "valeu"]);
// BUG-13: cumprimento/conversa não vira endereço nem nome
const SAUDACAO = /^(oi|ola|opa|eai|e ai|bom dia|boa tarde|boa noite|tudo bem|tudo bom|obrigad[oa]|valeu|alo|hello|hi)\b/;
const RE_HORARIO = /^(qual (e )?o )?horarios?( de (funcionamento|atendimento|entrega))?$|^que horas (voces )?(abre|abrem|fecha|fecham)$|^(esta|ta|estao|tao|voces estao) abert[oa]s?$/;
const RE_AJUDA = /^(ajuda|help|socorro|como funciona|comandos|opcoes)$/;
const RE_STATUS = /^(cade|kd|onde (esta|ta|anda)|qual (e )?o status d[oe]|status d[oe]|como (esta|ta)) (o )?(meu )?(pedido|entrega)$|^(status|meu pedido|status do pedido|cade meu pedido|cade o pedido)$/;
export const textoAjuda = "ℹ️ Você pode escrever a qualquer momento: *menu* (recomeçar), *voltar*, *cancelar*, *atendente*, *horário*, *cadê meu pedido* e *apagar meus dados*.";

// Produto pelo texto: nome exato/id, ou nome que contém o texto (3+ letras ou só números), ou apelido da config
function acharProdutos(cfg, t) {
  t = t.replace(/^(eu )?(quero|queria|manda|mande|me ve|preciso de)\s+/, "").replace(/^(um|uma|o|a)\s+/, "");
  if (!t) return [];
  const exato = cfg.produtos.filter(p => norm(p.nome) === t || p.id === t || (p.apelidos || []).some(a => norm(a) === t));
  if (exato.length) return exato;
  if (t.length < 3 || /^\d+$/.test(t)) return []; // BUG-12: número solto não escolhe produto por coincidência
  const porNome = cfg.produtos.filter(p => norm(p.nome).includes(t) || (p.apelidos || []).some(a => norm(a).includes(t)));
  if (porNome.length) return porNome;
  // "quero um botijão de gás": a frase contém um apelido inteiro
  return cfg.produtos.filter(p => (p.apelidos || []).some(a => norm(a).length >= 3 && new RegExp(`\\b${norm(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t)));
}
const escolherEntre = (lista, t) => ({
  tipo: "lista", botao: "Ver opções", texto: `Temos mais de uma opção para *${t}*. Qual você quer?`,
  secoes: [{ titulo: "Opções", itens: lista.slice(0, MAX_PRODUTOS_LISTA).map(p => ({ id: "prod:" + p.id, titulo: p.nome.slice(0, 24), desc: brl(p.preco) })) },
    { titulo: "Atendimento", itens: [{ id: "atend", titulo: "Falar com atendente", desc: "Uma pessoa responde você" }] }],
});
const perguntaCorrigir = () => ({
  tipo: "lista", botao: "Corrigir", texto: "O que você quer corrigir? O resto do pedido fica como está.",
  secoes: [{ titulo: "Corrigir", itens: [
    { id: "cor:itens", titulo: "Produtos", desc: "Escolher os produtos de novo" }, { id: "cor:endereco", titulo: "Endereço", desc: "Endereço e referência" },
    { id: "cor:pagamento", titulo: "Pagamento", desc: "Forma de pagamento e troco" }, { id: "cor:nome", titulo: "Nome", desc: "Quem vai receber" }] }],
});
// BUG-14: "1.000" = mil; "1.000,50"; "300,00"; "R$ 250"; "troco p/ 300". Devolve número em centavos ou NaN.
export function valorTroco(t) {
  const m = String(t).replace(/r\$|reais|real/g, " ").match(/\d[\d.,]*/);
  if (!m) return NaN;
  const v = m[0].replace(/[.,]$/, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(v)) return cent(Number(v.replace(/\./g, "").replace(",", ".")));
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(v)) return cent(Number(v.replace(/,/g, "")));
  if (/^\d+([.,]\d{1,2})?$/.test(v)) return cent(Number(v.replace(",", ".")));
  return NaN;
}
const INICIO_CORRECAO = { itens: "produto", endereco: "endereco", pagamento: "pagamento", nome: "nome" };
const CORRECAO_DA_ETAPA = { produto: "itens", qtd: "itens", mais: "itens", endereco: "endereco", referencia: "endereco", pagamento: "pagamento", troco: "pagamento", nome: "nome" };

/**
 * BUG-01/BUG-02: validação central. Antes de mostrar o resumo e antes de criar o pedido.
 * Devolve null (tudo certo) ou {etapa, motivo}: a primeira parte que falta ou não vale mais.
 */
export function pendencia(s, cfg) {
  if (!s?.itens?.length || s.itens.some(i => !prod(cfg, i.id) || !(i.qtd >= 1 && i.qtd <= 20))) return { etapa: "produto", motivo: "Falta escolher os produtos do pedido." };
  const temLocal = !!(s.local && s.local.lat != null && s.local.lng != null);
  if (!temLocal && String(s.endereco || "").trim().length < 8) return { etapa: "endereco", motivo: "Falta o endereço de entrega." };
  if (!cfg.pagamentos.some(p => p.id === s.pagamento)) return { etapa: "pagamento", motivo: "Falta a forma de pagamento." };
  if (pedeTroco(cfg, s.pagamento)) {
    if (s.troco === undefined || s.troco === null) return { etapa: "troco", motivo: "Falta dizer se precisa de troco." };
    if (s.troco !== "" && !(Number(s.troco) > total(s, cfg))) return { etapa: "troco", motivo: `O total agora é *${brl(total(s, cfg))}*, então o troco para ${textoTroco(s.troco)} não serve mais.` };
  }
  const nome = String(s.nomeCliente || "").trim();
  if (nome.length < 2 || nome.length > LIMITES_TEXTO.nome) return { etapa: "nome", motivo: "Falta o nome de quem vai receber." };
  return null;
}

/**
 * @param s sessão atual (ou null)
 * @param e entrada {de, nome, tipo, texto, escolha, local, novoContato?, expirou?, agora?}
 * @param cfg config do cliente (clientes/<slug>/config.js)
 * @returns {sessao, respostas:[], pedido?, chave?, avisarAtendente?, encerrar?, apagarDados?, fechado?, consultarStatus?}
 */
export function passo(s, e, cfg) {
  const r = passoBase(s, e, cfg);
  if (e.novoContato && !r.apagarDados) r.respostas = comAviso(r.respostas, avisoPrivacidade(cfg));
  return r;
}
function passoBase(s, e, cfg) {
  const t = norm(e.texto), esc = e.escolha || "", tp = semPont(t);
  const out = (sessao, respostas, extra = {}) => ({ sessao: { ...sessao, atualizado: Date.now() }, respostas, ...extra });
  const menu = (saud) => menuProdutos(cfg, saud);
  const agora = e.agora || relogio.agora();
  const expirou = !s && e.expirou ? [txt(T(cfg, "expirou"))] : [];
  // começo de conversa (saudação + produtos). Fechado: avisa quando abre; sem pedido agendado, não abre sessão
  // (e a sessão antiga, se houver, é apagada: `fechado` = webhook apaga, BUG-17).
  const comeco = (antes = []) => {
    const h = situacao(cfg, agora);
    if (h.aberto) return out({ ...novaSessao(), etapa: "produto" }, [...expirou, ...antes, menu(true)]);
    if (!aceitaAgendado(cfg)) return { sessao: null, respostas: [...expirou, ...antes, txt(T(cfg, "fechadoSemPedido", varsHorario(h)))], fechado: true };
    return out({ ...novaSessao(), etapa: "produto" }, [...expirou, ...antes, menuProdutos(cfg, true, T(cfg, "fechadoAgendado", varsHorario(h)))]);
  };
  // chegou ao resumo (no fluxo normal ou depois de corrigir um item). BUG-01: só com tudo válido; senão vai à parte que falta.
  const irConfirmar = (ns) => {
    const f = pendencia(ns, cfg);
    if (f) {
      const corr = CORRECAO_DA_ETAPA[f.etapa];
      const fs = { ...ns, etapa: f.etapa, corrigindo: corr, atual: null, ...(f.etapa === "troco" ? { troco: undefined } : {}) };
      return out(fs, [txt(f.motivo), perguntaDaEtapa(fs, e, cfg)]);
    }
    const { itensAntes, ...limpa } = ns;
    const ok = { ...limpa, etapa: "confirmar", corrigindo: false, chave: crypto.randomUUID() };
    return out(ok, [perguntaConfirmar(ok, cfg)]);
  };
  const irNome = (ns) => ns.corrigindo ? irConfirmar(ns) : out({ ...ns, etapa: "nome" }, [perguntaNome(e.nome)]);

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
  if (!esc && querApagar(tp)) {
    // BUG-18: guarda a sessão em andamento; se o cliente desistir, volta para onde estava
    const anterior = s?.etapa === "apagar" ? s.anterior || null : s || null;
    return out({ ...novaSessao(), etapa: "apagar", anterior }, [{ tipo: "botoes", texto: T(cfg, "apagarPergunta"), botoes: [{ id: "apagar:sim", titulo: "Sim, apagar" }, { id: "apagar:nao", titulo: "Não" }] }]);
  }
  if (s?.etapa === "apagar") {
    if (esc === "apagar:sim" || SIM.has(t) || t === "sim, apagar" || t === "apagar") return { sessao: null, respostas: [], apagarDados: true };
    if (esc === "apagar:nao" || NAO.has(t)) {
      const a = s.anterior;
      if (a && !["fim", "inicio", "apagar"].includes(a.etapa)) {
        const p = a.etapa === "humano" ? null : perguntaDaEtapa(a, e, cfg);
        return out(a, [txt(T(cfg, "apagarDesistiuContinua")), ...(p ? [p] : [])]);
      }
      return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "apagarDesistiu"))]);
    }
  }
  if (esc === "atend" || RE_ATENDENTE.test(t)) return out({ ...(s || novaSessao()), etapa: "humano" }, [txt(T(cfg, "atendente"))], { avisarAtendente: true });
  if (["menu", "inicio", "recomecar", "novo pedido"].includes(t)) return comeco();
  // BUG-13: horário, ajuda e "cadê meu pedido" respondem e repetem a pergunta da etapa (a sessão não muda)
  if (s?.etapa !== "humano" && !esc && (RE_HORARIO.test(tp) || RE_AJUDA.test(tp) || RE_STATUS.test(tp))) {
    const p = s && perguntaDaEtapa(s, e, cfg);
    if (RE_STATUS.test(tp)) return { sessao: s, respostas: p ? [p] : [], consultarStatus: true };
    const info = txt(RE_HORARIO.test(tp) ? textoHorario(cfg, agora) : textoAjuda);
    return p ? { sessao: s, respostas: [info, p] } : { ...comeco([info]) };
  }
  if (!s) return comeco();
  if (esc === "cancelar" || RE_CANCELAR.test(t)) return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "cancelado"))], { encerrar: true });
  if (RE_VOLTAR.test(t) && s.etapa !== "humano") {
    if (s.etapa === "corrigir") return irConfirmar(s); // volta ao resumo (validado)
    const v = voltar(s, e, cfg); if (v) return out(v.sessao, [v.pergunta]);
  }

  switch (s.etapa) {
    case "humano": return out(s, []); // o bot fica em silêncio; a equipe responde pelo celular
    case "fim": case "inicio": return comeco();

    case "produto": {
      let id = esc.startsWith("prod:") ? esc.slice(5) : "";
      if (!id) {
        if (/^\d+$/.test(tp)) return out(s, [menuProdutos(cfg, false, T(cfg, "numeroNoProduto"))]); // BUG-12
        const achados = acharProdutos(cfg, t);
        if (achados.length > 1) return out(s, [escolherEntre(achados, String(e.texto || "").trim().slice(0, 40))]);
        id = achados[0]?.id;
        if (!id && !SAUDACAO.test(tp)) return out(s, [menuProdutos(cfg, false, T(cfg, "produtoNaoAchado", { texto: String(e.texto || "").trim().slice(0, 40) }))]);
      }
      if (!prod(cfg, id)) return out(s, [menu(false)]);
      return out({ ...s, etapa: "qtd", atual: id }, [perguntaQtd(prod(cfg, id))]);
    }
    case "qtd": {
      if (esc.startsWith("prod:") && prod(cfg, esc.slice(5))) return out({ ...s, atual: esc.slice(5) }, [perguntaQtd(prod(cfg, esc.slice(5)))]); // BUG-19: trocou de produto
      if (!prod(cfg, s.atual)) return out({ ...s, etapa: "produto" }, [menu(false)]);
      const n = esc.startsWith("q:") ? Number(esc.slice(2)) : /^\d+$/.test(tp) ? parseInt(tp, 10) : parseInt(t, 10);
      if (!(n >= 1 && n <= 20)) return out(s, [txt("Me diga a quantidade em número, de 1 a 20."), perguntaQtd(prod(cfg, s.atual))]);
      const itens = [...s.itens.filter(i => i.id !== s.atual), { id: s.atual, qtd: n }];
      const ns = { ...s, itens, atual: null, etapa: "mais" };
      return out(ns, [perguntaMais(ns, cfg)]);
    }
    case "mais":
      if (esc.startsWith("prod:") && prod(cfg, esc.slice(5))) return out({ ...s, etapa: "qtd", atual: esc.slice(5) }, [perguntaQtd(prod(cfg, esc.slice(5)))]); // BUG-19
      if (esc === "mais:sim" || MAIS_SIM.has(t)) return out({ ...s, etapa: "produto" }, [menu(false)]);
      if (esc === "mais:nao" || MAIS_NAO.has(t)) return s.corrigindo ? irConfirmar(s) : out({ ...s, etapa: "endereco" }, [perguntaEndereco(cfg)]);
      return out(s, [perguntaMais(s, cfg)]);
    case "endereco": {
      if (e.local) return out({ ...s, local: { lat: e.local.lat, lng: e.local.lng }, endereco: String(e.local.endereco || "").slice(0, LIMITES_TEXTO.endereco), etapa: "referencia" }, [perguntaRef()]);
      const end = String(e.texto || "").trim();
      if (end.length > LIMITES_TEXTO.endereco) return out(s, [txt(T(cfg, "longoDemais", { oque: "O endereço", max: LIMITES_TEXTO.endereco }) + " Escreva só *rua, número e bairro*.")]);
      // BUG-13: só número, uma palavra ou cumprimento não vira endereço
      if (t.length < 8 || !/\p{L}/u.test(tp) || tp.split(" ").length < 2 || SAUDACAO.test(tp)) return out(s, [txt("Preciso do endereço completo: *rua, número e bairro*. Ou mande a localização 📍.")]);
      return out({ ...s, local: null, endereco: end, etapa: "referencia" }, [perguntaRef()]);
    }
    case "referencia": {
      const pular = esc === "ref:pular" || SEM_REF.has(t);
      const ref = pular ? "" : String(e.texto || "").trim();
      if (!pular && !ref) return out(s, [perguntaRef()]); // entrada vazia não pula sozinha
      if (ref.length > LIMITES_TEXTO.referencia) return out(s, [txt(T(cfg, "longoDemais", { oque: "A referência", max: LIMITES_TEXTO.referencia })), perguntaRef()]);
      const ns = { ...s, referencia: ref };
      return ns.corrigindo ? irConfirmar(ns) : out({ ...ns, etapa: "pagamento" }, [perguntaPag(s, cfg)]);
    }
    case "pagamento": {
      const id = esc.startsWith("pag:") ? esc.slice(4) : (t ? cfg.pagamentos.find(p => norm(p.nome).startsWith(t) || p.id === t)?.id : undefined);
      if (!cfg.pagamentos.some(p => p.id === id)) return out(s, [perguntaPag(s, cfg)]);
      if (pedeTroco(cfg, id)) return out({ ...s, pagamento: id, troco: undefined, etapa: "troco" }, [perguntaTroco()]);
      return irNome({ ...s, pagamento: id, troco: "" });
    }
    case "troco": {
      if (esc === "troco:nao" || SEM_TROCO.has(t)) return irNome({ ...s, troco: "" });
      if (SIM.has(t)) return out(s, [txt("Para quanto é o troco? Escreva o valor (ex.: 200).")]);
      if (String(e.texto || "").trim().length > LIMITES_TEXTO.troco) return out(s, [txt("Escreva só o valor do troco (ex.: 200)."), perguntaTroco()]);
      const v = valorTroco(t);
      if (!(v > 0)) return out(s, [perguntaTroco()]);          // texto sem valor não vira troco
      const tot = total(s, cfg);
      if (v === tot) return out(s, [txt(`*${brl(v)}* é o valor exato do total, então não precisa de troco. Toque em Não preciso ou escreva um valor maior.`), perguntaTroco()]);
      if (v < tot) return out(s, [txt(`O total é *${brl(tot)}*. Para quanto é o troco? Escreva um valor maior que o total, ou toque em Não preciso.`), perguntaTroco()]);
      return irNome({ ...s, troco: v });
    }
    case "nome": {
      let nome = String(e.texto || "").trim();
      if (esc === "nome:ok" || (SIM.has(t) && e.nome) || t === "pode usar") nome = String(e.nome || "").trim().slice(0, LIMITES_TEXTO.nome);
      else if (NAO.has(t)) return out(s, [txt("Tudo bem. Escreva o nome de quem vai receber.")]);
      else if (NAO_E_NOME.has(t) || NAO_E_NOME.has(tp) || SAUDACAO.test(tp) || !/\p{L}/u.test(tp)) nome = "";
      if (nome.length > LIMITES_TEXTO.nome) return out(s, [txt(T(cfg, "longoDemais", { oque: "O nome", max: LIMITES_TEXTO.nome })), perguntaNome(e.nome)]);
      if (!nome || nome.length < 2) return out(s, [perguntaNome(e.nome)]);
      return irConfirmar({ ...s, nomeCliente: nome }); // chave nova: o mesmo resumo confirmado 2 vezes gera 1 pedido
    }
    case "confirmar":
      if (esc === "corrigir" || t === "corrigir" || NAO.has(t)) return out({ ...s, etapa: "corrigir" }, [perguntaCorrigir()]);
      if (esc === "ok" || SIM.has(t) || t === "confirmar" || t === "confirmo") {
        if (pendencia(s, cfg)) return irConfirmar(s); // BUG-01: nunca cria pedido incompleto
        const h = situacao(cfg, agora);
        if (!h.aberto && !aceitaAgendado(cfg)) return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "fechouNoMeio", varsHorario(h)))]);
        const itens = s.itens.map(i => ({ id: i.id, qtd: i.qtd, nome: prod(cfg, i.id).nome, preco: Number(prod(cfg, i.id).preco) }));
        const pedido = { telefone: e.de, nomeCliente: s.nomeCliente, itens, subtotal: subtotal(s, cfg), taxa: taxaDe(s, cfg), total: total(s, cfg),
          endereco: s.endereco, referencia: s.referencia, local: s.local || null, mapa: mapa(s.local), pagamento: s.pagamento, troco: s.troco || "" };
        if (!h.aberto) { // fora do horário: entrega a partir da abertura; o pedido fica no painel do dia da entrega (BUG-04)
          pedido.agendado = textoAgendado(h);
          pedido.diaEntrega = somaDias(hojeISO(agora, cfg.fuso), diasAteAbrir(cfg, agora));
        }
        const chave = s.chave || `${e.de}:${s.atualizado || ""}`;
        return out({ ...novaSessao(), etapa: "fim" }, [], { pedido, chave });
      }
      return out(s, [perguntaConfirmar(s, cfg)]);
    case "corrigir": {
      if (esc === "ok") return irConfirmar(s); // botão Confirmar antigo: mostra o resumo de novo (validado)
      const o = esc.startsWith("cor:") ? esc.slice(4)
        : /^(produtos?|itens?|quantidade)$/.test(t) ? "itens" : /^endereco|^referencia/.test(t) ? "endereco"
        : /^(pagamento|forma de pagamento|troco)$/.test(t) ? "pagamento" : /^nome$/.test(t) ? "nome" : "";
      // BUG-01: nada é apagado ao escolher o que corrigir; o valor antigo só muda quando vier o novo
      if (o === "itens") return out({ ...s, corrigindo: "itens", itensAntes: s.itens, itens: [], atual: null, etapa: "produto" }, [txt("Certo, escolha os produtos de novo. 👇"), menu(false)]);
      if (o === "endereco") return out({ ...s, corrigindo: "endereco", etapa: "endereco" }, [perguntaEndereco(cfg)]);
      if (o === "pagamento") return out({ ...s, corrigindo: "pagamento", etapa: "pagamento" }, [perguntaPag(s, cfg)]);
      if (o === "nome") return out({ ...s, corrigindo: "nome", etapa: "nome" }, [perguntaNome(e.nome)]);
      return out(s, [perguntaCorrigir()]);
    }
    default:
      return comeco();
  }
}

// "voltar": a etapa anterior do roteiro, com a pergunta dela
function voltar(s, e, cfg) {
  const ir = (etapa, pergunta, extra = {}) => ({ sessao: { ...s, ...extra, etapa }, pergunta });
  // BUG-01: "voltar" na primeira pergunta de uma correção volta à lista do Corrigir, com os valores antigos
  if (s.corrigindo && INICIO_CORRECAO[s.corrigindo] === s.etapa && !(s.corrigindo === "itens" && s.itens.length)) {
    const itens = s.corrigindo === "itens" && s.itensAntes ? s.itensAntes : s.itens;
    const { itensAntes, ...resto } = s;
    return { sessao: { ...resto, itens, corrigindo: false, atual: null, etapa: "corrigir" }, pergunta: perguntaCorrigir() };
  }
  const ultimo = s.itens.at(-1);
  switch (s.etapa) {
    case "produto": return s.itens.length ? ir("mais", perguntaMais(s, cfg)) : null;
    case "qtd": return ir("produto", menuProdutos(cfg, false), { atual: null });
    // BUG-20: voltar do "mais algum" tira o último item (ele é perguntado de novo); trocar de produto não o mantém
    case "mais": return ultimo && prod(cfg, ultimo.id) ? ir("qtd", perguntaQtd(prod(cfg, ultimo.id)), { atual: ultimo.id, itens: s.itens.slice(0, -1) }) : ir("produto", menuProdutos(cfg, false));
    case "endereco": return ir("mais", perguntaMais(s, cfg));
    case "referencia": return ir("endereco", perguntaEndereco(cfg));
    case "pagamento": return ir("referencia", perguntaRef());
    case "troco": return ir("pagamento", perguntaPag(s, cfg));
    case "nome": return pedeTroco(cfg, s.pagamento) ? ir("troco", perguntaTroco()) : ir("pagamento", perguntaPag(s, cfg));
    case "confirmar": return ir("nome", perguntaNome(e.nome));
    default: return null;
  }
}

export function confirmacaoCliente(p, cfg, pixChave = "") {
  return txt([`✅ Pedido *#${p.n}* recebido! ${p.agendado ? `Estamos fechados agora: ele será entregue a partir das ${p.agendado}.` : `Previsão de entrega: ${cfg.entrega?.previsao || "em breve"}.`}`,
    p.pagamento === "pix" ? (pixChave ? `\nChave Pix: *${pixChave}* (${brl(p.total)}). Se preferir, pague na entrega.` : `\nO Pix (${brl(p.total)}) é feito na entrega.`) : "",
    "\nPara um novo pedido, é só mandar *oi*."].join(""));
}
