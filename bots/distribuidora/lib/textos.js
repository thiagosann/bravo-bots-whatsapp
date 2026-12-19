// Textos padrão do motor. Ordem de prioridade: `textos` da config do cliente > "## Mensagens"/"## Triagem" do MD do bot
// (ramos/<id>/instrucoes.md) > este padrão.
// Marcadores: {loja} (nome do cliente) e outros indicados ao lado.
export const TEXTOS_PADRAO = {
  saudacao: "Olá! 👋 Aqui é a {loja}.",
  perguntaProduto: "O que você precisa hoje? Toque em *Ver produtos* e escolha.",
  perguntaEndereco: "📍 Qual o endereço de entrega?\nEscreva *rua, número e bairro*, ou mande a sua *localização* pelo clipe 📎 → Localização.",
  atendente: "Certo! Avisei a nossa equipe. Uma pessoa vai falar com você por aqui assim que possível. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.",
  // BUG-03: a equipe não pôde ser avisada (sem número configurado ou a Meta recusou): nada de prometer
  atendenteSemAviso: "Certo! Seu pedido de atendimento ficou registrado para a nossa equipe, que responde por aqui assim que possível. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.",
  cancelado: "Pedido cancelado. Quando quiser, é só mandar *oi*. 👍",
  // BUG-40: "cancelar" depois do pedido confirmado. {n} = número do pedido.
  // pedidoCancelado: o pedido ainda estava "novo" e foi cancelado de fato (painel em Cancelado, equipe avisada).
  // cancelarSaiu: já tinha saído; o robô não cancela sozinho, a equipe é avisada e fala com o cliente.
  // nadaCancelar: não há pedido recente que ainda dê para cancelar.
  pedidoCancelado: "❌ Pedido *#{n}* cancelado. Quando quiser, é só mandar *oi*. 👍",
  cancelarSaiu: "Seu pedido *#{n}* já saiu para entrega, então não consigo cancelar por aqui. Passei o seu pedido de cancelamento para a nossa equipe, que fala com você por aqui assim que possível. 🙋",
  nadaCancelar: "Não encontrei um pedido em andamento para cancelar. Para fazer um pedido, mande *oi*.",
  // BUG-51: "cancelar" com atendente chamado/assumido e nenhum pedido recente para cancelar: a mensagem fica na conversa
  // (a equipe vê no painel) e o robô não promete nada.
  cancelarComAtendente: "Recebi sua mensagem. A pessoa que está atendendo você vai ver por aqui e responder assim que possível. 🙋",
  // N-34: "cancelar" de novo com o pedido já na rua: a equipe já foi avisada há pouco (sem novo aviso).
  cancelarSaiuDeNovo: "Já passei o seu pedido de cancelamento do *#{n}* para a nossa equipe. Ela fala com você por aqui assim que possível. 🙋",
  // horário: {quando} = hoje/amanhã/dia da semana, {hora} = HH:MM, {sufixo} = " (amanhã)" etc. quando não é hoje
  fechadoAgendado: "⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode pedir agora: o pedido será entregue a partir das {hora}{sufixo}.",
  fechadoSemPedido: "⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Mande uma mensagem a partir desse horário. 🙂",
  fechouNoMeio: "⏰ Fechamos enquanto você montava o pedido, então ele não foi registrado. Abrimos {quando} às {hora}; é só mandar *oi* nesse horário.",
  // LGPD (docs/seguranca.md §4.3). {dias} = retencaoDias; {contato}/{link} vêm de `privacidade` na config
  avisoPrivacidade: "🔒 Para entregar, guardamos seu nome, telefone, endereço e pedido por até {dias} dias, só para atender você. Não vendemos seus dados. Para apagar, escreva *apagar meus dados*{contato}.{link}",
  apagarPergunta: "Quer mesmo apagar seus dados? Isso apaga a conversa em andamento e tira seu nome, telefone e endereço dos pedidos já feitos.",
  apagarFeito: "Pronto: seus dados foram apagados. Conversa apagada e {n} pedido(s) sem nome, telefone e endereço. Se mandar mensagem de novo, começamos do zero.",
  apagarDesistiu: "Certo, nada foi apagado. Para fazer um pedido, mande *oi*.",
  apagarDesistiuContinua: "Certo, nada foi apagado. Vamos continuar de onde paramos. 👇",
  // BUG-06: pedido em andamento ({pedidos} = "#12" ou "#12, #13") só é anonimizado depois de entregue/cancelado
  apagarPendente: "📦 O pedido em andamento {pedidos} ainda precisa do seu nome, telefone e endereço para a entrega. Esses dados serão apagados logo depois que ele for entregue ou cancelado.",
  // avisos ao cliente quando a equipe muda o status no painel. {n} = número do pedido
  statusSaiu: "🛵 Seu pedido *#{n}* saiu para entrega! Logo chega aí.",
  statusEntregue: "✅ Pedido *#{n}* entregue. Obrigado pela preferência! Para pedir de novo, é só mandar *oi*.",
  // BUG-24: rótulos dos botões do painel (até 24 caracteres; também viram o nome do status em "cadê meu pedido")
  painelSaiu: "Saiu para entrega",
  painelEntregue: "Entregue",
  expirou: "⌛ Seu pedido anterior expirou porque ficou um tempo sem resposta. Vamos começar de novo?",
  atendenteDeNovo: "Já avisei a equipe há pouco. 🙋 Logo uma pessoa fala com você. Para voltar ao robô, mande *menu*.",
  // atendimento pelo painel: a equipe devolveu a conversa ao robô
  devolvido: "Nossa equipe encerrou o atendimento por aqui. Se precisar de mais alguma coisa, é só escolher abaixo. 🙂",
  // BUG-12/BUG-13: número ou texto que não é produto no passo do produto
  numeroNoProduto: "Primeiro escolha o produto: toque em *Ver produtos* ou escreva o nome (ex.: gás, água). A quantidade vem depois.",
  produtoNaoAchado: "Não encontrei \"{texto}\" entre os produtos. Escolha um por vez na lista.",
  // N-8: texto livre longo demais. {oque} = "O endereço", {max} = limite
  longoDemais: "{oque} ficou longo demais (máximo {max} caracteres). Pode escrever de forma mais curta?",
  // "cadê meu pedido". {n} número, {status} situação
  statusPedido: "📦 Seu pedido *#{n}*: {status}.",
  semPedido: "Não encontrei um pedido recente seu por aqui. Para fazer um pedido, toque em *Ver produtos*.",
  // N-3: limites por contato
  limiteMensagens: "Recebemos muitas mensagens seguidas deste número. Aguarde um pouco e tente de novo. 🙏",
  limitePedidos: "Você já fez {n} pedidos hoje por aqui. Para mais um pedido, fale com a nossa equipe: escreva *atendente*.",
  naoEntendi: "Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.",
  ajuda: "ℹ️ Você pode escrever a qualquer momento: *menu* (recomeçar), *voltar*, *cancelar*, *atendente*, *horário*, *cadê meu pedido* e *apagar meus dados*.",

  // Textos das etapas (no MD do bot ficam na "## Triagem"; aqui é só o padrão do motor).
  // {produto} nome, {preco} preço; {itens} linhas do pedido; {total}, {entrega} = " (com entrega de R$ X)" ou ""; {nome} nome do perfil
  perguntaQtd: "*{produto}* ({preco} cada).\nQuantos? Toque abaixo ou digite o número.",
  perguntaMais: "Anotado:\n{itens}\n\nQuer mais algum produto?",
  perguntaReferencia: "Tem um ponto de referência? (ex.: casa azul, perto da escola). Escreva ou toque em Pular.",
  perguntaPagamento: "Total: *{total}*{entrega}.\nComo vai pagar?",
  perguntaTroco: "Precisa de troco? Escreva para quanto (ex.: 200) ou toque em Não preciso.",
  perguntaNome: "Para quem é a entrega? Escreva o nome de quem vai receber.",
  perguntaNomePerfil: "Para quem é a entrega? Posso usar o nome *{nome}*? Ou escreva outro nome.",
  tituloResumo: "*Confira o pedido:*",

  // Respostas de validação das etapas. {max} limite; {valor}/{total} em R$; {texto} o que o cliente escreveu
  produtoAmbiguo: "Temos mais de uma opção para *{texto}*. Qual você quer?",
  qtdInvalida: "Me diga a quantidade em número, de 1 a {max}.",
  // BUG-34/35: "2,5", "1.5" ou "-1" na quantidade
  qtdInteira: "A quantidade tem de ser um número inteiro, de 1 a {max} (sem vírgula, ponto ou sinal de menos).",
  enderecoIncompleto: "Preciso do endereço completo: *rua, número e bairro*. Ou mande a localização 📍.",
  enderecoLongo: "Escreva só *rua, número e bairro*.",
  trocoQuanto: "Para quanto é o troco? Escreva o valor (ex.: 200).",
  trocoSoValor: "Escreva só o valor do troco (ex.: 200).",
  // BUG-37: dois valores no troco ("300 ou 500")
  trocoUmValor: "Escreva um valor só para o troco (ex.: 200).",
  trocoExato: "*{valor}* é o valor exato do total, então não precisa de troco. Toque em Não preciso ou escreva um valor maior.",
  trocoMenor: "O total é *{total}*. Para quanto é o troco? Escreva um valor maior que o total, ou toque em Não preciso.",
  faltaTroco: "Falta dizer se precisa de troco.",
  trocoNaoServe: "O total agora é *{total}*, então o troco para {troco} não serve mais.",
  nomeOutro: "Tudo bem. Escreva o nome de quem vai receber.",
  corrigirPergunta: "O que você quer corrigir? O resto do pedido fica como está.",
  corrigirItens: "Certo, escolha os produtos de novo. 👇",
  // etapas genéricas (pergunta/escolha declaradas no MD)
  respostaCurta: "A resposta ficou curta demais (mínimo {min} caracteres). Pode escrever um pouco mais?",
  respostaNumero: "Responda só com um número, por favor.",
  escolhaInvalida: "Escolha uma das opções abaixo.",
  // pedido confirmado. {n} número, {previsao} da config, {agendado} hora de entrega
  confirmacao: "✅ Pedido *#{n}* recebido! Previsão de entrega: {previsao}.",
  confirmacaoAgendado: "✅ Pedido *#{n}* recebido! Estamos fechados agora: ele será entregue a partir das {agendado}.",
  confirmacaoNovo: "Para um novo pedido, é só mandar *oi*.",
  equipeTitulo: "🛵 *NOVO PEDIDO #{n}*",
};

