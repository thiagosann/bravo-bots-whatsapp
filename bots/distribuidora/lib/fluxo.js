// Roteiro genérico do atendimento. Função pura: recebe a sessão, a mensagem e a config do cliente e devolve
// a nova sessão, as respostas e, quando confirmado, o pedido pronto. Nada aqui conhece um cliente específico.
// O "treinamento" vem do bot do cliente (cfg.bot -> ramos/<id>/instrucoes.md): textos, ordem/ativação das etapas,
// dados obrigatórios, validações e gatilhos de repasse. Etapas que o motor sabe: as do ramo de pedidos
// (produto, qtd, mais, endereco, referencia, pagamento, troco, nome, confirmar) e as genéricas "g:<id>"
// (pergunta de texto livre e escolha de opções). Etapas novas: docs/instrucoes-bot.md, "Acrescentar etapas".
import crypto from "node:crypto";
import { TEXTOS_PADRAO, preencher } from "./textos.js";
import { botDe, botPorId, mensagem } from "./bots.js";
import { situacao, aceitaAgendado, diasAteAbrir, textoHorario } from "./horario.js";
import { relogio, hojeISO, somaDias } from "./tempo.js";

export const brl = (v) => "R$ " + Number(v || 0).toFixed(2).replace(".", ",");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// sem pontuação (comandos: "Apagar meus dados!" = "apagar meus dados")
const semPont = (t) => t.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
// centavos: evita 30.300000000000004 (BUG-14)
const cent = (v) => Math.round(Number(v || 0) * 100) / 100;
const txt = (texto) => ({ tipo: "texto", texto });
const prod = (cfg, id) => cfg.produtos.find(p => p.id === id);
const T = mensagem; // config do cliente > MD do bot > padrão do motor
// N-8 / BUG-11: limites de texto livre e quantidade ("## Validações" do MD; padrão em lib/instrucoes.js)
const lim = (cfg) => botDe(cfg).validacoes;
const ativa = (cfg, etapa) => botDe(cfg).sequencia.includes(etapa);
const genericas = (cfg) => botDe(cfg).etapas.filter(x => x.tipo);
const etapaGen = (cfg, sessao) => genericas(cfg).find(x => x.sessao === sessao) || null;
const primeiraEtapa = (cfg) => botDe(cfg).sequencia[0];
// nada sendo montado: sem sessão, depois do pedido/cancelamento, ou ainda na 1ª pergunta sem nada escolhido (BUG-40)
const semAndamento = (s, cfg) => !s || ["fim", "inicio"].includes(s.etapa)
  || (s.etapa === primeiraEtapa(cfg) && !s.itens?.length && !Object.keys(s.respostas || {}).length && !s.corrigindo);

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
const perguntaQtd = (cfg, p) => ({ tipo: "botoes", texto: T(cfg, "perguntaQtd", { produto: p.nome, preco: brl(p.preco) }), botoes: [{ id: "q:1", titulo: "1" }, { id: "q:2", titulo: "2" }, { id: "q:3", titulo: "3" }] });
// BUG-29: {itens} não tem tamanho fixo; se a pergunta passar de 1024 (corpo dos botões), os itens viram um resumo
function perguntaMais(s, cfg) {
  let texto = T(cfg, "perguntaMais", { itens: linhasItens(s, cfg) });
  if (texto.length > 1024) texto = T(cfg, "perguntaMais", { itens: `• ${(s.itens || []).reduce((t, i) => t + i.qtd, 0)} itens de ${(s.itens || []).length} produtos — ${brl(subtotal(s, cfg))}` });
  return { tipo: "botoes", texto, botoes: [{ id: "mais:sim", titulo: "Adicionar outro" }, { id: "mais:nao", titulo: "Não, continuar" }] };
}
const perguntaEndereco = (cfg) => txt(T(cfg, "perguntaEndereco") + (cfg.entrega?.area ? `\nAtendemos: ${cfg.entrega.area}.` : ""));
const perguntaRef = (cfg) => ({ tipo: "botoes", texto: T(cfg, "perguntaReferencia"), botoes: [{ id: "ref:pular", titulo: "Pular" }] });
const perguntaPag = (s, cfg) => ({ tipo: "botoes", texto: T(cfg, "perguntaPagamento", { total: brl(total(s, cfg)), entrega: taxaDe(s, cfg) ? ` (com entrega de ${brl(taxaDe(s, cfg))})` : "" }), botoes: cfg.pagamentos.map(p => ({ id: "pag:" + p.id, titulo: p.nome })) });
const perguntaTroco = (cfg) => ({ tipo: "botoes", texto: T(cfg, "perguntaTroco"), botoes: [{ id: "troco:nao", titulo: "Não preciso" }] });
const perguntaNome = (cfg, nome) => nome
  ? { tipo: "botoes", texto: T(cfg, "perguntaNomePerfil", { nome }), botoes: [{ id: "nome:ok", titulo: "Pode usar" }] }
  : txt(T(cfg, "perguntaNome"));
// Etapas genéricas do MD: escolha (até 3 opções = botões; 4 a 10 = lista) e pergunta de texto livre
function perguntaGen(cfg, g) {
  const texto = preencher(g.pergunta, { loja: cfg.nome });
  if (g.tipo !== "escolha") return txt(texto);
  const ops = g.opcoes.map((o, i) => ({ id: `esc:${g.id}:${i}`, titulo: o }));
  return ops.length <= 3 ? { tipo: "botoes", texto, botoes: ops }
    : { tipo: "lista", botao: "Ver opções", texto, secoes: [{ titulo: g.rotulo.slice(0, 24), itens: ops }] };
}

const taxa = (cfg) => cent(cfg.entrega?.taxa || 0);
// BUG-08: o pedido gravado guarda nome e preço de cada item (e a taxa); a sessão usa a config atual.
const precoItem = (cfg, i) => (i.preco != null ? Number(i.preco) : prod(cfg, i.id)?.preco || 0);
const nomeItem = (cfg, i) => i.nome || prod(cfg, i.id)?.nome || i.id;
const taxaDe = (s, cfg) => (s.taxa != null ? Number(s.taxa) : s.itens?.length ? taxa(cfg) : 0);
export function linhasItens(s, cfg) { return (s.itens || []).map(i => `• ${i.qtd}x ${nomeItem(cfg, i)} — ${brl(i.qtd * precoItem(cfg, i))}`).join("\n"); }
// BUG-09: linha da taxa de entrega (vazia quando não há taxa)
export const linhaTaxa = (s, cfg) => (taxaDe(s, cfg) > 0 ? `• Entrega — ${brl(taxaDe(s, cfg))}` : "");
// respostas das etapas genéricas gravadas no pedido ([{id, rotulo, valor}])
export const linhasRespostas = (p) => (Array.isArray(p.respostas) ? p.respostas.map(r => `• ${r.rotulo}: ${r.valor}`).join("\n") : "");
export const linhasPedido = (s, cfg) => [linhasItens(s, cfg), linhaTaxa(s, cfg), linhasRespostas(s)].filter(Boolean).join("\n");
export const subtotal = (s, cfg) => cent((s.itens || []).reduce((t, i) => t + i.qtd * precoItem(cfg, i), 0));
export function total(s, cfg) { return cent(subtotal(s, cfg) + taxaDe(s, cfg)); }
// troco gravado como número (BUG-14); pedidos antigos têm texto
export const textoTroco = (t) => (typeof t === "number" ? brl(t) : String(t || ""));
export const pagNome = (cfg, id) => (cfg.pagamentos || []).find(p => p.id === id)?.nome || id || "";
const pedeTroco = (cfg, id) => !!(cfg.pagamentos || []).find(p => p.id === id)?.troco;
// a etapa de troco só existe se o MD a ativou
const usaTroco = (cfg, id) => ativa(cfg, "troco") && pedeTroco(cfg, id);
const mapa = (l) => l && l.lat != null ? `https://maps.google.com/?q=${l.lat},${l.lng}` : "";

