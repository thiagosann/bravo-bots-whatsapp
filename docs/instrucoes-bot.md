# Instruções do bot (treinamento em Markdown)

> Decisão do Thiago (dez/2026): o "treinamento" de cada bot fica num arquivo Markdown de instruções, lido pelo motor.
> Código em `bots/distribuidora/` (mesma unidade de deploy e mesmo projeto Vercel). Formato abaixo, campo a campo.

## 1. Três camadas

| Camada | Onde | O que tem | Quem mexe |
|---|---|---|---|
| **Núcleo** (igual para todos) | `api/`, `lib/` | webhook, sessão, envio, painel, conversas, LGPD (aviso, apagar dados), horário, limites por contato, resiliência (fila de falhas), comandos globais (`menu`, `voltar`, `cancelar`, `horário`, `ajuda`, `cadê meu pedido`, `apagar meus dados`) | dev-bots, com teste |
| **Bot** = ramo | `ramos/<id>/instrucoes.md` | tom, mensagens padrão, triagem (perguntas em ordem), dados obrigatórios, validações, repasse para humano, o que não pode fazer, instruções para a IA | quem treina o bot (sem código) |
| **Cliente** = negócio | `clientes/<slug>/config.js` | qual bot usa (`bot`), `status`, produtos/preços, horário, área, taxa, pagamentos, nomes das variáveis da Vercel, textos pontuais (`textos`), IA (`ia`) | quem cadastra o cliente |

Prioridade de um texto: `textos` da config do cliente > MD do bot (`## Mensagens` e `## Triagem`) > padrão do motor (`lib/textos.js`).

Vários clientes podem usar o mesmo bot (ex.: duas distribuidoras com o bot `gas-agua`, cada uma com seus produtos e preços).

## 2. Onde fica e como é carregado

```
bots/distribuidora/
  ramos/
    gas-agua/instrucoes.md        # bot da distribuidora de gás e água (status: teste)
    _modelo/instrucoes.md         # modelo comentado usado pelo `npm run novo-bot` (não é carregado)
    _exemplo-teste/instrucoes.md  # ramo fictício só dos testes (não é carregado nem publicado)
  lib/instrucoes.js               # parser (sem dependências)
  lib/bots.js                     # registro: lê ramos/*/instrucoes.md uma vez, na carga da função
```

- Na carga, `lib/bots.js` lê cada `ramos/<id>/instrucoes.md` (pastas começadas por `_` ficam fora) e passa no parser.
  MD inválido: o bot fica fora (log `bot_invalido` com o id do bot e, para cada cliente que aponta para ele, o slug do
  cliente; sem dado pessoal) e todo cliente que aponta para ele é recusado na validação (o número fica em silêncio, o painel
  não abre). Cada mensagem que chega a esse número gera de novo o log `bot_invalido` com `bot` e `cliente` (N-25), e o
  checklist do admin aponta o MD do bot, não a config do cliente (BUG-26). Os outros bots continuam funcionando.
- O `npm test` falha se algum bot do repositório for inválido ou se um cliente apontar para bot inexistente: erro de
  formato aparece antes do deploy.
- Deploy: `vercel.json` empacota `ramos/**` nas funções (`functions › includeFiles`); `.vercelignore` tira `ramos/_*/`.
  O MD **não é servido** publicamente (só `public/` é estático). Conferido no ar no deploy
  `dpl_BeYriCyK58QAt3SQwAJW6zcmp2oQ` (06/12/2026): `/ramos/gas-agua/instrucoes.md`, `/ramos/`, `/ramos/_modelo/...`,
  `/lib/instrucoes.js` = 404; `GET /api/webhook` = 403 (a função carregou os bots; sem a pasta `ramos/` daria 500).

## 3. Formato

### 3.1 Cabeçalho (front-matter)

```
---
id: gas-agua
nome: Bot de Gás e Água
ramo: Distribuidora de gás e água (pedidos com entrega)
versao: 1.0.0
status: teste
atendimento: entrega
---
```