// ---------- tipo de atendimento (BUG-23/BUG-24) ----------
// O MD declara `atendimento:` no cabeçalho. TEXTOS_PADRAO acima é o de "entrega"; os outros tipos trocam só os textos
// abaixo (LGPD, status ao cliente, rótulos do painel, confirmação). Prioridade: config > MD > este padrão do tipo > TEXTOS_PADRAO.
export const ATENDIMENTOS = ["entrega", "retirada", "agendamento", "solicitacao"];
const AVISO_NEUTRO = "🔒 Guardamos seu nome, telefone e os dados do seu atendimento por até {dias} dias, só para atender você. Não vendemos seus dados. Para apagar, escreva *apagar meus dados*{contato}.{link}";
const APAGAR_NEUTRO = {
  apagarPergunta: "Quer mesmo apagar seus dados? Isso apaga a conversa em andamento e tira seu nome e telefone dos atendimentos já registrados.",
  apagarFeito: "Pronto: seus dados foram apagados. Conversa apagada e {n} registro(s) sem nome e telefone. Se mandar mensagem de novo, começamos do zero.",
};
export const PADROES_ATENDIMENTO = {
  entrega: {},
  retirada: {
    avisoPrivacidade: "🔒 Para preparar o seu pedido, guardamos seu nome, telefone e os dados do pedido por até {dias} dias, só para atender você. Não vendemos seus dados. Para apagar, escreva *apagar meus dados*{contato}.{link}",
    apagarPergunta: "Quer mesmo apagar seus dados? Isso apaga a conversa em andamento e tira seu nome e telefone dos pedidos já feitos.",
    apagarFeito: "Pronto: seus dados foram apagados. Conversa apagada e {n} pedido(s) sem nome e telefone. Se mandar mensagem de novo, começamos do zero.",
    apagarPendente: "📦 O pedido em andamento {pedidos} ainda precisa do seu nome e telefone para a retirada. Esses dados serão apagados logo depois que ele for retirado ou cancelado.",
    statusSaiu: "✅ Seu pedido *#{n}* está pronto para retirada!",
    statusEntregue: "✅ Pedido *#{n}* retirado. Obrigado pela preferência! Para pedir de novo, é só mandar *oi*.",
    painelSaiu: "Pronto para retirar", painelEntregue: "Retirado",
    cancelarSaiu: "Seu pedido *#{n}* já está pronto, então não consigo cancelar por aqui. Passei o seu pedido de cancelamento para a nossa equipe, que fala com você por aqui assim que possível. 🙋",
    confirmacao: "✅ Pedido *#{n}* recebido! Avisamos por aqui quando estiver pronto para retirar.",
    confirmacaoAgendado: "✅ Pedido *#{n}* recebido! Estamos fechados agora: ele será preparado a partir das {agendado}.",
    fechadoAgendado: "⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode pedir agora: o pedido será preparado a partir das {hora}{sufixo}.",
  },
  agendamento: {
    avisoPrivacidade: AVISO_NEUTRO, ...APAGAR_NEUTRO,
    apagarPendente: "📋 O agendamento em andamento {pedidos} ainda precisa do seu nome e telefone. Esses dados serão apagados logo depois que ele for concluído ou cancelado.",
    statusSaiu: "✅ Seu agendamento *#{n}* está confirmado.",
    statusEntregue: "✅ Atendimento *#{n}* concluído. Obrigado! Para agendar de novo, é só mandar *oi*.",
    painelSaiu: "Confirmado", painelEntregue: "Concluído",
    confirmacao: "✅ Pedido de agendamento *#{n}* registrado! A equipe confirma por aqui.",
    confirmacaoAgendado: "✅ Pedido de agendamento *#{n}* registrado! Estamos fechados agora: a equipe responde a partir das {agendado}.",
    fechadoAgendado: "⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode deixar o pedido agora: a equipe responde a partir das {hora}{sufixo}.",
    statusPedido: "📋 Seu agendamento *#{n}*: {status}.",
    semPedido: "Não encontrei um agendamento recente seu por aqui. Para começar, mande *oi*.",
    equipeTitulo: "📅 *NOVO PEDIDO DE AGENDAMENTO #{n}*",
    confirmacaoNovo: "Para outro agendamento, é só mandar *oi*.",
    cancelado: "Atendimento cancelado. Quando quiser, é só mandar *oi*. 👍",
    pedidoCancelado: "❌ Agendamento *#{n}* cancelado. Quando quiser, é só mandar *oi*. 👍",
    cancelarSaiu: "Seu agendamento *#{n}* já foi confirmado pela equipe, então não consigo cancelar por aqui. Passei o seu pedido de cancelamento para a nossa equipe, que fala com você por aqui assim que possível. 🙋",
    nadaCancelar: "Não encontrei um agendamento em andamento para cancelar. Para começar, mande *oi*.",
  },
  solicitacao: {
    avisoPrivacidade: AVISO_NEUTRO, ...APAGAR_NEUTRO,
    apagarPendente: "📋 A solicitação em andamento {pedidos} ainda precisa do seu nome e telefone. Esses dados serão apagados logo depois que ela for concluída ou cancelada.",
    statusSaiu: "📋 Sua solicitação *#{n}* está em andamento.",
    statusEntregue: "✅ Solicitação *#{n}* concluída. Obrigado! Para uma nova solicitação, é só mandar *oi*.",
    painelSaiu: "Em andamento", painelEntregue: "Concluída",
    confirmacao: "✅ Solicitação *#{n}* registrada! Nossa equipe responde por aqui assim que possível.",
    confirmacaoAgendado: "✅ Solicitação *#{n}* registrada! Estamos fechados agora: a equipe responde a partir das {agendado}.",
    fechadoAgendado: "⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode deixar a solicitação agora: a equipe responde a partir das {hora}{sufixo}.",
    statusPedido: "📋 Sua solicitação *#{n}*: {status}.",
    semPedido: "Não encontrei uma solicitação recente sua por aqui. Para começar, mande *oi*.",
    equipeTitulo: "📋 *NOVA SOLICITAÇÃO #{n}*",
    confirmacaoNovo: "Para uma nova solicitação, é só mandar *oi*.",
    cancelado: "Atendimento cancelado. Quando quiser, é só mandar *oi*. 👍",
    pedidoCancelado: "❌ Solicitação *#{n}* cancelada. Quando quiser, é só mandar *oi*. 👍",
    cancelarSaiu: "Sua solicitação *#{n}* já está em andamento, então não consigo cancelar por aqui. Passei o seu pedido de cancelamento para a nossa equipe, que fala com você por aqui assim que possível. 🙋",
    nadaCancelar: "Não encontrei uma solicitação em andamento para cancelar. Para começar, mande *oi*.",
  },
};
// Nome do status "novo" em "cadê meu pedido" (os outros vêm dos rótulos do painel)
export const NOME_NOVO = { entrega: "recebido, aguardando saída para entrega", retirada: "recebido, em preparação", agendamento: "recebido, aguardando confirmação da equipe", solicitacao: "recebida, aguardando a equipe" };

