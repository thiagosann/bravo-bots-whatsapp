// Cliente: distribuidora de gás e água (TESTE). Só dados: nada de token, senha ou telefone aqui.
// Explicação de cada campo: clientes/_modelo/config.js e docs/clientes.md.
export default {
  slug: "distribuidora-teste",
  nome: "Distribuidora (teste)",
  ativo: true,
  status: "teste", // "teste" ou "producao" (produção só com o OK do Thiago)
  bot: "gas-agua", // treinamento: ramos/gas-agua/instrucoes.md
  fuso: "America/Fortaleza",

  // Nomes das variáveis da Vercel (o primeiro nome que existir vale). Os nomes antigos
  // (WHATSAPP_PHONE_ID, DISTRIBUIDORA_WA, PAINEL_SENHA, PIX_CHAVE) continuam valendo para este cliente.
  env: {
    phoneId: ["WA_PHONE_ID__DISTRIBUIDORA_TESTE", "WHATSAPP_PHONE_ID"],
    token: ["WA_TOKEN__DISTRIBUIDORA_TESTE", "WHATSAPP_TOKEN"],
    equipe: ["EQUIPE_WA__DISTRIBUIDORA_TESTE", "DISTRIBUIDORA_WA"],
    pix: ["PIX_CHAVE__DISTRIBUIDORA_TESTE", "PIX_CHAVE"],
    senhaPainel: ["PAINEL_SENHA__DISTRIBUIDORA_TESTE", "PAINEL_SENHA"],
  },

  produtos: [
    // apelidos (BUG-13/OBS-06): sugestão para a distribuidora real conferir
    { id: "gas13", nome: "Gás P13 (13 kg)", preco: 110.0, apelidos: ["botijão", "botijao", "bujão", "bujao", "p13", "gás de cozinha"] },
    { id: "gas45", nome: "Gás P45 (45 kg)", preco: 420.0, apelidos: ["p45"] },
    { id: "agua20", nome: "Água 20 L (galão)", preco: 14.0, apelidos: ["galão", "galao", "garrafão", "garrafao"] },
    { id: "agua10", nome: "Água 10 L", preco: 9.0 },
  ],
  pagamentos: [
    { id: "pix", nome: "Pix" },
    { id: "dinheiro", nome: "Dinheiro", troco: true },
    { id: "cartao", nome: "Cartão na entrega" },
  ],
  entrega: { taxa: 0, previsao: "30 a 50 minutos", area: "" },

  horario: {
    semana: {
      seg: [["07:00", "20:00"]], ter: [["07:00", "20:00"]], qua: [["07:00", "20:00"]], qui: [["07:00", "20:00"]],
      sex: [["07:00", "20:00"]], sab: [["07:00", "20:00"]], dom: [["08:00", "12:00"]],
    },
    aceitarAgendado: true,
  },

  modeloAviso: { nome: "aviso_novo_pedido", idioma: "pt_BR" },
  retencaoDias: 90,
  conversas: true,
  retencaoConversasDias: 30, // proposta para o Thiago aprovar (docs/clientes.md, "Dashboard de conversas")
  privacidade: { contato: "", link: "" },
  textos: {},
  ia: { ativa: false }, // IA opcional (lib/ia.js): desligada
};