| Campo | Regra |
|---|---|
| `id` | a-z, 0-9 e "-" (2 a 41). **Igual ao nome da pasta.** É o que o cliente põe em `bot: "<id>"`. |
| `nome` | nome do bot (aparece na lista de bots do admin) |
| `ramo` | descrição curta do ramo |
| `versao` | `1.0` ou `1.0.0`. Suba a versão a cada mudança de treinamento (vai no diário). |
| `status` | `teste` ou `producao`. Bot novo nasce `teste`. **Cliente com `status: "producao"` não pode usar bot em `teste`** (recusado na carga). Produção só com o OK do Thiago (regra 2). |
| `atendimento` | `entrega`, `retirada`, `agendamento` ou `solicitacao` (BUG-23/24). Escolhe os textos padrão de LGPD (aviso de privacidade, "apagar meus dados"), as mensagens de status ao cliente, os rótulos do painel e a confirmação (tabela em §3.4.1). `entrega` exige a etapa `endereco`. Sem o campo, o motor deduz: com `endereco` = `entrega`; com `produto` e sem endereço = `retirada`; sem `produto` = `solicitacao`. O `_modelo` já vem com `solicitacao`; declare sempre. |

Campo desconhecido no cabeçalho = erro.

### 3.2 Regras gerais

- Seções com estes títulos (acento e maiúscula não importam): `## Tom`, `## Mensagens`, `## Triagem`,
  `## Dados obrigatórios`, `## Repasse para humano`, `## Proibido` (**obrigatórias**), `## Validações` e
  `## Instruções para IA` (opcionais). Seção com outro título ou repetida = erro.
- Itens começam com `- ` ou `1. `. Atributos de uma etapa vêm logo abaixo, com 2 espaços de recuo: `  opcoes: A | B`.
- Quebra de linha dentro de um texto: `\n`. Marcadores entre chaves (`{loja}`, `{n}`...) são trocados pelo motor.
  **Marcador que a chave não aceita é erro na carga** (BUG-22/D7), com a lista dos válidos daquela chave, ex.:
  `marcador desconhecido {cliente} em "saudacao" (válidos aqui: {loja})`. Antes ele chegava ao cliente escrito literalmente.
- Chaves e ids sem acento: `- saudação:` dá `chave inválida "saudação": use sem acento (ex.: saudacao)` (BUG-25).
- `<!-- comentário -->` é ignorado. Parágrafo explicativo solto (sem `chave:` no começo) também.
  Uma linha `chave: texto` **sem** o `- ` é erro (evita item esquecido por engano).
- **Tamanho (N-17):** o arquivo tem no máximo **64 KB** e cada linha no máximo **2000 caracteres** (uma mensagem é uma
  linha, com `\n` para quebrar). Acima disso o bot é recusado na carga com erro claro (só ele fica fora; os outros bots e
  clientes continuam). O parser lê títulos e itens por operações de texto, sem expressão regular com retrocesso.
- **Limite do WhatsApp (BUG-29):** cada texto tem de caber no tipo de mensagem em que vai: **1024** caracteres no corpo de
  botões/lista (perguntas de `escolha`, `produto`, `quantidade`, `mais`, `referencia`, `pagamento`, `troco`, `nome` com
  perfil, `apagarPergunta`, `corrigirPergunta`, `produtoAmbiguo`), **4096** em texto (o resto), **24** nos rótulos do
  painel. O tamanho conta cada marcador no **tamanho máximo** depois de trocado: `{loja}` 60, `{dias}` 3, `{contato}` 212,
  `{link}` 311, `{n}` 9, `{quando}` 13, `{hora}` 5, `{sufixo}` 16, `{texto}` 40, `{total}`/`{valor}`/`{troco}`/`{preco}` 16,
  `{entrega}` 40, `{pedidos}` 60, `{previsao}` 60, `{agendado}` 24, `{status}` 60, `{produto}` 60, `{nome}` 60 (a config do
  cliente é limitada a esses tamanhos: nome 60, produto 60, previsão 60, área 120, contato 200, link 300). Também são
  conferidas as mensagens montadas com mais de um texto: saudação + aviso de fechado/devolvido + 1ª pergunta (1024 se for
  botões/lista), `numeroNoProduto`/`produtoNaoAchado` + `perguntaProduto`, `apagarFeito` + `apagarPendente`, confirmação +
  linha do Pix + `confirmacaoNovo`. **Margens documentadas:** `{itens}` (pergunta "mais algum?") conta como 300; se o pedido
  for maior, o motor resume os itens ("• N itens de M produtos — R$ X") para caber em 1024. O título do resumo
  (`confirmar`) vai até 200; o resto do corpo é o próprio resumo, que se encurta sozinho.
