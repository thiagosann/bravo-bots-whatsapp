# Como adicionar um cliente ao bot

> Motor multi-cliente em `bots/distribuidora/` (um deploy na Vercel, projeto `bot-distribuidora-teste`, atende vários números).
> Cada cliente = uma pasta `clientes/<slug>/config.js` + algumas variáveis na Vercel. Nenhum código novo.
> Regras do CLAUDE.md valem aqui: credencial só na Vercel (quem cola é o Thiago), nada para cliente real sem o OK do Thiago,
> nada pago sem aprovação, fato da Meta só com fonte oficial (o que não tem fonte está marcado [A CONFIRMAR]).

## 0. Antes de começar
- OK do Thiago para o cliente (regra 2) e, para cliente real, o termo de tratamento de dados (LGPD) com ele (`seguranca.md` §4).
- Escolher o **slug**: curto, minúsculas, números e "-" (ex.: `pizzaria-centro`). Vira o endereço do painel
  (`/painel/pizzaria-centro`) e o prefixo das chaves no banco (`t:pizzaria-centro:`). Não muda depois.
- Separação de dados: no mesmo deploy os clientes ficam no mesmo Redis, separados por prefixo (testado por
  `test/clientes.test.mjs`). Para cliente que exigir isolamento total (e para o escritório Caio Medeiros), usar
  deploy próprio (`arquitetura.md` §4.5 e §4.6).

## 1. Criar a configuração
```
cd bots/distribuidora
npm run novo-cliente -- pizzaria-centro "Pizzaria Centro"
```
Cria `clientes/pizzaria-centro/config.js` (cópia comentada de `clientes/_modelo/config.js`) e registra o cliente em
`clientes/index.js`. Edite a cópia:

| Campo | O que preencher |
|---|---|
| `nome` | nome mostrado ao cliente final e no painel |
| `fuso` | fuso do negócio (`America/Fortaleza`, `America/Sao_Paulo`...) |
| `produtos` | id, nome, preço (só os 9 primeiros aparecem na lista do WhatsApp); `apelidos` opcionais |
| `pagamentos` | 1 a 3 formas (`troco: true` pergunta o troco; id `pix` mostra a chave) |
| `entrega` | `taxa` (R$), `previsao` (texto), `area` (opcional, texto mostrado na pergunta do endereço) |
| `horario` | faixas por dia e `aceitarAgendado` (padrão: aceita e avisa "será entregue a partir das HH:MM"); sem o bloco = 24 h |
| `modeloAviso` | nome e idioma do modelo aprovado na Meta (padrão `aviso_novo_pedido`, `pt_BR`); `null` desliga |
| `retencaoDias` | prazo dos dados pessoais nos pedidos (combinar no contrato; padrão 90) |
| `conversas` | `true` (padrão) liga o dashboard de conversas e o registro das mensagens; `false` desliga |
| `retencaoConversasDias` | prazo do histórico das conversas, contado da última atividade (padrão 30; proposta a aprovar; 1 a 365) |
| `privacidade` | contato do responsável e link da política (aparecem no aviso de privacidade) |
| `textos` | só os textos que mudam (lista em `lib/textos.js`) |
| `env` | **nomes** das variáveis da Vercel (já vêm preenchidos pelo script) |

Rode `npm test`: o teste `config dos clientes do repositório é válida` acusa campo errado.

## 2. Variáveis na Vercel (só os nomes; quem cola os valores é o Thiago)
Vercel › projeto `bot-distribuidora-teste` › Settings › Environment Variables. Para o slug `pizzaria-centro` o sufixo é `PIZZARIA_CENTRO`:

| Variável | Obrigatória | Valor |
|---|---|---|
| `WA_PHONE_ID__PIZZARIA_CENTRO` | sim | "Phone number ID" do número do cliente (app da Meta › WhatsApp › Configuração da API) |
| `EQUIPE_WA__PIZZARIA_CENTRO` | sim | celular(es) da equipe que recebe pedidos, só dígitos com 55 (vírgula para vários) |
| `PAINEL_SENHA__PIZZARIA_CENTRO` | sim | senha do painel, 20+ caracteres aleatórios |
| `PIX_CHAVE__PIZZARIA_CENTRO` | não | chave Pix (sem ela, a confirmação diz "Pix na entrega") |
| `WA_TOKEN__PIZZARIA_CENTRO` | não | token próprio; sem ele vale o `WHATSAPP_TOKEN` geral (mesma conta Meta) |

As variáveis gerais já existentes (`WHATSAPP_TOKEN`, `VERIFY_TOKEN`, `APP_SECRET`, Redis) servem a todos os clientes.
Depois de criar ou mudar variável, é preciso publicar de novo.

## 3. Número na Meta
1. No mesmo app da Meta (o webhook já aponta para `https://bot-distribuidora-teste.vercel.app/api/webhook`), adicionar o
   número do cliente e registrá-lo (código por SMS ou ligação; número em uso no WhatsApp precisa ser apagado antes;
   `integracoes.md` §1.5). Copiar o "Phone number ID" para `WA_PHONE_ID__<SLUG>`.
2. Se o número estiver em outra conta do WhatsApp Business (WABA), essa conta precisa estar inscrita no app para mandar os
   webhooks **[A CONFIRMAR o passo exato na documentação oficial]**. O bot descobre o cliente pelo
   `value.metadata.phone_number_id` de cada webhook; número sem cliente configurado é ignorado (só log).
3. Modelo de aviso à equipe (para pedido que chega quando a equipe não falou com o bot nas últimas 24 h,
   `integracoes.md` §1.2 e §1.3): criar na conta do número **[A CONFIRMAR se o modelo é por WABA]**,
   categoria **Utilidade**, idioma **Português (BR)** (`pt_BR`), nome `aviso_novo_pedido`, corpo:

