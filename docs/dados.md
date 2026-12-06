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