- Nada de preço, horário, endereço, telefone, chave Pix, senha ou token no MD: isso é da config/variáveis do cliente.

### 3.3 `## Tom` (obrigatória, texto livre)

Como o bot fala. Serve de guia para quem escreve as mensagens e vai como contexto para a IA (se ligada). O motor não
"interpreta" o tom: as respostas são as mensagens escritas abaixo.

### 3.4 `## Mensagens` (obrigatória)

`- chave: texto`. Chave fora da lista = erro (`chave de mensagem desconhecida`). Chave que não aparece usa o texto padrão
do motor (`lib/textos.js`). Os textos das etapas não ficam aqui, e sim na Triagem.

| Chave | Marcadores | Chave | Marcadores |
|---|---|---|---|
| `saudacao` | `{loja}` | `produtoAmbiguo` | `{texto}` |
| `atendente` | | `qtdInvalida` | `{max}` |
| `atendenteSemAviso` | | `enderecoIncompleto` | |
| `atendenteDeNovo` | | `enderecoLongo` | |
| `cancelado` | | `trocoQuanto` | |
| `fechadoAgendado` | `{quando} {hora} {sufixo}` | `trocoSoValor` | |
| `fechadoSemPedido` | `{quando} {hora}` | `trocoExato` | `{valor}` |
| `fechouNoMeio` | `{quando} {hora}` | `trocoMenor` | `{total}` |
| `avisoPrivacidade` (LGPD) | `{dias} {contato} {link}` | `faltaTroco` | |
| `apagarPergunta` (LGPD) | | `trocoNaoServe` | `{total} {troco}` |
| `apagarFeito` (LGPD) | `{n}` | `nomeOutro` | |
| `apagarDesistiu` (LGPD) | | `corrigirPergunta` | |
| `apagarDesistiuContinua` (LGPD) | | `corrigirItens` | |
| `apagarPendente` (LGPD) | `{pedidos}` | `respostaCurta` | `{min}` |
| `statusSaiu` | `{n}` | `respostaNumero` | |
| `statusEntregue` | `{n}` | `escolhaInvalida` | |
| `expirou` | | `confirmacao` | `{n} {previsao}` |
| `devolvido` | | `confirmacaoAgendado` | `{n} {agendado}` |
| `numeroNoProduto` | | `confirmacaoNovo` | |
| `produtoNaoAchado` | `{texto}` | `equipeTitulo` | `{n}` |
| `longoDemais` | `{oque} {max}` | `statusPedido` | `{n} {status}` |
| `semPedido` | | `limiteMensagens` | |
| `limitePedidos` | `{n}` | `naoEntendi` | |
| `ajuda` | | `painelSaiu` (rótulo, até 24) | |
| `painelEntregue` (rótulo, até 24) | | `qtdInteira` | `{max}` |
| `pedidoCancelado` | `{n}` | `trocoUmValor` | |
| `cancelarSaiu` | `{n}` | `nadaCancelar` | |

Chaves novas da 0.8.1: `qtdInteira` (quantidade "2,5" ou "-1", BUG-34/35), `trocoUmValor` (troco "300 ou 500", BUG-37; o
"-50" usa `trocoSoValor`, BUG-36) e as três do "cancelar" depois do pedido confirmado (BUG-40): `pedidoCancelado` (o pedido
estava "novo" e foi cancelado de fato: painel em Cancelado, equipe avisada), `cancelarSaiu` (já tinha saído: o robô não
cancela, marca o pedido no painel e avisa a equipe, que fala com o cliente) e `nadaCancelar` (sem pedido recente que ainda dê
para cancelar). `agendamento` e `solicitacao` têm versões próprias das três; `retirada`, de `cancelarSaiu`.

`{loja}` vale em todas. Qualquer outro marcador fora da coluna = erro na carga (BUG-22).

`painelSaiu`/`painelEntregue` são os rótulos dos dois botões de status do painel (e o nome do status em "cadê meu pedido",
em minúsculas). `statusSaiu`/`statusEntregue` são as mensagens que o cliente recebe quando a equipe toca neles.

**Textos de LGPD protegidos (N-18).** Podem ser reescritos (no MD ou em `textos` da config do cliente), mas só são aceitos se
mantiverem os marcadores e frases obrigatórios abaixo (comparação sem acento e sem maiúscula); senão o bot (ou o cliente) é
recusado na carga com `"<chave>" é texto de LGPD: ... (falta: ...)`. A revisão do conteúdo continua com o `seguranca-bots`.

