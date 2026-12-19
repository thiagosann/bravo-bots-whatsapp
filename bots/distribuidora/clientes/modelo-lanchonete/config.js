// Cliente-MODELO (2º cliente do repositório): lanchonete 100% FICTÍCIA, para mostrar uma config completa de outro ramo.
// NÃO é cliente real, não tem número e fica INATIVO (ativo: false): o webhook ignora o número e o painel não abre.
// As variáveis abaixo (WA_PHONE_ID__MODELO_LANCHONETE etc.) NÃO existem na Vercel, de propósito: o checklist do
// /admin/clientes/modelo-lanchonete mostra o que faltaria para ativar. Para um cliente real, NÃO copie este arquivo:
// rode `npm run novo-cliente -- <slug> --bot lanchonete "Nome"` e preencha com a Ficha do cliente (docs/clientes.md).
// Só dados: nada de token, senha, chave Pix ou telefone aqui.
export default {
  slug: "modelo-lanchonete",
  nome: "Lanchonete Modelo",
  ativo: false, // modelo: nunca ativar no deploy (para testar, o teste liga uma CÓPIA em memória)
  status: "teste",
  bot: "lanchonete", // treinamento: ramos/lanchonete/instrucoes.md (atendimento "entrega": entrega ou retirada)
  fuso: "America/Fortaleza",

  // Nomes só deste cliente; nenhum existe na Vercel.
  env: {
    phoneId: "WA_PHONE_ID__MODELO_LANCHONETE",
    token: ["WA_TOKEN__MODELO_LANCHONETE", "WHATSAPP_TOKEN"],
    equipe: "EQUIPE_WA__MODELO_LANCHONETE",
    pix: "PIX_CHAVE__MODELO_LANCHONETE",
    senhaPainel: "PAINEL_SENHA__MODELO_LANCHONETE",
  },

  // Cardápio de EXEMPLO: itens e preços inventados (não são de nenhum negócio real).
  produtos: [
    { id: "xburguer", nome: "X-burguer", preco: 20.0, apelidos: ["xis", "hamburguer", "hambúrguer"] }, // preço de exemplo
    { id: "xsalada", nome: "X-salada", preco: 22.0 },                                                 // preço de exemplo
    { id: "misto", nome: "Misto quente", preco: 12.0 },                                               // preço de exemplo
    { id: "batata", nome: "Batata frita (porção)", preco: 15.0, apelidos: ["fritas"] },               // preço de exemplo
    { id: "suco", nome: "Suco natural 500 ml", preco: 9.0 },                                          // preço de exemplo
    { id: "refri", nome: "Refrigerante lata", preco: 6.0, apelidos: ["refrigerante"] },               // preço de exemplo
  ],
  pagamentos: [
    { id: "pix", nome: "Pix" },
    { id: "dinheiro", nome: "Dinheiro", troco: true },
    { id: "cartao", nome: "Cartão (maquininha)" },
  ],
  // taxa 0: o motor soma a taxa em todo pedido (também na retirada); área e previsão de exemplo.
  entrega: { taxa: 0, previsao: "40 a 60 min (entrega) ou 20 min (retirada)", area: "Bairros de exemplo" },

  // Horário de EXEMPLO: terça a domingo, 11:00–14:30 e 18:00–23:00; segunda fechado.
  horario: {
    semana: {
      seg: [], ter: [["11:00", "14:30"], ["18:00", "23:00"]], qua: [["11:00", "14:30"], ["18:00", "23:00"]],
      qui: [["11:00", "14:30"], ["18:00", "23:00"]], sex: [["11:00", "14:30"], ["18:00", "23:00"]],
      sab: [["11:00", "23:00"]], dom: [["11:00", "23:00"]],
    },
    aceitarAgendado: false, // fora do horário só avisa quando abre (lanche não espera)
  },

  modeloAviso: null, // nenhum modelo aprovado na Meta para este número (não existe número)
  retencaoDias: 90,
  conversas: true,
  retencaoConversasDias: 30,
  privacidade: { contato: "", link: "" }, // cliente real: contato do responsável e/ou link da política
  textos: {},
  ia: { ativa: false },
};
