---
id: __ID__
nome: __NOME__
ramo: __RAMO__
versao: 0.1.0
status: teste
atendimento: solicitacao
---

<!--
MODELO de bot. Não edite este arquivo: rode `npm run novo-bot -- <id> --ramo "<ramo>"` e edite a cópia em
ramos/<id>/instrucoes.md. Formato completo, campo a campo: docs/instrucoes-bot.md.

Regras do formato (o motor recusa o arquivo se não seguir):
- Cabeçalho entre "---": id (igual ao nome da pasta), nome, ramo, versao (ex.: 1.0.0), status (teste ou producao) e
  atendimento (entrega | retirada | agendamento | solicitacao). Bot novo nasce "teste". "producao" só com o OK do Thiago
  (cliente em produção não pode usar bot em teste).
- atendimento escolhe os textos padrão de LGPD (aviso de privacidade, "apagar meus dados"), as mensagens de status ao
  cliente e os rótulos do painel. "entrega" fala de endereço e entrega (precisa da etapa endereco); "solicitacao" (este
  modelo) fala de "os dados do seu atendimento" e "Em andamento"/"Concluída". Para trocar, use as chaves da seção
  Mensagens (avisoPrivacidade, apagarPergunta, statusSaiu, statusEntregue, painelSaiu, painelEntregue...): os textos de
  LGPD só aceitam a troca se mantiverem os marcadores obrigatórios (docs/instrucoes-bot.md §3.4).
- Marcador que a chave não aceita ({cliente}, {Loja}...) é erro; textos acima do limite do WhatsApp (1024 em botões e
  listas, 4096 em texto) também.
- Seções com estes títulos exatos: ## Tom, ## Mensagens, ## Triagem, ## Dados obrigatórios, ## Repasse para humano,
  ## Proibido (obrigatórias) e ## Validações, ## Instruções para IA (opcionais). Título diferente = erro.
- Itens começam com "- " (ou "1. "). Texto com quebra de linha: escreva \n. {loja} = nome do cliente.
- Comentários HTML como este bloco são ignorados. Parágrafos soltos de explicação também.
- NADA de preço, horário, endereço, telefone, chave Pix ou senha aqui: isso é da config de cada cliente.
-->

# __NOME__

## Tom

<!-- Como o bot fala. Usado como guia para quem escreve as mensagens e, se a IA estiver ligada, como contexto dela. -->
Cordial, direto e curto, em português do Brasil. Trata o cliente por "você". Um emoji só quando ajuda.

## Mensagens

<!--
Textos padrão. Chaves aceitas: lista em docs/instrucoes-bot.md (as mesmas de lib/textos.js, menos as das etapas,
que ficam na Triagem). Chave que não aparece aqui usa o texto padrão do motor. A config do cliente pode trocar
qualquer uma em `textos`.
-->
- saudacao: Olá! 👋 Aqui é a {loja}.
- cancelado: Atendimento cancelado. Quando quiser, é só mandar *oi*. 👍
- corrigirPergunta: O que você quer corrigir? O resto fica como está.
- confirmacao: ✅ Solicitação *#{n}* registrada! Nossa equipe responde por aqui assim que possível.
- confirmacaoNovo: Para uma nova solicitação, é só mandar *oi*.
- equipeTitulo: 📋 *NOVA SOLICITAÇÃO #{n}*
- statusPedido: 📋 Sua solicitação *#{n}*: {status}.
- semPedido: Não encontrei uma solicitação recente sua por aqui. Para começar, mande *oi*.
<!--
Textos que dependem do tipo de atendimento (padrão do "solicitacao" já serve; descomente para trocar):
- statusSaiu: 📋 Sua solicitação *#{n}* está em andamento.
- statusEntregue: ✅ Solicitação *#{n}* concluída. Obrigado!
- painelSaiu: Em andamento
- painelEntregue: Concluída
- avisoPrivacidade: 🔒 Guardamos seu nome, telefone e os dados do seu atendimento por até {dias} dias, só para atender você. Para apagar, escreva *apagar meus dados*{contato}.{link}
-->

## Triagem

<!--
Perguntas, na ordem. Termina sempre em "confirmar" (o texto dele é o título do resumo).
Etapas genéricas (qualquer ramo):
  - <id> (escolha): Pergunta?            com "  opcoes: A | B | C" (2 a 10; até 3 viram botões)
  - <id> (pergunta): Pergunta?           texto livre; "  min: 5", "  max: 300", "  formato: numero" (opcionais)
  Atributos opcionais das duas: "  rotulo: Nome curto" (aparece no resumo e no aviso à equipe) e "  erro: texto".
Etapas do ramo de pedidos (precisam de produtos/pagamentos na config do cliente):
  produto, quantidade, mais, endereco, referencia, pagamento, troco, nome, confirmar
  (ex.: "- endereco: Qual o endereço?"; a ordem e as dependências estão em docs/instrucoes-bot.md).
-->
1. assunto (escolha): Sobre o que você quer falar?
  opcoes: Orçamento | Dúvida | Outro assunto
  rotulo: Assunto
2. descricao (pergunta): Conte em poucas palavras o que você precisa.
  min: 5
  max: 300
  rotulo: Descrição
3. nome: Qual o seu nome?
  com_perfil: Posso usar o nome *{nome}*? Ou escreva outro nome.
4. confirmar: *Confira a sua solicitação:*

## Dados obrigatórios

<!-- Sem estes, o resumo não aparece e nada é registrado; o bot pergunta o que falta com a mensagem ao lado. -->
- assunto: Falta escolher o assunto.
- descricao: Falta contar o que você precisa.
- nome: Falta o seu nome.

## Validações

<!-- Opcional. Limites do motor: endereco.min/max, referencia.max, nome.min/max, troco.max, quantidade.max -->
- nome.max: 60

## Repasse para humano

<!--
Quando chamar uma pessoa. "palavras": a mensagem é só a palavra, "quero falar com o/a ...", ou frase curta (até 60
caracteres) com pedido ("preciso de um atendente", "atendente por favor"). "frases": a mensagem inteira ou uma mensagem
curta que a contém. "escolhas": opção de uma escolha da Triagem que passa direto para a equipe (ex.: assunto = Reclamação).
-->
- palavras: atendente, humano, pessoa

## Proibido

<!-- O que o bot não pode fazer nem prometer. Vai para as instruções da IA (se ligada) e para quem revisa o bot. -->
- Prometer preço, prazo ou resultado que não esteja na config do cliente.
- Pedir dado além do necessário (nada de CPF, documento ou dado de cartão).

## Instruções para IA

<!-- Opcional. Só é usado se a IA estiver ligada (hoje ela só ajuda a entender pedidos no ramo de pedidos). -->
