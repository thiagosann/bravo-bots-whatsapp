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
  enderecoIncompleto: "Preciso do endereço completo: *rua, número e bairro*. Ou mande a localização 📍.",
  enderecoLongo: "Escreva só *rua, número e bairro*.",
  trocoQuanto: "Para quanto é o troco? Escreva o valor (ex.: 200).",
  trocoSoValor: "Escreva só o valor do troco (ex.: 200).",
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

export function preencher(modelo, vars) {
  return String(modelo ?? "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}