| Chave | Tem de conter |
|---|---|
| `avisoPrivacidade` | `{dias}`, `{contato}`, `{link}` e "apagar meus dados" |
| `apagarPergunta` | "apagar" |
| `apagarFeito` | `{n}` e "apagad" (apagados/apagado) |
| `apagarPendente` | `{pedidos}` e "apagad" |
| `apagarDesistiu`, `apagarDesistiuContinua` | "nada foi apagado" |

O aviso de privacidade sai **numa mensagem de texto própria** (até 4096), logo depois da primeira resposta ao contato novo:
nunca é cortado nem empurrado para fora do corpo de 1024 dos botões/lista por uma saudação longa.

#### 3.4.1 Textos padrão por tipo de atendimento (BUG-23/24)

Prioridade de um texto: `textos` da config > MD do bot > **padrão do tipo de atendimento** > padrão do motor (`lib/textos.js`).
`entrega` usa o padrão do motor (fala de endereço e entrega). Os outros trocam estes textos (`PADROES_ATENDIMENTO` em
`lib/textos.js`):

| Tipo | Aviso de privacidade | Botões do painel | Ao cliente (status) |
|---|---|---|---|
| `entrega` | "Para entregar, guardamos seu nome, telefone, endereço e pedido..." | Saiu para entrega / Entregue | "saiu para entrega" / "entregue" |
| `retirada` | "Para preparar o seu pedido, guardamos seu nome, telefone e os dados do pedido..." | Pronto para retirar / Retirado | "pronto para retirada" / "retirado" |
| `agendamento` | "Guardamos seu nome, telefone e os dados do seu atendimento..." (neutro) | Confirmado / Concluído | "agendamento confirmado" / "atendimento concluído" |
| `solicitacao` | o mesmo neutro | Em andamento / Concluída | "solicitação em andamento" / "concluída" |

Fora do `entrega`, também mudam `apagarPergunta`, `apagarFeito`, `apagarPendente` (sem "endereço"), `confirmacao`,
`confirmacaoAgendado` e `fechadoAgendado` (sem "entregue"); `agendamento` e `solicitacao` mudam ainda `statusPedido`,
`semPedido`, `equipeTitulo`, `confirmacaoNovo`, `cancelado`, `pedidoCancelado`, `cancelarSaiu` e `nadaCancelar`
(`retirada` muda `cancelarSaiu`). O que o bot escrever na `## Mensagens` continua valendo por cima.

### 3.5 `## Triagem` (obrigatória): as perguntas, em ordem

Cada item é uma etapa. Termina sempre em `confirmar` (o texto dele é o título do resumo).

**Etapas do ramo de pedidos** (o motor já sabe fazer; o texto ao lado é a pergunta):

| Etapa | O que faz | Marcadores do texto | Atributos |
|---|---|---|---|
| `produto` | lista de produtos da config (até 9 + "Falar com atendente"), nome digitado ou apelido | `{loja}` | |
| `quantidade` | botões 1/2/3 ou número (até `quantidade.max`). Sem ela: 1 unidade | `{produto} {preco}` | |
| `mais` | "quer mais algum?" (volta ao produto). Sem ela: um produto só | `{itens}` | |
| `endereco` | texto (rua, número e bairro) ou localização; mostra `entrega.area` da config | | |
| `referencia` | ponto de referência, com botão Pular | | |
| `pagamento` | botões com as formas da config; mostra o total | `{total} {entrega}` | |
| `troco` | só quando a forma tem `troco: true`; valida contra o total | | |
| `nome` | nome de quem recebe (oferece o nome do perfil) | | `com_perfil:` texto com `{nome}` |
| `confirmar` | resumo + Confirmar / Corrigir / Cancelar | | |

Item sem texto (`- referencia`) usa o texto padrão do motor.

Dependências (o parser recusa se não seguir): `quantidade` logo depois de `produto`; `mais` logo depois de `quantidade`
(ou de `produto`, sem quantidade); `referencia` logo depois de `endereco`; `troco` logo depois de `pagamento`;
`pagamento` depois de `produto`; `confirmar` por último. Fora isso, os blocos podem trocar de ordem (ex.: `nome` antes do
`endereco`) e qualquer etapa pode ser tirada (desligada). Etapa repetida ou desconhecida = erro.

