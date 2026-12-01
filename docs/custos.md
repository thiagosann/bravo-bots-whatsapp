# Custos

> Autor: `arquiteto-bots` · versão de 01/12/2026. **Nada aqui foi contratado.** Todos os preços foram consultados em **2026-12-01** nas páginas oficiais indicadas; o que não tem fonte oficial está **[A CONFIRMAR]**. Preços em US$ não incluem impostos nem IOF/câmbio do cartão **[A CONFIRMAR]**; não converto para reais para não inventar câmbio.

## 1. Hipóteses de volume

| Cenário | Pedidos/dia | Pedidos/mês | Observação |
|---|---|---|---|
| TESTE | poucos | < 100 | número de teste da Meta, celulares cadastrados |
| PRODUÇÃO A **[hipótese]** | 30 | 900 | uma distribuidora |
| PRODUÇÃO B **[hipótese]** | 100 | 3.000 | uma distribuidora movimentada |

Contagem por pedido, tirada do roteiro atual (`lib/fluxo.js`), caso típico com 1 produto:
- **9 mensagens recebidas** do cliente (oi, produto, quantidade, "não, continuar", endereço, referência, pagamento, nome, confirmar).
- **11 mensagens enviadas**: 10 ao cliente (cada resposta do roteiro + confirmação final) e 1 aviso à distribuidora.
- **~33 webhooks de status** (enviada, entregue e lida para cada uma das 11).
- **~31 comandos no Redis** (3 por mensagem recebida: deduplicação, ler e gravar sessão; mais 4 para gravar o pedido).

Painel: `api/painel.js` tem `<meta http-equiv="refresh" content="20">` (recarrega a cada 20 s). Suponho **1 aba aberta 12 h/dia** = 2.160 recargas/dia. Cada recarga faz 1 `LRANGE` + 1 `GET` por pedido do dia.

## 2. Tabela por componente

