# Dados da plataforma de bots (Bravo)

> Versão 1 · 2026-12-01 · `arquiteto-bots`. Proposta; nada aqui muda o código nem o banco no ar.
> Ligados a este: `arquitetura.md`, `seguranca.md` (LGPD, papéis controlador/operador, contratos), `custos.md` (preço de banco).
> Preços e limites de plano não aparecem aqui: ficam **[A CONFIRMAR]** e são tratados em `custos.md`.

---

## 1. Princípios

1. **Mínimo necessário** (regra 3 do CLAUDE.md): nome, telefone, endereço e pedido. Nada de CPF, data de nascimento, documento, dado de saúde ou qualquer dado sensível.
2. **Separação por cliente**: dado de um cliente (tenant) nunca fica no mesmo espaço sem separação. Um projeto/banco por cliente em produção; no mínimo um namespace (prefixo ou schema) no teste.
3. **Prazo de vida definido** para tudo que tem dado pessoal; depois do prazo, apagar ou anonimizar.
4. **Apagamento a pedido do titular** possível sem varrer o banco inteiro (índices por contato).
5. Dado de plataforma (lista de clientes, atendentes, configuração) fica **separado** do dado dos consumidores finais de cada cliente.

Papéis LGPD (detalhe em `seguranca.md`): o comércio cliente é, em regra, o **controlador** dos dados dos seus consumidores; a Bravo atua como **operadora**. Isso pede contrato com cada cliente definindo prazos e responsabilidades **[A CONFIRMAR com assessoria jurídica]**.

---

## 2. O que existe hoje (Upstash Redis, v0 mono-cliente)

> **Desatualizado (19/12):** esta seção descreve a versão 0 (mono-cliente, sem prefixo). Duas frases dela estão erradas hoje: "o texto das mensagens não é guardado" (desde a tela de conversas ele é guardado por `retencaoConversasDias`, padrão 30) e "mudar status renova os 90 dias" (os 90 dias contam da criação). **O quadro atual é a seção 10.**

| Chave | Conteúdo | TTL | Dado pessoal? |
|---|---|---|---|
| `s:<telefone>` | sessão JSON: `etapa`, `itens[{id,qtd}]`, `atual`, `endereco`, `referencia`, `local{lat,lng,endereco}`, `pagamento`, `troco`, `nomeCliente`, `atualizado` | 2 h (`EX 7200`, renovado a cada mensagem) | **sim**: telefone na chave, nome, endereço, localização exata |
| `m:<id da mensagem>` | `"1"` (deduplicação) | 24 h (`NX EX 86400`) | não (id opaco da Meta) |
| `p:<n>` | pedido JSON: `n`, `dia`, `status`, `criadoEm`, `atualizadoEm`, `telefone`, `nomeCliente`, `itens`, `total`, `endereco`, `referencia`, `local`, `mapa` (link do Google Maps com lat/lng), `pagamento`, `troco` | 90 dias (renovado a cada mudança de status) | **sim** |
| `d:<AAAA-MM-DD>` | lista de números de pedido do dia (`LPUSH`) | 90 dias | não (só números) |
| `pedido:seq` | contador global de pedidos (`INCR`) | **sem TTL** | não |

Observações:
- Não há prefixo de cliente: as chaves são de um único tenant.
- O nome de perfil do WhatsApp (`contacts[].profile.name`) só é usado para sugerir o nome; fica gravado apenas se o cliente aceitar ("Pode usar").
- O texto das mensagens **não** é guardado (bom para minimização).
- Mudar status no painel regrava `p:<n>` com novo TTL de 90 dias, ou seja, o prazo conta a partir da última alteração, não da criação.
- Sem Redis configurado, o código usa memória do processo (perde tudo entre invocações; ver `arquitetura.md` §11 item 2).
- Telefones da equipe ficam numa variável da Vercel, fora do banco e do repositório (correto): `EQUIPE_WA__<SLUG>` para cada cliente; o `distribuidora-teste` aceita também o nome legado `DISTRIBUIDORA_WA` (os dois valem; vale o novo se existirem os dois; tabela em `docs/clientes.md` §2, D2).

---

## 3. Entidades (modelo alvo)

Campos mínimos. `tenant_id` aparece em todas as tabelas de cliente mesmo quando o banco já é separado (defesa em profundidade e facilita exportação).

### 3.1 Plataforma (banco da Bravo, sem dado de consumidor final)

