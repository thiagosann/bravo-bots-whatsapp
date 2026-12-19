# Arquitetura da plataforma de bots de WhatsApp (Bravo)

> Versão 1 · 2026-12-01 · `arquiteto-bots`. Documento de proposta: nada aqui muda o código nem o bot no ar.
> Ligados a este: `dados.md` (entidades, banco, retenção), `integracoes.md` (Meta, Pix, IA), `custos.md`, `seguranca.md`, `roadmap.md`.
> Regra de fonte: fato técnico da Meta sem link oficial em developers.facebook.com está marcado **[A CONFIRMAR]**; preço não aparece aqui (fica em `custos.md`).

---

## 1. Visão

Um **motor único** de atendimento no WhatsApp (API oficial da Meta, Cloud API) que serve **vários clientes por configuração**, sem código específico por cliente. O primeiro cliente é a distribuidora de gás e água (teste); depois outros comércios de pedido e entrega; no futuro, o atendimento do escritório Caio Medeiros (instância separada, ver 4.6).

Princípios que guiam as escolhas abaixo:

| Princípio | Consequência prática |
|---|---|
| Simples primeiro | Roteiro fixo com botões e listas. IA só como camada opcional para entender texto livre (fase IA do roadmap). |
| Um motor, vários clientes | Tudo que muda entre clientes (catálogo, textos, horários, entrega, pagamento, destino, atendentes) vive em `clientes/<slug>/`. O motor não conhece nomes de clientes. |
| Nenhum dado de um cliente visível para outro | Cada cliente tem seu próprio espaço de dados (banco/projeto ou, no mínimo, namespace) e suas próprias credenciais. O tenant é resolvido **uma vez**, na entrada, e carregado em todo o caminho. |
| Roteiro testável sem a Meta | A decisão da conversa continua sendo uma função pura (`passo`), testada por conversas simuladas. |
| Fonte única | O repositório é a fonte; a Vercel recebe o que está aqui. Configuração de cliente também é versionada (exceto credenciais e dados pessoais, que ficam em variáveis da Vercel). |

---

## 2. O que está no ar (motor multi-cliente, v0.3 · 2026-12-01)

- **Motor multi-cliente** em `bots/distribuidora/` (a pasta continua sendo a unidade de deploy do projeto Vercel `bot-distribuidora-teste`, time Bravo Home, plano Hobby), banco **Upstash Redis** (a ligar pelo Thiago), WhatsApp **Cloud API** (número de teste da Meta). Primeiro cliente configurado: `distribuidora-teste`.
- Endereços: webhook `https://bot-distribuidora-teste.vercel.app/api/webhook` (um para todos os clientes), painel `https://bot-distribuidora-teste.vercel.app/painel/<slug>` (senha do cliente; `/painel` redireciona para o cliente padrão).

### Fluxo de uma mensagem (hoje)
Meta → `POST /api/webhook` (assinatura HMAC obrigatória) → para cada `value`: cliente = config cujo `phone_number_id` (variável cujo nome está na config) é igual a `value.metadata.phone_number_id` (desconhecido = log sem dado pessoal e silêncio) → `statuses[]` (`failed` = log com código + contador; aviso à equipe recusado = reenvio por modelo) → `messages[]` **todas, em ordem**: dedupe → sessão no Redis `t:<slug>:` → `passo(sessão, entrada, cfg)` → envio pelo número/token do cliente → grava. Pedido confirmado → trava + chave idempotente → grava (índice do dia e índice do contato) → confirma ao cliente → avisa a equipe (texto livre; se recusado, modelo `aviso_novo_pedido`).

### Peças
| Peça | Arquivo | Papel |
|---|---|---|
| Webhook | `api/webhook.js` | verificação (GET), assinatura (obrigatória), cliente por `phone_number_id`, lote em ordem, status `failed`, aviso à equipe com modelo, apagar dados do titular |
| Painel | `api/painel.js` | `/painel/<slug>`: Basic auth com a senha do cliente, limite de tentativas por IP (hash), CSRF, dias anterior/próximo, total do dia, status (Saiu/Entregue avisam o cliente), contador de avisos que falharam |
| Roteiro | `lib/fluxo.js` + `lib/textos.js` | `passo(s, e, cfg)` puro, guiado pelo bot do cliente (ordem/ativação das etapas, dados obrigatórios, validações, repasse); textos: config do cliente > MD do bot > padrão; voltar, Corrigir por item, sim/não, cancelar, horário, aviso de privacidade |
| Bots (ramos) | `ramos/<id>/instrucoes.md`, `lib/instrucoes.js`, `lib/bots.js` | treinamento de cada bot em Markdown (tom, mensagens, triagem, dados obrigatórios, validações, repasse, proibido, instruções para IA); parser sem dependências lido na carga; MD inválido = bot fora e clientes dele recusados. Formato: `docs/instrucoes-bot.md` |
| IA opcional | `lib/ia.js` | desligada; com `IA_ATIVA`+`ANTHROPIC_API_KEY`+`ia.ativa` extrai itens de texto livre (Messages API, `claude-haiku-5-5`, timeout curto, queda silenciosa para o roteiro) |
| Registro p/ admin | `lib/registro.js` | `listarBots()`, `listarClientes()` (variáveis só como booleano) |
| Clientes | `lib/clientes.js`, `clientes/index.js`, `clientes/<slug>/config.js` | config em JS só com dados (nomes de variáveis, nunca valores); validação; índice `phone_number_id → cliente`; contexto por cliente |
| Horário | `lib/horario.js`, `lib/tempo.js` | aberto/fechado e próxima abertura no fuso do cliente; dia do painel no fuso do cliente |
| Banco | `lib/store.js` | prefixo obrigatório `t:<slug>:`; sessão 2 h; ids de mensagem 7 dias; pedidos/índices pelo prazo `retencaoDias` contado da criação; contadores 90 dias; sem Redis cai para memória (só teste) |
| Envio/entrada | `lib/wa.js` | texto, botões, lista (≤ 10 linhas), modelo; lê todas as mensagens do lote |
| Logs | `lib/log.js` | JSON por evento, sem telefone/nome/endereço/texto |
| Novo cliente / bot | `scripts/novo-cliente.mjs`, `scripts/novo-bot.mjs`, `clientes/_modelo/config.js`, `ramos/_modelo/instrucoes.md` | `npm run novo-cliente -- <slug> --bot <id>`; `npm run novo-bot -- <id> --ramo "<ramo>"`; guias em `docs/clientes.md` e `docs/instrucoes-bot.md` |
| Testes | `test/*.test.mjs` | `node:test`, conversas simuladas sem a Meta, incluindo isolamento entre dois clientes |