**Etapas genéricas** (qualquer ramo, sem código novo):

```
1. aparelho (escolha): Qual aparelho precisa de conserto?
  opcoes: Geladeira | Fogão | Máquina de lavar | Outro
  rotulo: Aparelho
2. defeito (pergunta): Descreva o defeito em poucas palavras.
  min: 5
  max: 200
  rotulo: Defeito
3. cep (pergunta): Qual o CEP (só números)?
  formato: numero
```

| Tipo | Como o cliente responde | Atributos |
|---|---|---|
| `(escolha)` | botão (até 3 opções, título até 20 caracteres) ou lista (4 a 10, até 24); também pelo texto da opção ou pelo número dela | `opcoes:` (obrigatório, separadas por `\|`), `rotulo:`, `erro:` |
| `(pergunta)` | texto livre | `min:` (padrão 1), `max:` (padrão 200, até 1000), `formato: texto \| numero`, `rotulo:`, `erro:` |

- `id`: a-z, 0-9 e `_`, até 30, diferente dos nomes das etapas do motor. Na sessão a etapa vira `g:<id>`.
- `rotulo` (até 24): aparece no resumo (`📝 Defeito: ...`), no aviso à equipe, no painel e no menu "Corrigir".
- `erro`: texto próprio quando a resposta não vale (senão `escolhaInvalida`, `respostaCurta`, `longoDemais`, `respostaNumero`).
- As respostas ficam na sessão e, ao confirmar, no pedido (`respostas: [{id, rotulo, valor}]`). Ramo sem `produto`
  grava o pedido com `tipo: "solicitacao"`: mesma numeração, mesmo painel, mesmo aviso à equipe, mesmos prazos de LGPD.

### 3.6 `## Dados obrigatórios` (obrigatória)

`- dado: mensagem quando faltar`. Dados aceitos: `produtos`, `endereco`, `pagamento`, `nome` (do motor) e o `id` de
qualquer pergunta/escolha da Triagem. Cada dado tem de ser coletado por uma etapa ativa (senão erro). Sem a mensagem, o
motor usa "Falta responder: <rótulo>.".

É a validação central (BUG-01/02): o resumo só aparece, e o pedido só é criado, com todos os dados obrigatórios. Faltou
algo, o bot mostra a mensagem e pergunta só aquilo, na ordem da Triagem. `pagamento` também confere o troco.

### 3.7 `## Validações` (opcional)

`- chave: número`. Padrões do motor entre parênteses: `endereco.min` (8), `endereco.max` (200), `referencia.max` (120),
`nome.min` (2), `nome.max` (60), `troco.max` (20), `quantidade.max` (20, até 99). Inteiros de 1 a 1000. Outra chave = erro.
Os limites das perguntas genéricas ficam nos atributos delas (`min`, `max`, `formato`).

### 3.8 `## Repasse para humano` (obrigatória)

| Chave | Gatilho |
|---|---|
| `- palavras: atendente, humano, pessoa` | a mensagem é só a palavra, ou "quero falar com o/a/um ..."; ou, em mensagem curta (até 60 caracteres), a palavra vem depois de um pedido ("preciso de um atendente", "me passa pra um atendente", "pode chamar uma pessoa") ou seguida só de cortesia ("atendente por favor", "atendente urgente") |
| `- frases: falar com o dono, reclamação` | a mensagem inteira é a frase, ou uma mensagem curta (até 60 caracteres) que contém a frase como palavras inteiras ("tenho alergia a camarão") |
| `- escolhas: urgencia = Sim, é urgente` | o cliente escolheu essa opção dessa escolha (várias: separar com `;`) |

