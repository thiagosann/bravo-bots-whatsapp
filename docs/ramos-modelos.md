# Modelos de 2º ramo (para o Thiago escolher)

> Pedido do Thiago (12/12/2026): deixar três modelos de 2º ramo prontos para ele escolher, **sem ativar**.
> Situação: os três estão em `bots/distribuidora/ramos/<id>/instrucoes.md` com `status: teste` e versão `0.1.0`.
> **Nenhum cliente real, nenhum número.** Único cliente com esses bots: `clientes/modelo-lanchonete/` (19/12/2026),
> cliente-modelo FICTÍCIO e **inativo** (`ativo: false`, variáveis que não existem na Vercel), só para mostrar uma config
> completa; testes em `test/cliente-modelo.test.mjs`. Ficha para cadastrar um cliente real: `docs/clientes.md` §0.2.
> Feitos só com o que o motor já tem (etapas de pedido e etapas genéricas `pergunta`/`escolha`), sem código novo.
> Testes: `bots/distribuidora/test/ramos-modelos.test.mjs` (14, conversa simulada, sem a Meta).

## 1. A pergunta para o Thiago

**Qual dos três vira o 2º ramo de teste?** (e, se já houver, qual negócio real seria o piloto)

| | A. Lanchonete | B. Salão / barbearia | C. Loja (orçamento) |
|---|---|---|---|
| Bot (`bot:`) | `lanchonete` | `salao-barbearia` | `loja` |
| Tipo de atendimento | `entrega` (entrega ou retirada) | `agendamento` (pedido de horário) | `solicitacao` (pedido de orçamento) |
| O que o bot faz sozinho | Mostra o cardápio da config (até 9 itens na lista), quantidade, "mais algum?", observação do pedido, entrega ou retirada, endereço (ou "retirar no balcão"), total com os preços do cardápio, pagamento (Pix/dinheiro/cartão) e troco, nome, resumo com Confirmar/Corrigir/Cancelar, pedido no painel e aviso à equipe | Lista de serviços da config com o preço de tabela, mais de um serviço, dia e horário **de preferência** (texto livre), profissional de preferência, nome de quem agenda, resumo, pedido no painel e aviso à equipe "confirmar com o cliente" | Categoria (lista), descrição do produto (texto livre), quantidade aproximada, entrega/retirada/ainda não sei, nome, resumo, solicitação no painel e aviso ao vendedor |
| O que fica manual (equipe) | Preparar e entregar; tocar "Pronto / saiu" e "Entregue / retirado" no painel; reclamação, pedido especial, encomenda, alergia | **Conferir a agenda e confirmar o horário pela conversa**; tocar "Horário confirmado" e "Atendido"; remarcar, desmarcar, pacotes, assuntos de saúde | **Preço, estoque, frete e fechamento da venda** pela conversa; tocar "Em atendimento" e "Concluído"; troca, garantia, nota fiscal |
| Preço automático | Sim, só o do cardápio da config | Sim, só o da tabela de serviços (mostrado como total de referência) | Não (nenhum preço) |
| Dados pessoais coletados | Nome, telefone, endereço (se entrega), pedido | Nome de quem agenda, telefone, serviço, preferência de dia | Nome, telefone, descrição do pedido |
| Esforço para ativar (estimativa) | **4 a 6 h** (cardápio, taxa e horário com o dono; teste com os celulares cadastrados) | **3 a 5 h** (tabela de serviços e horário; combinar com a equipe como ela confirma o horário) | **3 a 5 h** (ajustar as categorias numa cópia do bot; combinar quem responde os orçamentos) |
| Risco de frustrar o cliente final | Baixo: é o mesmo roteiro do gás, já muito testado | Médio: o cliente pode achar que marcou; os textos repetem "vamos confirmar o horário com você" | Baixo: a resposta depende da velocidade do vendedor |
| Política da Meta | Sem bebida alcoólica pelo bot até conferir a política de comércio [A CONFIRMAR] | Nada específico encontrado [A CONFIRMAR] | Sem produto controlado/proibido [A CONFIRMAR] |

Estimativas em horas de trabalho da equipe, **sem** o tempo do Thiago na Meta (número, verificação) e sem custo novo:
os três usam o mesmo deploy, o mesmo Redis (com prefixo por cliente) e a mesma conta da Meta. Qualquer custo extra
(número novo, mensagens pagas fora da janela de 24 h) fica [A CONFIRMAR] em `docs/custos.md` e só com o OK do Thiago.

