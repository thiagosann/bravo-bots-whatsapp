---
id: salao-barbearia
nome: Bot de Salão e Barbearia
ramo: Salão de beleza ou barbearia (pedido de horário, confirmado manualmente pela equipe)
versao: 0.1.0
status: teste
atendimento: agendamento
---

# Bot de Salão e Barbearia

MODELO de 2º ramo, ainda SEM cliente e sem número (status teste). Comparação com os outros modelos e como ativar:
`docs/ramos-modelos.md`. Formato de cada seção: `docs/instrucoes-bot.md`.

O bot NÃO tem agenda: ele anota o serviço (lista da config do cliente, `produtos`, com o preço de tabela) e o dia e
horário de PREFERÊNCIA em texto livre. A equipe confere a agenda dela e confirma o horário com o cliente pela conversa;
depois toca em "Horário confirmado" no painel. Serviços, preços e horário de funcionamento ficam na config do cliente.

## Tom

Acolhedor, educado e objetivo, em português do Brasil. Trata o cliente por "você". Um emoji só quando ajuda (✂️ serviço,
📅 horário, ✅ confirmação). Deixa sempre claro que o horário ainda vai ser confirmado pela equipe: nunca diz "está
marcado" antes disso. Não comenta aparência do cliente nem dá conselho de saúde ou estética.

## Mensagens

- saudacao: Olá! ✂️ Aqui é o {loja}.
- atendente: Certo! Avisei a nossa equipe. Uma pessoa vai falar com você por aqui assim que possível. 🙋\nSe quiser voltar ao robô, mande *menu*.
- atendenteSemAviso: Certo! Seu pedido de atendimento ficou registrado para a nossa equipe, que responde por aqui assim que possível. 🙋\nSe quiser voltar ao robô, mande *menu*.
- cancelado: Pedido de horário cancelado. Quando quiser, é só mandar *oi*. 👍
- fechadoAgendado: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode deixar o pedido de horário agora: a equipe responde a partir das {hora}{sufixo}.
- fechadoSemPedido: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Mande uma mensagem a partir desse horário. 🙂
- fechouNoMeio: ⏰ Fechamos enquanto você fazia o pedido de horário, então ele não foi registrado. Abrimos {quando} às {hora}; é só mandar *oi* nesse horário.
- avisoPrivacidade: 🔒 Guardamos seu nome, telefone e os dados do seu pedido de horário (serviço e preferência de dia) por até {dias} dias, só para atender você. Não pedimos documento nem informação de saúde; se precisar, fale com a equipe. Não vendemos seus dados. Para apagar, escreva *apagar meus dados*{contato}.{link}
- apagarPergunta: Quer mesmo apagar seus dados? Isso apaga a conversa em andamento e tira seu nome e telefone dos pedidos de horário já feitos.
- apagarFeito: Pronto: seus dados foram apagados. Conversa apagada e {n} pedido(s) de horário sem nome e telefone. Se mandar mensagem de novo, começamos do zero.
- apagarPendente: 📅 O pedido de horário em andamento {pedidos} ainda precisa do seu nome e telefone para a equipe confirmar com você. Esses dados serão apagados logo depois que ele for concluído ou cancelado.
- numeroNoProduto: Primeiro escolha o serviço: toque em *Ver produtos* ou escreva o nome (ex.: corte, barba).
- produtoNaoAchado: Não encontrei "{texto}" entre os serviços. Escolha um por vez na lista.
- produtoAmbiguo: Temos mais de uma opção para *{texto}*. Qual você quer?
- nomeOutro: Tudo bem. Escreva o seu nome (de quem está agendando).
- corrigirPergunta: O que você quer corrigir? O resto fica como está.
- corrigirItens: Certo, escolha os serviços de novo. 👇
- confirmacao: ✅ Pedido de horário *#{n}* registrado! Ainda NÃO está marcado: vamos confirmar o horário com você por aqui assim que a equipe olhar a agenda.
- confirmacaoAgendado: ✅ Pedido de horário *#{n}* registrado! Estamos fechados agora: vamos confirmar o horário com você a partir das {agendado}.
- confirmacaoNovo: Para outro pedido de horário, é só mandar *oi*.
- equipeTitulo: 📅 *PEDIDO DE HORÁRIO #{n}* (confirmar com o cliente)
- statusSaiu: ✅ Seu horário do pedido *#{n}* foi confirmado pela equipe, como combinado na conversa. Até lá!
- statusEntregue: ✅ Atendimento *#{n}* concluído. Obrigado pela visita! Para marcar de novo, é só mandar *oi*.
- painelSaiu: Horário confirmado
- painelEntregue: Atendido
- statusPedido: 📅 Seu pedido de horário *#{n}*: {status}.
- semPedido: Não encontrei um pedido de horário recente seu por aqui. Para pedir um horário, mande *oi*.
- limitePedidos: Você já fez {n} pedidos de horário hoje por aqui. Para mais um, fale com a nossa equipe: escreva *atendente*.
- naoEntendi: Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.

