# Bot de pedidos pelo WhatsApp (motor multi-cliente)

Bot de pedidos pela API oficial do WhatsApp (Meta), publicado na Vercel (projeto `bot-distribuidora-teste`).
Um deploy atende **vários clientes**: cada um tem uma configuração em `clientes/<slug>/config.js` e é reconhecido pelo
número que recebeu a mensagem (`value.metadata.phone_number_id`). Código-fonte único: esta pasta.
Como adicionar um cliente: `docs/clientes.md`.

## Estrutura
- `api/webhook.js`: endereço que a Meta chama (`/api/webhook`): verificação, assinatura, cliente pelo `phone_number_id`,
  todas as mensagens do lote em ordem, status de envio (`failed`), aviso à equipe com modelo fora da janela de 24 h.
- `api/painel.js`: painel por cliente (`/painel/<slug>`, senha do cliente; `/painel` redireciona para o cliente padrão).
- `lib/fluxo.js`: roteiro da conversa (função pura `passo(sessão, entrada, config)`). `lib/textos.js`: textos padrão.
- `lib/clientes.js`: carrega e valida as configs, acha o cliente, lê as variáveis pelo nome. `lib/horario.js`: aberto/fechado.
- `lib/store.js`: Redis (Upstash) com prefixo `t:<slug>:` em todas as chaves; memória só no teste local.
- `lib/wa.js`: envio (texto, botões, lista, modelo) e leitura do webhook. `lib/tempo.js`, `lib/log.js` (log sem dado pessoal).
- `clientes/index.js`: lista de clientes (o primeiro é o padrão). `clientes/_modelo/config.js`: modelo comentado.
- `scripts/novo-cliente.mjs`: `npm run novo-cliente -- <slug> ["Nome"]`.
- `public/`: única pasta servida como arquivo estático (só `robots.txt`); o código não fica público.

## Variáveis de ambiente (só na Vercel, nunca em arquivo)

Aqui ficam **só os nomes**. Os valores são colados pelo Thiago em Vercel › projeto › Settings › Environment Variables.
Depois de mudar uma variável, é preciso publicar de novo para valer.

Gerais (valem para todos os clientes):

| Variável | Obrigatória | Para que serve / onde achar |
|---|---|---|
| `WHATSAPP_TOKEN` | sim | Token da Cloud API (token permanente de usuário do sistema na produção). Um token serve a todos os números da mesma conta; um cliente pode ter o seu (`WA_TOKEN__<SLUG>`). |
| `VERIFY_TOKEN` | sim | Texto escolhido por nós e cadastrado no campo "Verify token" do webhook. Sem ele o `GET /api/webhook` responde 403. |
| `APP_SECRET` | **sim** | Chave secreta do app da Meta (Configurações › Básico). Confere a assinatura `X-Hub-Signature-256`. **Sem ela o webhook recusa todo POST (503)**; com ela, assinatura ausente ou inválida = 401. |
| `WHATSAPP_API_VERSION` | não | Versão da Graph API (ex.: `v26.0`). Padrão no código: `v25.0` (`docs/integracoes.md` §1.8). |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | sim em produção | Upstash Redis (também aceita `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`). Sem elas o bot usa memória, que se perde a cada execução: **só serve para teste local**. |

Por cliente (`<SLUG>` = slug em maiúsculas com `_`, ex.: `PIZZARIA_CENTRO`; os nomes ficam em `env` da config):

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `WA_PHONE_ID__<SLUG>` | sim | "Phone number ID" do número do cliente. É assim que o bot sabe de qual cliente é a mensagem. |
| `EQUIPE_WA__<SLUG>` | sim | Celular(es) da equipe que recebe pedidos e "pediu atendente" (só dígitos com 55, vírgula para vários). Mensagens desses números são ignoradas pelo bot. |
| `PAINEL_SENHA__<SLUG>` | sim | Senha do painel do cliente (20+ caracteres). Pode conter ":". |
| `PIX_CHAVE__<SLUG>` | não | Chave Pix mostrada a quem escolher Pix (sem ela: "Pix na entrega"). |
| `WA_TOKEN__<SLUG>` | não | Token próprio do cliente; sem ele vale `WHATSAPP_TOKEN`. |

**Compatibilidade (cliente `distribuidora-teste`)**: os nomes antigos continuam valendo e não precisam ser renomeados:
`WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE`. Se um dia existir `WA_PHONE_ID__DISTRIBUIDORA_TESTE`
(ou `EQUIPE_WA__…`, `PAINEL_SENHA__…`, `PIX_CHAVE__…`, `WA_TOKEN__…`), o nome novo tem prioridade.

## O que o bot faz (resumo)
- Roteiro: produto (lista, ou nome digitado; "gás" ambíguo mostra as opções) → quantidade → mais → endereço ou
  localização → referência → pagamento (troco no dinheiro) → nome → resumo → Confirmar / Corrigir (por item) / Cancelar.
- Comandos em qualquer etapa: `menu`, `voltar`, `cancelar` ("cancela", "quero cancelar"), `atendente`, `apagar meus dados`;
  sim/não por texto ("s", "n", "não") nas perguntas de sim/não.
- Horário de funcionamento por cliente: fora do horário avisa e (padrão) aceita pedido agendado para a abertura.
- LGPD: aviso de privacidade na 1ª mensagem do contato; `apagar meus dados` apaga a sessão e anonimiza os pedidos;
  pedidos guardam dados pessoais por `retencaoDias` (padrão 90) contados da criação.
- Aviso à equipe: texto livre; se a Meta recusar (na hora ou por status `failed`), manda o modelo `aviso_novo_pedido`;
  falha final aparece no painel ("Avisos à equipe que falharam neste dia").
- Painel: pedidos do dia, navegação entre dias, total do dia, mudar status (Saiu/Entregue avisam o cliente no WhatsApp),
  limite de 10 senhas erradas por IP (bloqueio de 15 min).

## Como rodar os testes

Precisa de Node 20 ou mais novo. Não há dependências para instalar.

```
cd bots/distribuidora
npm test
```

Os testes (`test/*.test.mjs`, `node:test`) simulam conversas completas sem chamar a Meta nem o Redis:
variáveis fictícias, Redis em memória, `fetch` para a Meta interceptado e relógio fixo. Incluem o teste de isolamento
entre dois clientes. Regra da frente: toda mudança de fluxo vem com teste e o `npm test` tem de passar antes de publicar.

## Publicar

Só o que está no repositório vai para a Vercel (sem editar arquivos direto na Vercel). Vão só os arquivos de runtime:
`api/`, `lib/`, `clientes/index.js`, `clientes/<slug>/config.js`, `public/`, `package.json`, `vercel.json`
(`test/`, `scripts/`, `clientes/_modelo/` e este arquivo ficam de fora, ver `.vercelignore`). Depois de publicar, conferir:
`GET /api/webhook` sem token = 403; `POST /api/webhook` sem `APP_SECRET` = 503 (ou 401 com assinatura errada);
`/painel` = 302 para `/painel/<padrão>`; `/painel/<slug>` sem senha = 401; `/lib/fluxo.js` e `/clientes/index.js` = 404.
