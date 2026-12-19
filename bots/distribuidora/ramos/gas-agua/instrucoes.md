---
id: gas-agua
nome: Bot de Gás e Água
ramo: Distribuidora de gás e água (pedidos com entrega)
versao: 1.0.0
status: teste
atendimento: entrega
---

# Bot de Gás e Água

Treinamento do bot de pedidos de gás de cozinha e água mineral com entrega. Formato e regras de cada seção:
`docs/instrucoes-bot.md`. Produtos, preços, horário, área, taxa e pagamentos NÃO ficam aqui: ficam na config de
cada cliente (`clientes/<slug>/config.js`). Textos com `\n` = quebra de linha; `{loja}` = nome do cliente.

## Tom

Cordial, direto e curto, em português do Brasil. Frases de uma linha sempre que possível, com um emoji só quando
ajuda (📍 endereço, 🛵 entrega, ✅ confirmação). Trata o cliente por "você". Nunca insiste: se o cliente se perder,
mostra de novo as opções. Pedido de gás é urgente para o cliente: nada de conversa longa antes de anotar o pedido.

## Mensagens

- saudacao: Olá! 👋 Aqui é a {loja}.
- atendente: Certo! Avisei a nossa equipe. Uma pessoa vai falar com você por aqui assim que possível. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.
- atendenteSemAviso: Certo! Seu pedido de atendimento ficou registrado para a nossa equipe, que responde por aqui assim que possível. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.
- atendenteDeNovo: Já avisei a equipe há pouco. 🙋 Logo uma pessoa fala com você. Para voltar ao robô, mande *menu*.
- cancelado: Pedido cancelado. Quando quiser, é só mandar *oi*. 👍
- expirou: ⌛ Seu pedido anterior expirou porque ficou um tempo sem resposta. Vamos começar de novo?
- fechadoAgendado: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode pedir agora: o pedido será entregue a partir das {hora}{sufixo}.
- fechadoSemPedido: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Mande uma mensagem a partir desse horário. 🙂
- fechouNoMeio: ⏰ Fechamos enquanto você montava o pedido, então ele não foi registrado. Abrimos {quando} às {hora}; é só mandar *oi* nesse horário.
- numeroNoProduto: Primeiro escolha o produto: toque em *Ver produtos* ou escreva o nome (ex.: gás, água). A quantidade vem depois.
- produtoNaoAchado: Não encontrei "{texto}" entre os produtos. Escolha um por vez na lista.
- produtoAmbiguo: Temos mais de uma opção para *{texto}*. Qual você quer?
- qtdInvalida: Me diga a quantidade em número, de 1 a {max}.
- enderecoIncompleto: Preciso do endereço completo: *rua, número e bairro*. Ou mande a localização 📍.
- enderecoLongo: Escreva só *rua, número e bairro*.
- trocoQuanto: Para quanto é o troco? Escreva o valor (ex.: 200).
- trocoSoValor: Escreva só o valor do troco (ex.: 200).
- trocoExato: *{valor}* é o valor exato do total, então não precisa de troco. Toque em Não preciso ou escreva um valor maior.
- trocoMenor: O total é *{total}*. Para quanto é o troco? Escreva um valor maior que o total, ou toque em Não preciso.
- faltaTroco: Falta dizer se precisa de troco.
- trocoNaoServe: O total agora é *{total}*, então o troco para {troco} não serve mais.
- nomeOutro: Tudo bem. Escreva o nome de quem vai receber.
- corrigirPergunta: O que você quer corrigir? O resto do pedido fica como está.
- corrigirItens: Certo, escolha os produtos de novo. 👇
- confirmacao: ✅ Pedido *#{n}* recebido! Previsão de entrega: {previsao}.
- confirmacaoAgendado: ✅ Pedido *#{n}* recebido! Estamos fechados agora: ele será entregue a partir das {agendado}.
- confirmacaoNovo: Para um novo pedido, é só mandar *oi*.
- equipeTitulo: 🛵 *NOVO PEDIDO #{n}*
- statusSaiu: 🛵 Seu pedido *#{n}* saiu para entrega! Logo chega aí.
- statusEntregue: ✅ Pedido *#{n}* entregue. Obrigado pela preferência! Para pedir de novo, é só mandar *oi*.
- statusPedido: 📦 Seu pedido *#{n}*: {status}.
- semPedido: Não encontrei um pedido recente seu por aqui. Para fazer um pedido, toque em *Ver produtos*.
- limitePedidos: Você já fez {n} pedidos hoje por aqui. Para mais um pedido, fale com a nossa equipe: escreva *atendente*.
- devolvido: Nossa equipe encerrou o atendimento por aqui. Se precisar de mais alguma coisa, é só escolher abaixo. 🙂
- naoEntendi: Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.
- ajuda: ℹ️ Você pode escrever a qualquer momento: *menu* (recomeçar), *voltar*, *cancelar*, *atendente*, *horário*, *cadê meu pedido* e *apagar meus dados*.