Variáveis (só nomes): gerais `WHATSAPP_TOKEN`, `VERIFY_TOKEN`, `APP_SECRET`, `WHATSAPP_API_VERSION` (opcional, padrão `v25.0`), `KV_REST_API_URL`/`KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_*`); por cliente `WA_PHONE_ID__<SLUG>`, `EQUIPE_WA__<SLUG>`, `PAINEL_SENHA__<SLUG>`, `PIX_CHAVE__<SLUG>` (opcional), `WA_TOKEN__<SLUG>` (opcional). O cliente `distribuidora-teste` aceita também os nomes antigos `WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE`.

Diferenças em relação ao alvo das seções 3 e 4: config em `.js` (permite comentários) em vez de `cliente.json`; um Redis para todos com prefixo por cliente (sem Postgres); processamento ainda síncrono (sem `waitUntil`/fila); painel com senha única por cliente (sem login por atendente); a pasta ainda se chama `bots/distribuidora/` (não `motor/`, para não mexer no Root Directory do projeto).

---

## 3. Componentes (alvo)

```mermaid
flowchart LR
  subgraph Meta
    WA[WhatsApp Cloud API]
  end
  subgraph Vercel["Vercel (motor)"]
    WH["/api/webhook<br/>valida, deduplica, enfileira, 200"]
    PR["processador<br/>(waitUntil ou fila)"]
    FL["fluxo (passo puro)<br/>+ config do cliente"]
    EN["envio (wa.js)<br/>token do cliente"]
    PA["/painel<br/>pedidos, status, (depois) caixa de entrada"]
    SA["/api/saude<br/>checagem"]
  end
  subgraph Dados["Dados por cliente"]
    R[(Redis: sessão, dedupe, trava)]
    PG[(Postgres: pedidos, contatos, eventos)]
  end
  CFG[[clientes/&lt;slug&gt;/cliente.json<br/>versionado no repo]]
  ENV[[Variáveis da Vercel<br/>tokens, senhas, telefones da equipe]]
  WA -- webhook --> WH --> PR --> FL
  PR --> EN --> WA
  PR <--> R
  PR <--> PG
  PA <--> PG
  CFG -.carregada no boot.-> PR
  ENV -.lida por nome.-> PR
```

| Componente | Responsabilidade | Hoje | Alvo |
|---|---|---|---|
| Webhook | Verificação da Meta, assinatura, resolver tenant, deduplicar, responder 200 rápido | faz tudo e processa antes de responder | só valida e entrega ao processador |
| Processador | Carrega sessão, trava por contato, chama `passo`, envia, grava, registra eventos | dentro do webhook | mesmo código, chamado via `waitUntil` (fase 1) ou fila (fase 2) |
| Fluxo | Decide respostas a partir de `(sessão, entrada, config)` | `passo(s, e)` com catálogo importado | `passo(s, e, cfg)` sem nenhum import de cliente |
| Envio | Converte mensagem interna para a API; erros com código | token/ID globais | token e `phone_number_id` do tenant |
| Config de clientes | Catálogo, textos, horários, entrega, pagamentos, destino, atendentes | `catalogo.js` fixo | `clientes/<slug>/cliente.json` validado no carregamento |
| Store | Sessão, dedupe, pedidos | Redis sem prefixo | interface `store(tenant)` com Redis prefixado + Postgres por cliente |
| Painel | Operação da equipe do cliente | Basic auth, pedidos do dia | login por atendente, por tenant; caixa de entrada na fase 2 |
| Observabilidade | Logs estruturados, métricas, alertas | `console.error` solto | ver seção 9 |

---

## 4. Motor multi-cliente

### 4.1 Como o tenant é descoberto
Cada mensagem que chega no webhook traz o identificador do número de WhatsApp que a recebeu (`entry[].changes[].value.metadata.phone_number_id`) **[A CONFIRMAR o nome e a posição do campo na referência oficial de webhooks da Cloud API, developers.facebook.com]**. O motor mantém um índice `phone_number_id → slug` montado a partir dos arquivos de cliente.