| Entidade | Campos mínimos | Notas |
|---|---|---|
| **tenant** (cliente) | `id`, `slug`, `nome`, `ativo`, `modo` (teste/produção), `fuso`, `criado_em`, `banco_ref` (nome da variável com a URL do banco do cliente) | espelha `clientes/<slug>/cliente.json`; nenhum segredo |
| **numero_whatsapp** | `id`, `tenant_id`, `phone_number_id`, `waba_id`, `nome_exibicao`, `token_env` (nome da variável), `versao_api`, `ativo` | índice único em `phone_number_id` → resolve o tenant |
| **atendente** | `id`, `tenant_id`, `nome`, `email` ou `telefone` (para login), `papel` (dono, atendente, entregador), `senha_hash` ou login por link, `ativo`, `ultimo_acesso` | dado pessoal da equipe do cliente; mínimo para login |
| **evento_auditoria** | `id`, `tenant_id`, `ts`, `ator` (atendente_id, `sistema` ou `bot`), `acao` (login, mudar_status, exportar, apagar_titular, mudar_config…), `alvo` (ex.: `pedido:123`), `detalhe` sem dado pessoal | append-only; prova de quem fez o quê |

### 3.2 Por cliente (banco/namespace do tenant)

| Entidade | Campos mínimos | Notas |
|---|---|---|
| **contato** | `id`, `tenant_id`, `wa_id` (telefone em E.164 sem `+`), `nome` (opcional), `primeiro_contato`, `ultimo_contato`, `opt_out` (bool), `apagar_em` | um por telefone por tenant; o mesmo telefone em dois tenants são dois contatos **sem ligação** |
| **conversa/sessao** | `id`, `tenant_id`, `contato_id`, `etapa`, `carrinho` (JSON), `rascunho` (endereço, pagamento, nome em andamento), `iniciada_em`, `atualizada_em`, `expira_em`, `encerrada_por` (pedido, cancelar, expirou, humano) | estado vivo no Redis; no Postgres só o **resumo** (para funil), sem o rascunho |
| **mensagem** | `id`, `tenant_id`, `conversa_id`, `direcao` (entrada/saída), `wamid`, `tipo`, `ts`, `status` (enviada/entregue/lida/falhou), `erro_codigo`, `texto` **só se** atendimento por caixa web estiver ligado | por padrão guarda só metadados; texto com retenção curta (§6) |
| **pedido** | `id`, `tenant_id`, `numero` (sequência do tenant), `contato_id`, `sessao_id` (chave de idempotência, único), `status` (novo, saiu, entregue, cancelado), `total`, `taxa_entrega`, `pagamento`, `troco`, `nome_recebedor`, `endereco`, `referencia`, `bairro`, `lat`, `lng`, `agendado_para` (fora do horário), `criado_em`, `atualizado_em`, `anonimizado_em` | endereço, nome e coordenadas são os campos a anonimizar |
| **item_pedido** | `pedido_id`, `produto_id`, `nome_produto` (cópia), `preco_unit` (cópia), `qtd` | cópia de nome e preço: o pedido não muda se o catálogo mudar |
| **produto** | `id`, `tenant_id`, `codigo`, `nome`, `categoria`, `preco`, `ativo`, `qtd_max`, `ordem` | no início vem do `cliente.json`; vira tabela quando o painel permitir editar preço |
| **evento_conversa** | `tenant_id`, `ts`, `sessao_id`, `contato_hash`, `tipo` (etapa, fora_horario, humano, erro_envio), `etapa`, `codigo` | base das métricas de funil; sem dado pessoal (hash HMAC do telefone) |

Relações: `tenant 1—N numero_whatsapp`; `tenant 1—N contato 1—N sessao 1—0..1 pedido 1—N item_pedido`; `sessao 1—N mensagem`.

### 3.3 Esboço SQL (Postgres, por cliente)

```sql
create table contato (
  id bigserial primary key, tenant_id text not null, wa_id text not null, nome text,
  primeiro_contato timestamptz not null default now(), ultimo_contato timestamptz not null default now(),
  opt_out boolean not null default false, apagar_em timestamptz,
  unique (tenant_id, wa_id)
);
create table pedido (
  id bigserial primary key, tenant_id text not null, numero int not null,
  contato_id bigint references contato(id) on delete set null,
  sessao_id text not null unique, status text not null default 'novo',
  total numeric(10,2) not null, taxa_entrega numeric(10,2) not null default 0,
  pagamento text not null, troco text, nome_recebedor text, endereco text, referencia text, bairro text,
  lat numeric(8,5), lng numeric(8,5), agendado_para timestamptz,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, anonimizado_em timestamptz,
  unique (tenant_id, numero)
);
create table item_pedido (
  pedido_id bigint references pedido(id) on delete cascade,
  produto_codigo text not null, nome_produto text not null, preco_unit numeric(10,2) not null, qtd int not null check (qtd between 1 and 99)
);
create index on pedido (tenant_id, criado_em);
```