export function resumo(s, cfg) {
  const b = botDe(cfg);
  const montar = (itens, corte = 0) => {
    const L = [T(cfg, "tituloResumo")];
    if (b.temPedido) L.push(itens, `*Total: ${brl(total(s, cfg))}*`, ""); else L.push("");
    if (ativa(cfg, "endereco")) L.push(`📍 ${s.endereco || "(localização enviada)"}${s.referencia ? `\nReferência: ${s.referencia}` : ""}`);
    if (ativa(cfg, "pagamento")) L.push(`💳 ${pagNome(cfg, s.pagamento)}${usaTroco(cfg, s.pagamento) ? (s.troco ? ` · troco para ${textoTroco(s.troco)}` : " · sem troco") : ""}`);
    for (const g of genericas(cfg)) { const v = String(s.respostas?.[g.id] ?? ""); L.push(`📝 ${g.rotulo}: ${corte && v.length > corte ? v.slice(0, corte) + "…" : v}`); }
    if (ativa(cfg, "nome")) L.push(`👤 ${s.nomeCliente}`);
    return L.join("\n");
  };
  const r = montar(linhasPedido(s, cfg));
  // BUG-11: o corpo dos botões tem 1024 caracteres; se passar, resume os itens (pagamento e nome sempre aparecem)
  if (r.length <= 1024) return r;
  const n = (s.itens || []).reduce((t, i) => t + i.qtd, 0);
  const curto = [`• ${n} itens de ${(s.itens || []).length} produtos — ${brl(subtotal(s, cfg))}`, linhaTaxa(s, cfg)].filter(Boolean).join("\n");
  const r2 = montar(curto);
  return r2.length <= 1024 ? r2 : montar(curto, 60); // respostas longas das perguntas genéricas: encurta
}
const perguntaConfirmar = (s, cfg) => ({ tipo: "botoes", texto: resumo(s, cfg), botoes: [{ id: "ok", titulo: "Confirmar" }, { id: "corrigir", titulo: "Corrigir" }, { id: "cancelar", titulo: "Cancelar" }] });

// Texto que vai para a equipe do cliente (WhatsApp)
export function textoEquipe(p, cfg) {
  // solicitação de um ramo sem produtos/endereço/pagamento: só as linhas que existem no pedido
  return [
    T(cfg, "equipeTitulo", { n: p.n }), p.agendado ? `⏰ *AGENDADO*: entregar a partir das ${p.agendado}` : "", linhasPedido(p, cfg), p.itens?.length ? `*Total: ${brl(p.total)}*` : "", "",
    `👤 ${p.nomeCliente} · wa.me/${p.telefone}`,
    "endereco" in p || p.local ? `📍 ${p.endereco || "(localização)"}${p.referencia ? ` · Ref.: ${p.referencia}` : ""}` : "",
    p.mapa ? `🗺️ ${p.mapa}` : "",
    "pagamento" in p ? `💳 ${pagNome(cfg, p.pagamento)}${pedeTroco(cfg, p.pagamento) ? (p.troco ? ` · levar troco para ${textoTroco(p.troco)}` : " · sem troco") : ""}` : "",
  ].filter(Boolean).join("\n");
}


export const NAO_ENTENDI = TEXTOS_PADRAO.naoEntendi;
const varsHorario = (h) => ({ quando: h.quando, hora: h.hora, sufixo: h.quando && h.quando !== "hoje" ? ` (${h.quando})` : "" });
export const textoAgendado = (h) => `${h.hora}${varsHorario(h).sufixo}`;

// Pergunta atual de cada etapa (para repetir quando a mensagem não é entendida)
function perguntaDaEtapa(s, e, cfg) {
  switch (s.etapa) {
    case "produto": return menuProdutos(cfg, false);
    case "qtd": return prod(cfg, s.atual) ? perguntaQtd(cfg, prod(cfg, s.atual)) : menuProdutos(cfg, false);
    case "mais": return perguntaMais(s, cfg);
    case "endereco": return perguntaEndereco(cfg);
    case "referencia": return perguntaRef(cfg);
    case "pagamento": return perguntaPag(s, cfg);
    case "troco": return perguntaTroco(cfg);
    case "nome": return perguntaNome(cfg, e.nome);
    case "confirmar": return perguntaConfirmar(s, cfg);
    case "corrigir": return perguntaCorrigir(cfg);
    default: { const g = etapaGen(cfg, s.etapa); return g ? perguntaGen(cfg, g) : null; }
  }
}
// Primeira pergunta do roteiro (começo de conversa): saudação + aviso (fechado/devolvido) + pergunta da 1ª etapa.
function primeiraPergunta(cfg, e, saud, aviso = "") {
  const etapa = primeiraEtapa(cfg);
  if (etapa === "produto") return menuProdutos(cfg, saud, aviso);
  const p = perguntaDaEtapa({ ...novaSessao(), etapa }, e, cfg);
  return { ...p, texto: `${saud ? T(cfg, "saudacao") + "\n" : ""}${aviso ? aviso + "\n\n" : ""}${p.texto}` };
}
/** Volta ao começo do roteiro (painel "Devolver ao robô"): sessão nova e a pergunta da 1ª etapa com o aviso. */
export function recomecar(cfg, aviso = "") {
  return { sessao: { ...novaSessao(), etapa: primeiraEtapa(cfg) }, mensagem: primeiraPergunta(cfg, {}, false, aviso) };
}

// BUG-05: sem pontuação; verbo de apagar + "dados/conta/cadastro" (ou "LGPD") em frase curta
const RE_APAGAR = /\b(apagar|apague|apaga|apaguem|excluir|exclua|exclui|excluam|deletar|delete|deleta|remover|remova|remove|eliminar|elimine|esquecer|esqueca|esquece|esquecam)\b.*\b(dados|conta|cadastro|informacoes|registro|registros)\b/;
export const querApagar = (tp) => tp.length <= 80 && (RE_APAGAR.test(tp) || (/\blgpd\b/.test(tp) && /\b(apag|exclu|delet|remov|elimin)/.test(tp)));
const SIM = new Set(["sim", "s", "ss", "isso", "pode", "pode ser", "confirmo", "claro", "ok"]);
const NAO = new Set(["nao", "n", "nn", "nao quero", "negativo"]);
// BUG-33: confirmação no resumo sem pontuação ("Sim!", "ok.", "Sim, pode confirmar"): só palavras de concordância,
// com pelo menos uma forte. "sim, mas troca o endereço" não confirma (tem palavra de fora).
const CONFIRMA_FORTE = new Set(["sim", "s", "ss", "ok", "okay", "isso", "pode", "confirmo", "confirmar", "confirma", "confirmado", "claro", "fechado", "certo", "perfeito"]);
const CONFIRMA_RESTO = new Set(["ser", "mandar", "manda", "enviar", "envia", "fechar", "fecha", "mesmo", "tudo", "ta", "esta", "por", "favor", "pfv", "obrigado", "obrigada", "o", "pedido", "pode", "certinho", "beleza", "blz"]);
const confirma = (tp) => { const ws = tp.split(" ").filter(Boolean); return ws.length > 0 && ws.length <= 8 && ws.some(w => CONFIRMA_FORTE.has(w)) && ws.every(w => CONFIRMA_FORTE.has(w) || CONFIRMA_RESTO.has(w)); };
export function avisoPrivacidade(cfg) {
  const p = cfg.privacidade || {};
  return T(cfg, "avisoPrivacidade", { dias: cfg.retencaoDias || 90, contato: p.contato ? ` ou fale com ${p.contato}` : "", link: p.link ? ` Política: ${p.link}` : "" });
}
// N-18: primeira mensagem do contato: o aviso de privacidade vai numa mensagem de texto PRÓPRIA (limite de 4096), logo
// depois das respostas (saudação + 1ª pergunta); nunca cortado nem empurrado para fora do corpo de 1024 dos botões/lista.
const comAviso = (respostas, aviso) => [...respostas, { tipo: "texto", texto: aviso }];

