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
  naoEntendi: "Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.",
};

export function preencher(modelo, vars) {
  return String(modelo ?? "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}
