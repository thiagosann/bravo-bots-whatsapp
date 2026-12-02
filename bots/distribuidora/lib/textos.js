// Textos padrão do motor. Cada cliente pode sobrescrever qualquer um em `textos` da config.
// Marcadores: {loja} (nome do cliente) e outros indicados ao lado.
export const TEXTOS_PADRAO = {
  saudacao: "Olá! 👋 Aqui é a {loja}.",
  perguntaProduto: "O que você precisa hoje? Toque em *Ver produtos* e escolha.",
  perguntaEndereco: "📍 Qual o endereço de entrega?\nEscreva *rua, número e bairro*, ou mande a sua *localização* pelo clipe 📎 → Localização.",
  atendente: "Certo! Já chamei uma pessoa da nossa equipe. Ela vai falar com você pelo WhatsApp em instantes. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.",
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
  // avisos ao cliente quando a equipe muda o status no painel. {n} = número do pedido
  statusSaiu: "🛵 Seu pedido *#{n}* saiu para entrega! Logo chega aí.",
  statusEntregue: "✅ Pedido *#{n}* entregue. Obrigado pela preferência! Para pedir de novo, é só mandar *oi*.",
  expirou: "⌛ Seu pedido anterior expirou porque ficou um tempo sem resposta. Vamos começar de novo?",
  atendenteDeNovo: "Já avisei a equipe há pouco. 🙋 Logo uma pessoa fala com você. Para voltar ao robô, mande *menu*.",
  // atendimento pelo painel: a equipe devolveu a conversa ao robô
  devolvido: "Nossa equipe encerrou o atendimento por aqui. Se precisar de mais alguma coisa, é só escolher abaixo. 🙂",
  naoEntendi: "Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.",
};

export function preencher(modelo, vars) {
  return String(modelo ?? "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}