Regras:
1. Tenant resolvido **uma vez** no início; tudo depois recebe `ctx = { tenant, cfg, store, wa, log }`. Nenhuma função lê `process.env` de cliente diretamente.
2. `phone_number_id` desconhecido → registra evento `tenant_desconhecido` (sem conteúdo), responde 200 e **não** responde ao remetente.
3. Tenant com `ativo: false` → mesmo tratamento (silêncio + log).
4. Em modo `teste`, o motor só responde a remetentes da lista de teste do cliente (reforça a regra 2 do CLAUDE.md, além da limitação do próprio número de teste da Meta).

### 4.2 Formato da configuração do cliente
Proposta: **um JSON por cliente** em `clientes/<slug>/cliente.json`, validado por um esquema no carregamento (falha de validação = deploy quebra no teste, não em produção).

Por que JSON e não JS: força dados puros (sem lógica escondida por cliente), é validável, e é o mesmo formato que depois pode morar numa tabela `config` do banco quando a equipe do cliente puder editar preços pelo painel. Contra: sem comentários; textos longos ficam menos legíveis (mitigação: `textos.json` separado).

Credenciais e telefones da equipe **não** entram no arquivo: o arquivo guarda o **nome** da variável da Vercel.

```json
{
  "slug": "distribuidora-teste",
  "nome": "Distribuidora (teste)",
  "ativo": true,
  "modo": "teste",
  "fuso": "America/Fortaleza",
  "whatsapp": {
    "phoneNumberId": "<id do número, não é segredo>",
    "tokenEnv": "WA_TOKEN__DISTRIBUIDORA_TESTE",
    "appSecretEnv": "WA_APP_SECRET",
    "versaoApi": "v21.0",
    "remetentesTesteEnv": "TESTE_WA__DISTRIBUIDORA_TESTE"
  },
  "dados": {
    "redisPrefixo": "t:distribuidora-teste:",
    "redisUrlEnv": "KV_REST_API_URL",
    "redisTokenEnv": "KV_REST_API_TOKEN",
    "postgresUrlEnv": null
  },
  "horarios": {
    "semana": { "seg": [["07:00","19:00"]], "ter": [["07:00","19:00"]], "qua": [["07:00","19:00"]],
                "qui": [["07:00","19:00"]], "sex": [["07:00","19:00"]], "sab": [["07:00","13:00"]], "dom": [] },
    "feriados": ["2026-12-25"],
    "foraDoHorario": "aceitar_agendado"
  },
  "catalogo": {
    "categorias": [{ "id": "gas", "nome": "Gás" }, { "id": "agua", "nome": "Água" }],
    "produtos": [
      { "id": "gas13", "nome": "Gás P13 (13 kg)", "preco": 110.0, "categoria": "gas", "ativo": true, "qtdMax": 5 },
      { "id": "agua20", "nome": "Água 20 L (galão)", "preco": 14.0, "categoria": "agua", "ativo": true, "qtdMax": 20 }
    ]
  },
  "entrega": {
    "previsao": "30 a 50 minutos",
    "pedidoMinimo": 0,
    "taxaPadrao": 0,
    "areas": [ { "nome": "Centro", "bairros": ["centro"], "taxa": 0 }, { "nome": "Zona rural", "bairros": [], "taxa": 10, "atende": false } ],
    "seBairroDesconhecido": "aceitar_e_avisar_equipe"
  },
  "pagamentos": [
    { "id": "pix", "nome": "Pix", "chavePixEnv": "PIX_CHAVE__DISTRIBUIDORA_TESTE" },
    { "id": "dinheiro", "nome": "Dinheiro", "pedeTroco": true },
    { "id": "cartao", "nome": "Cartão na entrega" }
  ],
  "destinoPedidos": {
    "whatsappEnv": "EQUIPE_WA__DISTRIBUIDORA_TESTE",
    "modeloAviso": null,
    "painel": true,
    "webhookEnv": null
  },
  "atendimento": {
    "modo": "avisar_equipe",
    "atendentesEnv": "EQUIPE_WA__DISTRIBUIDORA_TESTE",
    "silencioHoras": 2,
    "palavras": ["atendente", "humano", "pessoa"]
  },
  "sessao": { "expiraMinutos": 120, "lembreteMinutos": null },
  "textos": "textos.json"
}
```

| Bloco | O que resolve | O que fica para depois |
|---|---|---|
| `whatsapp` | número, token por cliente, versão da API por cliente | renovação/rotação de token automatizada |
| `dados` | onde ficam os dados do cliente (ver `dados.md`) | provisionamento automático de banco |
| `horarios` | atender ou não, avisar "fora do horário", feriados | horários especiais por data, pausa manual pelo painel ("fechei hoje") |
| `catalogo` | produtos, preço, ativo/inativo, limite de quantidade, categorias (lista da Meta tem limite de linhas, ver 10) | estoque, variações, promoção, foto |
| `entrega` | taxa por área (por bairro digitado), pedido mínimo, área não atendida | taxa por distância a partir da localização (exige geocodificação, custo [A CONFIRMAR]) |
| `pagamentos` | formas aceitas, chave Pix (em variável), troco | Pix com cobrança e confirmação automática (ver `integracoes.md`) |
| `destinoPedidos` | WhatsApp da equipe, painel, opcional webhook para sistema do cliente; `modeloAviso` para avisar fora da janela de 24 h | impressora de cupom, e-mail |
| `atendimento` | modo de atendimento humano (ver 7), atendentes, tempo de silêncio | escala por turno, distribuição entre atendentes |
| `textos` | sobrescreve os textos padrão do motor (saudação, perguntas, confirmação) | textos por idioma, A/B |

