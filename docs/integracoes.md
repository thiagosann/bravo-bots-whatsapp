# Integrações

> Autor: `arquiteto-bots` · versão de 01/12/2026.
> Regra: fato técnico da Meta só com fonte oficial (developers.facebook.com, whatsappbusiness.com, facebook.com/business). Tudo que não foi achado em fonte oficial está marcado **[A CONFIRMAR]**. Todas as fontes abaixo foram consultadas em **2026-12-01**.
> Atalho para as fontes da Meta: a documentação do WhatsApp tem um índice em Markdown em `https://developers.facebook.com/documentation/business-messaging/whatsapp/llms.txt`; cada página existe também com sufixo `.md`.

Siglas usadas: **CSW** = janela de atendimento de 24 h (*customer service window*); **WABA** = conta do WhatsApp Business (a Meta chama de *Messaging account*); **BSUID** = ID do usuário por empresa (*business-scoped user ID*).

---

## 1. WhatsApp Cloud API

### 1.1 Webhook (o endereço que a Meta chama)

| Tema | O que a Meta diz | Como está no código (`api/webhook.js`) | Fonte |
|---|---|---|---|
| Verificação (GET) | A Meta manda `hub.mode=subscribe`, `hub.challenge` (texto aleatório) e `hub.verify_token` (texto que nós escolhemos e cadastramos no painel do app). Se o token bater, responder **200 com o valor de `hub.challenge`**; senão, 4xx. | Faz isso (403 quando não bate). OK. | [Create a webhook endpoint](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint.md) |
| Assinatura (POST) | Cabeçalho `X-Hub-Signature-256: sha256=<hash>`. O hash é **HMAC-SHA256 do corpo do POST usando o App Secret como chave**. Válido → 200; inválido → 4xx. | `assinaturaOk` calcula HMAC-SHA256 do corpo **bruto** (`request.text()`) e compara com `timingSafeEqual`. Correto. **Mas é opcional:** sem `APP_SECRET` aceita tudo. Em produção, `APP_SECRET` precisa ser obrigatório. | mesma página; [Graph API Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) |
| Campo assinado | Assinar o campo **`messages`** (App Dashboard > WhatsApp > Configuration). Esse campo traz mensagens recebidas **e** status das mensagens enviadas. Exige a permissão `whatsapp_business_messaging`. | — (configuração no painel) | [Webhooks overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview.md) |
| Reenvio | Qualquer resposta diferente de 200 (ou falha de entrega) faz a Meta **reenviar com frequência decrescente por até 7 dias**; reenvios podem gerar **duplicatas**. | Sempre responde 200 (evita reenvio em loop) e deduplica por `message.id` com validade de **24 h** (`store.primeiraVez`). Risco pequeno: um reenvio que chegue depois de 24 h (ex.: Vercel fora do ar por mais de um dia) seria processado de novo. Sugestão ao `dev-bots`: TTL de 7 dias para `m:<id>`. | [Webhooks overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview.md) |
| Prazo de resposta | A doc do WhatsApp não fixa um tempo máximo para responder o webhook. | O código processa tudo (inclusive envios à Meta) antes de devolver 200. Com tráfego baixo é aceitável. | **[A CONFIRMAR]** o timeout da Meta |
| Tamanho | Payload de até **3 MB**. Pode haver agrupamento (*batch*) de eventos. | Itera `entry[].changes[]`. OK. | [Webhooks overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview.md); [Graph API Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) |
| Segurança extra | Webhooks aceitam **mTLS**; a Meta recomenda mTLS em vez de lista de IPs (os IPs mudam). | Não usado. Fica para depois (a assinatura já resolve a autenticidade). | [Webhooks overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview.md) |

**Payload de mensagem recebida** (`value.messages[]` + `value.contacts[]`): traz `from` (telefone), `id`, `type` (`text`, `interactive` com `button_reply`/`list_reply`, `button`, `location` etc.) e, em `contacts`, `profile.name`, `wa_id` e **`user_id` (BSUID)**. Fonte: [messages webhook](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages.md), [text messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/text.md).