// ---------- regras de cada texto (BUG-22, BUG-29, N-18) ----------
// Marcadores aceitos por chave, além de {loja} (vale em todas). Marcador fora desta lista = erro na carga.
export const MARCADORES = {
  fechadoAgendado: ["quando", "hora", "sufixo"], fechadoSemPedido: ["quando", "hora", "sufixo"], fechouNoMeio: ["quando", "hora", "sufixo"],
  avisoPrivacidade: ["dias", "contato", "link"], apagarFeito: ["n"], apagarPendente: ["pedidos"],
  statusSaiu: ["n"], statusEntregue: ["n"], produtoNaoAchado: ["texto"], longoDemais: ["oque", "max"], statusPedido: ["n", "status"],
  limitePedidos: ["n"], perguntaQtd: ["produto", "preco"], perguntaMais: ["itens"], perguntaPagamento: ["total", "entrega"],
  perguntaNomePerfil: ["nome"], produtoAmbiguo: ["texto"], qtdInvalida: ["max"], qtdInteira: ["max"], pedidoCancelado: ["n"], cancelarSaiu: ["n"], cancelarSaiuDeNovo: ["n"], trocoExato: ["valor"], trocoMenor: ["total"],
  trocoNaoServe: ["total", "troco"], respostaCurta: ["min"], confirmacao: ["n", "previsao"], confirmacaoAgendado: ["n", "agendado"], equipeTitulo: ["n"],
};
export const marcadoresDe = (chave) => ["loja", ...(Object.hasOwn(MARCADORES, chave) ? MARCADORES[chave] : [])];
// Limites oficiais da Cloud API: corpo de mensagem interativa (botões/lista) 1024, texto 4096, título de linha da lista 24.
export const LIMITES_WA = { interativo: 1024, texto: 4096, rotulo: 24 };
const INTERATIVOS = new Set(["perguntaProduto", "perguntaQtd", "perguntaMais", "perguntaReferencia", "perguntaPagamento", "perguntaTroco",
  "perguntaNomePerfil", "tituloResumo", "apagarPergunta", "corrigirPergunta", "produtoAmbiguo"]);