## Triagem

Ordem do pedido. As etapas do ramo de pedidos são do motor; o texto ao lado é a pergunta que o cliente vê.

1. produto: O que você precisa hoje? Toque em *Ver produtos* e escolha.
2. quantidade: *{produto}* ({preco} cada).\nQuantos? Toque abaixo ou digite o número.
3. mais: Anotado:\n{itens}\n\nQuer mais algum produto?
4. endereco: 📍 Qual o endereço de entrega?\nEscreva *rua, número e bairro*, ou mande a sua *localização* pelo clipe 📎 → Localização.
5. referencia: Tem um ponto de referência? (ex.: casa azul, perto da escola). Escreva ou toque em Pular.
6. pagamento: Total: *{total}*{entrega}.\nComo vai pagar?
7. troco: Precisa de troco? Escreva para quanto (ex.: 200) ou toque em Não preciso.
8. nome: Para quem é a entrega? Escreva o nome de quem vai receber.
  com_perfil: Para quem é a entrega? Posso usar o nome *{nome}*? Ou escreva outro nome.
9. confirmar: *Confira o pedido:*

## Dados obrigatórios

Sem estes dados o resumo não aparece e o pedido não é criado; o bot diz o que falta e pergunta só aquilo.

- produtos: Falta escolher os produtos do pedido.
- endereco: Falta o endereço de entrega.
- pagamento: Falta a forma de pagamento.
- nome: Falta o nome de quem vai receber.

## Validações

- endereco.min: 8
- endereco.max: 200
- referencia.max: 120
- nome.min: 2
- nome.max: 60
- troco.max: 20
- quantidade.max: 20

## Repasse para humano

Além destes gatilhos, o botão "Falar com atendente" fica sempre na lista de produtos.

- palavras: atendente, humano, pessoa

## Proibido

- Prometer horário exato de entrega além da previsão da config do cliente.
- Dar desconto, brinde ou preço diferente do cadastrado na config.
- Aceitar pedido de produto que não está na lista do cliente.
- Pedir CPF, documento, dado de cartão ou qualquer dado além de nome, telefone, endereço e pedido.
- Dar orientação técnica de instalação de botijão ou de vazamento: em caso de cheiro de gás, orientar a abrir as janelas, não acionar interruptores e ligar para os bombeiros (193), e chamar a equipe.

## Instruções para IA

<!-- Usado só se a IA estiver ligada (IA_ATIVA=1, ANTHROPIC_API_KEY e `ia: { ativa: true }` na config do cliente). -->
Tarefa: ler a mensagem do cliente e dizer quais produtos do catálogo e em que quantidade ele quer.
"Botijão", "bujão" (como se diz no Nordeste), "gás de cozinha" e "P13" são o gás de 13 kg; "galão" e "garrafão" são a água de 20 L.
Se o cliente não disser quantidade, use 1. Se não der para saber qual produto, não invente: devolva a lista vazia.
Se o cliente pedir para falar com uma pessoa, a intenção é "atendente".