// Repasse para humano: palavras e frases do MD ("## Repasse para humano"). Padrão do motor: atendente, humano, pessoa.
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const reRepasse = new WeakMap();
// BUG-42/39: comparado também sem pontuação nem emoji ("atendente!", "atendente 🙏").
// BUG-43: em frase curta (até MAX_FRASE_CURTA caracteres, sem pontuação), a palavra vale quando vem depois de um verbo de
// pedido ("preciso de um atendente", "me passa pra um atendente", "quero falar com uma pessoa de verdade") ou seguida só de
// cortesia ("atendente por favor"); a frase do MD vale como trecho inteiro da mensagem ("tenho alergia a camarão").
// Texto longo que só cita a palavra não chama; nome/endereço com a palavra solta ("Maria Pessoa", "Rua Pessoa Anta") também não.
export const MAX_FRASE_CURTA = 60;
const PEDIDO_HUMANO = "quero|queria|quer|preciso|precisava|precisando|gostaria|desejo|pode|poderia|podia|me|chama|chame|chamar|passa|passe|passar|transfere|transfira|transferir|manda|mande|falar|fala|conversar";
const CORTESIA = "por favor|porfavor|pf|pfv|pls|agora|urgente|ja|rapido|aqui|pra mim|ai";
// N-42: em etapa de texto livre (endereço, referência, nome, pergunta do MD), a palavra solta não chama: "falar com o
// porteiro, pessoa gente boa" é referência. Lá só vale a frase de intenção inteira: verbo de pedido + só palavras de ligação
// + a palavra ("preciso de um atendente", "quero falar com uma pessoa de verdade"), a palavra exata, cortesia ou frase do MD.
const LIGACAO = "ajuda|ajude|ajudar|arruma|arranja|falar|conversar|com|o|a|um|uma|de|do|da|pra|para|me|passa|passar|chama|chamar|algum|alguma|ser|atendido|atendida|por|favor|agora|ja";
function pedeHumano(cfg, t, tp, livre = false) {
  const b = botDe(cfg);
  if (!reRepasse.has(b)) {
    const pal = b.repasse.palavras.map(escRe).join("|");
    reRepasse.set(b, {
      exata: pal ? new RegExp(`^(quero )?(falar com )?(o |a |um |uma )?(${pal})$`) : null,
      pedido: pal ? new RegExp(`\\b(${PEDIDO_HUMANO})\\b( \\S+){0,4} (${pal})\\b`) : null,
      intencao: pal ? new RegExp(`^(eu )?(${PEDIDO_HUMANO})( (${LIGACAO}))* (${pal})( (de verdade|real|${CORTESIA}))*$`) : null,
      cortesia: pal ? new RegExp(`^(o |a |um |uma )?(${pal})( (${CORTESIA}))+$`) : null,
      frases: b.repasse.frases.map(f => semPont(f)).filter(Boolean).map(f => new RegExp(`(^| )${escRe(f)}( |$)`)),
    });
  }
  const re = reRepasse.get(b);
  if ((re.exata && (re.exata.test(t) || re.exata.test(tp))) || b.repasse.frases.includes(t) || b.repasse.frases.includes(tp)) return true;
  if (!tp || tp.length > MAX_FRASE_CURTA) return false;
  const pedido = livre ? re.intencao : re.pedido;
  return !!((pedido && pedido.test(tp)) || (re.cortesia && re.cortesia.test(tp)) || re.frases.some(f => f.test(tp)));
}
const RE_CANCELAR = /^(eu )?(quero |pode |por favor |pfv )?(cancela|cancelar|cancele|cancelo|cancelamento)( (o |meu |esse |este |do )?pedido)?( por favor)?$/;
// BUG-46: frases comuns de cancelar em mensagem curta (mesma lógica de frase curta do BUG-43): começa pelo verbo
// ("cancela aí", "cancelar o horário"), verbo de pedido + até 3 palavras + cancelar ("preciso cancelar", "quero cancelar o gás"),
// desistir ("desisti", "desisti do pedido") e "não quero mais" (sem "nada": "não quero mais nada" é "só isso").
// Nome/endereço com a palavra no meio ("Rua da Cancela, 10") não casa: a frase tem de começar pelo verbo ou pelo pedido.
const VERBO_CANCELAR = "cancela|cancelar|cancele|cancelem|cancelo|cancelamento";
const RE_CANCELAR_FRASE = new RegExp([
  `^(${VERBO_CANCELAR})( \\S+){0,4}$`,
  `^(eu )?(entao )?(quero|queria|preciso|precisava|gostaria|desejo|pode|poderia|podia|vou|vamos|da pra|tem como|consegue|quero mesmo)( de)?( \\S+){0,2} (${VERBO_CANCELAR})( \\S+){0,4}$`,
  `^(eu )?(ja )?(desisti|desisto|vou desistir|quero desistir|resolvi desistir)( \\S+){0,4}$`,
  `^(eu )?(nao|n) (quero|vou querer|preciso) mais( (o|a|esse|essa|este|meu|minha|pedido|gas|agua|isso|nao|obrigad[oa]))*$`,
].join("|"));
export const querCancelar = (tp) => RE_CANCELAR.test(tp) || (!!tp && tp.length <= MAX_FRASE_CURTA && RE_CANCELAR_FRASE.test(tp));
const RE_VOLTAR = /^(voltar|volta|volte|anterior|etapa anterior)$/;
const RE_MENU = /^(menu|inicio|recomecar|novo pedido)$/;
const MAIS_SIM = new Set([...SIM, "adicionar outro", "adicionar", "mais", "outro", "quero mais"]);
const MAIS_NAO = new Set([...NAO, "nao, continuar", "continuar", "so isso", "e so isso", "nada", "nao quero mais", "finalizar"]);
// BUG-52: "é só isso mesmo", "mais nada", "pode fechar", "por enquanto não" (frase curta, só palavras de encerrar)
const RE_MAIS_NAO = /^(nao,? )?(e )?(so )?(isso|isto)( mesmo| ai| so| por enquanto| por hoje)?( obrigad[oa]| valeu)?$|^(e )?so( isso)?( mesmo)?$|^(mais )?nada( mais)?( nao)?( obrigad[oa]| valeu)?$|^(pode )?(fechar|finalizar|encerrar|terminar|seguir|continuar)( o pedido| ai| entao)?$|^(por enquanto|por hoje|agora) (nao|e so|so isso|e so isso|nada)$|^(nao|n) (obrigad[oa]|valeu|precisa|preciso)$|^nao (quero )?mais nada$|^ta bom (assim|so isso)$|^(so|somente|apenas) (esse|essa|este|esta|isso)$/;
const maisNao = (t, tp) => MAIS_NAO.has(t) || MAIS_NAO.has(tp) || (tp.length <= MAX_FRASE_CURTA && RE_MAIS_NAO.test(tp));
const SEM_REF = new Set([...NAO, "nenhuma", "nenhum", "sem", "sem referencia", "nao tem", "nao ha", "pular", "-", "nada"]);
const SEM_TROCO = new Set([...NAO, "sem troco", "nao preciso", "nao precisa", "nao preciso de troco", "nao precisa de troco", "sem", "nenhum", "nada", "valor certo", "trocado"]);
const NAO_E_NOME = new Set([...SIM, ...NAO, "pode usar", "certo", "beleza", "blz", "esse", "este", "usar", "ajuda", "horario", "menu", "obrigado", "obrigada", "valeu"]);
// BUG-13: cumprimento/conversa não vira endereço nem nome
const SAUDACAO = /^(oi|ola|opa|eai|e ai|bom dia|boa tarde|boa noite|tudo bem|tudo bom|obrigad[oa]|valeu|alo|hello|hi)\b/;
const RE_HORARIO = /^(qual (e )?o )?horarios?( de (funcionamento|atendimento|entrega))?$|^que horas (voces )?(abre|abrem|fecha|fecham)$|^(esta|ta|estao|tao|voces estao) abert[oa]s?$/;
const RE_AJUDA = /^(ajuda|help|socorro|como funciona|comandos|opcoes)$/;
// BUG-53: a palavra do ramo também vale ("cadê meu orçamento", "cadê meu horário", "status do agendamento")
const OBJ_STATUS = "pedido|entrega|orcamento|horario|agendamento|solicitacao|encomenda|reserva";
const RE_STATUS = new RegExp(`^(cade|kd|onde (esta|ta|anda)|qual (e )?o status d[oe]|status d[oe]|como (esta|ta)) (o )?(meu |minha )?(${OBJ_STATUS})$|^(status|status do pedido|cade meu pedido|cade o pedido)$|^(meu|minha) (${OBJ_STATUS})$`);
// BUG-38: "cadê meu pedido" dentro de frase curta ("cadê meu pedido, já faz 2 horas", "gostaria de saber onde está meu pedido")
const RE_STATUS_FRASE = new RegExp(`\\b(cade|kd|onde (esta|ta|anda|fica)|status d[oe]|como (esta|ta)) (o |a )?(meu |minha )?(${OBJ_STATUS})\\b`);
const querStatus = (tp) => RE_STATUS.test(tp) || (tp.length <= MAX_FRASE_CURTA && RE_STATUS_FRASE.test(tp));
export const textoAjuda = TEXTOS_PADRAO.ajuda;

