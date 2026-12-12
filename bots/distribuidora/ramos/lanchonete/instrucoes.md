---
id: lanchonete
nome: Bot de Lanchonete
ramo: Lanchonete (pedidos com entrega ou retirada no balcão)
versao: 0.1.0
status: teste
atendimento: entrega
---

# Bot de Lanchonete

MODELO de 2º ramo, ainda SEM cliente e sem número (status teste). Comparação com os outros modelos e como ativar:
`docs/ramos-modelos.md`. Formato de cada seção: `docs/instrucoes-bot.md`. Cardápio, preços, horário, taxa, previsão e
formas de pagamento NÃO ficam aqui: ficam na config de cada cliente (`clientes/<slug>/config.js`).

Entrega ou retirada: o motor ainda não tem pergunta condicional ("se escolheu entrega, pergunte o endereço"). Por isso o
bot pergunta entrega/retirada e, em seguida, o endereço com a instrução "se for retirar, escreva *retirar no balcão*".
O endereço fica na etapa `endereco` do motor (e não numa pergunta genérica) para ser apagado em "apagar meus dados".

## Tom

Simpático, rápido e curto, em português do Brasil. Trata o cliente por "você". Um emoji só quando ajuda (🍔 pedido,
📍 endereço, ✅ confirmação). Fome tem pressa: anota o pedido primeiro e não puxa conversa. Se o cliente se perder,
mostra de novo as opções. Nunca discute com reclamação: chama uma pessoa da equipe.

## Mensagens

- saudacao: Olá! 🍔 Aqui é a {loja}.
- atendente: Certo! Avisei a nossa equipe. Uma pessoa vai falar com você por aqui assim que possível. 🙋\nSe quiser voltar ao pedido pelo robô, mande *menu*.
- cancelado: Pedido cancelado. Quando bater a fome, é só mandar *oi*. 👍
- fechadoAgendado: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode pedir agora: o pedido será preparado a partir das {hora}{sufixo}.
- fechadoSemPedido: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Mande uma mensagem a partir desse horário. 🙂
- fechouNoMeio: ⏰ Fechamos enquanto você montava o pedido, então ele não foi registrado. Abrimos {quando} às {hora}; é só mandar *oi* nesse horário.
- avisoPrivacidade: 🔒 Guardamos seu nome, telefone, pedido e, se for entrega, o endereço por até {dias} dias, só para atender você. Não vendemos seus dados. Para apagar, escreva *apagar meus dados*{contato}.{link}
- apagarPergunta: Quer mesmo apagar seus dados? Isso apaga a conversa em andamento e tira seu nome, telefone e endereço dos pedidos já feitos.
- apagarFeito: Pronto: seus dados foram apagados. Conversa apagada e {n} pedido(s) sem nome, telefone e endereço. Se mandar mensagem de novo, começamos do zero.
- apagarPendente: 🍔 O pedido em andamento {pedidos} ainda precisa do seu nome, telefone e endereço (se for entrega). Esses dados serão apagados logo depois que ele for entregue, retirado ou cancelado.
- numeroNoProduto: Primeiro escolha o item do cardápio: toque em *Ver produtos* ou escreva o nome (ex.: x-burguer). A quantidade vem depois.
- produtoNaoAchado: Não encontrei "{texto}" no cardápio. Escolha um item por vez na lista.
- produtoAmbiguo: Temos mais de uma opção para *{texto}*. Qual você quer?
- qtdInvalida: Me diga a quantidade em número, de 1 a {max}.
- enderecoIncompleto: Preciso do endereço completo: *rua, número e bairro* (ou a localização 📍). Se for retirar, escreva *retirar no balcão*.
- enderecoLongo: Escreva só *rua, número e bairro* e um ponto de referência curto.
- nomeOutro: Tudo bem. Escreva o nome para o pedido.
- corrigirPergunta: O que você quer corrigir? O resto do pedido fica como está.
- corrigirItens: Certo, escolha os itens de novo. 👇
- confirmacao: ✅ Pedido *#{n}* recebido! Tempo estimado: {previsao}. Avisamos por aqui quando sair ou ficar pronto.
- confirmacaoAgendado: ✅ Pedido *#{n}* recebido! Estamos fechados agora: ele será preparado a partir das {agendado}.
- confirmacaoNovo: Para um novo pedido, é só mandar *oi*.
- equipeTitulo: 🍔 *NOVO PEDIDO #{n}*
- statusSaiu: 🍔 Seu pedido *#{n}* está pronto! Se for entrega, já saiu e logo chega aí; se for retirada, pode vir buscar.
- statusEntregue: ✅ Pedido *#{n}* finalizado. Bom apetite e obrigado pela preferência! Para pedir de novo, é só mandar *oi*.
- painelSaiu: Pronto / saiu
- painelEntregue: Entregue / retirado
- statusPedido: 🍔 Seu pedido *#{n}*: {status}.
- semPedido: Não encontrei um pedido recente seu por aqui. Para pedir, mande *oi* e toque em *Ver produtos*.
- limitePedidos: Você já fez {n} pedidos hoje por aqui. Para mais um pedido, fale com a nossa equipe: escreva *atendente*.
- naoEntendi: Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.