O número do pedido por tenant pode vir de uma sequência por banco (um banco por cliente) ou de `select max(numero)+1 ... for update` numa tabela de contadores; no Redis, `INCR <prefixo>pedido:seq`.

---

## 4. Banco definitivo: Upstash Redis × Postgres

### 4.1 Comparação

| Critério | Só Upstash Redis (como hoje) | Postgres (Neon / Supabase / Postgres do marketplace da Vercel) |
|---|---|---|
| Sessão, dedupe, trava | **ótimo** (TTL nativo, `SET NX`) | possível, mas sem TTL nativo (precisa limpeza) |
| Pedidos e status | ok para "pedidos do dia" | ótimo |
| Relatórios (por mês, por produto, por bairro, funil) | ruim: exige varrer listas por dia e somar no código | **ótimo** (SQL) |
| Integridade (pedido sem item, número repetido) | no código | restrições do banco |
| Apagamento por titular | precisa de índice manual por contato (§7) | `delete`/`update` por `contato_id` |
| Separação por cliente | prefixo de chave (namespace) ou um banco Upstash por cliente | banco/projeto por cliente ou schema por cliente |
| Acesso a partir da Vercel | REST, sem conexão persistente (bom para funções) | precisa de driver serverless/pool (Neon tem driver HTTP; Supabase tem pooler) **[A CONFIRMAR detalhes]** |
| Peças novas | nenhuma | migrações de esquema, backup, mais um painel |
| Custo | cota grátis **[A CONFIRMAR]** | cota grátis e planos **[A CONFIRMAR]** |

Sobre os fornecedores de Postgres (prós e contras de arquitetura; preço em `custos.md`):

| Fornecedor | Prós | Contras |
|---|---|---|
| **Neon** | projetos fáceis de criar (um por cliente casa com a regra 3); driver HTTP para funções; ramificação (branch) para teste | só banco (sem login/arquivos prontos); limites do plano grátis por projeto **[A CONFIRMAR]** |
| **Supabase** | banco + autenticação + RLS + painel de tabelas; bom para o login de atendentes | os 2 projetos grátis da Bravo já estão em uso (`decisoes.md` 2026-12-01); um projeto por cliente pode exigir plano pago **[A CONFIRMAR]** |
| **Postgres via marketplace da Vercel** | variáveis injetadas no projeto automaticamente; cobrança junto da Vercel | por baixo é um provedor parceiro (hoje Neon, entre outros) **[A CONFIRMAR]**; menos controle de quantos projetos por cliente |

### 4.2 Recomendação
**Híbrido, em fases:**

| Fase | Banco | Por quê |
|---|---|---|
| Teste (agora) | só Upstash Redis, com prefixo `t:<slug>:` | já está montado; volume mínimo |
| Produção da distribuidora | Redis para sessão/dedupe/trava + **Postgres do cliente** para contato, pedido, item, evento | relatório, retenção e apagamento ficam simples; histórico além de 90 dias se o cliente quiser (anonimizado) |
| Multi-cliente | Redis da plataforma (prefixo por tenant) + **um banco Postgres por cliente** + banco da plataforma | regra 3; um cliente pode ser exportado ou apagado inteiro |
| Escritório | instância própria (banco próprio, fora do `caiomedeiros-plataforma-dev`) | regra 6 |

Fornecedor sugerido para o Postgres: **Neon** (um projeto por cliente, driver HTTP), com Supabase como alternativa se o login de atendentes pelo Supabase Auth pesar mais. Decisão do Thiago depois de `custos.md`.

O que fica para depois: replicação de leitura, data warehouse, backup externo próprio (inicialmente o do fornecedor **[A CONFIRMAR política de backup do plano]**).

### 4.3 Interface única no código
O motor fala com `store(ctx)` com operações de domínio (`getSessao`, `setSessao`, `travar`, `primeiraVez`, `criarPedido`, `pedidosDoDia`, `mudarStatus`, `apagarTitular`). A troca Redis → Postgres para pedidos é uma nova implementação da mesma interface, com o teste de conversa rodando igual nas duas.

---

## 5. Separação por cliente

| Camada | Teste | Produção (proposta) |
|---|---|---|
| Redis | prefixo obrigatório `t:<slug>:` em toda chave (ex.: `t:distribuidora-teste:s:5588…`); o cliente Redis recebe o prefixo no construtor e **não expõe** comando sem prefixo | mesmo prefixo; para cliente que exigir, um banco Upstash próprio (`redisUrlEnv` na config) |
| Postgres | um schema por cliente no mesmo banco de teste, com papel (role) por schema que só enxerga o seu | **um banco/projeto por cliente**; o motor escolhe a URL pela config do tenant (`postgresUrlEnv`) |
| Credenciais | variáveis por tenant (`WA_TOKEN__<SLUG>`, `DB_URL__<SLUG>`) | idem; em implantação própria (modo B, `arquitetura.md` §4.5) cada projeto Vercel só tem as do seu cliente |
| Painel | sessão do atendente carrega `tenant_id`; toda consulta filtra por ele | idem + auditoria |
| Logs e métricas | `tenant` em todo log; sem dado pessoal | idem |

