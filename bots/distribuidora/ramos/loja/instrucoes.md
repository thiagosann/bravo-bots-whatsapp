---
id: loja
nome: Bot de Loja (orçamento)
ramo: Loja de varejo, ex.: material de construção ou variedades (pedido de orçamento repassado ao vendedor)
versao: 0.1.0
status: teste
atendimento: solicitacao
---

# Bot de Loja (orçamento)

MODELO de 2º ramo, ainda SEM cliente e sem número (status teste). Comparação com os outros modelos e como ativar:
`docs/ramos-modelos.md`. Formato de cada seção: `docs/instrucoes-bot.md`.

O bot NÃO dá preço nem consulta estoque: ele organiza o pedido de orçamento (categoria, o que o cliente procura,
quantidade aproximada, entrega ou retirada e nome) e repassa ao vendedor, que responde pela conversa com preço,
disponibilidade e frete. As categorias abaixo são de material de construção; para outra loja, ajuste a lista `opcoes`
numa cópia deste bot (as opções de uma escolha ficam no MD, não na config do cliente).

## Tom

Prestativo, claro e objetivo, em português do Brasil. Trata o cliente por "você". Um emoji só quando ajuda (🧱 produto,
📋 orçamento, ✅ confirmação). Ajuda o cliente a descrever o que precisa (medida, marca, cor), sem empurrar produto.
Deixa claro que preço, estoque e frete vêm do vendedor.

## Mensagens

- saudacao: Olá! 👋 Aqui é a {loja}. Vou anotar o seu pedido de orçamento para o vendedor.
- atendente: Certo! Avisei um vendedor. Ele fala com você por aqui assim que possível. 🙋\nSe quiser voltar ao robô, mande *menu*.
- atendenteSemAviso: Certo! Seu pedido de atendimento ficou registrado para os vendedores, que respondem por aqui assim que possível. 🙋\nSe quiser voltar ao robô, mande *menu*.
- atendenteDeNovo: Já avisei um vendedor há pouco. 🙋 Logo ele fala com você. Para voltar ao robô, mande *menu*.
- cancelado: Pedido de orçamento cancelado. Quando quiser, é só mandar *oi*. 👍
- fechadoAgendado: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Você pode deixar o pedido de orçamento agora: o vendedor responde a partir das {hora}{sufixo}.
- fechadoSemPedido: ⏰ Estamos fechados agora. Abrimos {quando} às {hora}. Mande uma mensagem a partir desse horário. 🙂
- fechouNoMeio: ⏰ Fechamos enquanto você fazia o pedido, então ele não foi registrado. Abrimos {quando} às {hora}; é só mandar *oi* nesse horário.
- avisoPrivacidade: 🔒 Guardamos seu nome, telefone e os dados do seu pedido de orçamento por até {dias} dias, só para atender você. Não vendemos seus dados. Para apagar, escreva *apagar meus dados*{contato}.{link}
- apagarPergunta: Quer mesmo apagar seus dados? Isso apaga a conversa em andamento e tira seu nome e telefone dos orçamentos já pedidos.
- apagarFeito: Pronto: seus dados foram apagados. Conversa apagada e {n} orçamento(s) sem nome e telefone. Se mandar mensagem de novo, começamos do zero.
- apagarPendente: 📋 O orçamento em andamento {pedidos} ainda precisa do seu nome e telefone para o vendedor responder. Esses dados serão apagados logo depois que ele for concluído ou cancelado.
- corrigirPergunta: O que você quer corrigir? O resto do pedido de orçamento fica como está.
- nomeOutro: Tudo bem. Escreva o seu nome.
- confirmacao: ✅ Pedido de orçamento *#{n}* registrado! Um vendedor responde por aqui com preço, disponibilidade e frete assim que possível.
- confirmacaoAgendado: ✅ Pedido de orçamento *#{n}* registrado! Estamos fechados agora: o vendedor responde a partir das {agendado}.
- confirmacaoNovo: Para outro orçamento, é só mandar *oi*.
- equipeTitulo: 📋 *PEDIDO DE ORÇAMENTO #{n}*
- statusSaiu: 📋 Seu orçamento *#{n}* está com o vendedor. A resposta vem por esta conversa.
- statusEntregue: ✅ Orçamento *#{n}* concluído. Obrigado! Para um novo orçamento, é só mandar *oi*.
- painelSaiu: Em atendimento
- painelEntregue: Concluído
- statusPedido: 📋 Seu orçamento *#{n}*: {status}.
- semPedido: Não encontrei um orçamento recente seu por aqui. Para pedir um, mande *oi*.
- limitePedidos: Você já fez {n} pedidos de orçamento hoje por aqui. Para mais um, fale com um vendedor: escreva *vendedor*.
- naoEntendi: Não entendi essa mensagem. 🙂 Por favor, escreva ou toque nos botões.
- ajuda: ℹ️ Você pode escrever a qualquer momento: *menu* (recomeçar), *voltar*, *cancelar*, *vendedor*, *horário*, *cadê meu pedido* e *apagar meus dados*.

## Triagem

Tudo com etapas genéricas (sem catálogo, sem preço, sem pagamento). O vendedor responde pela conversa.

1. categoria (escolha): O que você procura? Escolha a categoria.
  opcoes: Construção (básico) | Elétrica | Hidráulica | Tintas | Ferramentas | Utilidades | Outro
  rotulo: Categoria
2. procura (pergunta): 🧱 Descreva o produto: nome, medida, marca ou cor (ex.: cimento CP-II 50 kg, torneira de cozinha cromada).
  min: 3
  max: 300
  rotulo: Produto
  erro: Escreva um pouco mais sobre o produto (ex.: *tinta acrílica branca 18 L*).
3. quantidade_aprox (pergunta): Qual a quantidade aproximada? (ex.: 10 sacos, 3 metros, 1 unidade)
  min: 1
  max: 60
  rotulo: Quantidade
4. recebimento (escolha): Vai querer entrega ou retirar na loja? O vendedor informa o frete no orçamento.
  opcoes: Entrega | Retirar na loja | Ainda não sei
  rotulo: Entrega/retirada
5. nome: Qual o seu nome?
  com_perfil: Posso usar o nome *{nome}*? Ou escreva outro nome.
6. confirmar: *Confira o pedido de orçamento:*

## Dados obrigatórios

- categoria
- procura: Falta descrever o produto que você procura.
- quantidade_aprox: Falta a quantidade aproximada.
- recebimento
- nome: Falta o seu nome.

## Validações

- nome.min: 2
- nome.max: 60

## Repasse para humano

Troca, devolução, garantia, reclamação e nota fiscal vão direto para um vendedor.

- palavras: atendente, vendedor, vendedora, humano, pessoa
- frases: reclamação, quero reclamar, troca, quero trocar, devolução, quero devolver, garantia, nota fiscal, segunda via

## Proibido

- Dar preço, desconto, condição de pagamento ou frete: tudo isso vem do vendedor.
- Dizer que o produto tem em estoque ou prometer prazo de entrega.
- Indicar quantidade de material para uma obra ou dar orientação técnica de instalação (elétrica, gás, estrutura): o vendedor ou um profissional orienta.
- Pedir CPF, CNPJ, documento, endereço completo, dados de cartão, dados bancários ou dado de saúde no chat: nem o bot nem o roteiro pedem. Se o vendedor precisar (nota fiscal, cadastro, pagamento), ele trata fora do bot.
- Vender produto controlado ou proibido pela política de comércio da Meta (docs/seguranca.md, "Bens proibidos").