Tudo comparado sem acento, maiúscula, pontuação ou emoji ("Atendente!!", "atendente 🙏"; BUG-39/42/43). Texto acima de 60
caracteres que só cita a palavra não chama ninguém, e a palavra solta no meio de um nome ou endereço também não ("Maria
Pessoa", "Rua Pessoa Anta, 120"): por isso uma frase curta e específica é melhor gatilho que uma palavra comum.

Precisa de pelo menos `palavras` ou `frases` (o cliente sempre tem de conseguir chamar uma pessoa). O botão "Falar com
atendente" da lista de produtos continua existindo. O repasse é o do núcleo: avisa a equipe com o link da conversa, o
robô fica em silêncio até `menu` ou "Devolver ao robô".

### 3.9 `## Proibido` (obrigatória)

Lista do que o bot não pode fazer ou prometer. **Limite honesto (N-26):** "Proibido" é **orientação** para a IA e para quem
revisa o treinamento, **não é filtro**: o roteiro não confere as mensagens contra esta lista. Ele já não "inventa" porque só
manda os textos escritos no MD; a lista vai para as instruções da IA (quando ligada). Não vender ao cliente como bloqueio.

### 3.10 `## Instruções para IA` (opcional, texto livre)

Só é usado se a IA estiver ligada (seção 5).

## 4. Treinar um bot novo em poucas horas

1. **Criar** (1 min): `cd bots/distribuidora && npm run novo-bot -- <id> --ramo "<ramo>" ["Nome do bot"]`.
   Cria `ramos/<id>/instrucoes.md` a partir do modelo comentado, com `status: teste` e versão `0.1.0`.
2. **Escrever a triagem** (1 a 2 h): listar as perguntas que um atendente faz, na ordem. Para cada uma: escolha (opções
   fechadas) ou pergunta (texto livre, com `min`/`max`/`formato`). Se for venda com entrega, usar as etapas do ramo de pedidos.
3. **Dados obrigatórios e repasse** (15 min): o que não pode faltar e quando chamar uma pessoa.
4. **Mensagens e tom** (30 min): declarar `atendimento:` no cabeçalho (§3.1). Saudação, confirmação (`confirmacao`,
   `confirmacaoNovo`), título do aviso à equipe (`equipeTitulo`), `cancelado`, `statusPedido`/`semPedido` se não for
   "pedido". **Bot sem entrega (D7):** revisar `avisoPrivacidade`, `apagarPergunta`, `apagarFeito`, `apagarPendente`,
   `statusSaiu`, `statusEntregue`, `painelSaiu` e `painelEntregue`: o padrão do tipo (§3.4.1) já é coerente; se reescrever,
   os de LGPD têm de manter os marcadores obrigatórios (§3.4).
5. **Proibido e instruções para IA** (15 min).
6. **Testar** (30 min): `npm test`. Todo bot de `ramos/<id>/` (pastas sem `_`) já é **carregado e validado sozinho** pelo
   teste "bots do repositório" (`test/instrucoes.test.mjs`): erro de formato aparece com arquivo e linha, sem escrever teste
   nenhum (D6). Para testar o **roteiro** do bot novo (conversa simulada, sem a Meta), copiar `test/ramo-generico.test.mjs`:
   ele registra o bot com `registrarBot(lerBotDeArquivo(...))` e um cliente fictício próprio (phone id, equipe e senha
   fictícios); troque o caminho do MD, o cliente e as respostas.
7. **Apontar um cliente**: `npm run novo-cliente -- <slug> --bot <id> "Nome"` (dentro de `bots/distribuidora`; nasce
   `ativo: false`, `status: "teste"` e só com os blocos que o bot usa). `npm test` de novo: tem de continuar verde (o teste do
   `novo-cliente` não depende mais da lista real de clientes, BUG-21 resolvido).
8. **Revisão**: `qa-bots` (roteiro de conversa) e `seguranca-bots` (dados coletados = o mínimo; LGPD). Registrar a versão no diário.
9. **Produção** só com o OK do Thiago: `status: producao` no MD e na config do cliente.

## 5. IA opcional (desligada por padrão)

`lib/ia.js`. Liga só com as **três** coisas: `IA_ATIVA=1` e `ANTHROPIC_API_KEY` nas variáveis da Vercel (quem cola é o
Thiago) **e** `ia: { ativa: true }` na config do cliente. Faltou qualquer uma: nada muda.

- Quando é chamada: só na escolha de produto (ramo de pedidos), com texto livre que o roteiro sozinho não resolve
  (nenhum ou mais de um produto achado), sem comando e sem cumprimento curto. "oi" e "botijão" não chamam a IA.
- O que vai: o texto da mensagem (até 500 caracteres) + `## Instruções para IA`, `## Tom`, `## Proibido` e o catálogo
  do cliente. **Não vai** telefone, nome do perfil nem endereço.
- O que volta: `{intencao: pedido|atendente|outro, itens: [{id, qtd}]}` (saída em JSON com esquema). Itens fora do
  catálogo ou com quantidade inválida são descartados. O roteiro continua: anota os itens, pergunta "mais algum?",
  endereço, pagamento... e pede a confirmação. "atendente" vira o repasse normal.
- Modelo `claude-haiku-5-5`, API de Messages por `fetch`, tempo limite curto (`IA_TIMEOUT_MS`, padrão 2500 ms, entre
  500 e 8000). Timeout, erro HTTP, recusa ou resposta fora do formato = `null` e o roteiro segue como sem IA (log
  `ia_falhou` só com o motivo).
- Custo: cada chamada é cobrada pela Anthropic; preço **[A CONFIRMAR]** em `docs/custos.md`. Ligar só com o valor
  aprovado pelo Thiago (regra 4) e com o cliente avisado no termo de dados (o texto da mensagem vai para a Anthropic).
- **Tetos de custo (N-20), preparados com a IA ainda desligada:** por cliente por dia (`ia.maxPorDia`, padrão 100), por
  contato por dia (`ia.maxPorContatoDia`, padrão 5) e disjuntor (`ia.disjuntorFalhas` falhas seguidas, padrão 5, pausam a IA
  por `ia.pausaMin` minutos, padrão 10; log `ia_pausada`). Acima do teto a API não é chamada (log `ia_bloqueada` com o
  motivo) e o roteiro segue normal. Contadores do dia (chamadas, falhas, bloqueadas, pausada) em `/admin/clientes`, só números.
- **Sem nova chamada na mesma mensagem (N-22):** o resultado da IA fica guardado por id de mensagem (7 dias, só
  `{intencao, itens}` já filtrados, sem texto do cliente); reenvio da Meta e "Reprocessar" do painel usam o guardado.
- Testes só com `fetch` simulado (`test/ia.test.mjs`, `test/senhas-ia.test.mjs`); nenhuma chamada real foi feita.

## 6. Limites honestos e como acrescentar etapas

- O motor sabe as etapas do ramo de pedidos e dois tipos genéricos (`pergunta` e `escolha`). Isso já cobre triagem,
  cadastro, pedido de orçamento, abertura de chamado (o `_exemplo-teste` prova: aparelho, urgência, defeito, CEP e nome,
  terminando numa solicitação registrada e repassada, sem mudar o motor).
- Não sabe ainda: agenda com horários livres, data/hora validada, mídia (foto/documento), consulta a sistema externo,
  pergunta condicional ("se escolheu X, pergunte Y"), cálculo de preço fora do ramo de pedidos.
- Para acrescentar um **tipo genérico novo** (ex.: `(data)`):
  1. `lib/instrucoes.js`: incluir o tipo em `TIPOS_GENERICOS` e os atributos em `ATRIBUTOS_GENERICOS`, com a validação
     dos atributos no laço da Triagem.
  2. `lib/fluxo.js`: em `perguntaGen` (como perguntar) e em `responderGenerica` (como validar e o que gravar em
     `respostas[id]`). Navegação, voltar, corrigir, resumo, dados obrigatórios, pedido, painel e aviso à equipe já
     funcionam para qualquer etapa genérica.
  3. Mensagens de erro novas em `lib/textos.js` (viram chaves aceitas no MD automaticamente).
  4. Teste de conversa simulada (`test/ramo-generico.test.mjs` como base) e esta página.
  Exemplos: `(data)` com `formato: dd/mm` e `futuro: sim`; `(agendamento)` com faixas de horário da config do cliente e
  checagem de vaga no banco (este precisa de store novo e revisão de custo do Redis).
- Para uma **etapa nova do motor** (com lógica própria, como `troco`): função de pergunta, `case` no `passoBase`, entrada em
  `ETAPAS_MOTOR`/`CHAVE_DA_ETAPA`, bloco em `BLOCO` (corrigir) e regra de ordem em `validarOrdem`.

## 7. Exemplo completo

`bots/distribuidora/ramos/_exemplo-teste/instrucoes.md` (ramo fictício, só testes) e o bot real
`bots/distribuidora/ramos/gas-agua/instrucoes.md`. Lista para o admin: `listarBots()` e `listarClientes()` em
`lib/registro.js` (só booleanos sobre variáveis, nunca valores).