**Payload de status** (`value.statuses[]`): `status` = `sent` (1 tique), `delivered` (2 tiques), `read` (2 tiques azuis), `failed` (triângulo vermelho) e `played` (áudio). Traz também um objeto `pricing` com categoria e tipo de cobrança (`regular` = cobrado; `free_tier` = dentro das 1.000 grátis). Hoje o código ignora status (`lerEntrada` devolve `null`). Sugestão: registrar ao menos `failed` (com o código de erro) para observabilidade. Fonte: [status messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status.md).

> **Atenção (mudança importante): usernames e BSUID.** A Meta começou a enviar em abril de 2026 o `user_id` (BSUID) e vai liberar *usernames* no WhatsApp ao longo de 2026. Quando o usuário adota username e o telefone não está disponível, **`from` e `wa_id` vêm omitidos**; a Meta diz que o suporte a BSUID é **obrigatório** para empresas integradas diretamente e que se deve usar `user_id`/`from_user_id` para identificar o usuário. Para responder, é possível enviar com `"recipient": "<BSUID>"` no lugar de `"to"`. Fonte: [Business-scoped user IDs](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids.md) e [messages webhook](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages.md).
> **Impacto no código:** `lerEntrada` usa `m.from` como chave da conversa e `enviar(to, …)` usa `to`. Um cliente com username e sem telefone geraria `de = undefined`. Item para o `dev-bots` antes da produção: chave da conversa = BSUID; telefone só quando vier; envio com `recipient` quando não houver telefone. O "telefone do cliente" no pedido passa a ser opcional (pedir no fluxo se faltar). Datas exatas de liberação dos usernames no Brasil: **[A CONFIRMAR]**.

### 1.2 Janela de 24 h e o que se pode mandar fora dela

- Quando o usuário manda mensagem (ou liga), abre-se uma **janela de 24 h**; cada nova mensagem do usuário **reinicia** a contagem. Dentro dela, pode-se mandar qualquer mensagem "livre" (texto, botões, lista, mídia etc. = categoria **service**). **Fora dela, só modelos (templates) pré-aprovados.** Também só se pode mandar para quem deu *opt-in*. Fonte: [Send messages › Customer service windows](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages.md).
- Consequência prática para a distribuidora: o aviso "novo pedido" vai para o WhatsApp da distribuidora como mensagem livre; **isso só funciona se a distribuidora tiver mandado mensagem ao número do bot nas últimas 24 h**. Fora disso, o envio falha. Hoje o erro é só logado (`avisarDistribuidora`), e o pedido continua no painel. Soluções, em ordem de simplicidade:
  1. **Painel como canal principal** do pedido (já existe) e WhatsApp como aviso "melhor esforço".
  2. **Template utility** "novo pedido #{{1}}" para a distribuidora, usado quando a janela estiver fechada (ou sempre).
  3. Pedir à equipe que mande "oi" ao bot no início do expediente (gambiarra; não recomendado).

### 1.3 Modelos de mensagem (templates)

| Item | O que a Meta diz | Fonte |
|---|---|---|
| Categorias | **Marketing** (promoção), **Utility** (transacional/informativo: pedido, conta, serviço) e **Authentication** (código de verificação). | [Pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing.md) |
| Regra de utility | Precisa ser **não promocional** e **específico do usuário** (ligado ao pedido/conta) ou essencial. Conteúdo misto (ex.: atualização de pedido + promoção) ou vago vira **marketing**. Abuso leva à recategorização de todos os templates utility para marketing por 7 dias (30 na reincidência). | [Template categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization.md) |
| Aprovação | Revisão automática na criação/edição; decisão em **até 24 h**; só status `APPROVED` pode ser enviado; há webhook `message_template_status_update` e apelação (decisão em 24 h). | [Template review](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-review.md), [Templates overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview.md) |
| Uso previsto | (a) **Distribuidora**: "Novo pedido #{{1}}: {{2}}. Veja no painel." (utility). (b) **Cliente**: "Seu pedido #{{1}} saiu para entrega" (utility), só se o cliente pedir/aceitar. Nada de marketing na v1. | decisão de arquitetura |