**Sugestão da equipe (para o Thiago decidir):** a **lanchonete** é a de menor risco técnico (reaproveita o roteiro de
pedidos inteiro); a **loja** é a mais simples de explicar ao dono; o **salão** é o que mais ganharia com uma melhoria do
motor (data/hora estruturada), então só vale como piloto se o dono aceitar confirmar o horário à mão.

## 2. Cada modelo em detalhe

### 2.1 Lanchonete (`ramos/lanchonete/instrucoes.md`)

- **Triagem:** produto → quantidade → mais → observação (pergunta, até 200) → entrega ou retirada (escolha: Entrega |
  Retirada) → endereço (etapa do motor) → pagamento → troco → nome → confirmar.
- **Entrega ou retirada:** o motor não tem pergunta condicional. O endereço é sempre perguntado; quem vai retirar
  escreve *retirar no balcão* (o texto da pergunta e o erro dizem isso; "retirada" sozinho é recusado como endereço). O
  endereço fica na etapa `endereco` do motor, e não numa pergunta genérica, porque só os campos do motor são apagados em
  "apagar meus dados" (ver 5.1).
- **Observação:** "Alguma observação do pedido? (ex.: sem cebola, ponto da carne)". Alergia **não** é exemplo nem é
  anotada: a pergunta diz "Alergia ou restrição de saúde: não escreva aqui, escreva *atendente*" (N-32).
- **Repasse:** atendente, humano, pessoa, gerente; frases reclamação, pedido errado, veio errado, pedido atrasado,
  pedido especial, encomenda, pedido para festa, alergia, tenho alergia, sou alérgico(a), intolerância, restrição
  alimentar. Botão "Falar com atendente" sempre na lista.
- **Proibido (resumo):** prazo ou preço fora da config; item fora do cardápio; taxa diferente da config; CPF,
  documento, dados de cartão ou bancários no chat; anotar alergia/restrição de saúde; bebida alcoólica até conferir a
  política da Meta.
- **LGPD:** aviso próprio ("nome, telefone, pedido e, se for entrega, o endereço por até {dias} dias"), `apagarPergunta`,
  `apagarFeito` e `apagarPendente` falando de endereço (mantêm os marcadores obrigatórios).
- **Painel:** "Pronto / saiu" e "Entregue / retirado". Ao cliente: "está pronto! Se for entrega, já saiu...".

### 2.2 Salão / barbearia (`ramos/salao-barbearia/instrucoes.md`)

- **Triagem:** produto (= serviço, lista da config) → mais → preferência de dia e horário (pergunta, 4 a 120, erro
  próprio) → profissional de preferência (pergunta, 2 a 60) → nome de quem agenda → confirmar.