// Produto pelo texto: nome exato/id, ou nome que contém o texto (3+ letras ou só números), ou apelido da config
// BUG-47: o nome exato também vale sem pontuação nem emoji ("barba!", "Barba 💈") e sem cortesia no fim ("a barba por favor").
// BUG-50: "gas 13", "gás 45", "P 13": o número do botijão desempata entre produtos achados pela palavra.
const PREFIXO_PEDIDO = /^(eu )?(quero|queria|manda|mande|me ve|preciso de|bota|traz|traga)\s+/;
const CORTESIA_FIM = /( (por favor|porfavor|pf|pfv|ai|visse|viu|oxe|agora|entao))+$/;
const limparPedido = (x) => x.replace(PREFIXO_PEDIDO, "").replace(/^(um|uma|o|a)\s+/, "");
const textoProduto = (p) => " " + [p.nome, ...(p.apelidos || [])].map(x => semPont(norm(x))).join(" ") + " ";
function acharProdutos(cfg, t) {
  t = limparPedido(t);
  if (!t) return [];
  const tl = limparPedido(semPont(t).replace(/\bp (\d{1,3})\b/g, "p$1")).replace(CORTESIA_FIM, "");
  const exato = cfg.produtos.filter(p => norm(p.nome) === t || p.id === t || (p.apelidos || []).some(a => norm(a) === t)
    || (tl && (semPont(norm(p.nome)) === tl || p.id === tl || (p.apelidos || []).some(a => semPont(norm(a)) === tl))));
  if (exato.length) return exato;
  const achados = acharParecidos(cfg, t, tl);
  const nums = (tl || "").match(/\b\d{1,3}\b/g);
  if (nums && achados.length !== 1) { // BUG-50: só desempata (ou acha) se sobrar exatamente um produto com aquele número
    const base = achados.length ? achados : cfg.produtos;
    const comNum = base.filter(p => nums.every(n => new RegExp(` p?${n} `).test(textoProduto(p))));
    if (comNum.length === 1) return comNum;
  }
  return achados;
}
function acharParecidos(cfg, t, tl) {
  if (t.length < 3 || /^\d+$/.test(t)) return []; // BUG-12: número solto não escolhe produto por coincidência
  if (tl && tl !== t && cfg.produtos.some(p => norm(p.nome).includes(tl))) t = tl; // "barba!" = "barba"
  const porNome = cfg.produtos.filter(p => norm(p.nome).includes(t) || (p.apelidos || []).some(a => norm(a).includes(t)));
  if (porNome.length) return porNome;
  // "quero um botijão de gás": a frase contém um apelido inteiro
  const porApelido = cfg.produtos.filter(p => (p.apelidos || []).some(a => norm(a).length >= 3 && new RegExp(`\\b${escRe(norm(a))}\\b`).test(t)));
  if (porApelido.length) return porApelido;
  return porPalavra(cfg, t);
}
// BUG-31/32: último recurso, palavra a palavra. Plural e "z" final normalizados dos dois lados ("botijões" = "botijão",
// "gaz" = "gás") e erro de uma letra só em palavra de 4+ letras ("agoa" = "água"). Sem dependência: distância de edição ≤ 1.
const PALAVRA_VAZIA = new Set(["de", "da", "do", "das", "dos", "com", "sem", "para", "pra", "por", "uma", "um", "uns", "umas", "e", "ou",
  "o", "a", "os", "as", "quero", "queria", "mais", "me", "ve", "manda", "mande", "preciso", "favor", "kg", "litro", "litros", "unidade", "unidades"]);