export const tipoDe = (chave) => (chave === "painelSaiu" || chave === "painelEntregue" ? "rotulo" : INTERATIVOS.has(chave) ? "interativo" : "texto");
// Tamanho máximo que cada marcador pode ter depois de trocado (os da config são limitados em validarCliente).
// {itens} não tem teto (depende do pedido): conta como 300 e, se a pergunta passar de 1024, o motor resume os itens.
export const TAM_MARCADOR = { loja: 60, dias: 3, contato: 212, link: 311, n: 9, quando: 13, hora: 5, sufixo: 16, texto: 40, max: 4, min: 4, oque: 14,
  total: 16, valor: 16, troco: 16, entrega: 40, pedidos: 60, previsao: 60, agendado: 24, status: 60, produto: 60, preco: 16, nome: 60, itens: 300 };
// Margem do título do resumo (o resto do corpo de 1024 é o próprio resumo, que se encurta sozinho)
export const MAX_TITULO_RESUMO = 200;
export const marcadoresUsados = (texto) => { const out = []; const re = /\{(\w+)\}/g; let m; while ((m = re.exec(String(texto))) !== null) out.push(m[1]); return out; };
/** Maior tamanho possível do texto depois de trocar os marcadores (cada um no tamanho máximo). */
export const tamanhoMaximo = (texto) => { let t = String(texto ?? "").length; for (const m of marcadoresUsados(texto)) t += (Object.hasOwn(TAM_MARCADOR, m) ? TAM_MARCADOR[m] : 0) - m.length - 2; return t; };
const sem = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// N-18: textos de LGPD só podem ser reescritos (no MD ou em `textos` da config) se mantiverem estes marcadores e frases.
export const LGPD_OBRIGATORIO = {
  avisoPrivacidade: { marcadores: ["dias", "contato", "link"], frases: ["apagar meus dados"] },
  apagarPergunta: { marcadores: [], frases: ["apagar"] },
  apagarFeito: { marcadores: ["n"], frases: ["apagad"] },
  apagarPendente: { marcadores: ["pedidos"], frases: ["apagad"] },
  apagarDesistiu: { marcadores: [], frases: ["nada foi apagado"] },
  apagarDesistiuContinua: { marcadores: [], frases: ["nada foi apagado"] },
};

