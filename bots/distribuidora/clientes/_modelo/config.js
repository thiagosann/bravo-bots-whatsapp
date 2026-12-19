// MODELO de cliente (serve a qualquer ramo). Não edite este arquivo: rode
//   cd bots/distribuidora && npm run novo-cliente -- <slug> --bot <id> "Nome do negócio"
// e edite a cópia em clientes/<slug>/config.js. Passo a passo e "Ficha do cliente" (o que pedir ao dono): docs/clientes.md.
//
// REGRAS: aqui só entram DADOS (nada de token, senha, chave Pix ou telefone). O que é segredo ou dado pessoal
// fica numa variável da Vercel; este arquivo guarda só o NOME da variável. Valores seguros: nasce ativo: false e
// status "teste"; produtos, preços e horário abaixo são EXEMPLOS e têm de ser trocados pelos do cliente.
//
// Blocos marcados (o npm run novo-cliente mantém só o que serve ao bot escolhido e apaga as marcas):
//   [bloco produtos|pagamentos|entrega]  conforme as ETAPAS do bot (produto, pagamento, endereco);
//   [atendimento <tipos>]                conforme o TIPO de atendimento do bot (cabeçalho do MD):
//     entrega      pedido com endereço (gás e água, lanchonete)        → produtos, pagamentos, entrega com taxa e área
//     retirada     pedido retirado no balcão (sem endereço)           → produtos, pagamentos, previsão "pronto em"
//     agendamento  pedido de horário confirmado pela equipe (salão)   → serviços com preço de tabela, sem taxa
//     solicitacao  pedido de orçamento/atendimento (loja)            → sem produtos, sem preço, sem pagamento
export default {
  // Identificador curto (a-z, 0-9 e "-"). Vira o endereço do painel (/painel/__SLUG__) e o prefixo das
  // chaves no banco (t:__SLUG__:...). Não mude depois de ter pedidos: os dados antigos ficam no prefixo antigo.
  slug: "__SLUG__",
  // Nome mostrado ao cliente final ("Olá! Aqui é a ...") e no painel. Até 60 caracteres. Ex.: "Lanchonete do Centro".
  nome: "__NOME__",
  // false = o bot ignora as mensagens deste número (fica em silêncio, só log) e o painel não abre.
  // Nasce false (OBS-27): só mude para true depois de trocar os exemplos, ver o checklist do /admin sem ❌ e ter o OK do Thiago.
  ativo: false,
  // "teste" (padrão) ou "producao". Produção só com o OK do Thiago, e o bot também tem de estar em produção.
  status: "teste",
  // Bot (ramo) que atende este cliente: pasta ramos/<id>/instrucoes.md (tom, triagem, mensagens, repasse).
  // Hoje: gas-agua, lanchonete, salao-barbearia, loja. Bot novo: npm run novo-bot -- <id> --ramo "<ramo>".
  bot: "__BOT__",
  // Fuso do negócio (lista IANA). Ex.: America/Fortaleza, America/Sao_Paulo, America/Manaus, America/Cuiaba.
  fuso: "America/Fortaleza",

  // Nomes das variáveis de ambiente na Vercel (criadas pelo Thiago, valores nunca no repositório).
  // Pode ser um nome ou uma lista de nomes (vale o primeiro que existir). Os nomes são SÓ deste cliente:
  // a mesma variável de equipe, senha ou Pix em dois clientes deixa os dois fora do ar (N-12).
  env: {
    phoneId: "WA_PHONE_ID__SLUG_ENV",       // obrigatória: "Phone number ID" do número do cliente (app da Meta › WhatsApp)
    token: ["WA_TOKEN__SLUG_ENV", "WHATSAPP_TOKEN"], // token da Cloud API; sem a primeira, usa o token geral da conta
    equipe: "EQUIPE_WA__SLUG_ENV",          // obrigatória: celular(es) da equipe que recebe os avisos (55DDNNNNNNNNN, vírgula)
    // [bloco pagamentos]
    pix: "PIX_CHAVE__SLUG_ENV",             // opcional: chave Pix mostrada a quem escolher Pix
    // [fim]
    senhaPainel: "PAINEL_SENHA__SLUG_ENV",  // obrigatória: senha do painel /painel/__SLUG__ (20+ caracteres, só deste cliente)
  },

  // [bloco produtos]
  // [atendimento entrega retirada solicitacao]
  // Produtos ou cardápio (EXEMPLOS: troque pelos do cliente). id curto (a-z, 0-9, _ e -), nome (até 24 letras
  // aparecem na lista; ex.: "X-burguer", "Gás P13 (13 kg)"), preço em reais (ex.: 25.0).
  // Só os 9 primeiros aparecem na lista do WhatsApp; os outros só digitando o nome.
  // `apelidos` (opcional): palavras que o cliente pode digitar para achar o produto (ex.: "botijão", "xis").
  produtos: [
    { id: "produto1", nome: "Produto exemplo 1", preco: 10.0, apelidos: [] },
    { id: "produto2", nome: "Produto exemplo 2", preco: 20.0 },
  ],
  // [fim]
  // [atendimento agendamento]
  // Serviços (EXEMPLOS: troque pelos do cliente). Mesmo formato dos produtos: id, nome (até 24 letras), preço de
  // TABELA em reais (mostrado como referência; o bot não cobra). Ex.: { id: "corte", nome: "Corte masculino", preco: 35.0 }.
  // Quantidade é sempre 1. `apelidos` (opcional): ex.: ["cabelo"]. Até 9 aparecem na lista do WhatsApp.
  produtos: [
    { id: "servico1", nome: "Serviço exemplo 1", preco: 30.0, apelidos: [] },
    { id: "servico2", nome: "Serviço exemplo 2", preco: 50.0 },
  ],
  // [fim]
  // [fim]

  // [bloco pagamentos]
  // Formas de pagamento: de 1 a 3 (viram botões). `troco: true` pergunta "precisa de troco?".
  // O id "pix" mostra a chave Pix (variável env.pix) na confirmação. Ex. de nome: "Cartão (maquininha)".
  pagamentos: [
    { id: "pix", nome: "Pix" },
    { id: "dinheiro", nome: "Dinheiro", troco: true },
    // [atendimento entrega]
    { id: "cartao", nome: "Cartão na entrega" },
    // [fim]
    // [atendimento retirada agendamento solicitacao]
    { id: "cartao", nome: "Cartão" },
    // [fim]
  ],
  // [fim]

  // [bloco entrega]
  // [atendimento entrega]
  // Entrega. taxa: em reais, somada a TODO pedido (0 = grátis; o motor ainda não distingue retirada).
  // previsao: texto da confirmação, até 60 (ex.: "30 a 50 minutos"). area (opcional, até 120): mostrada na pergunta
  // do endereço, ex.: "Centro, Aldeota e Meireles".
  entrega: { taxa: 0, previsao: "30 a 50 minutos", area: "" },
  // [fim]
  // [atendimento retirada]
  // Retirada no balcão: sem taxa (deixe 0). previsao: em quanto tempo fica pronto, até 60 (ex.: "20 minutos").
  entrega: { taxa: 0, previsao: "20 minutos", area: "" },
  // [fim]
  // [atendimento agendamento solicitacao]
  // Sem entrega: taxa 0 e sem previsão (quem confirma o horário ou responde é a equipe). Não mude a taxa.
  entrega: { taxa: 0, previsao: "" },
  // [fim]
  // [fim]

  // Horário de funcionamento no fuso acima (EXEMPLO: troque pelo do cliente). Dias: dom, seg, ter, qua, qui, sex, sab.
  // Cada dia é uma lista de faixas ["HH:MM", "HH:MM"] (pode ter mais de uma, ex.: almoço: [["08:00", "12:00"], ["14:00", "18:00"]]).
  // Dia ausente ou [] = fechado. Fora do horário o bot avisa que está fechado e quando abre.
  // aceitarAgendado: true = aceita o pedido e avisa a partir de quando a equipe atende; false = só avisa e não abre pedido.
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

  // LGPD: por quantos dias os pedidos guardam nome/telefone/endereço (combinar no contrato com o cliente). Ex.: 90.
  retencaoDias: 90,
  // Dashboard de conversas (/painel/<slug>/conversas): guarda o texto das mensagens (cliente, robô, atendente) por
  // `retencaoConversasDias` contados da última atividade da conversa (padrão 30; proposta, aprovar com o Thiago/cliente).
  // conversas: false desliga o registro e a tela (o atendimento humano volta a ser só pelo WhatsApp da equipe).
  conversas: true,
  retencaoConversasDias: 30,
  // Aparece no aviso de privacidade da 1ª mensagem: contato do responsável (até 200; ex.: "a gerência pelo (88) 0000-0000")
  // e link da política de privacidade do cliente (até 300). Vazio = não mostra. Preencha antes de ativar (N-7).
  privacidade: { contato: "", link: "" },
  // N-3 (opcional): limites por contato. Acima disso o bot ignora (avisa 1 vez). Padrão abaixo.
  // limites: { msgsPorMinuto: 30, msgsPorDia: 300, pedidosPorDia: 5, avisosEquipeDia: 200 }, // avisosEquipeDia: teto diário de avisos à equipe (N-35; valor é decisão do Thiago)

  // Textos que este cliente quer diferentes dos do bot (mesmas chaves do MD do bot; lista em lib/textos.js). Ex.:
  // textos: { saudacao: "Oi! Aqui é a {loja}, entrega rápida." },
  textos: {},
  // IA opcional (lib/ia.js): só funciona com IA_ATIVA=1 e ANTHROPIC_API_KEY na Vercel. Cada uso é cobrado:
  // ligar (true) só com o valor aprovado pelo Thiago e o cliente avisado no termo de dados (o texto vai à Anthropic).
  ia: { ativa: false },
};