export function raiz(w) {
  w = w.replace(/z$/, "s");
  if (w.length >= 4) w = w.replace(/(oes|aes|aos)$/, "ao").replace(/ns$/, "m").replace(/s$/, "");
  return w;
}
const palavras = (x) => semPont(norm(x)).split(" ").filter(w => /\p{L}/u.test(w) && w.length >= 3 && !PALAVRA_VAZIA.has(w)).map(raiz);
function dist1(a, b) { // distância de edição ≤ 1 (troca, falta ou sobra de uma letra)
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++dif > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return dif + (a.length - i) + (b.length - j) <= 1;
}
const parecida = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && dist1(a, b));
function porPalavra(cfg, t) {
  const qs = palavras(t);
  if (!qs.length) return [];
  return cfg.produtos.filter(p => {
    const voc = [p.nome, ...(p.apelidos || [])].flatMap(palavras);
    return qs.some(q => voc.some(v => parecida(q, v)));
  });
}
// BUG-48: quantidade dita junto do produto ("dois galão", "3 botijões", "quero 4 botijões"). Vale só com número (ou "dois"
// a "vinte"; "um/uma" é artigo e continua perguntando) no começo e o resto achando exatamente um produto.
function qtdNaFrase(cfg, t) {
  const ws = limparPedido(semPont(t)).split(" ");
  if (ws.length < 2) return null;
  const n = /^\d{1,3}$/.test(ws[0]) ? Number(ws[0]) : ["um", "uma"].includes(ws[0]) ? NaN : porExtenso(ws[0]);
  if (!(n >= 1 && n <= lim(cfg)["quantidade.max"])) return null;
  const achados = acharProdutos(cfg, ws.slice(1).join(" "));
  return achados.length === 1 ? { id: achados[0].id, qtd: n } : null;
}
// BUG-45: escolha genérica por frase ou parte da opção ("vou retirar" = Retirada, "construção" = Construção (básico),
// "quero tintas" = Tintas): palavra parecida (plural, uma letra, mesma raiz de 5+ letras) com exatamente uma opção.
// Frase com "não" nunca escolhe ("não quero entrega").
const mesmaRaiz = (a, b) => { if (a.length < 5 || b.length < 5) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; return i >= 5 && i >= Math.min(a.length, b.length) - 2; };
function opcaoPorFrase(opcoes, tp) {
  if (!tp || tp.length > MAX_FRASE_CURTA || /\b(nao|n|nem)\b/.test(tp)) return -1;
  const qs = palavras(tp);
  if (!qs.length) return -1;
  const hits = opcoes.map((o, i) => [i, palavras(o)]).filter(([, ws]) => ws.some(w => qs.some(q => parecida(q, w) || mesmaRaiz(q, w))));
  return hits.length === 1 ? hits[0][0] : -1;
}
const escolherEntre = (cfg, lista, t) => ({
  tipo: "lista", botao: "Ver opções", texto: T(cfg, "produtoAmbiguo", { texto: t }),
  secoes: [{ titulo: "Opções", itens: lista.slice(0, MAX_PRODUTOS_LISTA).map(p => ({ id: "prod:" + p.id, titulo: p.nome.slice(0, 24), desc: brl(p.preco) })) },
    { titulo: "Atendimento", itens: [{ id: "atend", titulo: "Falar com atendente", desc: "Uma pessoa responde você" }] }],
});
// "Corrigir": um item por parte do pedido que o MD ativou (produtos, endereço, pagamento, nome e cada pergunta genérica)
function opcoesCorrigir(cfg) {
  const o = [];
  if (ativa(cfg, "produto")) o.push({ id: "cor:itens", titulo: "Produtos", desc: "Escolher os produtos de novo" });
  if (ativa(cfg, "endereco")) o.push({ id: "cor:endereco", titulo: "Endereço", desc: ativa(cfg, "referencia") ? "Endereço e referência" : "Endereço de entrega" });
  if (ativa(cfg, "pagamento")) o.push({ id: "cor:pagamento", titulo: "Pagamento", desc: ativa(cfg, "troco") ? "Forma de pagamento e troco" : "Forma de pagamento" });
  if (ativa(cfg, "nome")) o.push({ id: "cor:nome", titulo: "Nome", desc: "Quem vai receber" });
  for (const g of genericas(cfg)) o.push({ id: "cor:" + g.sessao, titulo: g.rotulo.slice(0, 24), desc: "Responder de novo" });
  return o.slice(0, 10);
}
const perguntaCorrigir = (cfg) => ({ tipo: "lista", botao: "Corrigir", texto: T(cfg, "corrigirPergunta"), secoes: [{ titulo: "Corrigir", itens: opcoesCorrigir(cfg) }] });
// OBS-07: quantidade por extenso, de "um/uma" a "vinte" ("dois", "três", "quero duas"). Fora disso: NaN (pede o número).
const EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20 };
export function porExtenso(tp) {
  const ws = String(tp || "").replace(/^(eu )?(quero|queria|manda|mande|pode ser|sao|e) /, "").split(" ").filter(w => !["unidade", "unidades", "so"].includes(w));
  return ws.length === 1 && Object.hasOwn(EXTENSO, ws[0]) ? EXTENSO[ws[0]] : NaN;
}
// BUG-30: forma de pagamento dentro de frase ("no pix", "vou pagar no cartão", "em dinheiro"): a 1ª palavra do nome (ou o id)
// aparece como palavra na frase curta; vale só se uma forma só for citada ("pix ou dinheiro" pergunta de novo).
function pagEmFrase(cfg, tp) {
  if (!tp || tp.length > MAX_FRASE_CURTA) return undefined;
  const ws = new Set(tp.split(" "));
  const achadas = cfg.pagamentos.filter(p => [p.id, semPont(norm(p.nome)).split(" ")[0]].some(x => x && x.length >= 3 && ws.has(x)));
  return achadas.length === 1 ? achadas[0].id : undefined;
}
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
// Partes do pedido para o "Corrigir": cada etapa pertence a um bloco; genéricas são o próprio bloco
const BLOCO = { produto: "itens", qtd: "itens", mais: "itens", endereco: "endereco", referencia: "endereco", pagamento: "pagamento", troco: "pagamento", nome: "nome" };
const bloco = (etapa) => BLOCO[etapa] || etapa;
const inicioDoBloco = (b) => (b === "itens" ? "produto" : b);

/**
 * BUG-01/BUG-02: validação central. Antes de mostrar o resumo e antes de criar o pedido.
 * Confere os "## Dados obrigatórios" do MD, na ordem da Triagem.
 * Devolve null (tudo certo) ou {etapa, motivo}: a primeira parte que falta ou não vale mais.
 */
export function pendencia(s, cfg) {
  const v = lim(cfg);
  for (const d of botDe(cfg).dados) {
    if (d.dado === "produtos") {
      if (!s?.itens?.length || s.itens.some(i => !prod(cfg, i.id) || !(i.qtd >= 1 && i.qtd <= v["quantidade.max"]))) return { etapa: "produto", motivo: d.motivo };
    } else if (d.dado === "endereco") {
      const temLocal = !!(s.local && s.local.lat != null && s.local.lng != null);
      if (!temLocal && String(s.endereco || "").trim().length < v["endereco.min"]) return { etapa: "endereco", motivo: d.motivo };
    } else if (d.dado === "pagamento") {
      if (!cfg.pagamentos.some(p => p.id === s.pagamento)) return { etapa: "pagamento", motivo: d.motivo };
      if (usaTroco(cfg, s.pagamento)) {
        if (s.troco === undefined || s.troco === null) return { etapa: "troco", motivo: T(cfg, "faltaTroco") };
        if (s.troco !== "" && !(Number(s.troco) > total(s, cfg))) return { etapa: "troco", motivo: T(cfg, "trocoNaoServe", { total: brl(total(s, cfg)), troco: textoTroco(s.troco) }) };
      }
    } else if (d.dado === "nome") {
      const nome = String(s.nomeCliente || "").trim();
      if (nome.length < v["nome.min"] || nome.length > v["nome.max"]) return { etapa: "nome", motivo: d.motivo };
    } else if (String(s?.respostas?.[d.dado] ?? "").trim() === "") return { etapa: d.etapa, motivo: d.motivo };
  }
  return null;
}

// Itens que a IA (lib/ia.js) extraiu, conferidos contra o catálogo do cliente. Vazio = a IA não ajudou.
function itensDaIA(cfg, e) {
  const max = lim(cfg)["quantidade.max"];
  return (e.ia?.itens || []).filter(i => prod(cfg, i.id) && Number.isInteger(i.qtd) && i.qtd >= 1 && i.qtd <= max).map(i => ({ id: i.id, qtd: i.qtd }));
}
const juntarItens = (itens, novos) => [...itens.filter(i => !novos.some(n => n.id === i.id)), ...novos];

/**
 * A mensagem pode ir para a IA? Só texto livre na escolha de produto que o roteiro sozinho não resolve
 * (nenhum ou mais de um produto achado), sem comando, sem cumprimento curto. Quem liga a IA é o webhook (lib/ia.js).
 */
export function precisaIA(s, e, cfg) {
  const b = botPorId(cfg.bot);
  if (!b?.temPedido || e.escolha || e.local || !e.texto) return false;
  const t = norm(e.texto), tp = semPont(t);
  if (!/\p{L}/u.test(tp) || tp.length < 3 || tp.length > 300) return false;
  const etapa = !s || ["fim", "inicio"].includes(s.etapa) ? b.sequencia[0] : s.etapa;
  if (etapa !== "produto") return false;
  if (SAUDACAO.test(tp) && tp.split(" ").length <= 3) return false;
  if (querApagar(tp) || pedeHumano(cfg, t, tp) || RE_MENU.test(tp) || RE_HORARIO.test(tp) || RE_AJUDA.test(tp) || querStatus(tp) || querCancelar(tp) || RE_VOLTAR.test(tp)) return false;
  return acharProdutos(cfg, t).length !== 1;
}

