// Textos padrão do motor. Cada cliente pode sobrescrever qualquer um em `textos` da config.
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
};

export function preencher(modelo, vars) {
  return String(modelo ?? "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}