- **Sem agenda real:** a pergunta, o título do resumo, a confirmação ("Ainda NÃO está marcado: vamos confirmar o horário
  com você") e o aviso à equipe ("PEDIDO DE HORÁRIO #n (confirmar com o cliente)") deixam claro que a equipe confirma à
  mão. O "Horário confirmado" do painel manda ao cliente "foi confirmado pela equipe, como combinado na conversa".
- **Nome:** "Qual o seu nome (de quem está agendando)?": o atendido pode ser uma criança; o bot registra só o responsável
  (N-32).
- **Saúde:** o bot não pergunta. O aviso de privacidade diz "Não pedimos documento nem informação de saúde; se precisar,
  fale com a equipe". Não promete "não registrar" (o histórico de conversas guarda o texto). Frases alergia, gravidez,
  saúde etc. chamam uma pessoa.
- **Repasse:** atendente, humano, pessoa, recepção; remarcar, desmarcar, mudar meu horário, reclamação, dia da noiva,
  evento, orçamento e as de saúde.
- **Proibido (resumo):** dizer que está marcado; prometer horário, profissional ou duração; preço fora da tabela; CPF,
  documento, foto, cartão, banco ou saúde; pedir o nome do atendido; conselho de saúde ou estética.

### 2.3 Loja (`ramos/loja/instrucoes.md`)

- **Triagem:** categoria (escolha de 7: Construção (básico), Elétrica, Hidráulica, Tintas, Ferramentas, Utilidades,
  Outro) → descrição do produto (pergunta, 3 a 300, erro próprio) → quantidade aproximada (pergunta, até 60) → entrega,
  retirar na loja ou ainda não sei (escolha) → nome → confirmar. Grava `tipo: "solicitacao"`.
- **Sem preço:** resumo e aviso à equipe não têm valor nenhum; a confirmação diz "Um vendedor responde por aqui com
  preço, disponibilidade e frete".
- **Dados de pagamento e documento:** **nem o bot nem o roteiro pedem CPF, CNPJ, documento, dados de cartão ou dados
  bancários no chat.** Se o vendedor precisar (nota fiscal, cadastro, pagamento), ele trata fora do bot (N-32). Endereço
  completo também não é pedido pelo bot: o vendedor pede na conversa se for entrega.
- **Repasse:** atendente, vendedor(a), humano, pessoa; reclamação, troca, devolução, garantia, nota fiscal, segunda via.
- **Categorias:** as opções de uma `escolha` ficam no MD, não na config. Para uma loja de outro tipo (variedades,
  autopeças), copiar o bot (`npm run novo-bot`) e trocar a linha `opcoes:`.

## 3. Exemplos de config de cliente FICTÍCIO (não criar em `clientes/`)

Só para mostrar o formato. Nada disto está ativo. O teste `ramos-modelos.test.mjs` lê os três blocos abaixo deste
arquivo e confere que cada um passa no `validarCliente` (e que nasce `ativo: false`); as conversas do teste usam
clientes parecidos, criados só na memória.

```js
// clientes/lanche-bom/config.js (FICTÍCIO)
export default {
  slug: "lanche-bom", nome: "Lanche Bom", ativo: false, status: "teste", bot: "lanchonete", fuso: "America/Fortaleza",
  env: { phoneId: "WA_PHONE_ID__LANCHE_BOM", token: ["WA_TOKEN__LANCHE_BOM", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LANCHE_BOM",
    pix: "PIX_CHAVE__LANCHE_BOM", senhaPainel: "PAINEL_SENHA__LANCHE_BOM" },
  produtos: [
    { id: "xburguer", nome: "X-burguer", preco: 25.0, apelidos: ["xis", "hamburguer"] },
    { id: "xsalada", nome: "X-salada", preco: 28.0 },
    { id: "batata", nome: "Batata frita (porção)", preco: 18.0 },
    { id: "refri", nome: "Refrigerante lata", preco: 6.0 },
  ],
  pagamentos: [{ id: "pix", nome: "Pix" }, { id: "dinheiro", nome: "Dinheiro", troco: true }, { id: "cartao", nome: "Cartão (maquininha)" }],
  // taxa 0: o motor soma a taxa em TODO pedido (também na retirada); ver 5.2
  entrega: { taxa: 0, previsao: "40 a 60 min (entrega) ou 20 min (retirada)", area: "Centro e bairros vizinhos" },
  horario: { semana: { ter: [["18:00", "23:30"]], qua: [["18:00", "23:30"]], qui: [["18:00", "23:30"]], sex: [["18:00", "23:59"]],
    sab: [["18:00", "23:59"]], dom: [["18:00", "23:30"]] }, aceitarAgendado: false },
  modeloAviso: null, retencaoDias: 90, conversas: true, retencaoConversasDias: 30,
  privacidade: { contato: "", link: "" }, textos: {}, ia: { ativa: false },
};
```

```js
// clientes/barbearia-do-ze/config.js (FICTÍCIO)
export default {
  slug: "barbearia-do-ze", nome: "Barbearia do Zé", ativo: false, status: "teste", bot: "salao-barbearia", fuso: "America/Fortaleza",
  env: { phoneId: "WA_PHONE_ID__BARBEARIA_DO_ZE", token: ["WA_TOKEN__BARBEARIA_DO_ZE", "WHATSAPP_TOKEN"],
    equipe: "EQUIPE_WA__BARBEARIA_DO_ZE", senhaPainel: "PAINEL_SENHA__BARBEARIA_DO_ZE" },
  // "produtos" = serviços (até 9 aparecem na lista), com o preço de tabela
  produtos: [
    { id: "corte", nome: "Corte masculino", preco: 35.0, apelidos: ["cabelo"] },
    { id: "barba", nome: "Barba", preco: 25.0 },
    { id: "corte_barba", nome: "Corte + barba", preco: 55.0 },
    { id: "sobrancelha", nome: "Sobrancelha", preco: 15.0 },
  ],
  entrega: { taxa: 0, previsao: "" }, // exigido pelo motor quando há produtos; não é usado por este bot
  horario: { semana: { ter: [["09:00", "19:00"]], qua: [["09:00", "19:00"]], qui: [["09:00", "19:00"]], sex: [["09:00", "20:00"]],
    sab: [["08:00", "17:00"]] }, aceitarAgendado: true },
  modeloAviso: null, retencaoDias: 90, conversas: true, retencaoConversasDias: 30,
  privacidade: { contato: "", link: "" }, textos: {}, ia: { ativa: false },
};
```

```js
// clientes/casa-do-construtor/config.js (FICTÍCIO)
export default {
  slug: "casa-do-construtor", nome: "Casa do Construtor", ativo: false, status: "teste", bot: "loja", fuso: "America/Fortaleza",
  env: { phoneId: "WA_PHONE_ID__CASA_DO_CONSTRUTOR", token: ["WA_TOKEN__CASA_DO_CONSTRUTOR", "WHATSAPP_TOKEN"],
    equipe: "EQUIPE_WA__CASA_DO_CONSTRUTOR", senhaPainel: "PAINEL_SENHA__CASA_DO_CONSTRUTOR" },
  // sem produtos, pagamentos nem entrega: o bot não tem essas etapas
  horario: { semana: { seg: [["07:00", "17:30"]], ter: [["07:00", "17:30"]], qua: [["07:00", "17:30"]], qui: [["07:00", "17:30"]],
    sex: [["07:00", "17:30"]], sab: [["07:00", "12:00"]] }, aceitarAgendado: true },
  modeloAviso: null, retencaoDias: 90, conversas: true, retencaoConversasDias: 30,
  privacidade: { contato: "", link: "" }, textos: {}, ia: { ativa: false },
};
```

## 4. Como ativar o escolhido (depois do OK do Thiago)

1. **Config** (dentro de `bots/distribuidora`): `npm run novo-cliente -- <slug> --bot <lanchonete|salao-barbearia|loja> "Nome do negócio"`.
   Nasce `ativo: false`, `status: "teste"` e só com os blocos que o bot usa (o teste confere: lanchonete com produtos,
   pagamentos e entrega; salão com produtos e entrega; loja sem nenhum dos três). Preencher como nos exemplos da seção 3.
2. **Variáveis na Vercel (quem cola é o Thiago; valores nunca no repositório):** `WA_PHONE_ID__<SLUG>`,
   `EQUIPE_WA__<SLUG>`, `PAINEL_SENHA__<SLUG>` (20+ caracteres); opcionais `WA_TOKEN__<SLUG>` e, na lanchonete,
   `PIX_CHAVE__<SLUG>`. `<SLUG>` = slug em maiúsculas com `_`.
3. **Número:** no início, o número de teste da Meta e os celulares cadastrados (regra 2). Número próprio do negócio só com
   o OK do Thiago (e o custo, se houver, aprovado; [A CONFIRMAR] em `docs/custos.md`).
4. **Teste:** `npm test` verde; conversa real com os celulares cadastrados; roteiro do `qa-bots`; revisão do
   `seguranca-bots` (LGPD, texto do aviso com o contato e o link de privacidade do negócio).
5. **Ligar:** `ativo: true` na config (ainda `status: "teste"`). Produção (`status: producao` no MD **e** na config) só
   com o OK do Thiago.
6. Registrar no diário a versão do bot e o resultado dos testes.

## 5. Limites do motor que apareceram (e o que cada ramo precisaria para ficar melhor)

### 5.1 Achado de LGPD (para o `seguranca-bots`): RESOLVIDO em 2026-12-12

Era: "apagar meus dados" anonimizava só os campos do motor (`ANONIMO` em `lib/store.js`); as respostas das perguntas
genéricas (`respostas`: observação, preferência de horário, descrição do produto, defeito...) ficavam no pedido.

Agora `anonimizarPedido` (`lib/store.js`) também troca o **valor** de cada resposta genérica pelo marcador `"apagado"`
(o rótulo fica, para o painel mostrar "• Observações: apagado"). Vale nos dois caminhos: pedido já concluído (na hora) e
pedido em aberto (regra BUG-06: fica com `apagarAposConcluir` e é anonimizado quando o painel marca entregue/cancelado).
Histórico de conversas, sessão, marcas e fila de falhas do contato já eram apagados na hora; a chave de idempotência do
pedido (`pk:`) passou a usar hash (podia levar o telefone). Painel e admin seguem normais com pedido anonimizado.

Teste: `test/lgpd-respostas.test.mjs`: para lanchonete, salão/barbearia, loja e `_exemplo-teste`, uma conversa grava um
valor pessoal único numa resposta genérica, depois "apagar meus dados" e conclusão pelo painel; a varredura de **todas**
as chaves do Redis simulado do cliente (nome e valor) não acha o valor, o nome de perfil nem o telefone. Desfazer a
correção derruba os 5 testes. A orientação continua: nenhum modelo pede dado pessoal em pergunta genérica.

### 5.2 Por ramo

| Ramo | Limite de hoje | Melhoria no motor | Esforço estimado |
|---|---|---|---|
| Lanchonete | Sem pergunta condicional: o endereço é perguntado também na retirada ("retirar no balcão") | Atributo `se: modo = Entrega` nas etapas (pular quando não vale) | 1 a 2 d |
| Lanchonete | A taxa de entrega da config é somada em todo pedido, inclusive na retirada (exemplo usa taxa 0) | Taxa só quando a resposta de uma escolha for "Entrega" | 0,5 d (junto do condicional) |
| Lanchonete | A linha do Pix na confirmação diz "Se preferir, pague na entrega" também na retirada | Texto da linha do Pix como chave de mensagem | 0,5 d |
| Lanchonete | Sem tamanho, sabores, adicionais nem meia a meia (cada variação vira um item do cardápio) | Etapa de "adicionais" por produto, com preço | 3 a 5 d |
| Salão | Sem agenda: dia e horário são texto livre (validação só de tamanho) | Tipo `(data)` com `formato: dd/mm` e `futuro: sim`; depois `(agendamento)` com vagas da config e checagem no banco (store novo, custo do Redis a revisar) | 1 d / 3 a 5 d |
| Salão | Botão da lista diz "Ver produtos" e a seção "Produtos" (texto fixo no motor) | Rótulo do botão e da seção como chave de mensagem | 0,5 d |
| Salão | Total aparece como soma de serviços (preço de tabela) | Opção para esconder o total quando não há pagamento | 0,5 d |
| Loja | Categorias ficam no MD (uma cópia do bot por tipo de loja) | `opcoes` vindas da config do cliente (`opcoes: config.categorias`) | 1 d |
| Loja | Sem foto (lista de material, foto da peça) | Aceitar mídia numa etapa (guardar o id da Meta, com retenção e LGPD) | 2 a 3 d |
| Todos | Repasse por frase só quando a mensagem é só a frase ("tenho alergia a camarão" não dispara); comando com pontuação/emoji ainda falha em alguns casos (BUG-39/42/43 do QA) | Busca da frase dentro da mensagem para gatilhos de risco (saúde, reclamação) | 0,5 a 1 d |
| Todos | ~~Opções de escolha digitadas precisam do texto inteiro ou do número~~ **Resolvido na 0.9.0 (BUG-45):** vale frase curta com uma palavra parecida (plural, uma letra, mesma raiz de 5+ letras) com **uma só** opção ("vou retirar" = Retirada, "construção" = Construção (básico), "quero tintas" = Tintas); frase com "não" nunca escolhe | — | feito |

## 6. Por que não há modelo de clínica/saúde nem de advocacia

- **Clínica, consultório, laboratório, farmácia, estética com procedimento (saúde):** a triagem desses negócios coleta
  **dado pessoal sensível** (LGPD art. 5º, II e art. 11: sintomas, exames, convênio ligado a tratamento). Isso pede base
  legal específica, minimização, segurança reforçada e retenção curta, e a regra 3 do `CLAUDE.md` proíbe dado sensível
  no bot. Produtos médicos e de saúde também aparecem na lista de bens proibidos da política da Meta
  (`docs/seguranca.md` §5) [A CONFIRMAR o alcance para serviços].
  **O que seria preciso para um dia fazer:** (1) decisão do Thiago e do negócio sobre o escopo (só horário, sem
  conteúdo de saúde); (2) parecer jurídico sobre base legal e termo de consentimento; (3) no motor: anonimizar
  `respostas` (5.1, resolvido), histórico de conversas desligado ou com retenção mínima, gatilho de repasse por palavra de saúde
  dentro da mensagem e um tipo `(data)`; (4) revisão do `seguranca-bots` e da política da Meta para serviços de saúde;
  (5) contrato de operador com o negócio.
- **Advocacia:** conflita com a **regra 6 do `CLAUDE.md`** (o projeto do escritório Caio Medeiros é separado; qualquer bot
  para o escritório passa por decisão do Caio e pela frente Plataforma) e com a regra 3 (o relato de um caso costuma ter
  dado sensível). Há ainda sigilo profissional e as regras de publicidade da OAB (`docs/seguranca.md` §6;
  `docs/analise-bot-unico.md` §2.d, item E2).
  **O que seria preciso:** decisão do Caio sobre escopo (só horário/triagem sem conteúdo de caso), local de
  armazenamento, controlador, retenção e contrato; passar pela frente Plataforma; conferir Provimento da OAB e Código de
  Ética [A CONFIRMAR]; repositório, banco e contas separados. Nada disso foi iniciado.