| Componente | Plano / preço oficial | TESTE | PRODUÇÃO A (30/dia) | PRODUÇÃO B (100/dia) | Fonte |
|---|---|---|---|---|---|
| **Vercel** | Hobby: US$ 0, mas os Termos dizem: "only use the Services under a Hobby plan for your **personal or non-commercial use**". Pro: **US$ 20/mês** de taxa de plataforma, com 1 assento que publica e **US$ 20/mês de crédito de uso**; cada assento pago extra custa **US$ 20/mês**; assento de visualização é grátis. Inclusos no Hobby: 1 milhão de invocações, 4 h de CPU ativa, 360 GB-h de memória e 100 GB de tráfego por mês. Pro além do crédito: US$ 0,60 por milhão de invocações, a partir de US$ 0,128 por hora de CPU ativa. | **US$ 0** (Hobby; protótipo sem cliente real) | **US$ 20** (Pro obrigatório: uso comercial). Uso estimado ~106 mil invocações/mês, coberto pelo crédito | **US$ 20** (~200 mil invocações/mês, coberto pelo crédito). **+US$ 20** se o sócio também publicar | [vercel.com/pricing](https://vercel.com/pricing), [Hobby](https://vercel.com/docs/plans/hobby), [Pro](https://vercel.com/docs/plans/pro-plan), [Termos §4](https://vercel.com/legal/terms) |
| **Upstash Redis** | Free: **500 mil comandos/mês**, 250 MB, 10 GB de tráfego, 1 banco. Pay-as-you-go: **US$ 0,20 por 100 mil comandos**, US$ 0,25/GB de armazenamento. Fixo a partir de US$ 10/mês (250 MB). | **US$ 0** | Bot ~28 mil + painel ~1,04 milhão = **~1,06 milhão de comandos/mês: estoura o grátis** (≈ US$ 2/mês no pay-as-you-go). Com o ajuste abaixo: **~158 mil, US$ 0** | Bot ~93 mil + painel ~3,3 milhões = **~3,4 milhões/mês** (≈ US$ 7/mês). Com o ajuste: **~223 mil, US$ 0** | [upstash.com/pricing/redis](https://upstash.com/pricing/redis) |
| **Postgres** (opcional; não necessário na v1) | **Neon** Free: 100 projetos, 100 CU-h por projeto/mês, 1 GB por projeto (20 GB no total). Launch: US$ 0,106/CU-h + US$ 0,35/GB-mês, sem mínimo. **Supabase** Free: 2 projetos ativos, 500 MB, pausa após 1 semana sem uso. Pro: **US$ 25/mês** com US$ 10 de crédito de computação (1 instância Micro); cada projeto extra paga sua computação (Micro = US$ 10/mês). | US$ 0 (não usado) | US$ 0 (Neon Free, **1 projeto por cliente**: combina com a regra 3 de separação) | US$ 0 a poucos US$ (Neon Free/Launch) | [neon.com/pricing](https://neon.com/pricing), [supabase.com/pricing](https://supabase.com/pricing) |
| **Meta (WhatsApp)** | Cobrança **por mensagem entregue**, por categoria e país do destinatário. **Brasil, a partir de 01/10/2026:** marketing **R$ 0,3217** (US$ 0,0625); utility, authentication e **service R$ 0,035** (US$ 0,0068). Mesmos valores na tabela que vale a partir de 01/01/2027. **1.000 mensagens de serviço grátis por número por mês** (não acumulam). Mensagens do usuário para a empresa não são cobradas. Desde 01/10/2026 a utility enviada dentro da janela também é cobrada. | **R$ 0** (dentro das 1.000 grátis) | 900 × 11 = 9.900 msgs − 1.000 grátis = 8.900 × R$ 0,035 = **≈ R$ 311,50/mês** (US$ 60,52) | 3.000 × 11 = 33.000 − 1.000 = 32.000 × R$ 0,035 = **≈ R$ 1.120/mês** (US$ 217,60) | [Pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing.md); tabelas oficiais "BRL list rates" e "USD list rates" (efetivas em 01/10/2026) e "BRL rates effective Jan. 1, 2027", linkadas na mesma página |
| **IA (Claude Haiku 5.5)**, opcional | **US$ 0,10 por milhão de tokens de entrada / US$ 0,50 de saída** (prompts até 100 mil tokens). Sem plano grátis; **compra mínima de US$ 5** em créditos. | US$ 0 (desligada) ou **US$ 5** de crédito mínimo para testar | Desligada na v1: US$ 0. Ligada (3 chamadas/pedido): **≈ US$ 0,81/mês** | Ligada: **≈ US$ 2,70/mês** (pior caso, todas as 9 mensagens: ≈ US$ 8,10) | [Claude API pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| **Domínio próprio** (opcional) | O subdomínio `*.vercel.app` é grátis. O Pro inclui **1 domínio grátis no 1º ano** em TLDs elegíveis (`.app`, `.online`, `.store`, `.site` e outros; **`.com.br` não está na lista**). Preço do `.com.br` no Registro.br: **[A CONFIRMAR]**. | US$ 0 | US$ 0 a **[A CONFIRMAR]** | idem | [Vercel Pro › Free first-year domain](https://vercel.com/docs/plans/pro-plan) |
| **Número de telefone (chip ou linha)** | Precisa receber SMS ou ligação para o código; não pode estar ativo no app WhatsApp (salvo coexistência). Custo do chip/plano: **[A CONFIRMAR]**. Pode ser o da própria distribuidora (decisão dela). | US$ 0 (número de teste) | **[A CONFIRMAR]** | **[A CONFIRMAR]** | [Phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers.md) |
| **PSP de Pix** (opcional, opção B de `integracoes.md`) | Asaas R$ 0,79 por Pix recebido (preço riscado de R$ 1,59: **[A CONFIRMAR]** se é promoção); Efí 1,19%; Mercado Pago **[A CONFIRMAR]**. Pago pela conta da distribuidora. | US$ 0 (só chave Pix) | 0 na v1 (só chave Pix) | 0 na v1 | [asaas.com/precos-e-taxas](https://www.asaas.com/precos-e-taxas), [sejaefi.com.br/tarifas](https://sejaefi.com.br/tarifas) |

### Estimativa da IA por mensagem
Hipótese por chamada: ~1.500 tokens de entrada (instruções fixas + catálogo + esquema JSON + mensagem) e ~300 de saída (JSON + raciocínio no esforço `low`).
1.500 × US$ 0,10/1.000.000 + 300 × US$ 0,50/1.000.000 = US$ 0,00015 + US$ 0,00015 = **≈ US$ 0,0003 por mensagem interpretada** (≈ US$ 0,30 a cada mil). Cache do prompt pode baixar a entrada; o tamanho mínimo de prefixo que entra em cache no Haiku 5.5 está **[A CONFIRMAR]**.

## 3. Onde está o custo (e como reduzir)

1. **A Meta é quase todo o custo variável: ≈ R$ 0,385 por pedido** (11 × R$ 0,035) depois das 1.000 grátis do mês (≈ 90 pedidos). **Cada mensagem a menos no roteiro economiza R$ 0,035 por pedido** (R$ 105/mês no cenário B). Ideias para o `dev-bots` e o `qa-bots` avaliarem:
   - juntar "ponto de referência" à pergunta de endereço (−1);
   - pular "quer mais algum produto?" quando o catálogo do cliente tiver só 1 ou 2 itens, ou perguntar quantidade e "mais algo" na mesma lista (−1);
   - aviso à distribuidora só pelo painel, com o WhatsApp opcional por configuração (−1).
   Com −3 mensagens: 8 por pedido, ≈ R$ 815/mês no cenário B (em vez de R$ 1.120).
2. **Templates de marketing custam ~9× mais** (R$ 0,3217). Na v1 não usamos. O aviso fora da janela é **utility** (R$ 0,035), desde que sem conteúdo promocional (senão a Meta recategoriza como marketing).
3. **Painel × Upstash:** a recarga a cada 20 s com um `GET` por pedido é o que estoura o grátis do Upstash. Ajustes sugeridos (sem mudar o comportamento): ler os pedidos do dia com **um `MGET`** (2 comandos por recarga, em vez de 1 + N) e/ou recarregar a cada 60 s. Com isso, tudo cabe no grátis.
4. **Quem paga a Meta:** a cobrança é por WABA. Recomendação de arquitetura: **cada cliente com WABA e forma de pagamento próprias** (a distribuidora paga a Meta direto e a Bravo cobra a mensalidade dela). Assim a Bravo não adianta custo variável. Decisão comercial do Thiago.

## 4. Custo mínimo para produção (1 distribuidora)

| Item | Valor/mês | Obrigatório? |
|---|---|---|
| Vercel Pro (1 assento) | **US$ 20** | Sim (Hobby é só para uso pessoal ou não comercial) |
| Upstash Redis | US$ 0 (com o ajuste do painel) | Sim (já em uso) |
| Postgres (Neon/Supabase) | US$ 0 | Não na v1 |
| Meta WhatsApp | **R$ 0 até ~90 pedidos/mês**; depois ≈ **R$ 0,385 por pedido** (≈ R$ 311 com 30/dia; ≈ R$ 1.120 com 100/dia) | Sim (por uso; forma de pagamento cadastrada na WABA é **pré-requisito**: sem ela a Meta para de entregar mensagens de serviço) |
| Número próprio (chip/linha) | [A CONFIRMAR] | Sim (o número de teste não serve para cliente real) |
| IA (Haiku 5.5) | US$ 0 (desligada); US$ 5 de crédito mínimo se ligar | Não na v1 |
| Domínio | US$ 0 (`vercel.app`) | Não |

**Total mínimo:** **US$ 20/mês fixo + Meta por uso + chip [A CONFIRMAR]**. Exemplo cenário A (30 pedidos/dia): US$ 20 + ≈ R$ 311.

## 5. O que precisa da aprovação do Thiago (nada foi contratado)

1. **Vercel Pro (US$ 20/mês por assento)** no time Bravo Home antes de atender cliente real; decidir quantos assentos (US$ 20 cada). Confirmar se o time já tem outro projeto comercial no Hobby **[A CONFIRMAR]**.
2. **Forma de pagamento na WABA da Meta:** de quem é a conta (da distribuidora, recomendado, ou da Bravo) e limite de gasto aceito (R$ 300 a R$ 1.200/mês nas hipóteses).
3. **Número de telefone de produção:** chip novo ou número existente da distribuidora (que teria de sair do app WhatsApp).
4. **Verificação da empresa no Meta Business** (de qual CNPJ: Bravo ou distribuidora) e nome de exibição.
5. **Upstash pay-as-you-go:** só se o ajuste do painel não for feito (≈ US$ 2 a 7/mês).
6. **Créditos da Anthropic (mínimo US$ 5)**, só quando a IA for testada.
7. **Domínio próprio** (opcional) e **PSP de Pix** (opcional, conta no nome da distribuidora).

## 6. Fontes (consultadas em 2026-12-01)
- Vercel: https://vercel.com/pricing · https://vercel.com/docs/plans/hobby · https://vercel.com/docs/plans/pro-plan · https://vercel.com/docs/limits/fair-use-guidelines · https://vercel.com/legal/terms (seção 4, "Hobby Plan")
- Upstash: https://upstash.com/pricing/redis
- Neon: https://neon.com/pricing · Supabase: https://supabase.com/pricing
- Meta: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing.md (e https://developers.facebook.com/docs/whatsapp/pricing, onde estão os links para as tabelas BRL/USD em planilha)
- Anthropic: https://platform.claude.com/docs/en/about-claude/pricing
- PSPs: https://www.asaas.com/precos-e-taxas · https://sejaefi.com.br/tarifas

## Reconferência (gerente-bots, 2026-12-01)
- Página oficial https://developers.facebook.com/docs/whatsapp/pricing: mensagens de serviço (não-template dentro da janela de 24 h) voltam a ser cobradas **a partir de 01/10/2026** (eram grátis desde 01/11/2024), com **franquia de 1.000 mensagens de serviço por número por mês** (não acumula). Utility enviada em resposta ao usuário (grátis desde 01/07/2025) também passa a ser cobrada em 01/10/2026. Sem forma de pagamento na conta, a Meta entrega serviço só dentro da franquia.
- Tabela oficial "BRL list rates" (linkada na página; título "Cost per message in BRL on the WhatsApp Business Platform, effective October 1, 2026"), linha **Brazil**: marketing **R$ 0,3217**; utility **R$ 0,035**; authentication **R$ 0,035**; service **R$ 0,035**. Confere com a tabela acima.
- Exceção: na janela de entrada grátis (anúncio Click-to-WhatsApp, até 7 dias) a Meta não cobra nenhuma categoria.
