# Bot da distribuidora (teste)

Bot de pedidos de gás e água pela API oficial do WhatsApp (Meta), publicado na Vercel
(projeto `bot-distribuidora-teste`). Código-fonte único: esta pasta.

- `api/webhook.js`: endereço que a Meta chama (`/api/webhook`).
- `api/painel.js`: painel de pedidos do dia (`/painel`, com senha).
- `lib/fluxo.js`: roteiro da conversa (função pura). `lib/catalogo.js`: produtos e preços.
- `lib/wa.js`: envio para a Meta. `lib/store.js`: Redis (Upstash) ou memória no teste local.

## Variáveis de ambiente (só na Vercel, nunca em arquivo)

Aqui ficam **só os nomes**. Os valores são colados pelo Thiago em Vercel › projeto › Settings › Environment Variables.
Depois de mudar uma variável, é preciso publicar de novo para valer.

| Variável | Obrigatória | Para que serve / onde achar |
|---|---|---|
| `WHATSAPP_TOKEN` | sim | Token de acesso da Cloud API (app da Meta › WhatsApp › Configuração da API, ou token de usuário do sistema). Usado para enviar mensagens. |
| `WHATSAPP_PHONE_ID` | sim | ID do número de telefone (não é o número): app da Meta › WhatsApp › Configuração da API › "Phone number ID". |
| `VERIFY_TOKEN` | sim | Texto escolhido por nós e cadastrado no campo "Verify token" do webhook no app da Meta. Sem ele o `GET /api/webhook` responde 403. |
| `APP_SECRET` | **sim** | Chave secreta do app da Meta: app › **Configurações › Básico › Chave secreta do app** ("App secret"). Serve para conferir a assinatura `X-Hub-Signature-256` de cada POST. **Sem ela o webhook recusa todo POST (503) e não processa nada**; com ela, assinatura ausente ou inválida = 401. |
| `DISTRIBUIDORA_WA` | sim | Número(s) da distribuidora que recebem o aviso de pedido e de "cliente pediu atendente". Só dígitos com DDI (ex.: formato `55DDNNNNNNNNN`); vários separados por vírgula. Mensagens desses números são ignoradas pelo bot. Use o mesmo formato que aparece no `from` da Meta. |
| `PAINEL_SENHA` | sim | Senha do painel (`/painel`, usuário qualquer). Sem ela o painel nega acesso. Pode conter ":". Use senha longa e aleatória (20+ caracteres). |
| `PIX_CHAVE` | não | Chave Pix mostrada ao cliente que escolhe Pix. Vazia = a mensagem não mostra chave. |
| `WHATSAPP_API_VERSION` | não | Versão da Graph API (ex.: `v26.0`). Padrão no código: `v25.0` (ver `docs/integracoes.md` §1.8). Valor fora do formato `vNN.N` é ignorado. |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | sim em produção | Upstash Redis (criadas pela integração Upstash da Vercel; também aceita `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`). Sem elas o bot usa memória, que se perde a cada execução: **só serve para teste local**. |

## Como rodar os testes

Precisa de Node 20 ou mais novo. Não há dependências para instalar.

```
cd bots/distribuidora
npm test
```

Os testes (`test/*.test.mjs`, `node:test`) simulam conversas completas sem chamar a Meta nem o Redis:
as variáveis são fictícias, o Redis é a memória e o `fetch` para a Meta é interceptado. Se algum
comportamento quebrar, o teste falha. Regra da frente: toda mudança de fluxo vem com teste e o
`npm test` tem de passar antes de publicar.

## Publicar

Só o que está no repositório vai para a Vercel (sem editar arquivos direto na Vercel). A pasta `test/`
e este arquivo não são publicados (`.vercelignore`). Depois de publicar, conferir:
`GET /api/webhook` sem token = 403; `POST /api/webhook` sem `APP_SECRET` = 503 (ou 401 com assinatura
errada); `/painel` sem senha = 401.