O código atual **não envia templates** (`paraApi` só tem texto, botões e lista). Ao entrar a opção 2 do item 1.2, o `dev-bots` acrescenta o tipo `template` e o nome/idioma do template entra na configuração do cliente.

### 1.4 Mensagens interativas (limites oficiais × `lib/wa.js`)

| Elemento | Limite oficial | `lib/wa.js` | Situação |
|---|---|---|---|
| Texto (`text.body`) | 4096 caracteres | corta em 4096 | OK |
| Botões de resposta: quantidade | até **3** | `slice(0, 3)` | OK |
| Botões: corpo | 1024 | 1024 | OK |
| Botões: título | 20 (e **únicos** na mesma mensagem) | 20 | OK (unicidade depende do roteiro) |
| Botões: id | 256 | 256 | OK |
| Botões: rodapé | 60 | não usa | — |
| Lista: corpo | **4096** | corta em 1024 | OK (mais restritivo que o necessário) |
| Lista: texto do botão | 20 | 20 | OK |
| Lista: seções | até 10, título 24 | 1 seção, título 24 | OK |
| Lista: linhas | até **10 no total** (somando seções) | `slice(0, 10)` | OK, com ressalva abaixo |
| Lista: título da linha | 24 | 24 | OK |
| Lista: descrição da linha | 72 | 72 | OK |
| Lista: id da linha | 200 | 200 | OK |
| Lista: cabeçalho/rodapé | 60 cada | não usa | — |

Fontes: [Reply buttons](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-reply-buttons-messages.md), [List messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-list-messages.md), [Text messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/text-messages.md).

Ressalva para o motor multi-cliente: `menuProdutos` põe os produtos **e** a linha "Falar com atendente" na mesma lista. Com 10 ou mais produtos, o corte em 10 **some com a opção de atendente**. Regra para a configuração por cliente: no máximo 9 produtos por lista (ou paginação "Ver mais").

### 1.5 Número de telefone