/**
 * @param s sessão atual (ou null)
 * @param e entrada {de, nome, tipo, texto, escolha, local, novoContato?, expirou?, agora?, ia?}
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
  const v = lim(cfg);
  const expirou = !s && e.expirou ? [txt(T(cfg, "expirou"))] : [];
  const humano = (ns) => out({ ...ns, etapa: "humano" }, [txt(T(cfg, "atendente"))], { avisarAtendente: true });
  // começo de conversa (saudação + 1ª pergunta). Fechado: avisa quando abre; sem pedido agendado, não abre sessão
  // (e a sessão antiga, se houver, é apagada: `fechado` = webhook apaga, BUG-17).
  const comeco = (antes = []) => {
    const h = situacao(cfg, agora);
    if (!h.aberto && !aceitaAgendado(cfg)) return { sessao: null, respostas: [...expirou, ...antes, txt(T(cfg, "fechadoSemPedido", varsHorario(h)))], fechado: true };
    const aviso = h.aberto ? "" : T(cfg, "fechadoAgendado", varsHorario(h));
    const ns = { ...novaSessao(), etapa: primeiraEtapa(cfg) };
    const daIA = ns.etapa === "produto" ? itensDaIA(cfg, e) : [];
    if (daIA.length) { // IA: "quero 2 botijões" já na 1ª mensagem: anota e segue o roteiro (que confirma tudo)
      const r = avancar({ ...ns, itens: daIA }, ativa(cfg, "qtd") ? "qtd" : "produto");
      r.respostas = r.respostas.map((m, i) => i ? m : { ...m, texto: `${T(cfg, "saudacao")}\n${aviso ? aviso + "\n\n" : ""}${m.texto}` });
      r.respostas = [...expirou, ...antes, ...r.respostas];
      return r;
    }
    return out(ns, [...expirou, ...antes, primeiraPergunta(cfg, e, true, aviso)]);
  };
  // chegou ao resumo (no fluxo normal ou depois de corrigir um item). BUG-01: só com tudo válido; senão vai à parte que falta.
  const irConfirmar = (ns) => {
    const f = pendencia(ns, cfg);
    if (f) {
      const fs = { ...ns, etapa: f.etapa, corrigindo: bloco(f.etapa), atual: null, ...(f.etapa === "troco" ? { troco: undefined } : {}) };
      return out(fs, [txt(f.motivo), perguntaDaEtapa(fs, e, cfg)]);
    }
    const { itensAntes, ...limpa } = ns;
    const ok = { ...limpa, etapa: "confirmar", corrigindo: false, chave: crypto.randomUUID() };
    return out(ok, [perguntaConfirmar(ok, cfg)]);
  };
  // próxima etapa ativa do roteiro (troco só se a forma de pagamento pede). Corrigindo: ao sair do bloco, volta ao resumo.
  function avancar(ns, de) {
    const seq = botDe(cfg).sequencia;
    let i = seq.indexOf(de) + 1;
    while (seq[i] === "troco" && !usaTroco(cfg, ns.pagamento)) i++;
    const n = seq[i] || "confirmar";
    if (n === "confirmar" || (ns.corrigindo && bloco(n) !== ns.corrigindo)) return irConfirmar(ns);
    const fs = { ...ns, ...(n === "troco" ? { troco: undefined } : {}), etapa: n };
    return out(fs, [perguntaDaEtapa(fs, e, cfg)]);
  }

  // Mensagem sem conteúdo útil: áudio, imagem, vídeo, documento, figurinha, contato, reação, emoji solto,
  // tipo não suportado. Localização só vale na etapa de endereço.
  const temConteudo = !!esc || /[\p{L}\p{N}]/u.test(e.texto || "") || (!!e.local && s?.etapa === "endereco");
  if (!temConteudo) {
    if (s?.etapa === "humano") return { sessao: s, respostas: [] };       // silêncio com o atendente
    const pergunta = s && perguntaDaEtapa(s, e, cfg);
    if (pergunta) return { sessao: s, respostas: [txt(T(cfg, "naoEntendi")), pergunta] }; // sessão não muda
    if (e.tipo === "reaction") return { sessao: s, respostas: [] };       // 👍 depois do pedido: ignora
    return comeco([txt(T(cfg, "naoEntendi"))]);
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
  const livre = !!s && (["endereco", "referencia", "nome"].includes(s.etapa) || (etapaGen(cfg, s.etapa) && etapaGen(cfg, s.etapa).tipo !== "escolha"));
  if (esc === "atend" || pedeHumano(cfg, t, tp, livre) || e.ia?.intencao === "atendente") return humano(s || novaSessao());
  if (RE_MENU.test(tp)) return comeco(); // BUG-42: "menu!" = "menu"
  // BUG-13: horário, ajuda e "cadê meu pedido" respondem e repetem a pergunta da etapa (a sessão não muda)
  if (s?.etapa !== "humano" && !esc && (RE_HORARIO.test(tp) || RE_AJUDA.test(tp) || querStatus(tp))) {
    const p = s && perguntaDaEtapa(s, e, cfg);
    if (querStatus(tp)) return { sessao: s, respostas: p ? [p] : [], consultarStatus: true };
    const info = txt(RE_HORARIO.test(tp) ? textoHorario(cfg, agora) : T(cfg, "ajuda"));
    return p ? { sessao: s, respostas: [info, p] } : { ...comeco([info]) };
  }
  // BUG-42/39: cancelar e voltar comparados sem pontuação nem emoji ("Cancelar!", "cancelar 😡", "voltar.")
  // BUG-46: frases comuns ("preciso cancelar", "desisti", "não quero mais") também; no "mais algum item?", "não quero mais"
  // continua sendo "só isso" (MAIS_NAO).
  const cancelar = esc === "cancelar" || (querCancelar(tp) && !(s?.etapa === "mais" && maisNao(t, tp)));
  // BUG-51: com atendente chamado/assumido, "cancelar" não tira o cliente do atendimento nem diz "cancelado" sem cancelar.
  // `cancelarPedido` + `manterAtendimento`: o webhook aplica o cancelamento pós-pedido (pedido novo/saiu das últimas 24 h,
  // equipe avisada) e a sessão continua "humano"; sem pedido, fica a resposta neutra daqui (a mensagem está na conversa,
  // que a equipe vê no painel).
  if (cancelar && s?.etapa === "humano") return { ...out(s, [txt(T(cfg, "cancelarComAtendente"))]), cancelarPedido: true, manterAtendimento: true };
  // BUG-40: "cancelar" sem pedido em montagem (depois de confirmar, sessão vencida ou menu vazio) é sobre o pedido já
  // gravado: `cancelarPedido` = o webhook procura o último pedido do contato (novo: cancela e avisa a equipe; saiu: não
  // cancela, avisa a equipe e diz ao cliente que ela vai falar com ele). Sem pedido que dê para cancelar, vale a resposta daqui.
  if (cancelar && semAndamento(s, cfg)) {
    const base = !s ? comeco()
      : ["fim", "inicio"].includes(s.etapa) ? out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "nadaCancelar"))])
        : out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "cancelado"))], { encerrar: true });
    return { ...base, cancelarPedido: true };
  }
  if (!s) return comeco();
  if (cancelar) return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "cancelado"))], { encerrar: true });
  if (RE_VOLTAR.test(tp) && s.etapa !== "humano") {
    if (s.etapa === "corrigir") return irConfirmar(s); // volta ao resumo (validado)
    const vv = voltar(s, e, cfg); if (vv) return out(vv.sessao, [vv.pergunta]);
    // BUG-27: já na 1ª pergunta (não há etapa anterior): repete a pergunta/menu, "voltar" nunca vira resposta
    const p = perguntaDaEtapa(s, e, cfg); if (p) return out(s, [p]);
  }

  switch (s.etapa) {
    case "humano": return out(s, []); // o bot fica em silêncio; a equipe responde pelo celular
    case "fim": case "inicio": return comeco();

    case "produto": {
      const daIA = itensDaIA(cfg, e);
      if (daIA.length) return avancar({ ...s, itens: juntarItens(s.itens, daIA), atual: null }, ativa(cfg, "qtd") ? "qtd" : "produto");
      let id = esc.startsWith("prod:") ? esc.slice(5) : "";
      if (!id) {
        if (/^\d+$/.test(tp)) return out(s, [menuProdutos(cfg, false, T(cfg, "numeroNoProduto"))]); // BUG-12
        const q = ativa(cfg, "qtd") ? qtdNaFrase(cfg, t) : null;
        if (q) return avancar({ ...s, itens: juntarItens(s.itens, [q]), atual: null }, "qtd"); // BUG-48
        const achados = acharProdutos(cfg, t);
        if (achados.length > 1) return out(s, [escolherEntre(cfg, achados, String(e.texto || "").trim().slice(0, 40))]);
        id = achados[0]?.id;
        if (!id && !SAUDACAO.test(tp)) return out(s, [menuProdutos(cfg, false, T(cfg, "produtoNaoAchado", { texto: String(e.texto || "").trim().slice(0, 40) }))]);
      }
      if (!prod(cfg, id)) return out(s, [menu(false)]);
      // sem a etapa "quantidade" no MD: 1 unidade
      if (!ativa(cfg, "qtd")) return avancar({ ...s, itens: juntarItens(s.itens, [{ id, qtd: 1 }]), atual: null }, "produto");
      return out({ ...s, etapa: "qtd", atual: id }, [perguntaQtd(cfg, prod(cfg, id))]);
    }
    case "qtd": {
      if (esc.startsWith("prod:") && prod(cfg, esc.slice(5))) return out({ ...s, atual: esc.slice(5) }, [perguntaQtd(cfg, prod(cfg, esc.slice(5)))]); // BUG-19: trocou de produto
      if (!prod(cfg, s.atual)) return out({ ...s, etapa: "produto" }, [menu(false)]);
      // BUG-34/35: "2,5", "1.5", "-1" não viram 2, 1 e 1: pede de novo explicando (número inteiro, sem sinal)
      if (!esc && (/^-\s*\d/.test(t) || /\d\s*[.,]\s*\d/.test(t))) return out(s, [txt(T(cfg, "qtdInteira", { max: v["quantidade.max"] })), perguntaQtd(cfg, prod(cfg, s.atual))]);
      const n = esc.startsWith("q:") ? Number(esc.slice(2)) : /^\d+$/.test(tp) ? parseInt(tp, 10) : /^\d/.test(t) ? parseInt(t, 10) : porExtenso(tp);
      if (!(n >= 1 && n <= v["quantidade.max"])) return out(s, [txt(T(cfg, "qtdInvalida", { max: v["quantidade.max"] })), perguntaQtd(cfg, prod(cfg, s.atual))]);
      return avancar({ ...s, itens: juntarItens(s.itens, [{ id: s.atual, qtd: n }]), atual: null }, "qtd");
    }
    case "mais":
      if (esc.startsWith("prod:") && prod(cfg, esc.slice(5))) return out({ ...s, etapa: "qtd", atual: esc.slice(5) }, [perguntaQtd(cfg, prod(cfg, esc.slice(5)))]); // BUG-19
      if (esc === "mais:sim" || MAIS_SIM.has(t) || MAIS_SIM.has(tp)) return out({ ...s, etapa: "produto" }, [menu(false)]);
      if (esc === "mais:nao" || maisNao(t, tp)) return avancar(s, "mais");
      return out(s, [perguntaMais(s, cfg)]);
    case "endereco": {
      // BUG-41: localização sem coordenadas não é endereço: pede o endereço escrito
      if (e.local && (e.local.lat == null || e.local.lng == null || !Number.isFinite(Number(e.local.lat)) || !Number.isFinite(Number(e.local.lng)))) return out(s, [txt(T(cfg, "enderecoIncompleto"))]);
      if (e.local) return avancar({ ...s, local: { lat: e.local.lat, lng: e.local.lng }, endereco: String(e.local.endereco || "").slice(0, v["endereco.max"]) }, "endereco");
      const end = String(e.texto || "").trim();
      if (end.length > v["endereco.max"]) return out(s, [txt(T(cfg, "longoDemais", { oque: "O endereço", max: v["endereco.max"] }) + " " + T(cfg, "enderecoLongo"))]);
      // BUG-13: só número, uma palavra ou cumprimento não vira endereço
      if (t.length < v["endereco.min"] || !/\p{L}/u.test(tp) || tp.split(" ").length < 2 || SAUDACAO.test(tp)) return out(s, [txt(T(cfg, "enderecoIncompleto"))]);
      return avancar({ ...s, local: null, endereco: end }, "endereco");
    }
    case "referencia": {
      const pular = esc === "ref:pular" || SEM_REF.has(t);
      const ref = pular ? "" : String(e.texto || "").trim();
      if (!pular && !ref) return out(s, [perguntaRef(cfg)]); // entrada vazia não pula sozinha
      if (ref.length > v["referencia.max"]) return out(s, [txt(T(cfg, "longoDemais", { oque: "A referência", max: v["referencia.max"] })), perguntaRef(cfg)]);
      return avancar({ ...s, referencia: ref }, "referencia");
    }
    case "pagamento": {
      const id = esc.startsWith("pag:") ? esc.slice(4) : (t ? cfg.pagamentos.find(p => norm(p.nome).startsWith(t) || p.id === t)?.id || pagEmFrase(cfg, tp) : undefined);
      if (!cfg.pagamentos.some(p => p.id === id)) return out(s, [perguntaPag(s, cfg)]);
      return avancar({ ...s, pagamento: id, troco: usaTroco(cfg, id) ? undefined : "" }, "pagamento");
    }
    case "troco": {
      if (esc === "troco:nao" || SEM_TROCO.has(t)) return avancar({ ...s, troco: "" }, "troco");
      if (SIM.has(t)) return out(s, [txt(T(cfg, "trocoQuanto"))]);
      if (String(e.texto || "").trim().length > v["troco.max"]) return out(s, [txt(T(cfg, "trocoSoValor")), perguntaTroco(cfg)]);
      // BUG-36/37: "-50" e "300 ou 500" não viram troco: pede um valor só
      if (/(^|\s)-\d|^-\s*\d/.test(t)) return out(s, [txt(T(cfg, "trocoSoValor")), perguntaTroco(cfg)]);
      if ((t.replace(/r\$|reais|real/g, " ").match(/\d[\d.,]*/g) || []).length > 1) return out(s, [txt(T(cfg, "trocoUmValor")), perguntaTroco(cfg)]);
      const val = valorTroco(t);
      if (!(val > 0)) return out(s, [perguntaTroco(cfg)]);          // texto sem valor não vira troco
      const tot = total(s, cfg);
      if (val === tot) return out(s, [txt(T(cfg, "trocoExato", { valor: brl(val) })), perguntaTroco(cfg)]);
      if (val < tot) return out(s, [txt(T(cfg, "trocoMenor", { total: brl(tot) })), perguntaTroco(cfg)]);
      return avancar({ ...s, troco: val }, "troco");
    }
    case "nome": {
      let nome = String(e.texto || "").trim();
      if (esc === "nome:ok" || (SIM.has(t) && e.nome) || t === "pode usar") nome = String(e.nome || "").trim().slice(0, v["nome.max"]);
      else if (NAO.has(t)) return out(s, [txt(T(cfg, "nomeOutro"))]);
      else if (NAO_E_NOME.has(t) || NAO_E_NOME.has(tp) || SAUDACAO.test(tp) || !/\p{L}/u.test(tp)) nome = "";
      if (nome.length > v["nome.max"]) return out(s, [txt(T(cfg, "longoDemais", { oque: "O nome", max: v["nome.max"] })), perguntaNome(cfg, e.nome)]);
      if (!nome || nome.length < v["nome.min"]) return out(s, [perguntaNome(cfg, e.nome)]);
      return avancar({ ...s, nomeCliente: nome }, "nome"); // chave nova no resumo: o mesmo resumo confirmado 2 vezes gera 1 pedido
    }
    case "confirmar":
      if (esc === "corrigir" || tp === "corrigir" || NAO.has(t) || NAO.has(tp)) return out({ ...s, etapa: "corrigir" }, [perguntaCorrigir(cfg)]);
      if (esc === "ok" || confirma(tp)) {
        if (pendencia(s, cfg)) return irConfirmar(s); // BUG-01: nunca cria pedido incompleto
        const h = situacao(cfg, agora);
        if (!h.aberto && !aceitaAgendado(cfg)) return out({ ...novaSessao(), etapa: "fim" }, [txt(T(cfg, "fechouNoMeio", varsHorario(h)))]);
        const pedido = montarPedido(s, e, cfg);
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
      const validas = opcoesCorrigir(cfg).map(x => x.id.slice(4));
      const porTexto = /^(produtos?|itens?|quantidade)$/.test(t) ? "itens" : /^endereco|^referencia/.test(t) ? "endereco"
        : /^(pagamento|forma de pagamento|troco)$/.test(t) ? "pagamento" : /^nome$/.test(t) ? "nome"
        : genericas(cfg).find(g => norm(g.rotulo) === t || g.id === t)?.sessao || "";
      const o = esc.startsWith("cor:") ? esc.slice(4) : porTexto;
      if (!validas.includes(o)) return out(s, [perguntaCorrigir(cfg)]);
      // BUG-01: nada é apagado ao escolher o que corrigir; o valor antigo só muda quando vier o novo
      if (o === "itens") return out({ ...s, corrigindo: "itens", itensAntes: s.itens, itens: [], atual: null, etapa: "produto" }, [txt(T(cfg, "corrigirItens")), menu(false)]);
      const ns = { ...s, corrigindo: o, etapa: inicioDoBloco(o) };
      return out(ns, [perguntaDaEtapa(ns, e, cfg)]);
    }
    default: {
      const g = etapaGen(cfg, s.etapa);
      return g ? responderGenerica(s, g) : comeco();
    }
  }

  // Etapas genéricas do MD. Escolha: botão/lista, o texto da opção ou o número dela. Pergunta: texto livre com min/max/formato.
  function responderGenerica(s, g) {
    const erroGen = (x) => (x.erro ? preencher(x.erro, { loja: cfg.nome }) : "");
    let valor;
    if (g.tipo === "escolha") {
      const m = esc.match(/^esc:([a-z0-9_]+):(\d+)$/);
      let i = m && m[1] === g.id ? Number(m[2]) : /^\d+$/.test(tp) ? Number(tp) - 1 : g.opcoes.findIndex(o => norm(o) === t || semPont(norm(o)) === tp);
      if (i < 0 && !esc) i = opcaoPorFrase(g.opcoes, tp); // BUG-45
      valor = g.opcoes[i];
      if (valor == null) return out(s, [txt(erroGen(g) || T(cfg, "escolhaInvalida")), perguntaGen(cfg, g)]);
    } else {
      valor = String(e.texto || "").trim();
      if (valor.length > g.max) return out(s, [txt(erroGen(g) || T(cfg, "longoDemais", { oque: "O texto", max: g.max })), perguntaGen(cfg, g)]);
      if (valor.length < g.min) return out(s, [txt(erroGen(g) || T(cfg, "respostaCurta", { min: g.min })), perguntaGen(cfg, g)]);
      if (g.formato === "numero" && !/^\d+([.,]\d+)?$/.test(valor)) return out(s, [txt(erroGen(g) || T(cfg, "respostaNumero")), perguntaGen(cfg, g)]);
    }
    const ns = { ...s, respostas: { ...(s.respostas || {}), [g.id]: valor } };
    // gatilho de repasse por opção escolhida ("## Repasse para humano" > escolhas)
    if (g.tipo === "escolha" && botDe(cfg).repasse.escolhas.some(x => x.etapa === g.sessao && x.opcao === norm(valor))) return humano(ns);
    return avancar(ns, g.sessao);
  }
}