Por que não só `tenant_id` + RLS num banco único: é a separação mais barata, mas um erro de política ou de consulta expõe tudo de todos; e a regra 3 pede projeto/namespace por cliente. Fica como **camada extra** dentro de cada banco, não como única barreira.

Testes de isolamento (para `qa-bots`): mensagem chegando no número do tenant A nunca lê/escreve chave fora de `t:A:`; painel logado em A recebendo `?n=` de pedido de B devolve "não encontrado"; contador de pedido de A não avança com pedido de B.

Riscos que ficam: em implantação única (modo A), todas as credenciais estão no mesmo ambiente; um bug no motor afeta todos os clientes. Mitigação: testes acima, revisão de `seguranca-bots`, e modo B para quem exigir.

---

## 6. Retenção

| Dado | Hoje | Proposta | Observação |
|---|---|---|---|
| Sessão (Redis) | 2 h desde a última mensagem | **2 h** (configurável por cliente, 30 min a 24 h) | ao expirar, gravar só o evento "expirou na etapa X" (sem rascunho) para o funil |
| Carrinho para "continuar pedido" | — | até 24 h, só itens (sem endereço/nome) | opcional |
| Dedupe `m:` | 24 h | **24 h** (ou 48 h se a Meta reenviar por mais tempo **[A CONFIRMAR]**) | sem dado pessoal |
| Trava por contato | — | 10 s | — |
| Pedido completo (com nome, endereço, coordenadas, telefone) | 90 dias, renovado a cada mudança de status | **90 dias a partir da criação** (não renovar), configurável por contrato com o cliente | depois disso, anonimizar |
| Pedido anonimizado (itens, total, bairro, data, forma de pagamento) | — | 2 anos (estatística do cliente) | sem pessoa identificável; confirmar se bairro + data não reidentificam em cidade pequena |
| Contato | não existe | apagar após **12 meses** sem pedido | decisão do cliente/contrato |
| Texto de mensagens (só com caixa web) | não guarda | **30 dias** | só o necessário para o atendimento |
| Metadados de mensagem (wamid, status, erro) | não guarda | 90 dias | métricas de entrega |
| Eventos de conversa (funil, hash do contato) | — | 12 meses | sem dado pessoal direto |
| Auditoria | — | 12 meses (mínimo) | prova de acesso e alterações |
| Logs da Vercel | padrão do plano **[A CONFIRMAR]** | sem dado pessoal, então o prazo do plano basta | — |
| `pedido:seq` | sem TTL | mantém | não é dado pessoal |

Execução: Redis por TTL; Postgres por rotina diária (cron da Vercel **[A CONFIRMAR limites do plano]**) que anonimiza pedidos com `criado_em` > prazo e apaga contatos com `apagar_em` vencido, gerando evento de auditoria com contagem (sem dados).

Prazos legais específicos (fiscal, consumidor) são do comércio cliente sobre os seus próprios documentos, não do bot; confirmar com assessoria **[A CONFIRMAR]**.

---

## 7. Apagamento a pedido do titular (LGPD)

### 7.1 Como o pedido chega
1. **Pelo WhatsApp**: comando global `apagar meus dados` (ou item no menu "Privacidade"). Como a mensagem vem do próprio número, o número já está verificado. O bot confirma ("Isso apaga seu cadastro e o endereço dos seus pedidos. Confirmar?") e registra.
2. **Pelo cliente (comércio)**: o titular pede na loja; o atendente aciona no painel "apagar dados deste telefone" (papel dono), com auditoria.
3. **Pela Bravo**: pedido recebido por e-mail, encaminhado ao cliente controlador.

### 7.2 O que é apagado
| Item | Ação |
|---|---|
| sessão `t:<slug>:s:<wa>` | apagar |
| contato | apagar |
| pedidos do contato | anonimizar (nome, endereço, referência, coordenadas, telefone, troco); manter itens, total, data, bairro |
| mensagens com texto | apagar |
| eventos e logs | já sem dado pessoal; o hash HMAC deixa de ser ligável quando o contato some (o segredo do hash não é guardado junto) |
| auditoria | registra `apagar_titular` com data e contagem, **sem** o telefone |

Pedido em andamento (status `novo`/`saiu`): apagar só depois da entrega, avisando o titular, para não perder a entrega.