```
Novo pedido #{{1}} recebido pelo WhatsApp.
Cliente: {{2}}
Total: {{3}}
Veja o endereço e os itens no painel: {{4}}
Atualize o status no painel quando o pedido sair para entrega.
```
   Exemplos pedidos pela Meta na revisão: {{1}} `123`, {{2}} `Maria`, {{3}} `R$ 110,00`,
   {{4}} `https://bot-distribuidora-teste.vercel.app/painel/distribuidora-teste`.
   O texto não começa nem termina com variável **[A CONFIRMAR regra na doc de modelos]**. Aprovação em até 24 h;
   só modelo `APPROVED` é enviado. Enquanto não aprovado, o aviso fora da janela fica no log e no contador
   "Avisos à equipe que falharam neste dia" do painel. Cada modelo enviado é cobrado como mensagem de utilidade
   (preço em `custos.md`, [A CONFIRMAR] o valor vigente).

## 4. Testar
1. `npm test` verde.
2. Publicar (só arquivos de runtime, ver `bots/distribuidora/LEIA.md`).
3. Conferir: `/painel/<slug>` pede senha (401) e abre com a senha do cliente; a senha de outro cliente não abre.
4. Do celular cadastrado como testador: "oi" → saudação com o nome do cliente, aviso de privacidade e produtos dele;
   fazer um pedido; ver o aviso no celular da equipe e o pedido no painel; "Saiu para entrega" avisa o cliente.
5. Fora do horário configurado: "oi" mostra "Estamos fechados agora" com o horário de abertura.
6. "apagar meus dados" → confirmação → pedidos ficam sem nome/telefone/endereço no painel.
7. "atendente" → a equipe recebe o aviso com o link → abrir `/painel/<slug>/conversas`, **Assumir**, responder, conferir que
   o robô fica quieto, **Devolver ao robô** e ver o menu chegar no celular de teste.

## 5. Dashboard de conversas
Endereço: `/painel/<slug>/conversas` (mesma senha do painel; link "Conversas" no topo do painel de pedidos e "Ver conversa"
em cada pedido). Como usar:
1. Abrir no computador ou no celular. Digitar no campo "usuário" o nome de quem está atendendo (aparece nas notas
   "Fulano assumiu a conversa") e a senha do painel.
2. A lista mostra as conversas pela última atividade; o selo vermelho **Pediu atendente** e o filtro "Só quem precisa de
   atendente" mostram quem está esperando. O WhatsApp da equipe também recebe o aviso com o link da conversa.
3. Abrir a conversa → **Assumir conversa** (o robô para de responder a esse contato) → escrever na caixa e **Enviar**.
   A mensagem sai pelo número do robô. Só funciona até 24 h depois da última mensagem do cliente (regra da Meta,
   `integracoes.md` §1.2); fora disso a caixa fica desligada.
4. Ao terminar, **Devolver ao robô**: o cliente volta ao menu. Se ninguém devolver, o silêncio do robô termina 24 h depois
   da última mensagem, ou quando o cliente manda *menu*.

LGPD: o histórico guarda o texto das conversas (nada de mídia, só marcadores como "[áudio]") por `retencaoConversasDias`;
"apagar meus dados" apaga tudo do contato. Telefone mascarado na lista (botão "ver telefone" na conversa). Avisar no
termo com o cliente que as conversas ficam registradas por esse prazo.

**Custo no Upstash (estimativa; preço e cota do plano em `custos.md`: grátis até 500 mil comandos/mês):**

| O quê | Comandos |
|---|---|
| Mensagem recebida | +9 (registro 8 + trava de processamento 1) |
| Mensagem enviada ao contato (robô, atendente, avisos) | +7 |
| Status de entrega (entregue e lida; "enviada" já sai no envio) | 3 cada, ~6 por mensagem enviada |
| Tela aberta e visível, sem novidade | 1 a cada 10 s = 360/h (aba escondida = 0) |
| Recarga quando algo muda | lista 4 + conversa 4 (+2 ao marcar como lida) |

Exemplo (30 conversas/dia com ~10 mensagens recebidas e ~10 enviadas cada, tela aberta 10 h/dia): registro ~6,6 mil/dia
(~200 mil/mês) + tela ~108 mil/mês + recargas ~80 mil/mês = **~390 mil comandos/mês** além do que o bot e o painel de
pedidos já gastam (~158 mil/mês em `custos.md`): **~550 mil, passa um pouco do grátis** (≈ US$ 0,10/mês no pay-as-you-go,
[A CONFIRMAR] o preço vigente). No teste, com poucas mensagens, fica bem abaixo. Se precisar caber no grátis: fechar a aba
quando não estiver atendendo, aumentar o intervalo (`POLL_MS` em `api/conversas.js`) ou `conversas: false`. Mudar de plano
só com aprovação do Thiago (regra 4).

## 6. Mensagens com erro (fila de falhas)
Quando o robô não consegue processar uma mensagem (ex.: Redis fora do ar), o webhook responde 500 e a Meta reenvia. Na 3ª
falha a mensagem vai para a fila do cliente e o painel de pedidos mostra "X mensagens com erro". Em `/painel/<slug>/falhas`:
**Reprocessar** (não duplica pedido) ou **Descartar**. A fila guarda até 200 mensagens por 7 dias. Pedido gravado cujo
aviso não chegou (ao cliente ou à equipe) aparece com "⚠️ aviso não entregue": ligar ou chamar o cliente.

## 7. Desligar um cliente
`ativo: false` na config (o bot fica em silêncio com o número) e publicar. Para apagar os dados, apagar as chaves
`t:<slug>:*` no Redis (com OK do Thiago).