// Pedido (ou solicitação) gravado: nome e preço de cada item e a taxa da época (BUG-08); só os campos das etapas ativas.
function montarPedido(s, e, cfg) {
  const itens = (s.itens || []).map(i => ({ id: i.id, qtd: i.qtd, nome: prod(cfg, i.id).nome, preco: Number(prod(cfg, i.id).preco) }));
  const pedido = { telefone: e.de, nomeCliente: ativa(cfg, "nome") ? s.nomeCliente : String(e.nome || "").trim().slice(0, 60) || "Cliente", itens, subtotal: subtotal(s, cfg), taxa: taxaDe(s, cfg), total: total(s, cfg) };
  if (ativa(cfg, "endereco")) Object.assign(pedido, { endereco: s.endereco, referencia: s.referencia, local: s.local || null, mapa: mapa(s.local) });
  if (ativa(cfg, "pagamento")) Object.assign(pedido, { pagamento: s.pagamento, troco: s.troco || "" });
  const gen = genericas(cfg);
  if (gen.length) pedido.respostas = gen.map(g => ({ id: g.id, rotulo: g.rotulo, valor: String(s.respostas?.[g.id] ?? "") }));
  if (!botDe(cfg).temPedido) pedido.tipo = "solicitacao";
  return pedido;
}