### 7.3 Pré-requisito no Redis
Para não depender de `SCAN` (lento e caro), manter um índice por contato: `t:<slug>:c:<wa>:pedidos` (conjunto com os números de pedido, mesmo TTL dos pedidos). Com Postgres, basta `contato_id`.

Prazo de resposta ao titular **[A CONFIRMAR com assessoria; ver seguranca.md]**.

---

## 8. Minimização (o que não coletar ou não guardar)

| Dado | Regra |
|---|---|
| CPF, documento, nascimento, e-mail do consumidor | **não pedir** no roteiro de pedido |
| Nome | só o de quem recebe; o nome de perfil do WhatsApp só é gravado se o cliente aceitar |
| Endereço | texto livre como hoje; no pedido, guardar também `bairro` separado (para estatística após anonimizar) |
| Localização | coordenadas com 5 casas decimais (≈1 m) bastam para entrega **[A CONFIRMAR precisão]**; após anonimização, apagar |
| Link do mapa (`mapa`) | derivado de lat/lng: não precisa ser gravado, gerar na hora |
| Texto das mensagens | não guardar (como hoje), exceto com caixa web e por 30 dias |
| Áudio, foto, documento | não baixar; o bot responde que não entende (`arquitetura.md` §6.2) |
| Pagamento | só a forma (Pix/dinheiro/cartão) e o troco; nunca dados de cartão; comprovante de Pix não é pedido no roteiro |
| Telefones da equipe | em variável da Vercel, não no repositório nem no banco de consumidores |
| Logs | sem telefone, nome, endereço, texto (`arquitetura.md` §9.1) |
| Exportações do painel (futuro) | só para papel dono, com auditoria |

---

## 9. Decisões que dependem do Thiago

1. Postgres por cliente a partir da produção da distribuidora (fornecedor sugerido: Neon; alternativa Supabase), depois de ver `custos.md`.
2. Prazos de retenção propostos (pedido completo 90 dias da criação, anonimizado 2 anos, contato 12 meses sem pedido) para levar ao contrato com cada cliente.
3. Comando `apagar meus dados` no roteiro.
4. Prefixo `t:<slug>:` no Redis já no teste (exige migrar ou descartar as chaves de teste atuais).

---

## 10. Revisão 19/12/2026 (seguranca-bots): o que guardamos, por quanto tempo, quem vê, como apagar

> Fonte: leitura de `bots/distribuidora/lib/store.js`, `api/webhook.js`, `api/painel.js`, `api/conversas.js`, `lib/admin.js` e `lib/clientes.js` (versão 0.8.1). Nada aqui foi decidido por advogado: o que depende dele fica **[A CONFIRMAR]**. Prazos em dias de calendário contados como indicado. Todas as chaves começam com `t:<slug>:` (um cliente nunca enxerga as do outro).
> Legenda de "quem vê": **Equipe** = quem tem a senha do painel do cliente (a distribuidora); **Bravo/admin** = quem tem `ADMIN_SENHA` (só agregados); **Bravo/técnico** = quem tem acesso ao console do Upstash ou da Vercel (vê tudo, por isso 2FA e pouca gente); **Meta/Vercel/Upstash** = operadores/terceiros.

### 10.1 Quadro principal