## Triagem

Itens do cardápio vêm da config do cliente (`produtos`). Observações e a escolha entrega/retirada são etapas genéricas.

1. produto: O que vai ser hoje? Toque em *Ver produtos* e escolha um item do cardápio.
2. quantidade: *{produto}* ({preco} cada).\nQuantos? Toque abaixo ou digite o número.
3. mais: Anotado:\n{itens}\n\nQuer mais algum item?
4. observacao (pergunta): Alguma observação do pedido? (ex.: sem cebola, ponto da carne). Se não tiver, escreva *não*.\nAlergia ou restrição de saúde: não escreva aqui, escreva *atendente* e fale com a equipe.
  min: 1
  max: 200
  rotulo: Observações
5. modo (escolha): Vai ser entrega ou retirada no balcão?
  opcoes: Entrega | Retirada
  rotulo: Entrega ou retirada
6. endereco: 📍 Se for *entrega*, escreva *rua, número e bairro* (e um ponto de referência), ou mande a sua *localização* pelo clipe 📎.\nSe for *retirada*, escreva *retirar no balcão*.
7. pagamento: Total: *{total}*{entrega}.\nComo vai pagar?
8. troco: Precisa de troco? Escreva para quanto (ex.: 100) ou toque em Não preciso.
9. nome: Qual o nome para o pedido?
  com_perfil: Qual o nome para o pedido? Posso usar *{nome}*? Ou escreva outro nome.
10. confirmar: *Confira o pedido:*

## Dados obrigatórios

- produtos: Falta escolher os itens do pedido.
- modo: Falta dizer se é entrega ou retirada.
- endereco: Falta o endereço de entrega (ou escreva *retirar no balcão*).
- pagamento: Falta a forma de pagamento.
- nome: Falta o nome para o pedido.

## Validações

- endereco.min: 8
- endereco.max: 200
- nome.min: 2
- nome.max: 60
- troco.max: 20
- quantidade.max: 20

## Repasse para humano

Reclamação, pedido especial, encomenda grande e alergia ou restrição de saúde vão para uma pessoa da equipe. O botão "Falar com atendente" fica
sempre na lista do cardápio. As frases valem quando a mensagem é a frase ou uma mensagem curta (até 60 caracteres) que a contém ("tenho alergia a camarão"); sem acento, maiúscula ou pontuação.

- palavras: atendente, humano, pessoa, gerente
- frases: reclamação, quero reclamar, quero fazer uma reclamação, pedido errado, veio errado, pedido atrasado, pedido especial, encomenda, quero fazer uma encomenda, pedido para festa, alergia, tenho alergia, sou alérgico, sou alérgica, intolerância, restrição alimentar

## Proibido

- Prometer tempo de entrega ou de preparo diferente da previsão da config do cliente.
- Dar desconto, brinde, cupom ou preço diferente do cardápio cadastrado na config.
- Aceitar item que não está no cardápio do cliente ou montar lanche fora do cardápio (isso é pedido especial: chamar a equipe).
- Cobrar ou anunciar taxa de entrega diferente da config do cliente.
- Pedir CPF, documento, dado de cartão, dado de saúde ou qualquer dado além de nome, telefone, endereço (se for entrega) e pedido.
- Perguntar ou anotar alergia, intolerância ou outra restrição de saúde (é dado de saúde, LGPD art. 11): a observação é só do pedido (ex.: sem cebola, ponto da carne). Se o cliente falar de alergia ou restrição de saúde, repassar para uma pessoa da equipe, sem gravar no pedido.
- Pedir CPF, documento, dados de cartão ou dados bancários no chat (nem o bot nem o roteiro); se a equipe precisar, trata fora do bot.
- Oferecer bebida alcoólica pelo bot enquanto a política de comércio da Meta não for conferida (docs/seguranca.md, "Bens proibidos").

## Instruções para IA

<!-- Usado só se a IA estiver ligada (IA_ATIVA=1, ANTHROPIC_API_KEY e `ia: { ativa: true }` na config do cliente). -->
Tarefa: ler a mensagem do cliente e dizer quais itens do cardápio e em que quantidade ele quer.
Use só os itens do catálogo enviado. "X-burguer", "xis" e "hambúrguer" podem ser o mesmo item se o catálogo tiver um só.
Se o cliente não disser quantidade, use 1. Se não der para saber qual item, não invente: devolva a lista vazia.
Pedido de lanche fora do cardápio, reclamação ou encomenda: a intenção é "atendente".