O motor traz **textos padrão** (os de hoje em `fluxo.js`) com marcadores (`{loja}`, `{previsao}`, `{total}`); o cliente só escreve o que quer mudar.

### 4.3 Estrutura de pastas alvo

> Estrutura real hoje (06/12/2026), dentro de `bots/distribuidora/` (continua sendo a unidade de deploy do mesmo projeto
> Vercel):
>
> ```
> api/          webhook.js, painel.js, conversas.js                       (núcleo: igual para todos)
> lib/          fluxo, textos, horario, tempo, store, wa, log, clientes   (núcleo)
>               instrucoes.js (parser do MD), bots.js (registro), ia.js (IA opcional), registro.js (listas p/ admin)
> ramos/        <id>/instrucoes.md = BOT (ramo): tom, mensagens, triagem, dados obrigatórios, validações, repasse,
>               proibido, instruções p/ IA. Hoje: gas-agua. _modelo/ e _exemplo-teste/ não carregam nem publicam.
> clientes/     <slug>/config.js = CLIENTE (negócio): bot, status, produtos/preços, horário, área, taxa, pagamentos,
>               nomes das variáveis, textos pontuais, ia. index.js lista os clientes; _modelo/ é o modelo.
> scripts/      novo-cliente.mjs (--bot obrigatório), novo-bot.mjs
> public/       só robots.txt (único estático; ramos/ e lib/ = 404)
> test/         node:test, conversas simuladas (sem Meta, sem Anthropic)
> ```
>
> Três camadas: núcleo (código) → bot (MD por ramo, vários clientes podem usar o mesmo) → cliente (config). Texto final:
> config do cliente > MD do bot > padrão do motor. Detalhes e limites: `docs/instrucoes-bot.md`. O desenho abaixo
> continua sendo o alvo para a separação de pastas (`motor/`), ainda não feita.

```
motor/                      # o código único (um projeto Vercel aponta para cá)
  api/
    webhook.js              # GET verificação; POST: assinatura → tenant → dedupe → processar → 200
    painel.js               # painel por tenant (login), pedidos, status
    saude.js                # checagem para monitor externo
  lib/
    entrada.js              # lerEntrada (payload da Meta → entrada interna), inclui statuses
    wa.js                   # enviar(ctx, to, msg); paraApi
    clientes.js             # carrega clientes/*/cliente.json, valida, índice phone_number_id → slug
    esquema.js              # validação da config
    fluxo/
      passo.js              # passo(s, e, cfg): máquina de estados genérica
      etapas.js             # uma função por etapa
      textos-padrao.json
    horario.js              # aberto(cfg, agora) com fuso do cliente
    store/
      redis.js              # cliente Redis com prefixo obrigatório
      pedidos.js            # interface única; implementação Redis hoje, Postgres depois
    log.js                  # log estruturado sem dado pessoal (ver 9)
clientes/
  _modelo/cliente.json      # modelo comentado no README
  distribuidora-teste/
    cliente.json
    textos.json
testes/                     # (qa-bots) conversas simuladas por cliente, roda contra o motor
bots/distribuidora/         # v0, fica até a migração terminar; depois é removido
```

### 4.4 Migração do bot atual sem quebrá-lo
Cada passo termina com `teste-conversa.mjs` (ou o equivalente do `qa-bots`) produzindo **a mesma saída** de hoje para a distribuidora (teste de referência "golden": grava a saída atual e compara).