| O que | Chave(s) | Dado pessoal? | Prazo | Quem vê | Como apagar |
|---|---|---|---|---|---|
| **Sessão da conversa** (etapa, itens, nome, endereço, referência, localização, forma de pagamento, troco, respostas das etapas genéricas) | `s:<tel>` | Sim | 2 h desde a última mensagem; **24 h** se um atendente assumiu a conversa | Equipe (resumo na tela de conversas) | Sai sozinha; "apagar meus dados" apaga na hora |
| Marca "tinha pedido em andamento" | `sx:<tel>` | Telefone na chave, sem conteúdo | 24 h | ninguém (só o robô) | Sai sozinha; "apagar" apaga |
| **Pedido** (número, itens, total, nome, telefone, endereço, referência, localização e link do mapa, pagamento, troco, respostas genéricas, status, marcas `avisoFalhou`, `pediuCancelar`, `canceladoPor`) | `p:<n>` | Sim | `retencaoDias` (padrão **90**) **contados da criação**; mudar status não renova. Depois o pedido **some** (não há anonimização para estatística: o que sobra é só o contador `h:`) | Equipe (painel, qualquer dia dentro do prazo, telefone inteiro); Bravo/admin só conta e total | "Apagar meus dados": anonimiza (nome, telefone, endereço, referência, local, mapa, troco e cada resposta genérica viram vazio/"apagado"; itens, total e datas ficam); pedido **em aberto** (`novo`/`saiu`) só é anonimizado quando for entregue ou cancelado (BUG-06); cancelar pelo bot também anonimiza se havia pedido de apagar |
| Índice de pedidos do dia e do contato | `d:<dia>`, `c:<tel>:p` | Só números de pedido; telefone na chave de `c:` | `retencaoDias` da criação | Equipe/técnico | `c:<tel>:p` é apagado no "apagar meus dados"; `d:` guarda só números |
| Marca "primeira mensagem do contato" (dispara o aviso de privacidade) | `c:<tel>:v` | Telefone na chave | `retencaoDias` | ninguém | "Apagar" apaga (o aviso volta a aparecer) |
| **Histórico de conversas: texto** das mensagens do cliente e as respostas do robô e da equipe (até 2000 caracteres cada, até 300 por contato), com hora, direção e quem respondeu | `cv:<id>` | **Sim, texto livre** (pode ter qualquer dado que o cliente escreva) | `retencaoConversasDias` (padrão **30**, máximo 365). **Atenção (N-36):** o prazo da lista é renovado a cada mensagem nova e as mensagens velhas só saem quando alguém abre a conversa; na prática vale "30 dias desde a **última** mensagem, e mensagens mais antigas podem ficar enquanto a conversa estiver ativa" | Equipe (tela de conversas); técnico | "Apagar meus dados" apaga a conversa inteira; o prazo apaga o resto |
| Ficha da conversa (**telefone em claro**, nome do perfil, hora da última entrada, resumo de 120 caracteres da última mensagem e da última resposta), não lidas, status de entrega das mensagens, índice de conversas por atividade, "versão" para a tela atualizar | `cvm:<id>`, `cvu:<id>`, `cvn:<id>`, `cvs:<id>`, `cvi`, `cvi:v` | Sim (telefone, nome, trecho de texto) | `retencaoConversasDias`, renovado a cada mensagem | Equipe (lista mostra o número mascarado); técnico | "Apagar meus dados" apaga `cvm/cvu/cvn/cvs` e tira o id de `cvi`; prazo para o resto |
| **Fila de falhas** (mensagem que não foi processada: guarda o corpo bruto da Meta com telefone, nome e texto) | `falhas` (lista, até 200) e `tf:<id>` (contador) | Sim | **7 dias** (a lista), 24 h (`tf:`) | Equipe (`/painel/<slug>/falhas`, botões Reprocessar/Descartar); técnico | Descartar no painel; "apagar meus dados" remove os itens do contato; prazo |
| **Respostas genéricas e pedido de apagar** | dentro de `s:` e `p:` | Sim | como sessão e pedido | como acima | como acima |
| Marca de mensagem já processada, trava e resultado da IA | `m:<id>` (e `m:st:<id>`), `ia:r:<id>`, `w:<id>` | `m:`/`ia:r:` têm o id da mensagem da Meta, que **pode** conter o número do remetente [A CONFIRMAR em developers.facebook.com]; `w:` guarda tipo e número do pedido | **7 dias** (`p` por 60 s enquanto processa) | ninguém (só o robô); técnico | **Não** são apagados por "apagar meus dados" (N-4); saem por prazo |
| Trava de pedido, de contato, de confirmação e de repasse | `pk:<hash>` (24 h), `lk:ct:<tel>` (20 s), `lk:conf:<tel>` (30 s), `at:<tel>` (10 min) | Telefone na chave (as de 20 e 30 s), hash nas demais | segundos a 24 h | ninguém | Saem por prazo; `at:` é apagado no "apagar" |
| **Limites por contato** (mensagens por minuto e por dia, pedidos por dia, aviso de limite) | `lm:<hash>:<min>`, `ld:<hash>:<dia>`, `lp:<hash>:<dia>`, `lw:<hash>` | Hash do telefone (pseudônimo, **não** anonimizado, N-41) | até 2 dias | ninguém | **Não** zeram com "apagar meus dados" (proposital: senão o limite seria burlado); saem por prazo |
| **Contadores do dia** (falhas de aviso, envio falhou, equipe vazia, mensagem na fila, uso da IA) | `f:<dia>:<nome>` | Não | **90 dias** | Bravo/admin (hoje e 14 dias) | Não é pessoal; sai por prazo |
| **Histórico do admin** (pedidos, total em centavos e conversas novas por dia; último pedido {número, hora}; hora do último webhook) | `h:<dia>:pedidos|centavos|conversas` (30 dias), `ult_pedido`, `ult_webhook` (90 dias) | Não (números e horas; o total é dado comercial do cliente) | 30 a 90 dias | Bravo/admin | Sai por prazo; pedido cancelado pelo painel ou pelo bot desconta do dia |
| **Contador de pedidos** | `pedido:seq` | Não | **sem prazo** | técnico | Mantém (não identifica ninguém) |
| **IA** (desligada hoje): contadores e pausa; resultado já filtrado `{intencao, itens}` | `f:<dia>:ia_*`, `ia:c:<hash>:<dia>`, `ia:pausa`, `ia:seq`, `ia:r:<id>` | Hash do telefone nos contadores; nenhum texto do cliente | dia a 7 dias | Bravo/admin (só números) | Prazo. **Quando a IA for ligada o texto do cliente vai à Anthropic**, ver N-21 e 10.3 |
| **Limite de tentativas de senha** | `rl:<hash do IP>`, `adm:rl:<hash do IP>` | Hash de IP (pseudônimo) | 15 min | ninguém | Prazo |
| **Logs da Vercel** | (fora do banco) | Não: só slug, número do pedido, código de erro; **nunca** telefone, nome, endereço ou texto (conferido em `lib/log.js` e em todo `log(...)` da 0.8.1) | Prazo do plano [A CONFIRMAR em vercel.com/docs/observability/runtime-logs] | Bravo/técnico | Sai por prazo |
| **Cópia no WhatsApp da equipe e na Meta**: aviso de pedido, de atendente e de cancelamento (nome, telefone `wa.me`, endereço) e as próprias mensagens trocadas | (fora do nosso banco) | Sim | O que a distribuidora e a Meta decidirem | Equipe, Meta | **Não** controlamos: dizer isso ao titular (4.5) |
| **Backups do Upstash** | (fornecedor) | Sim | [A CONFIRMAR] se existem e por quanto tempo | Upstash | [A CONFIRMAR] |

