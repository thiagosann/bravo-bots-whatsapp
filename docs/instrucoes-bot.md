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
  MD inválido: o bot fica fora (log `bot_invalido`, sem dado pessoal) e todo cliente que aponta para ele é recusado na
  validação (o número fica em silêncio, o painel não abre). Os outros bots continuam funcionando.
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
---
```

| Campo | Regra |
|---|---|
| `id` | a-z, 0-9 e "-" (2 a 41). **Igual ao nome da pasta.** É o que o cliente põe em `bot: "<id>"`. |
| `nome` | nome do bot (aparece na lista de bots do admin) |
| `ramo` | descrição curta do ramo |
| `versao` | `1.0` ou `1.0.0`. Suba a versão a cada mudança de treinamento (vai no diário). |
| `status` | `teste` ou `producao`. Bot novo nasce `teste`. **Cliente com `status: "producao"` não pode usar bot em `teste`** (recusado na carga). Produção só com o OK do Thiago (regra 2). |

Campo desconhecido no cabeçalho = erro.

### 3.2 Regras gerais

- Seções com estes títulos (acento e maiúscula não importam): `## Tom`, `## Mensagens`, `## Triagem`,
  `## Dados obrigatórios`, `## Repasse para humano`, `## Proibido` (**obrigatórias**), `## Validações` e
  `## Instruções para IA` (opcionais). Seção com outro título ou repetida = erro.
- Itens começam com `- ` ou `1. `. Atributos de uma etapa vêm logo abaixo, com 2 espaços de recuo: `  opcoes: A | B`.
- Quebra de linha dentro de um texto: `\n`. Marcadores entre chaves (`{loja}`, `{n}`...) são trocados pelo motor.
- `<!-- comentário -->` é ignorado. Parágrafo explicativo solto (sem `chave:` no começo) também.
  Uma linha `chave: texto` **sem** o `- ` é erro (evita item esquecido por engano).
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
| `ajuda` | | | |

`{loja}` vale em todas. Os textos de LGPD são do núcleo: o bot pode reescrever, mas o conteúdo (o que é guardado, por
quanto tempo, como apagar) tem de continuar dizendo o mesmo (revisão do `seguranca-bots`).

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
| `- palavras: atendente, humano, pessoa` | a mensagem é só a palavra, ou "quero falar com o/a/um ..." |
| `- frases: falar com o dono, reclamação` | a mensagem inteira é a frase (sem acento, maiúscula ou pontuação) |
| `- escolhas: urgencia = Sim, é urgente` | o cliente escolheu essa opção dessa escolha (várias: separar com `;`) |

Precisa de pelo menos `palavras` ou `frases` (o cliente sempre tem de conseguir chamar uma pessoa). O botão "Falar com
atendente" da lista de produtos continua existindo. O repasse é o do núcleo: avisa a equipe com o link da conversa, o
robô fica em silêncio até `menu` ou "Devolver ao robô".

### 3.9 `## Proibido` (obrigatória)

Lista do que o bot não pode fazer ou prometer. **Limite honesto:** o roteiro só manda os textos escritos no MD, então ele
já não "inventa"; esta lista serve para quem revisa o treinamento e vai para as instruções da IA (quando ligada).

### 3.10 `## Instruções para IA` (opcional, texto livre)

Só é usado se a IA estiver ligada (seção 5).

## 4. Treinar um bot novo em poucas horas

1. **Criar** (1 min): `cd bots/distribuidora && npm run novo-bot -- <id> --ramo "<ramo>" ["Nome do bot"]`.
   Cria `ramos/<id>/instrucoes.md` a partir do modelo comentado, com `status: teste` e versão `0.1.0`.
2. **Escrever a triagem** (1 a 2 h): listar as perguntas que um atendente faz, na ordem. Para cada uma: escolha (opções
   fechadas) ou pergunta (texto livre, com `min`/`max`/`formato`). Se for venda com entrega, usar as etapas do ramo de pedidos.
3. **Dados obrigatórios e repasse** (15 min): o que não pode faltar e quando chamar uma pessoa.
4. **Mensagens e tom** (30 min): saudação, confirmação (`confirmacao`, `confirmacaoNovo`), título do aviso à equipe
   (`equipeTitulo`), `cancelado`, `statusPedido`/`semPedido` se não for "pedido".
5. **Proibido e instruções para IA** (15 min).
6. **Testar** (30 min): `npm test` (o teste "bots do repositório" acusa erro de formato com arquivo e linha). Para o
   roteiro, copiar `test/ramo-generico.test.mjs` com as respostas do ramo novo (conversa simulada, sem a Meta).
7. **Apontar um cliente**: `npm run novo-cliente -- <slug> --bot <id> "Nome"` (nasce `ativo: false`, `status: "teste"`).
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
- Testes só com `fetch` simulado (`test/ia.test.mjs`); nenhuma chamada real foi feita.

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