| Tema | O que a Meta diz | Fonte |
|---|---|---|
| Número de teste | Ao seguir o *Get Started*, a Meta gera e registra automaticamente um **número de teste**. Para mandar, cadastra-se o número de destino no painel (API Setup › "To"). | [Phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md), [Get started](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started.md) |
| Limite de destinatários do número de teste | Não encontrado na doc atual. | **[A CONFIRMAR]** (a prática conhecida é de até 5 números cadastrados, sem fonte oficial hoje) |
| Requisitos do número próprio | Ser nosso (ou do cliente), ter código de país e de área (sem *short code*), receber **ligação ou SMS** para o código de registro. Números atrás de URA que não recebem a ligação não servem. | [Phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md) |
| Número já usado no WhatsApp | "Números já em uso com o WhatsApp **não podem ser registrados** a menos que sejam **apagados** antes." (vale para o app comum e o Business, salvo o caminho de coexistência abaixo). | [Phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md) |
| Coexistência (mesmo número no app WhatsApp Business **e** na Cloud API) | Existe, via *Embedded Signup*. **Requisitos:** app WhatsApp Business 2.24.17+ e **ser Solution Partner ou Tech Provider** da Meta. Vazão fixa de **20 mensagens/s**. Mensagens mandadas pelo app continuam grátis; pela API, preço normal. Grupos, listas de transmissão, mensagens temporárias, visualização única e localização em tempo real não são suportados/sincronizados. Desconecta se o celular principal ficar ~14 dias inativo. | [Onboard Business app users (Coexistence)](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users.md) |
| Registro | Pelo App Dashboard (API Setup), Meta Business Suite, WhatsApp Manager ou Embedded Signup. O número precisa ficar com status **CONNECTED** para enviar/receber. | [Phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md), [Register a phone number](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/registration.md) |
| Nome de exibição | Obrigatório no registro; segue as diretrizes da Meta; pode ser trocado **10 vezes a cada 30 dias**; após aprovação da troca, **re-registrar em 14 dias**. Aparece no topo da conversa só após a verificação do nome. | [Display names](https://developers.facebook.com/documentation/business-messaging/whatsapp/display-names.md) |
| Quantos números | Portfólio novo: **até 2 números registrados**; sobe para **20** com empresa verificada (ou ao atingir limite de 2.000). | [Phone numbers › Registered number cap](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md) |
| Apagar número | Só admin do portfólio; não pode se mandou mensagem paga nos últimos 30 dias. | idem |

**Atendimento humano (decisão de arquitetura):** com a Cloud API, o número do bot **não** fica no celular da distribuidora (a não ser por coexistência, que exige virarmos Tech Provider). Por isso o bot hoje manda o link `wa.me/<cliente>` para a equipe responder **por outro número**. Alternativas: (a) manter assim na v1; (b) tela de atendimento no painel respondendo pela API (dentro da janela de 24 h); (c) coexistência no futuro, se a Bravo virar Tech Provider [A CONFIRMAR custo/esforço do processo].

### 1.6 Verificação da empresa, limites e vazão

- **Limite de mensagens** = quantos usuários **únicos** se pode alcançar **fora da janela** (ou seja, com templates) em 24 h móveis. Portfólio novo: **250**; com **verificação da empresa** (ou 2.000 envios fora da janela em 30 dias com templates bem avaliados) sobe para **2.000**, depois 10.000, 100.000 e ilimitado automaticamente. O limite é **por portfólio** (compartilhado por todos os números dele). Fonte: [Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md), [Upcoming changes to messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/upcoming-messaging-limits-changes.md).
- Para a distribuidora, o limite quase não importa: as conversas são iniciadas pelo cliente (dentro da janela). Só os templates para a própria distribuidora contam, e são poucos destinatários.
- **Verificação da empresa (Business Verification):** feita no Meta Business Suite (artigo de ajuda [facebook.com/business/help/2058515294227817](https://www.facebook.com/business/help/2058515294227817), linkado pela doc de limites). Documentos exigidos e prazo: **[A CONFIRMAR]**.
- **Vazão:** até **80 mensagens/s** por número (até 1.000 com upgrade automático). Fonte: [Throughput](https://developers.facebook.com/documentation/business-messaging/whatsapp/throughput.md).
- **Multi-cliente:** como limite, qualidade e cobrança são por portfólio/WABA, **cada cliente deve ter o próprio portfólio/WABA, número e forma de pagamento**, com a Bravo acessando por usuário do sistema com acesso compartilhado. Isso também separa dados e custos (regra 3 do CLAUDE.md). Caminho formal de parceiro (Tech Provider) fica para a fase multi-cliente: **[A CONFIRMAR]** requisitos.

### 1.7 Token e permissões

| Tipo | O que a Meta diz | Uso |
|---|---|---|
| Token de usuário (o do painel "API Setup") | **Expira rápido** ("a cada poucas horas"); o painel gera um novo a cada visita. | Só para o primeiro teste. |
| **Token de usuário do sistema (System User)** | **Longa duração**, representa a empresa/serviço automatizado; recomendado para quem integra direto. Na geração escolhe-se a **preferência de expiração** e as permissões `business_management`, `whatsapp_business_management`, `whatsapp_business_messaging`. Usuário do sistema *admin* vê todos os ativos; *employee* só os concedidos (preferível: menor privilégio). | **Produção.** O Thiago gera e cola em `WHATSAPP_TOKEN` na Vercel. |
| Permissões | `whatsapp_business_messaging`: enviar mensagens e receber webhooks de mensagens/status. `whatsapp_business_management`: metadados da WABA, **templates**, números, análises. | As duas. `business_management` só se formos gerenciar o portfólio por API. |

Fontes: [Access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens.md), [Permissions](https://developers.facebook.com/documentation/business-messaging/whatsapp/permissions.md). Se o app precisa de *App Review* para essas permissões quando usado só com ativos próprios: **[A CONFIRMAR]**.

### 1.8 Versão da Graph API

| Versão | Lançada | Expira |
|---|---|---|
| **v21.0 (a do código)** | 02/10/2024 | **21/01/2027** |
| v22.0 | 21/01/2025 | 20/05/2027 |
| v25.0 | 18/02/2026 | 29/07/2028 |
| v26.0 (atual) | 29/07/2026 | a definir |

- Política: cada versão funciona **pelo menos 2 anos**; depois de expirar, a chamada é **redirecionada para a versão utilizável mais antiga seguinte** (não dá erro, mas o comportamento pode mudar sem aviso). Fontes: [Changelog de versões](https://developers.facebook.com/docs/graph-api/changelog/versions), [Versioning](https://developers.facebook.com/docs/graph-api/guides/versioning).
- **Ação:** a v21.0 vence em ~7 semanas. O código já lê `WHATSAPP_API_VERSION` (padrão `v21.0`). Recomendo o `dev-bots` testar com **v25.0** (ou v26.0) no número de teste e mudar o padrão no código antes de 21/01/2027. Observação da doc: a partir de webhooks v24.0 o objeto `conversation` some dos status (o código não usa).

### 1.9 Cobrança da Meta: pré-requisito operacional

Desde **01/10/2026** a Meta voltou a cobrar mensagens de serviço (com **1.000 grátis por número por mês**). Aviso oficial: empresas integradas diretamente **sem forma de pagamento cadastrada até 30/09/2026 deixam de ter as mensagens de serviço entregues** quando passam a ser cobradas. Fonte: [Pricing › Effective October 1, 2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing.md). Se isso vale para o **número de teste**: **[A CONFIRMAR]** (se o bot de teste parar de responder, este é o primeiro suspeito). Valores em `docs/custos.md`.

---

## 2. Pix e pagamentos

| Opção | Como funciona | Prós | Contras | Custo |
|---|---|---|---|---|
| **A. Mostrar a chave Pix (hoje)** | `confirmacaoCliente` mostra a chave Pix e o total; a distribuidora confere no app do banco. | Zero integração, zero custo, nada sensível no bot. | Conferência manual; cliente pode errar o valor; sem baixa automática. | R$ 0 |
| **B. Cobrança Pix dinâmica por PSP** (QR/copia-e-cola com valor e identificador do pedido) | O bot pede ao PSP uma cobrança (Pix Cob) e manda o copia-e-cola; o PSP avisa por webhook quando pagou; o bot marca "pago" no painel. | Valor certo, baixa automática, conciliação por pedido. | Integração + credencial do PSP por cliente (cada distribuidora com a própria conta); taxa por Pix. | ver abaixo |
| **C. Pix dentro do WhatsApp (Payments API Brasil)** | Mensagem `order_details` com `pix_dynamic_code` (copia-e-cola ou abrir o app do banco). **Exige integração com banco/PSP** para gerar o código e conciliar; a Meta **não concilia**: quem confirma é o PSP, por `reference_id`. | Experiência melhor (botão "Pagar com Pix", resumo do pedido no chat). | Tudo da opção B **mais** a API de pedidos da Meta; elegibilidade/ativação **[A CONFIRMAR]**. | taxa do PSP; custo Meta adicional **[A CONFIRMAR]** |

Fontes da opção C: [Payments API Brazil](https://developers.facebook.com/documentation/business-messaging/whatsapp/payments/payments-br/overview.md), [Offsite Pix payments](https://developers.facebook.com/documentation/business-messaging/whatsapp/payments/payments-br/offsite-pix.md).

PSPs (só indicação; nada contratado):

| PSP | Taxa Pix recebido (página oficial) | Fonte |
|---|---|---|
| Asaas | R$ 0,79 por transação recebida (a página mostra R$ 1,59 riscado; se é promoção e por quanto tempo: **[A CONFIRMAR]**) | [asaas.com/precos-e-taxas](https://www.asaas.com/precos-e-taxas) |
| Efí (ex-Gerencianet) | 1,19% (Pix via API com QR dinâmico e Pix Cobrança); tarifas "podem variar conforme data de contratação e negociação" | [sejaefi.com.br/tarifas](https://sejaefi.com.br/tarifas) |
| Mercado Pago | **[A CONFIRMAR]** (página oficial bloqueou a consulta automática) | mercadopago.com.br |

Exemplo (hipótese: botijão a R$ 120): Asaas ≈ R$ 0,79 por pedido; Efí ≈ R$ 1,43 por pedido. Para tíquete baixo (galão de água), a tarifa fixa pesa mais; para tíquete alto, a percentual.

**Recomendação:** v1 fica na **opção A**. Opção B entra quando uma distribuidora pedir baixa automática, com conta do PSP **no nome da distribuidora** (o dinheiro não passa pela Bravo; menos risco regulatório e de LGPD). Opção C só depois da B estável.

---

## 3. IA opcional (Claude API) para texto livre

### 3.1 Desenho: a IA traduz, o roteiro decide

```
mensagem de texto livre ──► [roteiro reconhece?] ── sim ──► passo() normal
                                   │ não (e IA ligada para o cliente)
                                   ▼
                    Claude extrai JSON: {intencao, itens:[{produto_id, qtd}], endereco?, pagamento?}
                                   │  (validado contra o catálogo do cliente)
                                   ▼
                    converte em "escolhas" do roteiro (ex.: prod:gas13 + q:2)
                                   ▼
                    passo() decide a resposta (e SEMPRE mostra o resumo para o cliente confirmar)
```

Regras:
1. **A IA nunca responde ao cliente diretamente** nem cria pedido. Ela só transforma "manda 2 gás na rua tal" em dados do formato que o roteiro já entende; preço, total, confirmação e gravação continuam no código.
2. **Saída estruturada** (schema JSON com `produto_id` restrito aos IDs do catálogo do cliente). Item fora do catálogo é descartado.
3. **Fallback:** erro, demora (limite de alguns segundos), JSON inválido ou confiança baixa → segue o roteiro fixo ("Toque em *Ver produtos*"). O bot funciona igual com a IA desligada.
4. **Por cliente:** `ia: { ligada: false }` na configuração; liga-se cliente a cliente.
5. **LGPD:** mandar à IA só o texto da mensagem e o catálogo; nada de nome/telefone. Prompt de sistema fixo por cliente (bom para cache).
6. **Credencial:** chave da Anthropic só em variável da Vercel (quem cola é o Thiago).

### 3.2 Modelo sugerido

| Modelo | ID | Preço por milhão de tokens (entrada / saída) | Papel |
|---|---|---|---|
| **Claude Haiku 5.5** | `claude-haiku-5-5` | US$ 0,10 / US$ 0,50 (prompts até 100 mil tokens) | **Padrão**: extração simples, barata e rápida |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | US$ 2 / US$ 10 | Reserva, se o Haiku errar muito em testes reais |

Fonte: [Claude API pricing](https://platform.claude.com/docs/en/about-claude/pricing) (2026-12-01). Notas técnicas: no Haiku 5.5 o raciocínio (*thinking*) é adaptativo e ligado por padrão (esforço padrão `medium`); para extração, usar esforço `low` ou desligar o thinking (permitido no Haiku 5.5 com esforço `high` ou abaixo) para gastar menos tokens de saída. A API **não tem plano grátis**; compra mínima de créditos de **US$ 5**. Estimativa por mensagem em `docs/custos.md` (≈ US$ 0,0003).

---

## 4. O que fica para depois

- mTLS no webhook; fila assíncrona (responder 200 na hora e processar depois) quando o volume justificar.
- Templates de marketing (não na v1).
- Coexistência com o app WhatsApp Business (exige Tech Provider).
- Payments API do WhatsApp (opção C).
- Itens [A CONFIRMAR] acima: limite de destinatários do número de teste, timeout do webhook, App Review das permissões, documentos da verificação da empresa, cobrança no número de teste, data dos usernames no Brasil, taxa Mercado Pago.