### 10.2 Quem vê o quê (resumo)

| Quem | Vê | Não vê |
|---|---|---|
| Cliente final | Só as próprias mensagens; "apagar meus dados" age só sobre o **próprio número** (a Meta autentica o remetente) | Nada de outros contatos |
| Equipe da distribuidora (senha do painel) | Pedidos de qualquer dia dentro do prazo (telefone inteiro), conversas (telefone mascarado na lista), fila de falhas | Dados de outro cliente da Bravo (senha e prefixo por cliente) |
| Bravo/admin (`ADMIN_SENHA`) | Quantidade e total de pedidos, contadores, conversas ativas e "precisa de atendente", **nomes** das variáveis (existe sim/não e tamanho) | Telefone, nome, endereço, texto de conversa, valor de variável, conteúdo da fila de falhas |
| Bravo/técnico (Vercel, Upstash) | **Tudo** do Redis e as variáveis (inclusive tokens) | — por isso 2FA e acesso mínimo (seguranca.md §2) |
| Demonstração pública (`/demo`, futura) | Só dados fictícios; **nenhum** acesso ao Redis nem a variáveis (critérios 7-F de seguranca.md) | — |

### 10.3 Pontos de atenção que mudam o aviso, o contrato ou o código

1. **Texto de mensagem é guardado** (antes se afirmava o contrário em §2 e §8). O aviso de privacidade atual diz "nome, telefone, endereço e pedido"; deve passar a dizer que **as mensagens da conversa ficam guardadas por X dias** para atender e dar contexto à equipe (`retencaoConversasDias`). Texto do aviso: Thiago + advogado [A CONFIRMAR].
2. **Pseudônimo não é anonimização** (N-41): `idConversa`, `idLimite` e `idChave` são hash de telefone sem segredo. Escrever "pseudonimizado" em contrato e aviso.
3. **O prazo do histórico** pode passar de 30 dias para conversas ativas (N-36); decidir entre "30 dias desde a última mensagem" (aceitar e escrever no contrato) ou impor por mensagem (código).
4. **Pedido some em 90 dias, não é anonimizado**: não existe hoje a "estatística de 2 anos" da proposta da seção 6. Se a distribuidora quiser histórico mais longo, vale uma tabela agregada (sem pessoa) ou o Postgres da seção 4.
5. **"Apagar meus dados" não alcança** `m:`, `w:`, `ia:r:` (7 dias), os hashes de limite (2 dias), os logs da Vercel, os backups e as cópias no WhatsApp e na Meta. Dizer isso ao titular quando ele perguntar; nunca prometer "tudo apagado".
6. **Cancelamento e repasse** mandam à equipe, pelo WhatsApp, o nome do perfil e o telefone do cliente (`wa.me/<tel>`). É a distribuidora (controladora) recebendo dado do próprio cliente, mas é mais uma cópia fora do nosso alcance (linha "Cópia no WhatsApp" acima).
7. **A tela do atendente** aumenta o acesso ao texto das conversas: o mesmo prazo e o mesmo "apagar" valem; sem exportação nem download enquanto não houver decisão (N-16).
8. **Dado sensível:** o bot não pede, mas o texto livre (observação, preferência, referência e a própria conversa) pode receber. Os ramos de lanchonete e salão já orientam a não enviar dado de saúde e levam "alergia" a atendente; o histórico guarda o que for escrito mesmo assim (N-26: "Proibido" é orientação, não filtro). Por isso a política de retenção de conversas é a que mais pesa em LGPD.