// "voltar": a etapa anterior do roteiro, com a pergunta dela
function voltar(s, e, cfg) {
  const ir = (etapa, pergunta, extra = {}) => ({ sessao: { ...s, ...extra, etapa }, pergunta });
  // BUG-01: "voltar" na primeira pergunta de uma correção volta à lista do Corrigir, com os valores antigos
  if (s.corrigindo && inicioDoBloco(s.corrigindo) === s.etapa && !(s.corrigindo === "itens" && s.itens.length)) {
    const itens = s.corrigindo === "itens" && s.itensAntes ? s.itensAntes : s.itens;
    const { itensAntes, ...resto } = s;
    return { sessao: { ...resto, itens, corrigindo: false, atual: null, etapa: "corrigir" }, pergunta: perguntaCorrigir(cfg) };
  }
  const ultimo = s.itens.at(-1);
  switch (s.etapa) {
    case "produto": if (s.itens.length && ativa(cfg, "mais")) return ir("mais", perguntaMais(s, cfg)); if (s.itens.length) return null; break;
    case "qtd": return ir("produto", menuProdutos(cfg, false), { atual: null });
    // BUG-20: voltar do "mais algum" tira o último item (ele é perguntado de novo); trocar de produto não o mantém
    case "mais": return ultimo && prod(cfg, ultimo.id) && ativa(cfg, "qtd") ? ir("qtd", perguntaQtd(cfg, prod(cfg, ultimo.id)), { atual: ultimo.id, itens: s.itens.slice(0, -1) }) : ir("produto", menuProdutos(cfg, false), ativa(cfg, "qtd") ? {} : { itens: s.itens.slice(0, -1) });
  }
  // demais etapas: a anterior ativa da Triagem (troco só se a forma de pagamento pede)
  const seq = botDe(cfg).sequencia;
  let i = seq.indexOf(s.etapa) - 1;
  while (seq[i] === "troco" && !usaTroco(cfg, s.pagamento)) i--;
  const p = seq[i];
  if (!p) return null;
  if (p === "qtd") return ultimo && prod(cfg, ultimo.id) ? ir("qtd", perguntaQtd(cfg, prod(cfg, ultimo.id)), { atual: ultimo.id, itens: s.itens.slice(0, -1) }) : ir("produto", menuProdutos(cfg, false));
  if (p === "produto") return ir("produto", menuProdutos(cfg, false), { itens: [], atual: null });
  return ir(p, perguntaDaEtapa({ ...s, etapa: p }, e, cfg));
}

export function confirmacaoCliente(p, cfg, pixChave = "") {
  return txt([p.agendado ? T(cfg, "confirmacaoAgendado", { n: p.n, agendado: p.agendado }) : T(cfg, "confirmacao", { n: p.n, previsao: cfg.entrega?.previsao || "em breve" }),
    p.pagamento === "pix" ? (pixChave ? `\nChave Pix: *${pixChave}* (${brl(p.total)}). Se preferir, pague na entrega.` : `\nO Pix (${brl(p.total)}) é feito na entrega.`) : "",
    "\n" + T(cfg, "confirmacaoNovo")].join(""));
}
