// MODELO de cliente. Não edite este arquivo: rode `npm run novo-cliente -- <slug> --bot <id>` e edite a cópia em
// clientes/<slug>/config.js. Passo a passo completo em docs/clientes.md.
//
// REGRAS: aqui só entram DADOS (nada de token, senha, chave Pix ou telefone). O que é segredo ou dado pessoal
// fica numa variável da Vercel; este arquivo guarda só o NOME da variável.
export default {
  // Identificador curto (a-z, 0-9 e "-"). Vira o endereço do painel (/painel/__SLUG__) e o prefixo das
  // chaves no banco (t:__SLUG__:...). Não mude depois de ter pedidos: os dados antigos ficam no prefixo antigo.
  slug: "__SLUG__",
  // Nome mostrado ao cliente final ("Olá! Aqui é a ...") e no painel.
  nome: "__NOME__",
  // false = o bot ignora as mensagens deste número (fica em silêncio, só log) e o painel não abre.
  // Nasce false (OBS-27): só mude para true depois de trocar os produtos de exemplo, conferir tudo e ter o OK do Thiago.
  ativo: false,
  // "teste" (padrão) ou "producao". Produção só com o OK do Thiago, e o bot também tem de estar em produção.
  status: "teste",
  // Bot (ramo) que atende este cliente: pasta ramos/<id>/instrucoes.md (tom, triagem, mensagens, repasse).
  // Lista: ls ramos/   ·   Bot novo: npm run novo-bot -- <id> --ramo "<ramo>"   ·   Formato: docs/instrucoes-bot.md
  bot: "__BOT__",
  // Fuso do negócio (lista IANA): America/Fortaleza, America/Sao_Paulo, America/Manaus, America/Cuiaba...
  fuso: "America/Fortaleza",

  // Nomes das variáveis de ambiente na Vercel (criadas pelo Thiago, valores nunca no repositório).
  // Pode ser um nome ou uma lista de nomes (vale o primeiro que existir).
  env: {
    phoneId: "WA_PHONE_ID__SLUG_ENV",       // obrigatória: "Phone number ID" do número do cliente (app da Meta › WhatsApp)
    token: ["WA_TOKEN__SLUG_ENV", "WHATSAPP_TOKEN"], // token da Cloud API; sem a primeira, usa o token geral da conta
    equipe: "EQUIPE_WA__SLUG_ENV",          // obrigatória: celular(es) da equipe que recebe os pedidos (55DDNNNNNNNNN, vírgula)
    pix: "PIX_CHAVE__SLUG_ENV",             // opcional: chave Pix mostrada a quem escolher Pix
    senhaPainel: "PAINEL_SENHA__SLUG_ENV",  // obrigatória: senha do painel /painel/__SLUG__ (20+ caracteres)
  },

  // [bloco produtos] (o npm run novo-cliente tira este bloco se o bot não tem a etapa "produto")
  // Produtos: id curto (a-z, 0-9, _ e -), nome (até 24 letras aparecem na lista), preço em reais.
  // Só os 9 primeiros aparecem na lista do WhatsApp; os outros só digitando o nome.
  // `apelidos` (opcional): palavras que o cliente pode digitar para achar o produto (ex.: "botijão").
  produtos: [
    { id: "produto1", nome: "Produto exemplo 1", preco: 10.0, apelidos: [] },
    { id: "produto2", nome: "Produto exemplo 2", preco: 20.0 },
  ],
  // [fim]

  // [bloco pagamentos] (só se o bot tem a etapa "pagamento")
  // Formas de pagamento: de 1 a 3 (viram botões). `troco: true` pergunta "precisa de troco?".
  // O id "pix" mostra a chave Pix (variável env.pix) na confirmação.
  pagamentos: [
    { id: "pix", nome: "Pix" },
    { id: "dinheiro", nome: "Dinheiro", troco: true },
    { id: "cartao", nome: "Cartão na entrega" },
  ],
  // [fim]

  // [bloco entrega] (só se o bot tem a etapa "produto" ou "endereco")
  // taxa: em reais (0 = grátis, somada ao total). previsao: texto da confirmação.
  // area (opcional): texto mostrado junto da pergunta de endereço, ex.: "Centro, Aldeota e Meireles".
  entrega: { taxa: 0, previsao: "30 a 50 minutos", area: "" },
  // [fim]

  // Horário de funcionamento no fuso acima. Dias: dom, seg, ter, qua, qui, sex, sab. Cada dia é uma lista de
  // faixas ["HH:MM", "HH:MM"] (pode ter mais de uma, ex.: almoço). Dia ausente ou [] = fechado.
  // Fora do horário o bot avisa que está fechado e quando abre. aceitarAgendado: true = aceita o pedido
  // e avisa "será entregue a partir das HH:MM"; false = só avisa e não abre pedido.
  // Para atender 24 h, apague o bloco `horario` inteiro.
  horario: {
    semana: {
      seg: [["08:00", "18:00"]], ter: [["08:00", "18:00"]], qua: [["08:00", "18:00"]], qui: [["08:00", "18:00"]],
      sex: [["08:00", "18:00"]], sab: [["08:00", "12:00"]], dom: [],
    },
    aceitarAgendado: true,
  },

  // Modelo (template) aprovado na Meta para avisar a equipe quando a janela de 24 h estiver fechada.
  // Corpo com 4 parâmetros: {{1}} nº do pedido, {{2}} nome do cliente, {{3}} total, {{4}} link do painel.
  // null = não usa modelo (aviso fora da janela só fica no log e no contador do painel).
  modeloAviso: { nome: "aviso_novo_pedido", idioma: "pt_BR" },
  // Endereço público do painel usado no link do modelo (opcional; sem ele usa o endereço do próprio deploy).
  // painelUrl: "https://bot-distribuidora-teste.vercel.app",

  // LGPD: por quantos dias os pedidos guardam nome/telefone/endereço (combinar no contrato com o cliente).
  retencaoDias: 90,
  // Dashboard de conversas (/painel/<slug>/conversas): guarda o texto das mensagens (cliente, robô, atendente) por
  // `retencaoConversasDias` contados da última atividade da conversa (padrão 30; proposta, aprovar com o Thiago/cliente).
  // conversas: false desliga o registro e a tela (o atendimento humano volta a ser só pelo WhatsApp da equipe).
  conversas: true,
  retencaoConversasDias: 30,
  // Aparece no aviso de privacidade da 1ª mensagem: contato do responsável (ex.: "a gerência pelo 0800...")
  // e link da política de privacidade do cliente. Vazio = não mostra.
  privacidade: { contato: "", link: "" },
  // N-3 (opcional): limites por contato. Acima disso o bot ignora (avisa 1 vez). Padrão abaixo.
  // limites: { msgsPorMinuto: 30, msgsPorDia: 300, pedidosPorDia: 5 },

  // Textos que este cliente quer diferentes dos do bot (mesmas chaves do MD do bot; lista em lib/textos.js). Ex.:
  // textos: { saudacao: "Oi! Aqui é a {loja}, entrega rápida." },
  textos: {},
  // IA opcional (lib/ia.js): só funciona com IA_ATIVA=1 e ANTHROPIC_API_KEY na Vercel. Cada uso é cobrado:
  // ligar (true) só com o valor aprovado pelo Thiago e o cliente avisado no termo de dados (o texto vai à Anthropic).
  ia: { ativa: false },
};