### 10.4 Pendências para o advogado [A CONFIRMAR]

Nada aqui é parecer jurídico; é a lista do que a Bravo precisa levar. Fonte da lei: planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm; ANPD: gov.br/anpd.

| # | Pergunta | Por quê |
|---|---|---|
| A1 | **Base legal** de cada categoria (pedido: execução de contrato, art. 7º, V; histórico de conversa e contato de pós-venda: legítimo interesse, IX, com teste de necessidade; marketing: consentimento, I; comprovante fiscal: obrigação legal, II) | O histórico de mensagens é o dado mais amplo que guardamos |
| A2 | **Prazo** aceitável para pedido completo (hoje 90 dias), histórico de conversa (hoje 30), fila de falhas (7) e se a distribuidora precisa guardar algo por prazo fiscal ou de consumidor | Definir `retencaoDias`/`retencaoConversasDias` por contrato |
| A3 | **Papéis:** distribuidora = controladora, Bravo = operadora; Meta, Vercel, Upstash (e Anthropic, se a IA ligar) = suboperadores? A Bravo vira controladora ao usar contadores ou histórico para algo próprio? | Contrato de tratamento (art. 39) |
| A4 | **Transferência internacional** (art. 33): Upstash em `iad1` (EUA), Vercel, Meta e, se ligada, Anthropic; precisa de cláusula ou outra hipótese? Região no Brasil é exigida ou recomendada? | Dados de pessoas no Brasil em servidores fora |
| A5 | **Aviso de privacidade** (redação, onde aparece, o que diz sobre guardar mensagens e sobre a cópia no WhatsApp da loja; página de política exigida pela Meta) e identificação do controlador e do canal do titular (art. 9º, `privacidade.contato`/`link`, N-7) | Hoje o contato e o link estão vazios |
| A6 | **Direitos do titular** (art. 18): prazo e forma de resposta; se "apagar meus dados" pelo WhatsApp basta como confirmação de identidade; se acesso e portabilidade manuais bastam por enquanto (N-16); como tratar a cópia que a Bravo não controla | Procedimento a escrever |
| A7 | **Pseudonimização:** hash de telefone sem segredo vale como pseudonimização suficiente ou precisa de chave? | N-41 |
| A8 | **Crianças e adolescentes** (art. 14) no ramo do salão e na lanchonete: o bot não pergunta idade; basta orientar ou precisa de barreira? | Menor pode estar usando o número |
| A9 | **Dado de saúde** que o cliente escreva em campo livre (alergia na lanchonete, condição de pele no salão): a política "não pedir, orientar a não enviar, levar a atendente" cumpre o art. 11, ou é preciso apagar automaticamente? | N-32, N-26 |
| A10 | **Incidente** (art. 48): critério de risco relevante, prazo e modelo de comunicação à ANPD [A CONFIRMAR regulamento] e ao controlador; vale a regra R-5 (seguranca.md §9.2)? | Plano de incidente |
| A11 | **Encarregado:** a Bravo indica por conta própria ou a distribuidora? Regime simplificado para pequeno agente [A CONFIRMAR resolução da ANPD] | Contrato |
| A12 | **Tela do atendente e responder em nome da loja:** o contrato precisa dizer que a Bravo fornece a ferramenta, mas quem fala é a distribuidora? | Responsabilidade |
| A13 | **Demonstração a prospectos:** mostrar a demo (dados fictícios) a quem ainda não é cliente tem alguma exigência? E nunca usar dado de cliente real nela. | Cuidado preventivo |
| A14 | **Escritório Caio Medeiros** (futuro): sigilo profissional, dado sensível (art. 11) e Provimento 205/2021 da OAB ficam fora deste quadro; nada entra sem decisão do Caio (seguranca.md §6) | Regra 6 |

### 10.5 Como manter este quadro

Toda chave nova no `lib/store.js` entra aqui no mesmo commit (nome, dado pessoal sim/não, prazo, quem vê, como apaga). O teste `lgpd-respostas.test.mjs` já varre as chaves do Redis simulado depois de "apagar meus dados"; vale estendê-lo para falhar se aparecer chave com telefone em claro que não esteja neste quadro. Revisão a cada trimestre junto do checklist de segurança.