| Passo | Mudança | Risco | Como reverter |
|---|---|---|---|
| 0 | Gravar a saída atual do `teste-conversa.mjs` como referência | nenhum | — |
| 1 | Criar `clientes/distribuidora-teste/cliente.json` com os dados de `catalogo.js`; `catalogo.js` passa a só ler o JSON | baixo | voltar o arquivo |
| 2 | `passo(s, e)` → `passo(s, e, cfg)`; `linhasItens/total/resumo` recebem `cfg` | médio (muitas chamadas) | teste de referência pega diferença |
| 3 | `store` vira `store(prefixo)`; distribuidora usa prefixo `t:distribuidora-teste:` | baixo: no teste, sessões (2 h) e pedidos são de teste. Se houver pedido a preservar, script único copia `p:*`/`d:*` para o novo prefixo | prefixo vazio |
| 4 | `wa.enviar` recebe token e `phone_number_id` do tenant; nomes de variável novos **com fallback** para os antigos (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`) | baixo | fallback |
| 5 | Resolver tenant por `phone_number_id`; se só existir um cliente e o campo não vier, usar ele (compatibilidade) | baixo | — |
| 6 | Mover para `motor/` e trocar o "Root Directory" do **mesmo** projeto Vercel, mantendo o domínio `bot-distribuidora-teste.vercel.app` e o webhook cadastrado na Meta **[A CONFIRMAR comportamento do Root Directory na Vercel]** | médio (deploy) | voltar o Root Directory |
| 7 | Remover `bots/distribuidora/` e os fallbacks de variável depois de uma semana estável | baixo | git |

Só depois disso entram: horário de funcionamento, áreas de entrega e trava por contato.

### 4.5 Uma implantação para todos × uma por cliente

| | A. Uma implantação, vários clientes (roteamento por `phone_number_id`) | B. Uma implantação por cliente (mesmo repositório, `CLIENTE=<slug>`) |
|---|---|---|
| Prós | Um deploy, um webhook, um painel; mais simples de operar | Credenciais e banco de um cliente nunca estão no ambiente do outro; falha ou pico isolados |
| Contras | Todas as credenciais no mesmo ambiente; um bug de roteamento pode vazar dados entre clientes | N projetos para manter; o webhook da Meta é configurado por app **[A CONFIRMAR]**, então pode exigir um app da Meta por cliente ou um roteador na frente |
| Custo | um projeto | N projetos (ver `custos.md`) |

**Recomendação:** o código suporta os dois (a resolução de tenant é a mesma; em B o índice só tem um cliente). Começar em **A** para a distribuidora e os próximos comércios, com dados separados por cliente (ver `dados.md`) e testes automáticos de isolamento ("mensagem do número X nunca lê chave do tenant Y"). Usar **B** para quem exigir isolamento total, e obrigatoriamente para o escritório.

### 4.6 Escritório Caio Medeiros
Pela regra 6 do CLAUDE.md, o bot do escritório será **implantação própria** (modo B), com app da Meta, banco e variáveis próprios, sem tocar no repositório `CaioMedeirosAdvocacia` nem no banco `caiomedeiros-plataforma-dev`. O motor é o mesmo; o roteiro jurídico (triagem, agendamento) será outro conjunto de etapas. Decisão do Caio e da frente Plataforma.

---

## 5. Fluxo de uma mensagem (alvo)

```mermaid
sequenceDiagram
  participant C as Cliente final
  participant M as Meta (Cloud API)
  participant W as /api/webhook
  participant P as Processador
  participant R as Redis do tenant
  participant D as Banco do tenant
  participant E as Equipe do cliente
  C->>M: mensagem
  M->>W: POST (assinado)
  W->>W: confere HMAC (obrigatório)
  W->>W: tenant = índice[phone_number_id]
  W->>R: SET dedupe NX (msg id)
  alt repetida
    W-->>M: 200
  else nova
    W-->>M: 200 (rápido)
    W->>P: waitUntil / fila
    P->>R: trava do contato (SET NX PX)
    P->>R: lê sessão
    P->>P: horário? passo(sessão, entrada, cfg)
    opt pedido confirmado
      P->>D: grava pedido (chave idempotente da sessão)
      P->>E: aviso (texto na janela ou modelo aprovado)
    end
    P->>M: respostas ao cliente
    P->>R: grava sessão, libera trava
    P->>P: log estruturado + contadores
  end
  M->>W: statuses (sent/delivered/read/failed) [A CONFIRMAR valores]
  W->>P: atualiza métricas de entrega
```

---

## 6. Máquina de estados da conversa

### 6.1 Etapas de hoje (`lib/fluxo.js`)

```mermaid
stateDiagram-v2
  [*] --> produto: qualquer mensagem sem sessão
  inicio --> produto
  fim --> produto: qualquer mensagem
  produto --> qtd: escolheu produto (lista ou texto)
  produto --> produto: inválido (repete lista)
  qtd --> mais: 1..20
  qtd --> qtd: inválido
  mais --> produto: Adicionar outro
  mais --> endereco: Não, continuar
  endereco --> referencia: localização ou texto ≥ 8
  referencia --> pagamento: texto ou Pular
  pagamento --> troco: dinheiro
  pagamento --> nome: pix / cartão
  troco --> nome
  nome --> confirmar: nome ≥ 2
  confirmar --> fim: Confirmar (gera pedido)
  confirmar --> produto: Corrigir (recomeça do zero)
  humano --> humano: silêncio
```

Comandos globais (valem em qualquer etapa): `menu`, `inicio`, `recomecar`, `novo pedido` → menu; `cancelar` (texto ou botão) → `fim`; `atendente`/`humano`/`pessoa` ou item "Falar com atendente" → `humano` + aviso à equipe. Em `humano` o bot só sai com `menu` (ou quando a sessão expira em 2 h sem mensagens; cada mensagem do cliente renova o prazo).

### 6.2 Propostas para a máquina de estados

| Tema | Hoje | Proposta | Por quê |
|---|---|---|---|
| Expiração | TTL de 2 h no Redis, silencioso | `sessao.expiraMinutos` por cliente; ao voltar depois de expirada com carrinho, "Você tinha um pedido em andamento: continuar ou recomeçar?" (exige guardar o carrinho um pouco mais que a sessão ou um marcador `expirou_em`) | evita perder pedido quase pronto e permite medir abandono |
| Lembrete | não há | opcional `lembreteMinutos` (ex.: 15 min parado em `confirmar` → "Falta só confirmar"). Exige agendamento (fila com atraso, ver 8) e só dentro da janela de 24 h **[A CONFIRMAR]** | recupera abandono; fica para a fase de fila |
| Fora do horário | não há | guarda antes de `passo`: se fechado, conforme `foraDoHorario`: `avisar_e_encerrar` (texto com horário) ou `aceitar_agendado` (segue o roteiro e marca o pedido "para quando abrir") | distribuidora fecha à noite; o cliente precisa saber |
| Corrigir | recomeça do zero | menu "O que corrigir?" (itens, endereço, pagamento, nome) voltando só à etapa | menos atrito |
| Voltar/ajuda | não há | `voltar` (etapa anterior) e `ajuda` (explica comandos) | texto livre comum |
| Área de entrega | não há | depois de `endereco`, identificar bairro (texto) → taxa da área; área não atendida → avisar e oferecer atendente | taxa por cliente |
| Mensagem não suportada | áudio/imagem/figurinha viram "inválido" e repetem a pergunta | resposta padrão "Ainda não entendo áudio/foto; use os botões ou escreva" | evita sensação de bot quebrado |
| Primeira mensagem = atendente | `!s` sempre abre o menu, mesmo se a 1ª mensagem for "atendente" | checar comandos globais antes de criar sessão | pedido explícito do cliente |
| Saída do humano | só `menu` ou 2 h | `silencioHoras` por cliente + atendente pode "devolver ao robô" pelo painel | evita cliente "preso" em silêncio |
| Pedido duplo | se o envio da confirmação falhar depois de gravar o pedido, a sessão não é atualizada e um novo "Confirmar" gera outro pedido | `sessao.id` como chave de idempotência do pedido; gravar sessão `fim` antes de enviar | ver 8 |
| IA (texto livre) | busca simples por nome (`includes`) | camada opcional **antes** de `passo`: transforma "manda 2 gás na rua tal" em escolhas estruturadas que o próprio roteiro confirma; nunca decide sozinha preço ou pedido (ver `integracoes.md`) | simples primeiro |

---

## 7. Atendimento humano

Com a Cloud API, o número do bot **não** fica disponível no aplicativo WhatsApp comum da equipe **[A CONFIRMAR: a Meta tem oferecido "coexistência" com o app WhatsApp Business em alguns casos; verificar na documentação oficial se vale para o nosso caso]**.

| | A. Avisar no WhatsApp da equipe (hoje) | B. Caixa de entrada web no painel |
|---|---|---|
| Como funciona | Bot avisa a equipe com link `wa.me/<cliente>`; equipe chama o cliente **de outro número**; bot fica em silêncio | Painel mostra as conversas em `humano`; atendente responde pela API, **do mesmo número do bot** |
| Prós | zero desenvolvimento; equipe usa o celular que já usa | cliente fala com um número só; histórico no mesmo lugar; vários atendentes; métricas de tempo de resposta |
| Contras | cliente recebe mensagem de número diferente (estranha, pode achar golpe); conversa fora do registro; o aviso à equipe é mensagem livre e pode falhar fora da janela de 24 h | desenvolvimento (lista, conversa, envio, notificação); exige guardar texto das mensagens (dado pessoal, ver `dados.md`); fora da janela de 24 h só com modelo aprovado **[A CONFIRMAR regras da janela]**; equipe precisa deixar o painel aberto ou receber notificação |
| Custo | nenhum além das mensagens | horas de dev; armazenamento; mensagens de modelo fora da janela (ver `custos.md`) |

**Recomendação por fase:**
- **Teste e produção da distribuidora:** A (como hoje), com duas correções: tempo de silêncio configurável e o painel mostrando "clientes aguardando atendente".
- **Multi-cliente:** B como opção por cliente (`atendimento.modo = "caixa_web"`), começando simples: lista de conversas em `humano`, últimas mensagens (retenção curta), campo de resposta, botão "devolver ao robô". Atualização por recarga periódica (como o painel atual), sem tempo real no início.
- **Escritório:** B obrigatório (sigilo e registro), em implantação própria.

---

## 8. Processamento: responder rápido, idempotência e fila

Hoje o webhook processa tudo (Redis, envio de 1 a 3 mensagens, aviso à equipe) **antes** de responder 200. A Meta espera resposta rápida e reenvia em caso de falha/demora **[A CONFIRMAR prazo e política de reenvio na documentação de webhooks]**. Com várias chamadas de rede em série, uma lentidão da Graph API pode estourar o prazo e gerar reenvios (a dedupe evita resposta dobrada, mas não evita trabalho perdido).

### 8.1 Opções

| Opção | Como | Prós | Contras | Limites |
|---|---|---|---|---|
| 1. Síncrono (hoje) | processa e responde | simplíssimo; erro aparece no mesmo log | risco de prazo; sem nova tentativa (sempre 200) | duração máxima da função no plano **[A CONFIRMAR]** |
| 2. `waitUntil` (`@vercel/functions`) | responde 200 e continua o trabalho na mesma invocação | pouca mudança; sem serviço novo | se a função cair, a mensagem se perde; sem nova tentativa automática; sem atraso programado | tempo extra permitido após a resposta **[A CONFIRMAR por plano]** |
| 3. Fila (Upstash QStash) | webhook publica `{tenant, payload}` → QStash chama `/api/processar` (assinado) | novas tentativas automáticas; mensagens com atraso (lembretes, "voltar ao robô"); picos amortecidos | mais uma peça, mais um segredo para verificar; latência extra; custo por mensagem | cota do plano grátis e preço **[A CONFIRMAR, ver custos.md]** |
| 4. Fila própria no Redis + cron | lista no Redis consumida por cron | sem fornecedor novo | cron da Vercel tem frequência limitada no Hobby **[A CONFIRMAR]**; reinventar fila | — |

**Recomendação:** fase de produção da distribuidora com **opção 2** + idempotência abaixo; **opção 3** quando entrarem lembretes, caixa web ou mais de um cliente com volume. Opção 4 descartada.

### 8.2 Idempotência e concorrência
1. **Dedupe por mensagem**: `SET <prefixo>m:<msgId> NX EX 86400` (existe). Proposta: valor `"processando"` → `"ok"` ao fim; com fila, falha apaga a chave para a nova tentativa reprocessar.
2. **Trava por contato**: duas mensagens seguidas do mesmo cliente (ex.: toque duplo no botão) hoje podem ler a mesma sessão e uma sobrescreve a outra. Proposta: `SET <prefixo>lock:<wa> NX PX 10000`; quem não pega espera 200–500 ms e tenta de novo (ou, na fila, agrupar por contato). **Feito na 0.8.1 (BUG-44):** `SET t:<slug>:lk:ct:<wa> 1 NX EX 20` em volta do processamento inteiro de cada mensagem (`api/webhook.js`, `TRAVA_CONTATO`); quem não pega tenta de novo a cada 40 ms por até 4 s; se não conseguir, a mensagem é liberada sem marca de processada e o webhook responde 500 para a Meta reenviar (mesmo caminho do N-2, sem perda nem pedido duplicado). Custo: 2 comandos Redis por mensagem. **0.9.0 (N-39):** a trava guarda um valor aleatório (dono) e só é solta por quem a pegou (script Lua via `EVAL`; sem `EVAL` no plano, GET + comparação + DEL), e o envio à Meta tem prazo de 8 s (`lib/wa.js`, `ENVIO_META`). `contato_ocupado` não vai mais para a fila de falhas (N-40).
3. **Pedido idempotente**: cada sessão ganha `id`; o pedido grava com chave `pedido:sessao:<id>` (NX). Confirmar duas vezes devolve o mesmo pedido.
4. **Ordem das gravações**: gravar sessão `fim` e o pedido **antes** de enviar mensagens; se o envio falhar, o pedido existe e aparece no painel (fonte de verdade) e o erro vai para alerta.
5. **Statuses da Meta**: o webhook também recebe atualizações de entrega (`value.statuses`) **[A CONFIRMAR estrutura]**; hoje são descartadas ("sem mensagem"). Proposta: usar para métricas e para detectar falha de entrega do aviso à equipe.

---

## 9. Observabilidade

### 9.1 Logs estruturados (sem dado pessoal)
Uma linha JSON por evento, via `log.js`:

```json
{"ts":"2026-12-01T15:35:00Z","nivel":"info","evento":"etapa","tenant":"distribuidora-teste","contato":"h:3f9a1c","etapa_de":"pagamento","etapa_para":"troco","msg":"wamid:…a91","ms":412}
```

| Pode | Não pode |
|---|---|
| slug do tenant, etapa, tipo de mensagem, código de erro da Meta, duração, id da mensagem, número do pedido | telefone, nome, endereço, referência, localização, texto digitado, chave Pix, tokens |
| contato como **hash** HMAC do telefone com segredo por tenant (permite seguir uma conversa sem expor o número) | stack trace com payload inteiro |

Hoje `console.error("aviso distribuidora falhou", to, …)` grava o telefone da equipe e `console.error("erro ao processar", err)` pode carregar conteúdo; corrigir na migração.

### 9.2 Métricas (por tenant e por dia)
Contadores simples no Redis (`<prefixo>f:<dia>:<nome>` com `INCR`, TTL 90 dias) e, com Postgres, consulta à tabela de eventos.

| Métrica | Como medir |
|---|---|
| Conversas iniciadas | sessão criada |
| Pedidos confirmados, ticket médio | pedido gravado |
| **Abandono por etapa** (funil) | contador "alcançou etapa X"; abandono em X = alcançou X − alcançou X+1 (inclui sessões que expiraram) |
| Pedidos para atendente | transição para `humano` |
| Fora do horário | guarda de horário acionada |
| Erros de envio | por código da Meta (`e.code` já é capturado em `wa.js`) |
| Entrega | statuses enviados/entregues/lidos/falhos, principalmente do aviso à equipe |
| Latência | ms do webhook ao último envio |
| Status do pedido | tempo novo → saiu → entregue (vem do painel) |

Um bloco "Hoje" no painel mostra esses números ao cliente; o detalhe fica para a Bravo.

### 9.3 Alertas (para a Bravo)

| Alerta | Gatilho | Por quê |
|---|---|---|
| **Aviso de pedido não entregue à equipe** | envio falhou ou status `failed` | pedido pode ficar esquecido; é o mais crítico |
| Erros de envio em sequência | ≥ N falhas em 10 min (ex.: token expirado) | bot mudo |
| Assinatura inválida | qualquer ocorrência em produção | tentativa de abuso ou segredo errado |
| Silêncio | nenhum webhook em X horas dentro do horário de atendimento | webhook desligado/assinatura da Meta cancelada |
| Tenant desconhecido | `phone_number_id` sem config | número novo apontado sem configuração |

Canal sugerido: mensagem por modelo aprovado para o número da Bravo, ou e-mail; checagem externa em `/api/saude`. Ferramenta e custo (Vercel Log Drains, serviço de monitoramento) **[A CONFIRMAR em custos.md]**.

---

## 10. Limites e riscos

| Risco / limite | Impacto | Mitigação | Fonte |
|---|---|---|---|
| Janela de 24 h: mensagem livre só para quem escreveu nas últimas 24 h | **o aviso de pedido à equipe (texto livre) pode falhar** se o número da equipe não falou com o bot nas últimas 24 h; atendimento B também | modelo de mensagem aprovado (utilidade) para o aviso; painel como fonte de verdade; alerta de falha | **[A CONFIRMAR]** em `integracoes.md` |
| Número de teste da Meta só envia para destinatários cadastrados (quantidade limitada) | teste com poucas pessoas | lista de remetentes de teste na config | **[A CONFIRMAR]** |
| Limites de mensagens interativas (3 botões, 10 linhas de lista, títulos de 20/24 caracteres, corpo 1024) | com mais de 9 produtos a lista corta itens **sem aviso** (`slice(0,10)` + "Falar com atendente") | categorias (lista em duas etapas) ou várias seções; validação da config acusa excesso | **[A CONFIRMAR]** limites oficiais |
| Limites de vazão/qualidade do número (tiers, avaliação de qualidade) | bloqueio ou limitação do número | roteiro claro, opt-out ("parar"), sem mensagem ativa sem modelo | **[A CONFIRMAR]** |
| Token temporário da Meta expira | bot para de responder | token permanente de usuário de sistema na produção; alerta de erro de autenticação | **[A CONFIRMAR]** |
| Plano Hobby da Vercel é para uso não comercial | produção da distribuidora precisa de plano pago | decisão de custo do Thiago | **[A CONFIRMAR]** termos e preço em `custos.md` |
| Cota grátis do Upstash | acima dela, bloqueio ou cobrança | contadores; `pedidosDoDia` hoje faz 1 + N leituras por carga do painel (a cada 20 s) | **[A CONFIRMAR]** |
| Concorrência de mensagens do mesmo contato | sessão sobrescrita | trava por contato (8.2) | código |
| Vazamento entre clientes | gravíssimo (LGPD, contrato) | tenant resolvido uma vez, prefixo obrigatório no store, bancos separados, teste automático de isolamento | `dados.md` |
| Golpe "pedido falso" / spam | pedidos inválidos | limite de pedidos por contato/hora; confirmação pela equipe | — |

---

## 11. Pontos frágeis no código de hoje (propostas, sem alterar código)

| # | Onde | Fragilidade | Proposta | Prioridade |
|---|---|---|---|---|
| 1 | `webhook.js` `assinaturaOk` | `APP_SECRET` ausente = aceita qualquer POST; qualquer um que saiba a URL pode simular mensagens e gerar pedidos/avisos | obrigatório fora do modo local; sem segredo → 500 e alerta | **alta** (antes de produção) |
| 2 | `store.js` `cmd` | sem variáveis do Redis cai para memória **silenciosamente**; na Vercel cada invocação perde sessões e pedidos | memória só com `NODE_ENV=test`/flag explícita; em produção, falhar alto | **alta** |
| 3 | `store.js` | chaves sem prefixo de tenant; `pedido:seq` global | prefixo `t:<slug>:` obrigatório; contador por tenant | alta (multi-cliente) |
| 4 | `store.js` `novoPedido` | INCR + SET + LPUSH + EXPIRE em chamadas separadas (não atômico); `d:<dia>` é lista: status mudado reescreve só `p:<n>`, ok, mas relatório além do dia exige varrer listas | `MULTI`/pipeline do Upstash; para relatório, Postgres (`dados.md`) | média |
| 5 | `store.js` `pedidosDoDia` | 1 + N GETs a cada recarga do painel (20 s) | `MGET` ou pipeline | média |
| 6 | `store.js` `hojeISO` | UTC−3 fixo (certo para Fortaleza hoje, errado para cliente em outro fuso ou se houver horário de verão) | `Intl.DateTimeFormat` com `cfg.fuso` | média |
| 7 | `wa.js` | versão da Graph API fixa em `v21.0` (mudável por variável global); versões são descontinuadas periodicamente **[A CONFIRMAR calendário oficial]** | versão por tenant na config + revisão periódica no roadmap | média |
| 8 | `painel.js` `autorizado` | Basic auth com uma senha para todos; ignora usuário; comparação não é de tempo constante; sem limite de tentativas; POST sem proteção CSRF; sem saída (logout) | curto prazo: comparação em tempo constante e limite de tentativas; multi-cliente: login por atendente (link mágico ou senha com hash), sessão em cookie `HttpOnly`/`SameSite`, papéis | alta antes de cliente real |
| 9 | `webhook.js` `processar` | `catch` engole erro: cliente fica sem resposta e ninguém é avisado | mensagem padrão "tive um problema, tente de novo" + log/alerta | média |
| 10 | `webhook.js` | só processa `messages[0]` de cada `change` | iterar todas | baixa **[A CONFIRMAR se a Meta agrupa]** |
| 11 | `webhook.js` | ordem: grava pedido → envia → grava sessão; falha no envio deixa sessão em `confirmar` e permite pedido duplicado | 8.2 itens 3 e 4 | média |
| 12 | `webhook.js` `GET` | `verify_token` comparado com `===` | tempo constante (baixo risco) | baixa |
| 13 | `fluxo.js` produto por texto | `norm(p.nome).includes(t)`: "a" escolhe o primeiro produto com "a" | exigir ≥ 3 letras ou sinônimos por produto na config | baixa |
| 14 | `wa.js` lista | `slice(0,10)` corta produtos sem aviso | ver seção 10 | média |
| 15 | logs | telefone da equipe no log de erro | `log.js` (9.1) | média |
| 16 | `webhook.js` | statuses de entrega descartados | métricas (9.2) | baixa |

---

## 12. Decisões que dependem do Thiago

1. Implantação única multi-cliente (A) como padrão, com dados separados por cliente; implantação própria (B) para quem exigir e para o escritório.
2. Atendimento humano: manter "avisar a equipe" na distribuidora; caixa de entrada web só na fase multi-cliente.
3. Modelo de mensagem aprovado para o aviso de pedido à equipe antes da produção (depende de empresa verificada e número próprio).
4. Processamento: `waitUntil` na produção da distribuidora; QStash quando houver lembretes ou mais clientes (custo [A CONFIRMAR]).
5. Itens 1, 2 e 8 da seção 11 como pré-requisito de produção.