## Triagem

O serviço usa a etapa `produto` do motor: a lista vem da config do cliente (até 9 serviços na lista), com o preço de
tabela. Sem quantidade (1 de cada) e sem pagamento (paga no local). Dia e horário são TEXTO LIVRE de preferência.

1. produto: Qual serviço você quer? Toque em *Ver produtos* e escolha.
2. mais: Anotado:\n{itens}\n\nQuer mais algum serviço?
3. preferencia (pergunta): 📅 Qual dia e horário você prefere? Escreva do seu jeito (ex.: sábado de manhã, ou 15/12 às 14h).\nAinda não é a marcação: vamos confirmar o horário com você.
  min: 4
  max: 120
  rotulo: Dia e horário
  erro: Escreva o dia e o horário que você prefere, por exemplo: *sexta à tarde* ou *20/12 às 10h*.
4. profissional (pergunta): Tem preferência de profissional? Escreva o nome ou *tanto faz*.
  min: 2
  max: 60
  rotulo: Profissional
5. nome: Qual o seu nome (de quem está agendando)?
  com_perfil: Qual o seu nome (de quem está agendando)? Posso usar *{nome}*? Ou escreva outro nome.
6. confirmar: *Confira o pedido de horário (a equipe ainda vai confirmar):*

## Dados obrigatórios

- produtos: Falta escolher o serviço.
- preferencia: Falta dizer o dia e horário de preferência.
- nome: Falta o seu nome (de quem está agendando).

## Validações

- nome.min: 2
- nome.max: 60

## Repasse para humano

Remarcar, desmarcar, reclamação, pacotes (noiva, evento) e qualquer assunto de saúde vão para uma pessoa. O botão "Falar com atendente" fica
sempre na lista de serviços.

- palavras: atendente, humano, pessoa, recepção, recepcionista
- frases: reclamação, quero reclamar, remarcar, quero remarcar, desmarcar, quero desmarcar, mudar meu horário, dia da noiva, pacote de noiva, evento, orçamento, alergia, tenho alergia, sou alérgico, sou alérgica, estou grávida, gravidez, saúde

## Proibido

- Dizer que o horário está marcado ou garantido: o bot só registra a preferência; quem confirma é a equipe.
- Prometer horário, profissional ou duração do serviço.
- Dar preço, desconto ou promoção diferente da tabela de serviços da config do cliente.
- Pedir CPF, documento, foto, dados de cartão, dados bancários ou informação de saúde (alergia, gravidez, doença de pele, medicamento). Não prometer "não registrar": o histórico de conversas grava o texto. Resposta: "não pedimos informação de saúde; se precisar, fale com a equipe" e repassar para uma pessoa.
- Pedir o nome de quem vai ser atendido: pode ser uma criança. O bot pede só o nome de quem agenda (o responsável); detalhes do atendimento a equipe combina na conversa.
- Dar conselho de saúde, de tratamento capilar ou estético.
- Agendar para menor de idade sem o responsável: em caso de dúvida, chamar a equipe.

## Instruções para IA

<!-- Usado só se a IA estiver ligada (IA_ATIVA=1, ANTHROPIC_API_KEY e `ia: { ativa: true }` na config do cliente). -->
Tarefa: ler a mensagem do cliente e dizer quais serviços do catálogo ele quer (quantidade sempre 1).
Use só os serviços do catálogo enviado; "cabelo" ou "cortar" é o corte se houver um só tipo de corte. Se não der para
saber, não invente: devolva a lista vazia. Pedido de remarcação, reclamação ou pacote: a intenção é "atendente".
Nunca devolva data ou horário: isso é perguntado depois e confirmado pela equipe.