/**
 * Problemas de um texto (lista vazia = ok): marcador desconhecido, regra de LGPD e limite do WhatsApp.
 * `aceitos` troca a lista de marcadores (etapas genéricas); `tipo` força o tipo de mensagem.
 */
export function problemasTexto(chave, texto, { aceitos = marcadoresDe(chave), tipo = tipoDe(chave), limite } = {}) {
  const p = [];
  const usados = marcadoresUsados(texto);
  const ruins = [...new Set(usados.filter(m => !aceitos.includes(m)))];
  if (ruins.length) p.push(`marcador desconhecido ${ruins.map(m => `{${m}}`).join(" ")} em "${chave}" (válidos aqui: ${aceitos.map(m => `{${m}}`).join(" ")})`);
  const regra = Object.hasOwn(LGPD_OBRIGATORIO, chave) ? LGPD_OBRIGATORIO[chave] : null;
  if (regra) {
    const falta = [...regra.marcadores.filter(m => !usados.includes(m)).map(m => `{${m}}`), ...regra.frases.filter(f => !sem(texto).includes(f)).map(f => `"${f}"`)];
    if (falta.length) p.push(`"${chave}" é texto de LGPD: pode ser reescrito, mas tem de manter ${[...regra.marcadores.map(m => `{${m}}`), ...regra.frases.map(f => `"${f}"`)].join(", ")} (falta: ${falta.join(", ")}; docs/instrucoes-bot.md §3.4)`);
  }
  const max = limite ?? LIMITES_WA[tipo];
  const tam = tamanhoMaximo(texto);
  if (tam > max) p.push(`"${chave}" pode chegar a ${tam} caracteres e passa do limite de ${max} do WhatsApp para ${tipo === "interativo" ? "botões/lista" : tipo === "rotulo" ? "rótulo" : "texto"} (marcadores contados no tamanho máximo; docs/instrucoes-bot.md §3.2)`);
  return p;
}

export function preencher(modelo, vars) {
  return String(modelo ?? "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}
